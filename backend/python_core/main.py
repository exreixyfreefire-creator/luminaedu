"""
Lumina Edu LK v2 — FastAPI High-Availability Backend Server
"""

import time
from typing import List, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from fcm_notifier import (
    init_firebase_admin,
    send_chat_and_mention_notifications,
    send_topic_notification,
)
from telegram_ingestor import ingest_telegram_message

app = FastAPI(title="Lumina Edu LK v2 Core API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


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
    return {"status": "ok", "service": "lumina-python-core", "ts": int(time.time())}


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

        # Save clean record to Firebase RTDB (zero source links stored)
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
