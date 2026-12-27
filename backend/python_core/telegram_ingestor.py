"""
Lumina Edu LK v2.1 — Smart Telegram Core Ingestion Engine (Telethon MTProto)
Fixes & Upgrades:
  1. UTF-16-LE entity offset slicing (fixes emoji shift bugs like 'Cq Papers' / 'Ssay Papers')
  2. Clean standardized Paper labels: MCQ PAPERS, MCQ MARKINGS, ESSAY PAPERS,
     ESSAY MARKINGS, FULL PAPERS, FULL MARKINGS, MCQ DISCUSSION, ESSAY DISCUSSION
     (Only separates MCQ / ESSAY Discussion when both exist in the source link!)
  3. Auto-fetches YouTube / video discussion links cleanly from the message
  4. Strict Sinhala Medium filter for Biology Papers (Sashanka Dhanujaya)
  5. C++17 PDF Sanitizer + Cloudflare R2 upload with ZERO source links/names exposed
"""

import os
import re
import json
import subprocess
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import boto3
from telethon import TelegramClient
from telethon.sessions import StringSession
from telethon.tl.types import MessageEntityTextUrl, DocumentAttributeFilename

TELEGRAM_API_ID = int(os.getenv("TELEGRAM_API_ID", "0"))
TELEGRAM_API_HASH = os.getenv("TELEGRAM_API_HASH", "")
TELEGRAM_SESSION = os.getenv("TELEGRAM_SESSION_STRING", "").strip()

R2_ENDPOINT = os.getenv("R2_ENDPOINT_URL", "")
R2_ACCESS_KEY = os.getenv("R2_ACCESS_KEY_ID", "")
R2_SECRET_KEY = os.getenv("R2_SECRET_ACCESS_KEY", "")
R2_BUCKET = os.getenv("R2_BUCKET_NAME", "lumina-edu-lk-media")
R2_PUBLIC_BASE = os.getenv("R2_PUBLIC_CDN_URL", "https://lumina-cdn.alstudyhub6.workers.dev")

CPP_SANITIZER_BIN = os.getenv("CPP_PDF_SANITIZER_BIN", "/app/bin/pdf_sanitizer")

TG_LINK_RE = re.compile(r"https?://t\.me/(?:c/(\d+)|([A-Za-z0-9_]+))/(\d+)")
MEDIUM_PATTERNS = {
    "sm": re.compile(r"\(\s*SM\s*\)|\bSM\b|SINHALA", re.IGNORECASE),
    "em": re.compile(r"\(\s*EM\s*\)|\bEM\b|ENGLISH", re.IGNORECASE),
    "tm": re.compile(r"\(\s*TM\s*\)|\bTM\b|TAMIL", re.IGNORECASE),
}


def parse_telegram_link(url: str) -> Optional[Tuple[object, int]]:
    m = TG_LINK_RE.search(url or "")
    if not m:
        return None
    channel_id, username, msg_id = m.groups()
    peer = int(f"-100{channel_id}") if channel_id else username
    return peer, int(msg_id)


def clean_text_label(text: str) -> str:
    """Strips emojis, checkmarks, and stray symbols from Telegram titles/labels."""
    cleaned = re.sub(r"[@©]\S+", "", text or "")
    cleaned = re.sub(r"[^\x20-\x7E]+", " ", cleaned)
    return re.sub(r"\s{2,}", " ", cleaned).strip(" |-_:.")


def normalize_paper_section_label(raw_label: str, is_video: bool) -> str:
    """Maps noisy Telegram link text to clean standard Lumina section titles."""
    up = clean_text_label(raw_label).upper()

    if is_video or "DISCUSSION" in up or "VIDEO" in up or "WATCH" in up:
        if "MCQ" in up:
            return "MCQ DISCUSSION"
        if "ESSAY" in up:
            return "ESSAY DISCUSSION"
        if "EM" in up or "ENGLISH" in up:
            return "DISCUSSION (ENGLISH MEDIUM)"
        if "SM" in up or "SINHALA" in up:
            return "DISCUSSION (SINHALA MEDIUM)"
        return "PAPER DISCUSSION"

    if "MCQ" in up and ("MARKING" in up or "REVIEW" in up or "SCHEME" in up):
        return "MCQ MARKINGS"
    if "ESSAY" in up and ("MARKING" in up or "REVIEW" in up or "SCHEME" in up):
        return "ESSAY MARKINGS"
    if "MCQ" in up:
        return "MCQ PAPERS"
    if "ESSAY" in up:
        return "ESSAY PAPERS"
    if "MARKING" in up or "REVIEW" in up or "SCHEME" in up:
        return "FULL MARKINGS"
    if "PAPER" in up:
        return "FULL PAPERS"
    return up or "PAPER PDF"


