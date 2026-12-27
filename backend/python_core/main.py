"""
Lumina Edu LK v2.1 — FastAPI High-Availability Backend Server
Includes:
  - Smart Telegram Paper Ingestion + C++17 PDF Sanitizer + R2 Upload
  - Direct Media Upload to R2 (Chat Photos/Videos/PDFs, Status Media, Tutes)
  - Admin Password Reset Email Trigger (to rajithathejan21@gmail.com)
  - FCM Push Notifications (Sender DP, @mention mute-bypass, Broadcasts)
"""

import os
import secrets
import smtplib
import tempfile
import time
from email.message import EmailMessage
from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from fcm_notifier import (
    init_firebase_admin,
    send_chat_and_mention_notifications,
    send_topic_notification,
)
from telegram_ingestor import ingest_telegram_message, upload_to_r2

app = FastAPI(title="Lumina Edu LK v2.1 Core API", version="2.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ADMIN_RECOVERY_EMAIL = os.getenv("ADMIN_RECOVERY_EMAIL", "rajithathejan21@gmail.com")


class IngestRequest(BaseModel):
    message_link: str
    year: str
    category: str
    teacher_id: str
    lesson_id: Optional[str] = None
    paper_type: Optional[str] = None
    filter_sinhala_tutes: bool = True
    send_push_notification: bool = True


class ChatNotifyRequest(BaseModel):
    roomId: str
    roomName: str
    senderId: str
    senderName: str
    senderDp: str
    text: str
    mentions: List[str] = []
    bypassMuteForMentions: bool = True


class BroadcastRequest(BaseModel):
    title: str
    body: str
    topic: str = "all_users"
    image: Optional[str] = None


@app.get("/health")
def healthcheck():
    return {"status": "ok", "service": "lumina-python-core", "version": "2.1.0", "ts": int(time.time())}


@app.post("/api/v1/ingest/telegram")
async def ingest_endpoint(req: IngestRequest):
    try:
        result = await ingest_telegram_message(
            message_link=req.message_link,
            year=req.year,
            category=req.category,
            teacher_id=req.teacher_id,
            lesson_id=req.lesson_id,
            paper_type=req.paper_type,
            filter_sinhala_tutes=req.filter_sinhala_tutes,
        )

        if init_firebase_admin():
            from firebase_admin import db
            if req.category == "papers":
                path = f"resources/{req.year}_papers_{req.teacher_id}"
            else:
                path = f"resources/{req.year}_{req.category}_{req.teacher_id}_{req.lesson_id or 'general'}"
            existing = db.reference(path).get() or []
            if not isinstance(existing, list):
                existing = list(existing.values())
            clean_record = {k: v for k, v in result.items() if k != "uploaded_files"}
            clean_record["id"] = f"res_{int(time.time())}"
            clean_record["date"] = time.strftime("%Y-%m-%d")
            existing.insert(0, clean_record)
            db.reference(path).set(existing)

        push_sent = False
        if req.send_push_notification:
            push_sent = send_topic_notification(
                topic=f"batch_{req.year}",
                title=f"New {req.year} {req.category.title()} Uploaded!",
                body=f"{result.get('title', 'New resource')} is now available on Lumina Edu LK.",
            )

        return {**result, "push_sent": push_sent}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/v1/upload/media")
async def upload_media(
    file: UploadFile = File(...),
    folder: str = Form("uploads"),
):
    """Uploads images, videos, or PDFs directly to Lumina Cloudflare R2 CDN."""
    try:
        safe_name = f"{int(time.time())}_{Path(file.filename or 'file.bin').name.replace(' ', '_')}"
        with tempfile.TemporaryDirectory(prefix="lumina_up_") as tmpdir:
            dest = Path(tmpdir) / safe_name
            dest.write_bytes(await file.read())
            key = f"{folder.strip('/')}/{safe_name}"
            url = upload_to_r2(dest, key, content_type=file.content_type or "application/octet-stream")
        return {"status": "ok", "url": url, "name": safe_name}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/v1/admin/reset-email")
def send_admin_reset_email():
    """Generates a 6-digit recovery code and emails it to rajithathejan21@gmail.com."""
    code = f"{secrets.randbelow(900000) + 100000}"
    if init_firebase_admin():
        from firebase_admin import db
        db.reference("config/adminResetCode").set({
            "code": code,
            "expiresAt": int(time.time() * 1000) + 15 * 60 * 1000,
            "email": ADMIN_RECOVERY_EMAIL,
        })

    smtp_user = os.getenv("SMTP_USER", "")
    smtp_pass = os.getenv("SMTP_PASS", "")
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))

    if smtp_user and smtp_pass:
        try:
            em = EmailMessage()
            em["Subject"] = "Lumina Edu LK — Admin Password Reset Code"
            em["From"] = smtp_user
            em["To"] = ADMIN_RECOVERY_EMAIL
            em.set_content(f"Your Lumina Edu LK Admin Panel reset code is: {code}\nValid for 15 minutes.")
            with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as s:
                s.starttls()
                s.login(smtp_user, smtp_pass)
                s.send_message(em)
            return {"status": "emailed", "to": ADMIN_RECOVERY_EMAIL}
        except Exception as exc:
            return {"status": "smtp_error", "to": ADMIN_RECOVERY_EMAIL, "detail": str(exc)}

    return {
        "status": "code_saved_in_firebase",
        "to": ADMIN_RECOVERY_EMAIL,
        "note": "Configure SMTP_USER & SMTP_PASS on Render for automatic Gmail delivery.",
    }


@app.post("/api/v1/notify/chat")
def notify_chat(req: ChatNotifyRequest):
    sent = send_chat_and_mention_notifications(
        room_id=req.roomId,
        room_name=req.roomName,
        sender_id=req.senderId,
        sender_name=req.senderName,
        sender_dp=req.senderDp,
        text=req.text,
        mentions=req.mentions,
    )
    return {"status": "ok", "delivered": sent}


@app.post("/api/v1/notify/broadcast")
def notify_broadcast(req: BroadcastRequest):
    ok = send_topic_notification(
        topic=req.topic,
        title=req.title,
        body=req.body,
        icon_url=req.image,
    )
    return {"status": "sent" if ok else "queued_without_fcm_creds"}