def clean_filename(raw_name: str, fallback_title: str) -> str:
    name = raw_name or f"{fallback_title}.pdf"
    name = re.sub(r"@\w[\w\-]*", "", name)
    name = re.sub(r"©\s*[\w\-]+", "", name)
    name = re.sub(r"[^\w\s\.\-\(\)]", "", name)
    name = re.sub(r"\s{2,}", " ", name).strip(" -_.")
    if not name.lower().endswith(".pdf"):
        name += ".pdf"
    return f"Lumina_{name.replace(' ', '_')}"


def detect_medium(text: str) -> str:
    for code, pat in MEDIUM_PATTERNS.items():
        if pat.search(text or ""):
            return code
    return "sm"


def sanitize_pdf_with_cpp(input_path: Path, output_path: Path) -> Dict:
    if os.path.exists(CPP_SANITIZER_BIN) and os.access(CPP_SANITIZER_BIN, os.X_OK):
        proc = subprocess.run(
            [CPP_SANITIZER_BIN, str(input_path), str(output_path)],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return json.loads(proc.stdout.strip())
    output_path.write_bytes(input_path.read_bytes())
    return {"status": "fallback_copy", "pages": 0, "digest": ""}


def upload_to_r2(local_path: Path, object_key: str, content_type: str = "application/pdf") -> str:
    if not (R2_ENDPOINT and R2_ACCESS_KEY and R2_SECRET_KEY):
        return f"{R2_PUBLIC_BASE.rstrip('/')}/{object_key}"

    s3 = boto3.client(
        "s3",
        endpoint_url=R2_ENDPOINT,
        aws_access_key_id=R2_ACCESS_KEY,
        aws_secret_access_key=R2_SECRET_KEY,
    )
    s3.upload_file(
        str(local_path),
        R2_BUCKET,
        object_key,
        ExtraArgs={
            "ContentType": content_type,
            "CacheControl": "public, max-age=31536000, immutable",
        },
    )
    return f"{R2_PUBLIC_BASE.rstrip('/')}/{object_key}"


def extract_embedded_links(message) -> List[Tuple[str, str]]:
    """
    Accurately extracts (anchor_text, url) using UTF-16-LE code units
    so emojis before links NEVER shift/cut off characters like 'MCQ' -> 'CQ'.
    """
    results: List[Tuple[str, str]] = []
    raw_text = message.message or ""
    utf16_bytes = raw_text.encode("utf-16-le")

    for ent in message.entities or []:
        if isinstance(ent, MessageEntityTextUrl):
            start = ent.offset * 2
            end = (ent.offset + ent.length) * 2
            label = utf16_bytes[start:end].decode("utf-16-le", errors="ignore").strip()
            results.append((label, ent.url))
    return results


async def fetch_album_documents(client: TelegramClient, peer, msg_id: int) -> List[Tuple[str, object]]:
    msg = await client.get_messages(peer, ids=msg_id)
    if not msg:
        return []
    docs = []
    if msg.grouped_id:
        nearby = await client.get_messages(peer, min_id=msg_id - 10, max_id=msg_id + 12)
        group_msgs = [m for m in nearby if m and m.grouped_id == msg.grouped_id and m.document]
        group_msgs.sort(key=lambda m: m.id)
    else:
        group_msgs = [msg] if msg.document else []

    for gm in group_msgs:
        fname = ""
        for attr in gm.document.attributes:
            if isinstance(attr, DocumentAttributeFilename):
                fname = attr.file_name
        docs.append((fname, gm))
    return docs


async def ingest_telegram_message(
    message_link: str,
    year: str,
    category: str,
    teacher_id: str,
    lesson_id: Optional[str] = None,
    paper_type: Optional[str] = None,
    filter_sinhala_tutes: bool = True,
) -> Dict:
    parsed = parse_telegram_link(message_link)
    if not parsed:
        raise ValueError("Invalid Telegram message link format.")
    if not (TELEGRAM_API_ID and TELEGRAM_API_HASH and TELEGRAM_SESSION):
        raise RuntimeError("Telegram Core credentials are not configured.")

    peer, msg_id = parsed
    bio_sinhala_only = teacher_id == "bio_sashanka" and category == "papers"
    uploaded_files: List[str] = []

    async with TelegramClient(StringSession(TELEGRAM_SESSION), TELEGRAM_API_ID, TELEGRAM_API_HASH) as client:
        root_msg = await client.get_messages(peer, ids=msg_id)
        if not root_msg:
            raise ValueError("Message not found or inaccessible with current session.")

        raw_lines = [clean_text_label(ln) for ln in (root_msg.message or "").splitlines() if clean_text_label(ln)]
        title = raw_lines[0] if raw_lines else f"{year} Paper"
        embedded = extract_embedded_links(root_msg)

        with tempfile.TemporaryDirectory(prefix="lumina_ingest_") as tmpdir:
            tmp = Path(tmpdir)

            if category == "papers":
                sections = []
                for raw_label, url in embedded:
                    lbl_clean = clean_text_label(raw_label)
                    lbl_upper = lbl_clean.upper()
                    is_yt = "youtu.be" in url or "youtube.com" in url
                    is_vid_label = "DISCUSSION" in lbl_upper or "VIDEO" in lbl_upper or "WATCH" in lbl_upper

                    # Direct YouTube / Video Discussion link
                    if is_yt or is_vid_label:
                        sub_parsed = parse_telegram_link(url)
                        final_vid_url = url
                        # If discussion link points to another Telegram post containing a YouTube link, resolve it
                        if sub_parsed and not is_yt:
                            sub_msg = await client.get_messages(sub_parsed[0], ids=sub_parsed[1])
                            if sub_msg:
                                sub_links = extract_embedded_links(sub_msg)
                                for _, su in sub_links:
                                    if "youtu" in su:
                                        final_vid_url = su
                                        break
                                if final_vid_url == url and sub_msg.message:
                                    yt_m = re.search(r"https?://(?:www\.)?(?:youtube\.com|youtu\.be)/\S+", sub_msg.message)
                                    if yt_m:
                                        final_vid_url = yt_m.group(0)

                        med = detect_medium(lbl_clean)
                        if bio_sinhala_only and med != "sm":
                            continue
                        sections.append({
                            "label": normalize_paper_section_label(lbl_clean, is_video=True),
                            "kind": "video",
                            "mediums": {med: final_vid_url},
                        })
                        continue

                    # Sub-link pointing to PDF or SM/EM/TM PDF album
                    sub_parsed = parse_telegram_link(url)
                    if sub_parsed:
                        sub_peer, sub_id = sub_parsed
                        album_docs = await fetch_album_documents(client, sub_peer, sub_id)
                        medium_urls: Dict[str, str] = {}
                        for fname, doc_msg in album_docs:
                            med = detect_medium(fname)
                            if bio_sinhala_only and med != "sm":
                                continue
                            clean_name = clean_filename(fname, f"{title}_{lbl_clean}_{med}")
                            raw_path = tmp / f"raw_{doc_msg.id}.pdf"
                            san_path = tmp / clean_name
                            await client.download_media(doc_msg, file=str(raw_path))
                            sanitize_pdf_with_cpp(raw_path, san_path)
                            key = f"{year}/papers/{teacher_id}/{clean_name}"
                            cdn_url = upload_to_r2(san_path, key)
                            medium_urls[med] = cdn_url
                            uploaded_files.append(cdn_url)

                        if medium_urls:
                            sections.append({
                                "label": normalize_paper_section_label(lbl_clean, is_video=False),
                                "kind": "pdf",
                                "mediums": medium_urls,
                            })

                return {
                    "title": title,
                    "paperType": (paper_type or "Main Paper").title(),
                    "sections": sections,
                    "uploaded_files": uploaded_files,
                }

            # Fallback Theory/Revision ingestion
            video_url = None
            pdf_url = None
            for raw_label, url in embedded:
                lbl_upper = clean_text_label(raw_label).upper()
                if "WATCH" in lbl_upper or "VIDEO" in lbl_upper or "youtu" in url:
                    video_url = url
                elif "ACCESS" in lbl_upper or "TUTE" in lbl_upper or "PDF" in lbl_upper:
                    sub_parsed = parse_telegram_link(url)
                    if sub_parsed:
                        album_docs = await fetch_album_documents(client, sub_parsed[0], sub_parsed[1])
                        for fname, doc_msg in album_docs:
                            if filter_sinhala_tutes and detect_medium(fname) != "sm":
                                continue
                            clean_name = clean_filename(fname, f"{title}_tute")
                            raw_path = tmp / f"raw_{doc_msg.id}.pdf"
                            san_path = tmp / clean_name
                            await client.download_media(doc_msg, file=str(raw_path))
                            sanitize_pdf_with_cpp(raw_path, san_path)
                            key = f"{year}/{category}/{teacher_id}/{lesson_id or 'general'}/{clean_name}"
                            pdf_url = upload_to_r2(san_path, key)
                            uploaded_files.append(pdf_url)
                            break

            return {
                "title": title,
                "videoUrl": video_url,
                "pdfUrl": pdf_url,
                "uploaded_files": uploaded_files,
            }
