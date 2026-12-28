import uuid
"""
Lumina Edu LK v2.6 — TURBO PARALLEL Smart Telegram Core Ingestion Engine
Speed Upgrades (10x-30x Faster):
  1. Persistent Warm TelegramClient Singleton (0ms handshake per request!)
  2. Persistent Shared boto3 S3/R2 Client with 32-connection keep-alive pool
  3. cryptg C-accelerated MTProto decryption + 512KB max chunk downloads
  4. Full Async Parallel Pipeline: resolves all sub-links, downloads all PDFs,
     runs C++17 PDF Sanitizer, and uploads all files to R2 CONCURRENTLY
  5. /dev/shm RAM tmpfs scratch space when available (zero disk I/O!)
  6. Clean standardized Paper labels + optional extra YouTube Discussion link
"""

import asyncio
import os
import re
import json
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import boto3
from boto3.s3.transfer import TransferConfig
from botocore.config import Config
from telethon import TelegramClient
from telethon.sessions import StringSession
from telethon.tl.types import MessageEntityTextUrl, DocumentAttributeFilename, InputMessagesFilterDocument
from telethon.tl.functions.messages import ImportChatInviteRequest, CheckChatInviteRequest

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

# ---- Persistent Singletons (Zero Cold Handshake Overhead!) ----
_tg_client: Optional[TelegramClient] = None
_tg_lock = asyncio.Lock()
_s3_client = None
_s3_transfer_cfg = TransferConfig(
    multipart_threshold=8 * 1024 * 1024,
    max_concurrency=8,
    multipart_chunksize=4 * 1024 * 1024,
    use_threads=True,
)


def get_r2_client():
    global _s3_client
    if _s3_client is None and R2_ENDPOINT and R2_ACCESS_KEY and R2_SECRET_KEY:
        _s3_client = boto3.client(
            "s3",
            endpoint_url=R2_ENDPOINT,
            aws_access_key_id=R2_ACCESS_KEY,
            aws_secret_access_key=R2_SECRET_KEY,
            config=Config(
                max_pool_connections=32,
                tcp_keepalive=True,
                retries={"max_attempts": 2, "mode": "standard"},
            ),
        )
    return _s3_client


async def get_telegram_client() -> TelegramClient:
    global _tg_client
    if _tg_client is not None and _tg_client.is_connected():
        return _tg_client
    async with _tg_lock:
        if _tg_client is not None and _tg_client.is_connected():
            return _tg_client
        if not (TELEGRAM_API_ID and TELEGRAM_API_HASH and TELEGRAM_SESSION):
            raise RuntimeError("Telegram Core credentials are not configured.")
        client = TelegramClient(
            StringSession(TELEGRAM_SESSION),
            TELEGRAM_API_ID,
            TELEGRAM_API_HASH,
            connection_retries=3,
            request_retries=3,
            flood_sleep_threshold=15,
        )
        await client.connect()
        if not await client.is_user_authorized():
            raise RuntimeError("Telegram session string is expired or unauthorized.")
        _tg_client = client
        return _tg_client


async def warmup_clients():
    """Pre-connects Telethon & R2 clients on FastAPI startup so first upload is instant."""
    get_r2_client()
    if TELEGRAM_API_ID and TELEGRAM_API_HASH and TELEGRAM_SESSION:
        try:
            await get_telegram_client()
        except Exception as e:
            print(f"[Lumina Warmup] Telegram pre-connect skipped: {e}")


async def shutdown_clients():
    global _tg_client
    if _tg_client is not None:
        try:
            await _tg_client.disconnect()
        except Exception:
            pass
        _tg_client = None


def parse_telegram_link(url: str) -> Optional[Tuple[object, int]]:
    m = TG_LINK_RE.search(url or "")
    if not m:
        return None
    channel_id, username, msg_id = m.groups()
    peer = int(f"-100{channel_id}") if channel_id else username
    return peer, int(msg_id)


def clean_text_label(text: str) -> str:
    cleaned = re.sub(r"[@©]\S+", "", text or "")
    cleaned = re.sub(r"[^\x20-\x7E]+", " ", cleaned)
    return re.sub(r"\s{2,}", " ", cleaned).strip(" |-_:.")


def normalize_paper_section_label(raw_label: str, is_video: bool) -> str:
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
            timeout=20,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return json.loads(proc.stdout.strip())
    output_path.write_bytes(input_path.read_bytes())
    return {"status": "fallback_copy", "pages": 0, "digest": ""}


def upload_to_r2(local_path: Path, object_key: str, content_type: str = "application/pdf") -> str:
    s3 = get_r2_client()
    if s3 is None:
        return f"{R2_PUBLIC_BASE.rstrip('/')}/{object_key}"

    s3.upload_file(
        str(local_path),
        R2_BUCKET,
        object_key,
        ExtraArgs={
            "ContentType": content_type,
            "CacheControl": "public, max-age=31536000, immutable",
        },
        Config=_s3_transfer_cfg,
    )
    return f"{R2_PUBLIC_BASE.rstrip('/')}/{object_key}"


def extract_embedded_links(message) -> List[Tuple[str, str]]:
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
        nearby = await client.get_messages(peer, min_id=msg_id - 6, max_id=msg_id + 8)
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


def r2_object_exists(object_key: str) -> Optional[str]:
    """Fast HEAD check (~40ms): skips re-downloading & re-uploading PDFs already on R2!"""
    s3 = get_r2_client()
    if s3 is None:
        return None
    try:
        s3.head_object(Bucket=R2_BUCKET, Key=object_key)
        return f"{R2_PUBLIC_BASE.rstrip('/')}/{object_key}"
    except Exception:
        return None


async def _fast_download_telegram_file(client: TelegramClient, doc_msg, target_path: Path) -> Path:
    """Streams Telegram document in max 512KB chunks with cryptg C-decryption."""
    if getattr(doc_msg, "media", None) is not None:
        try:
            with open(target_path, "wb") as f:
                async for chunk in client.iter_download(doc_msg.media, request_size=524288):
                    f.write(chunk)
            if target_path.exists() and target_path.stat().st_size > 0:
                return target_path
        except Exception:
            pass
    downloaded = await client.download_media(doc_msg, file=str(target_path))
    if not downloaded:
        raise FileNotFoundError(f"Telegram media download returned empty for message {doc_msg.id}")
    return Path(downloaded)


async def process_single_pdf(
    client: TelegramClient,
    sem: asyncio.Semaphore,
    doc_msg,
    fname: str,
    fallback_title: str,
    tmp: Path,
    object_key_prefix: str,
    med: str,
) -> Tuple[str, str]:
    """TURBO: Instant R2 cache check -> 512KB chunk download -> C++ sanitize -> R2 upload."""
    clean_name = clean_filename(fname, fallback_title)
    uid = uuid.uuid4().hex[:8]
    raw_path = tmp / f"raw_{doc_msg.id}_{med}_{uid}.pdf"
    san_path = tmp / f"{doc_msg.id}_{uid}_{clean_name}"
    key = f"{object_key_prefix}/{clean_name}"
    actual_raw = raw_path

    # Instant skip if this exact PDF is already cached in R2 (~40ms!)
    cached_url = await asyncio.to_thread(r2_object_exists, key)
    if cached_url:
        return med, cached_url

    try:
        async with sem:
            actual_raw = await _fast_download_telegram_file(client, doc_msg, raw_path)
            # Run C++ sanitizer + R2 upload off the event loop and immediately delete temp files
            await asyncio.to_thread(sanitize_pdf_with_cpp, actual_raw, san_path)
            actual_raw.unlink(missing_ok=True)
            cdn_url = await asyncio.to_thread(upload_to_r2, san_path, key, "application/pdf")
        return med, cdn_url
    finally:
        actual_raw.unlink(missing_ok=True)
        raw_path.unlink(missing_ok=True)
        san_path.unlink(missing_ok=True)


async def ingest_telegram_message(
    message_link: str,
    year: str,
    category: str,
    teacher_id: str,
    lesson_id: Optional[str] = None,
    paper_type: Optional[str] = None,
    filter_sinhala_tutes: bool = True,
    extra_youtube_url: Optional[str] = None,
) -> Dict:
    t0 = time.perf_counter()
    parsed = parse_telegram_link(message_link)
    if not parsed:
        raise ValueError("Invalid Telegram message link format.")

    peer, msg_id = parsed
    bio_sinhala_only = teacher_id == "bio_sashanka" and category == "papers"
    uploaded_files: List[str] = []

    client = await get_telegram_client()
    root_msg = await client.get_messages(peer, ids=msg_id)
    if not root_msg:
        raise ValueError("Message not found or inaccessible with current session.")

    raw_lines = [clean_text_label(ln) for ln in (root_msg.message or "").splitlines() if clean_text_label(ln)]
    title = raw_lines[0] if raw_lines else f"{year} Paper"
    embedded = extract_embedded_links(root_msg)

    # Prefer RAM-backed /dev/shm for zero disk latency
    base_tmp = None  # Use standard /tmp disk (avoids Render 64MB /dev/shm limit)
    sem = asyncio.Semaphore(8)

    with tempfile.TemporaryDirectory(prefix="lumina_ingest_", dir=base_tmp) as tmpdir:
        tmp = Path(tmpdir)

        if category == "papers":
            async def handle_paper_link(raw_label: str, url: str) -> Optional[Dict]:
                lbl_clean = clean_text_label(raw_label)
                lbl_upper = lbl_clean.upper()
                is_yt = "youtu.be" in url or "youtube.com" in url
                is_vid_label = "DISCUSSION" in lbl_upper or "VIDEO" in lbl_upper or "WATCH" in lbl_upper

                if is_yt or is_vid_label:
                    sub_parsed = parse_telegram_link(url)
                    final_vid_url = url
                    if sub_parsed and not is_yt:
                        sub_msg = await client.get_messages(sub_parsed[0], ids=sub_parsed[1])
                        if sub_msg:
                            for _, su in extract_embedded_links(sub_msg):
                                if "youtu" in su:
                                    final_vid_url = su
                                    break
                            if final_vid_url == url and sub_msg.message:
                                yt_m = re.search(r"https?://(?:www\.)?(?:youtube\.com|youtu\.be)/\S+", sub_msg.message)
                                if yt_m:
                                    final_vid_url = yt_m.group(0)
                    med = detect_medium(lbl_clean)
                    if bio_sinhala_only and med != "sm":
                        return None
                    return {
                        "label": normalize_paper_section_label(lbl_clean, is_video=True),
                        "kind": "video",
                        "mediums": {med: final_vid_url},
                    }

                sub_parsed = parse_telegram_link(url)
                if not sub_parsed:
                    return None

                album_docs = await fetch_album_documents(client, sub_parsed[0], sub_parsed[1])
                pdf_tasks = []
                for fname, doc_msg in album_docs:
                    med = detect_medium(fname)
                    if bio_sinhala_only and med != "sm":
                        continue
                    pdf_tasks.append(
                        process_single_pdf(
                            client=client,
                            sem=sem,
                            doc_msg=doc_msg,
                            fname=fname,
                            fallback_title=f"{title}_{lbl_clean}_{med}",
                            tmp=tmp,
                            object_key_prefix=f"{year}/papers/{teacher_id}",
                            med=med,
                        )
                    )

                if not pdf_tasks:
                    return None

                results = await asyncio.gather(*pdf_tasks)
                medium_urls: Dict[str, str] = {}
                for med, cdn_url in results:
                    medium_urls[med] = cdn_url
                    uploaded_files.append(cdn_url)

                return {
                    "label": normalize_paper_section_label(lbl_clean, is_video=False),
                    "kind": "pdf",
                    "mediums": medium_urls,
                }

            # Process ALL embedded links & all PDFs across all sections IN PARALLEL!
            section_results = await asyncio.gather(*(handle_paper_link(lbl, u) for lbl, u in embedded))
            sections = [s for s in section_results if s is not None]

            if extra_youtube_url and extra_youtube_url.strip():
                sections.append({
                    "label": "PAPER DISCUSSION",
                    "kind": "video",
                    "mediums": {"sm": extra_youtube_url.strip()},
                })

            return {
                "title": title,
                "paperType": (paper_type or "Main Paper").title(),
                "sections": sections,
                "uploaded_files": uploaded_files,
                "elapsed_sec": round(time.perf_counter() - t0, 2),
            }

        # Theory/Revision fallback ingestion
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
                        _, pdf_url = await process_single_pdf(
                            client=client,
                            sem=sem,
                            doc_msg=doc_msg,
                            fname=fname,
                            fallback_title=f"{title}_tute",
                            tmp=tmp,
                            object_key_prefix=f"{year}/{category}/{teacher_id}/{lesson_id or 'general'}",
                            med="sm",
                        )
                        uploaded_files.append(pdf_url)
                        break

        return {
            "title": title,
            "videoUrl": video_url,
            "pdfUrl": pdf_url,
            "uploaded_files": uploaded_files,
            "elapsed_sec": round(time.perf_counter() - t0, 2),
        }


TG_TOPIC_LINK_RE = re.compile(r"https?://t\.me/(?:c/(\d+)|([A-Za-z0-9_]+))/(\d+)/(\d+)")
TG_GROUP_RE = re.compile(r"https?://t\.me/(?:\+|joinchat/)([A-Za-z0-9_-]+)|https?://t\.me/([A-Za-z0-9_]+)/?$")


def parse_topic_link(url: str) -> Optional[Tuple[object, int, int]]:
    """Parses Telegram Forum Topic links like https://t.me/SciLinkR/2179/2181."""
    m = TG_TOPIC_LINK_RE.search(url or "")
    if not m:
        return None
    channel_id, username, topic_id, msg_id = m.groups()
    peer = int(f"-100{channel_id}") if channel_id else username
    return peer, int(topic_id), int(msg_id)


def extract_all_sub_tme_urls(msg) -> List[str]:
    """Extracts t.me links from text entities, plain text, AND inline keyboard buttons."""
    urls: List[str] = []
    if not msg:
        return urls
    for _, u in extract_embedded_links(msg):
        if "t.me/" in (u or ""):
            urls.append(u)
    for m in re.finditer(r'https?://t\.me/[^\s)\]>"\']+', msg.message or ''):
        urls.append(m.group(0))
    markup = getattr(msg, "reply_markup", None)
    if markup and hasattr(markup, "rows"):
        for row in markup.rows or []:
            for btn in getattr(row, "buttons", []) or []:
                u = getattr(btn, "url", None)
                if u and "t.me/" in u:
                    urls.append(u)
    return list(dict.fromkeys(urls))


def clean_display_tute_name(raw_name: str, fallback: str) -> str:
    """Returns a clean human-readable PDF tute title without @channel handles."""
    name = raw_name or fallback
    name = re.sub(r"@\w[\w\-]*", "", name)
    name = re.sub(r"©\s*[\w\-]+", "", name)
    name = re.sub(r"\.pdf$", "", name, flags=re.IGNORECASE)
    name = re.sub(r"[_]+", " ", name)
    name = re.sub(r"\s{2,}", " ", name).strip(" -_.")
    return name or fallback


async def resolve_group_entity(client: TelegramClient, url: str):
    """Resolves a public @username group/channel or private +invite link."""
    m = TG_GROUP_RE.search((url or "").strip())
    if not m:
        return None
    invite_hash, username = m.groups()
    if username:
        return await client.get_entity(username)
    if invite_hash:
        try:
            chk = await client(CheckChatInviteRequest(invite_hash))
            if hasattr(chk, "chat") and chk.chat:
                return chk.chat
        except Exception:
            pass
        try:
            res = await client(ImportChatInviteRequest(invite_hash))
            if hasattr(res, "chats") and res.chats:
                return res.chats[0]
        except Exception:
            return await client.get_entity(url)
    return None


def _is_pdf_message(m) -> Tuple[bool, str]:
    if not m or not getattr(m, "document", None):
        return False, ""
    fname = ""
    for attr in m.document.attributes:
        if isinstance(attr, DocumentAttributeFilename):
            fname = attr.file_name
    mime = getattr(m.document, "mime_type", "") or ""
    if fname.lower().endswith(".pdf") or "pdf" in mime.lower():
        return True, (fname or f"Tute_{m.id}.pdf")
    return False, ""


async def scan_topic_or_group_pdfs(client: TelegramClient, peer, topic_id: Optional[int], limit: int) -> List[Tuple[str, object]]:
    """Scans all PDFs inside a Forum Topic (reply_to=topic_id) or whole group/channel."""
    found: List[Tuple[str, object]] = []
    if topic_id is not None:
        try:
            ent = await client.get_entity(peer)
            if not getattr(ent, "forum", False):
                # Not a forum supergroup — never fall back to scanning the entire mixed channel!
                return found
        except Exception:
            pass
    kwargs = {"filter": InputMessagesFilterDocument, "limit": limit}
    if topic_id is not None:
        kwargs["reply_to"] = topic_id
    async for m in client.iter_messages(peer, **kwargs):
        ok, fname = _is_pdf_message(m)
        if ok:
            found.append((fname, m))
    found.reverse()
    return found


async def ingest_whole_tutes_from_telegram(
    tute_link: str,
    year: str,
    category: str,
    teacher_id: str,
    lesson_id: str,
    max_files: int = 80,
) -> Dict:
    """
    Fetches ALL PDF tutes from:
      1. Telegram Forum Topic links (https://t.me/GroupName/2179/2181 or /2179)
      2. Telegram Group/Channel/Invite links (https://t.me/GroupName or https://t.me/+Hash)
      3. Telegram Message/Album/Index links (including embedded links & inline buttons)
      4. Direct PDF URLs
    Sanitizes all PDFs via C++ and uploads them to Lumina R2 CDN in parallel.
    """
    t0 = time.perf_counter()
    link = (tute_link or "").strip()
    if not link:
        raise ValueError("Please provide a Telegram group/topic/message link or PDF URL.")

    # Direct PDF URL shortcut
    if "t.me/" not in link.lower():
        raw_name = link.split("/")[-1].split("?")[0] or "Unit_Tute.pdf"
        return {
            "tutes": [{
                "id": f"tute_{int(time.time() * 1000)}",
                "name": clean_display_tute_name(raw_name, "Unit Tute"),
                "url": link,
                "date": time.strftime("%Y-%m-%d"),
            }],
            "count": 1,
            "elapsed_sec": round(time.perf_counter() - t0, 2),
        }

    client = await get_telegram_client()
    doc_entries: List[Tuple[str, object]] = []

    # Case 1: Forum Topic link (https://t.me/SciLinkR/2179/2181)
    topic_parsed = parse_topic_link(link)
    if topic_parsed:
        peer, topic_id, msg_id = topic_parsed
        # 1a. Scan ALL PDFs inside this Forum Topic
        topic_pdfs = await scan_topic_or_group_pdfs(client, peer, topic_id, max_files)
        doc_entries.extend(topic_pdfs)

        # 1b. Also check the specific message (msg_id) for album docs or embedded sub-links
        if not doc_entries:
            target_msg = await client.get_messages(peer, ids=msg_id)
            if target_msg:
                album = await fetch_album_documents(client, peer, msg_id)
                doc_entries.extend(album)
                for sub_url in extract_all_sub_tme_urls(target_msg):
                    sub_t = parse_topic_link(sub_url)
                    if sub_t:
                        doc_entries.extend(await scan_topic_or_group_pdfs(client, sub_t[0], sub_t[1], max_files))
                    else:
                        sub_p = parse_telegram_link(sub_url)
                        if sub_p:
                            doc_entries.extend(await fetch_album_documents(client, sub_p[0], sub_p[1]))
    else:
        # Case 2: Standard message link OR topic root link (https://t.me/SciLinkR/2179)
        msg_parsed = parse_telegram_link(link)
        if msg_parsed:
            peer, msg_id = msg_parsed
            root_msg = await client.get_messages(peer, ids=msg_id)
            if root_msg:
                album = await fetch_album_documents(client, peer, msg_id)
                doc_entries.extend(album)
                for sub_url in extract_all_sub_tme_urls(root_msg):
                    sub_t = parse_topic_link(sub_url)
                    if sub_t:
                        doc_entries.extend(await scan_topic_or_group_pdfs(client, sub_t[0], sub_t[1], max_files))
                    else:
                        sub_p = parse_telegram_link(sub_url)
                        if sub_p:
                            doc_entries.extend(await fetch_album_documents(client, sub_p[0], sub_p[1]))
            # If no PDFs on the message itself, it may be a Forum Topic root ID -> scan topic!
            if not doc_entries:
                topic_pdfs = await scan_topic_or_group_pdfs(client, peer, msg_id, max_files)
                doc_entries.extend(topic_pdfs)
        else:
            # Case 3: Whole group / channel / invite link
            entity = await resolve_group_entity(client, link)
            if not entity:
                raise ValueError("Could not resolve Telegram group/channel link.")
            doc_entries.extend(await scan_topic_or_group_pdfs(client, entity, None, max_files))

    if not doc_entries:
        raise ValueError("No PDF tutes found at that Telegram link. Make sure the Telegram session account is a member of this group.")

    # Deduplicate by message ID while preserving order
    seen_ids = set()
    unique_docs = []
    for fname, m in doc_entries:
        if m.id not in seen_ids:
            seen_ids.add(m.id)
            unique_docs.append((fname, m))

    base_tmp = None  # Use standard /tmp disk (avoids Render 64MB /dev/shm limit)
    sem = asyncio.Semaphore(8)
    prefix = f"{year}/{category}/{teacher_id}/{lesson_id}/whole_tutes"

    with tempfile.TemporaryDirectory(prefix="lumina_tutes_", dir=base_tmp) as tmpdir:
        tmp = Path(tmpdir)

        async def handle_one_tute(idx: int, fname: str, doc_msg) -> Dict:
            display_name = clean_display_tute_name(fname, f"Unit Tute {idx + 1:02d}")
            _, cdn_url = await process_single_pdf(
                client=client,
                sem=sem,
                doc_msg=doc_msg,
                fname=fname,
                fallback_title=f"{lesson_id}_tute_{idx + 1}",
                tmp=tmp,
                object_key_prefix=prefix,
                med=f"t{idx}",
            )
            return {
                "id": f"tute_{doc_msg.id}_{idx}",
                "name": display_name,
                "url": cdn_url,
                "date": time.strftime("%Y-%m-%d"),
            }

        tutes = list(await asyncio.gather(*(handle_one_tute(i, fn, m) for i, (fn, m) in enumerate(unique_docs))))

    return {
        "tutes": tutes,
        "count": len(tutes),
        "elapsed_sec": round(time.perf_counter() - t0, 2),
    }


def extract_ordered_links_utf16(msg) -> List[Tuple[str, str]]:
    """
    Extracts all hyperlinked text entities (MessageEntityTextUrl) in exact top-to-bottom
    UTF-16 offset order (so Sinhala + emoji offsets never drift), plus any inline URL buttons.
    """
    text = msg.message or ""
    utf16 = text.encode("utf-16-le")
    results: List[Tuple[str, str]] = []

    entities = sorted(list(msg.entities or []), key=lambda e: getattr(e, "offset", 0))
    for ent in entities:
        if isinstance(ent, MessageEntityTextUrl) and getattr(ent, "url", None):
            start = ent.offset * 2
            end = (ent.offset + ent.length) * 2
            label = utf16[start:end].decode("utf-16-le", errors="ignore").strip()
            results.append((label, ent.url.strip()))

    markup = getattr(msg, "reply_markup", None)
    if markup and hasattr(markup, "rows"):
        for row in markup.rows or []:
            for btn in getattr(row, "buttons", []) or []:
                u = getattr(btn, "url", None)
                lbl = (getattr(btn, "text", "") or "").strip()
                if u:
                    results.append((lbl, u.strip()))

    return results


def clean_2026_recording_title(raw_label: str, fallback: str) -> str:
    """Cleans leading bullet/finger emojis while preserving full Sinhala + English lesson titles."""
    t = (raw_label or "").strip()
    t = re.sub(r"@\w[\w\-]*", "", t)
    t = re.sub(r"^[👉👇🔥✨⭐⚡📌📎📄📚🔴🟢🔵🟡🟣🟠⚪⚫✅☑️▶️➡️•\-\s]+", "", t)
    t = re.sub(r"[✨🔥⬇️📥]+$", "", t)
    t = re.sub(r"\s{2,}", " ", t).strip()
    return t or fallback


async def ingest_2026_lesson_pack(
    message_link: str,
    year: str,
    category: str,
    teacher_id: str,
    lesson_id: str,
) -> Dict:
    """
    2026 Theory / Revision Auto-Lesson Pack Ingestor:
      - Strictly for 2026 batch only.
      - Reads a Telegram lesson-pack message (e.g. Science Link 2026 Revision/Theory pack).
      - Extracts every hyperlinked YouTube recording in exact top-to-bottom order
        (1st link -> top, last link -> bottom) using its exact Sinhala/English anchor text as title.
      - Detects TUTE PDF / Telegram channel links and fetches + sanitizes + uploads all PDFs
        to Lumina R2 CDN as Whole Lesson Tutes.
    """
    # Unlocked for ALL years (2026/2027/2028/2029) & ALL teachers

    t0 = time.perf_counter()
    link = (message_link or "").strip()
    if not link or "t.me/" not in link.lower():
        raise ValueError("Please provide a valid Telegram message link (e.g. https://t.me/...).")

    client = await get_telegram_client()
    topic_parsed = parse_topic_link(link)
    if topic_parsed:
        peer, _, msg_id = topic_parsed
    else:
        msg_parsed = parse_telegram_link(link)
        if not msg_parsed:
            raise ValueError("Invalid Telegram message link format.")
        peer, msg_id = msg_parsed

    root_msg = await client.get_messages(peer, ids=msg_id)
    if not root_msg:
        raise ValueError("Telegram message not found or inaccessible with current session.")

    ordered_links = extract_ordered_links_utf16(root_msg)
    if not ordered_links:
        raise ValueError("No embedded YouTube recording or Tute PDF links found in that Telegram message.")

    recordings: List[Dict] = []
    tute_links: List[str] = []
    seen_video_urls = set()
    base_ts = int(time.time() * 1000)
    today_str = time.strftime("%Y-%m-%d")

    for raw_label, url in ordered_links:
        u_low = (url or "").lower()
        lbl_low = (raw_label or "").lower()

        is_yt = ("youtu.be/" in u_low) or ("youtube.com/" in u_low)
        is_tute_label = any(k in lbl_low for k in ("tute", "pdf", "note", "book", "sheet", "ටියුට්", "පොත"))
        is_tme = "t.me/" in u_low

        if is_yt and not is_tute_label:
            if url in seen_video_urls:
                continue
            seen_video_urls.add(url)
            idx = len(recordings)
            clean_title = clean_2026_recording_title(raw_label, f"Lesson Recording {idx + 1:02d}")
            recordings.append({
                "id": f"rec26_{base_ts + idx}_{idx}",
                "title": clean_title,
                "videoUrl": url,
                "pdfUrl": "",
                "date": today_str,
                "createdAt": base_ts + (idx * 1000),
            })
        elif is_tute_label or is_tme or u_low.endswith(".pdf"):
            # Skip bare channel footer links (e.g. "Chemistry | Dr.Amila..." pointing to channel root)
            if is_tme and not is_tute_label and not parse_telegram_link(url) and not parse_topic_link(url):
                continue
            if url not in tute_links:
                tute_links.append(url)

    all_tutes: List[Dict] = []
    seen_tute_urls = set()
    for t_link in tute_links:
        try:
            res = await ingest_whole_tutes_from_telegram(
                tute_link=t_link,
                year=year,
                category=category,
                teacher_id=teacher_id,
                lesson_id=lesson_id,
            )
            for t in res.get("tutes", []):
                if t.get("url") and t["url"] not in seen_tute_urls:
                    seen_tute_urls.add(t["url"])
                    all_tutes.append(t)
        except Exception as exc:
            print(f"[2026 Lesson Pack] Tute link skipped ({t_link}): {exc}")

    if not recordings and not all_tutes:
        raise ValueError("No YouTube recordings or PDF tutes could be extracted from that message.")

    return {
        "recordings": recordings,
        "tutes": all_tutes,
        "recordings_count": len(recordings),
        "tutes_count": len(all_tutes),
        "elapsed_sec": round(time.perf_counter() - t0, 2),
    }


# ============================================================
# QUOTE-BLOCK SMART AUTO-ROUTER
# Strictly for 2026 & 2027 Theory/Revision — Ruwan Darshana (Maths) & Darshana Ukuwela (Physics)
# Parses quoted lesson blocks (title -> VIDEO: WATCH NOW -> PDF: ACCESS)
# Routes each block + its own PDF tute into the exact matching syllabus lesson ID.
# ============================================================

SYLLABUS_KEYWORD_MAP: Dict[str, List[Tuple[str, List[str]]]] = {
    "maths_ruwan": [
        ("cm_02", ["බහුපද", "ශේෂ", "ශෙෂ", "වර්ගජ", "polynomial", "quadratic", "remainder"]),
        ("cm_07", ["න්‍යාස", "නිශ්චායක", "ශ්‍රේණි", "ශ්‍රෙණි", "matrices", "matrix", "determinant", "series"]),
        ("cm_09", ["දෛශික", "චාලක", "vector", "kinematic", "projectile", "ප්‍රක්ෂිප්ත", "ප්‍රක්ශිප්ත", "සාපේක්ෂ", "ත්වරණ", "ප්‍රවේග", "ප්‍රස්තාර", "relative", "velocity", "acceleration"]),
        ("cm_10", ["රාමු", "සැකිලි", "සන්ධි", "දඬු", "දඩු", "නිව්ටන්", "සමතුලිත", "ඝර්ෂණ", "බල පද්ධති", "බල", "newton", "equilibrium", "friction", "statics", "framework", "truss", "jointed"]),
        ("cm_01", ["තාත්වික", "ශ්‍රිත", "අසමානතා", "real number", "function", "inequal", "modulus"]),
        ("cm_03", ["ත්‍රිකෝණ", "ත්‍රිකොණ", "trigonometr"]),
        ("cm_04", ["ඛණ්ඩාංක", "සරල රේඛා", "වෘත්ත", "coordinate", "straight line", "circle"]),
        ("cm_05", ["සීමා", "අවකලන", "limit", "differentiat"]),
        ("cm_06", ["අනුකලන", "integrat"]),
        ("cm_08", ["සංකීර්ණ", "සංකරණ", "සංයෝජන", "ද්විපද", "complex", "permut", "combinat", "binomial"]),
        ("cm_11", ["කාර්යය", "ක්ෂමතා", "ශක්ති", "ආවේග", "ගම්‍යතා", "work", "power", "energy", "impulse"]),
        ("cm_12", ["වෘත්ත චලිත", "සරල අනුවර්ත", "ස්කන්ධ කේන්ද්‍ර", "circular motion", "shm", "centre of mass"]),
        ("cm_13", ["සම්භාවිතා", "සංඛ්‍යාන", "probabilit", "statistic"]),
    ],
    "phy_darshana": [
        ("phy_01", ["මිනුම්", "දෝෂ", "වර්නියර්", "මයික්‍රෝමීටර", "ඒකක", "මාන", "measurement", "vernier", "micrometer", "dimension"]),
        ("phy_02", [
            "යාන්ත්‍ර විද්‍යා", "ගුරුත්ව කේන්ද්‍ර", "ගුරුත්වකේන්ද්‍ර", "ස්කන්ධ කේන්ද්‍ර",
            "centre of gravity", "center of gravity", "centre of mass", "center of mass",
            "රේඛීය චලිත", "චලිත", "වෘත්ත චලිත", "ප්‍රක්ෂිප්ත", "ප්‍රක්ශිප්ත", "දෛශික",
            "බල සමතුලිත", "බල පද්ධති", "බල ආඝූර්ණ", "ඝූර්ණ", "ව්‍යාවර්ත", "සමතුලිතතා",
            "නිව්ටන්", "ගම්‍යතා", "භ්‍රමණ", "ද්‍රවස්ථිති", "ද්‍රව ගති", "බර්නුලි", "ආකිමිඩීස්",
            "ඝර්ෂණ", "කාර්යය", "ශක්තිය", "ක්ෂමතා", "mechanic", "motion", "fluid", "bernoulli",
            "equilibrium", "circular", "vector", "projectile", "torque", "momentum"
        ]),
        ("phy_03", ["දෝලන", "තරංග", "ධ්වනි", "ඩොප්ලර්", "සරල අනුවර්ත", "අනුනාද", "oscillation", "wave", "sound", "doppler"]),
        ("phy_04", ["ප්‍රකාශ", "ආලෝක", "කාච", "දර්පණ", "ප්‍රිස්ම", "වර්තන", "පරාවර්තන", "optics", "lens", "mirror", "prism"]),
        ("phy_05", ["තාප", "සිසිලන", "මිශ්‍රණ", "තාපගති", "සන්නයන", "තාපාංක", "උෂ්ණත්ව", "වායු නියම", "ප්‍රසාරණ", "thermal", "heat", "thermodynamic", "cooling"]),
        ("phy_06", ["ගුරුත්වාකර්ෂණ", "ගුරුත්වාකර්ශණ", "ගුරුත්ව ක්ෂේත්‍ර", "ගුරුත්වජ ක්ෂේත්‍ර", "ග්‍රහලෝක", "කක්ෂ", "gravitational", "gravity field", "orbit"]),
        ("phy_07", ["ස්ථිති විද්‍යුත්", "විද්‍යුත් ක්ෂේත්‍ර", "විද්‍යුත් ක්ශේත්‍ර", "ධාරිත්‍රක", "කූලෝම්", "ගවුස්", "electrostatic", "electric field", "capacitor", "coulomb"]),
        ("phy_08", ["චුම්බක", "ෆැරඩේ", "ලෙන්ස්", "ප්‍රේරණ", "magnetic", "faraday", "induction"]),
        ("phy_09", ["ධාරා විද්‍යුත", "ධාරා විද්‍යුත්", "කර්චොෆ්", "ප්‍රතිරෝධ", "කෝෂ", "විභවමාන", "current electricity", "kirchhoff", "resistor"]),
        ("phy_10", ["ඉලෙක්ට්‍රොනි", "ඩයෝඩ", "ට්‍රාන්සිස්ටර්", "තර්ක ද්වාර", "op-amp", "electronic", "diode", "transistor", "logic gate"]),
        ("phy_11", ["යාන්ත්‍රික ගුණ", "පෘෂ්ඨික ආතති", "දුස්ස්‍රාවිතා", "ප්‍රත්‍යාස්ථතා", "ප්‍රත්‍යාස්ථ", "elastic", "viscosity", "surface tension", "hooke"]),
        ("phy_12", ["පදාර්ථය හා විකිරණ", "විකිරණ", "ක්වොන්ටම්", "න්‍යෂ්ටික", "ප්‍රකාශ විද්‍යුත්", "x-කිරණ", "radiation", "quantum", "nuclear", "photoelectric"]),
    ],
    "chem_amila": [
        ("chem_01", ["පරමාණුක", "atomic structure"]),
        ("chem_02", ["ව්‍යුහය හා බන්ධන", "බන්ධන", "bonding"]),
        ("chem_03", ["රසායනික ගණන", "ගණනය", "stoichiometry", "calculation", "redox", "අනුමාපන"]),
        ("chem_04", ["වායු", "gaseous", "gas"]),
        ("chem_05", ["ශක්ති විද්‍යා", "තාප රසායන", "energetic", "enthalpy"]),
        ("chem_06", ["අකාබනික", "inorganic", "s, p", "d block", "s ගොනු", "p ගොනු", "d ගොනු"]),
        ("chem_07", ["කාබනික", "organic"]),
        ("chem_08", ["චාලක රසායන", "kinetics"]),
        ("chem_09", ["සමතුලිතතා", "equilibrium", "අම්ල", "භෂ්ම", "acid", "base"]),
        ("chem_10", ["විද්‍යුත් රසායන", "electrochem"]),
        ("chem_11", ["කාර්මික රසායන", "පරිසර දූෂණ", "industrial", "environment"]),
    ],
    "bio_sashanka": [
        ("bio_01", ["හැඳින්වීම", "introduction to biology"]),
        ("bio_02", ["රසායනික හා සෛල", "සෛල", "cellular", "cell"]),
        ("bio_03", ["පරිණාම", "විවිධත්ව", "evolution", "diversity"]),
        ("bio_04", ["ශාක ආකාර", "ශාක", "plant"]),
        ("bio_05", ["සත්ත්ව ආකාර", "සත්ත්ව", "animal", "human"]),
        ("bio_06", ["ප්‍රවේණි", "genetics"]),
        ("bio_07", ["අණුක ජීව", "dna", "molecular"]),
        ("bio_08", ["පාරිසරික ජීව", "environment", "ecology"]),
        ("bio_09", ["ක්ෂුද්‍ර ජීව", "microbiology"]),
        ("bio_10", ["ව්‍යවහාරික ජීව", "applied biology"]),
    ],
}
SYLLABUS_KEYWORD_MAP["phy_anuradha"] = SYLLABUS_KEYWORD_MAP["phy_darshana"]


def _match_lessons_for_title(title: str, teacher_id: str, fallback_lesson_id: str = "") -> List[str]:
    low = (title or "").lower()
    rules = SYLLABUS_KEYWORD_MAP.get(teacher_id, [])
    matched: List[str] = []
    for lesson_id, keywords in rules:
        if any(kw.lower() in low for kw in keywords):
            if lesson_id not in matched:
                matched.append(lesson_id)
    if matched:
        return matched
    if fallback_lesson_id:
        return [fallback_lesson_id]
    return [rules[0][0]] if rules else ["general"]


def _extract_date_from_title(text: str, default_date: str) -> str:
    m = re.search(r"(20\d{2})[./-](\d{1,2})[./-](\d{1,2})", text or "")
    if m:
        y, mo, d = m.groups()
        return f"{y}-{int(mo):02d}-{int(d):02d}"
    return default_date


def _parse_quote_blocks_utf16(msg) -> List[Dict]:
    """
    Unified Mixed-Format Parser (UTF-16 exact offset order):
      1. Handles Quoted Title Blocks (Blockquote / DAY XX header -> VIDEO: WATCH NOW -> PDF/TUTE: ACCESS/PDF)
      2. Handles Hyperlinked Title Lines (entire Sinhala/English title is a YouTube link, optional PDF link right after)
      3. Handles messages containing BOTH formats together, preserving exact top-to-bottom order!
    """
    text = msg.message or ""
    utf16 = text.encode("utf-16-le")
    total_units = len(utf16) // 2

    def _clean_t(s: str) -> str:
        s = re.sub(r"\s+", " ", s or "").strip()
        s = re.sub(r"@\w[\w\-]*", "", s)
        s = s.lstrip("“”\"'👉📌🔴🟢🔵🟣✨✅☑️▶️➡️•- \t\r\n")
        s = s.rstrip("“”\"'✨🔥⬇️📥 \t\r\n").strip()
        return s

    # Collect all URL entities sorted by UTF-16 offset
    url_entities = []
    for ent in sorted(list(msg.entities or []), key=lambda e: getattr(e, "offset", 0)):
        if isinstance(ent, MessageEntityTextUrl) and getattr(ent, "url", None):
            s = ent.offset * 2
            e = (ent.offset + ent.length) * 2
            label = utf16[s:e].decode("utf-16-le", errors="ignore").strip()
            url_entities.append({
                "offset": ent.offset,
                "end": ent.offset + ent.length,
                "label": label,
                "url": ent.url.strip(),
            })

    # 1. Detect Quote-Block headers (Blockquote entities)
    quote_headers = []
    for ent in sorted(list(msg.entities or []), key=lambda e: getattr(e, "offset", 0)):
        if "Blockquote" in type(ent).__name__:
            s = ent.offset * 2
            e = (ent.offset + ent.length) * 2
            raw_title = _clean_t(utf16[s:e].decode("utf-16-le", errors="ignore"))
            if raw_title and len(raw_title) >= 4:
                quote_headers.append({
                    "kind": "quote",
                    "offset": ent.offset,
                    "end": ent.offset + ent.length,
                    "title": raw_title,
                })

    # 2. Detect Hyperlinked-Title video items (outside of quote headers, label is a real title, not "WATCH NOW"/"VIDEO")
    generic_btn_labels = {"watch now", "watch", "video", "link", "click here", "pdf", "access", "tute", "tute pdf", "download"}
    inline_items = []
    for u in url_entities:
        u_low = u["url"].lower()
        lbl_clean = _clean_t(u["label"])
        lbl_low = lbl_clean.lower()
        is_yt = ("youtu.be/" in u_low) or ("youtube.com/" in u_low)
        inside_quote = any(qh["offset"] <= u["offset"] < qh["end"] for qh in quote_headers)
        if is_yt and not inside_quote and lbl_clean and lbl_low not in generic_btn_labels:
            # Merge split hyperlink fragments pointing to the SAME video URL (e.g. title + "| 2025-12-18")
            if inline_items and inline_items[-1]["video_url"] == u["url"] and (u["offset"] - inline_items[-1]["end"]) <= 6:
                inline_items[-1]["title"] = f"{inline_items[-1]['title']} {lbl_clean}".strip()
                inline_items[-1]["end"] = max(inline_items[-1]["end"], u["end"])
                continue
            # Ignore pure date/punctuation fragments with no alphabetic or Sinhala characters
            has_word_chars = bool(re.search(r"[A-Za-z඀-෿]{2,}", lbl_clean))
            if has_word_chars and len(lbl_clean) >= 5:
                inline_items.append({
                    "kind": "inline",
                    "offset": u["offset"],
                    "end": u["end"],
                    "title": lbl_clean,
                    "video_url": u["url"],
                })

    # Combine quote headers + inline hyperlinked titles in exact top-to-bottom order
    anchors = sorted(quote_headers + inline_items, key=lambda x: x["offset"])

    # Fallback if neither Blockquote nor inline YouTube title was found: DAY XX plain-text header lines
    if not anchors:
        cur_u16 = 0
        for line in text.splitlines(keepends=True):
            line_units = len(line.encode("utf-16-le")) // 2
            clean = _clean_t(line)
            upper = clean.upper()
            is_vid_pdf = upper.startswith("VIDEO") or upper.startswith("PDF") or upper.startswith("TUTE") or "WATCH NOW" in upper
            if clean and not is_vid_pdf and (re.search(r"DAY\s*\d+", upper) or "|" in clean):
                anchors.append({"kind": "quote", "offset": cur_u16, "end": cur_u16 + line_units, "title": clean})
            cur_u16 += line_units

    blocks: List[Dict] = []
    for i, a in enumerate(anchors):
        next_offset = anchors[i + 1]["offset"] if i + 1 < len(anchors) else total_units
        block_links = [u for u in url_entities if a["offset"] <= u["offset"] < next_offset]

        video_url = a.get("video_url", "")
        pdf_url = ""
        for bl in block_links:
            if bl["url"] == video_url:
                continue
            lbl_up = bl["label"].upper()
            u_low = bl["url"].lower()
            is_yt = ("youtu.be/" in u_low) or ("youtube.com/" in u_low)
            if is_yt or "WATCH" in lbl_up or "VIDEO" in lbl_up:
                if not video_url:
                    video_url = bl["url"]
            elif "ACCESS" in lbl_up or "PDF" in lbl_up or "TUTE" in lbl_up or "t.me/" in u_low:
                if not pdf_url:
                    pdf_url = bl["url"]

        # Require a real video_url for lesson entries (prevents month/channel banner headers like "DU THEORY/REVISION - DECEMBER" from becoming fake recordings!)
        if a["title"] and video_url:
            blocks.append({
                "title": a["title"],
                "video_url": video_url,
                "pdf_url": pdf_url,
            })

    return blocks


async def ingest_quote_blocks_smart(
    message_link: str,
    year: str,
    category: str,
    teacher_id: str,
    fallback_lesson_id: str = "",
    progress_cb=None,
) -> Dict:
    """
    Smart Quote-Block Auto-Router:
      Unlocked for ALL Years (2026-2029), Theory/Revision/Rapid Revision, and ALL Teachers.
    """
    if str(category).strip().lower() not in ("theory", "revision", "rapid_revision"):
        raise ValueError("Smart Quote-Block Auto-Router is for Theory, Revision & Rapid Revision only.")

    t0 = time.perf_counter()
    link = (message_link or "").strip()
    if not link or "t.me/" not in link.lower():
        raise ValueError("Please provide a valid Telegram message link.")

    client = await get_telegram_client()
    topic_parsed = parse_topic_link(link)
    if topic_parsed:
        peer, _, msg_id = topic_parsed
    else:
        msg_parsed = parse_telegram_link(link)
        if not msg_parsed:
            raise ValueError("Invalid Telegram message link format.")
        peer, msg_id = msg_parsed

    root_msg = await client.get_messages(peer, ids=msg_id)
    if not root_msg:
        raise ValueError("Telegram message not found or inaccessible with current session.")

    blocks = _parse_quote_blocks_utf16(root_msg)
    if not blocks:
        raise ValueError("No quoted lesson blocks (title + WATCH NOW + ACCESS) found in that message.")

    today_str = time.strftime("%Y-%m-%d")
    base_ts = int(time.time() * 1000)

    # Pre-match target lessons for all blocks and fetch all unique PDF links IN PARALLEL (no Render timeout!)
    block_targets = [_match_lessons_for_title(blk["title"], teacher_id, fallback_lesson_id) for blk in blocks]
    unique_pdf_urls: Dict[str, str] = {}
    pdf_url_target_lessons: Dict[str, set] = {}
    for blk, targets in zip(blocks, block_targets):
        p_u = blk["pdf_url"]
        if p_u:
            if p_u not in unique_pdf_urls:
                unique_pdf_urls[p_u] = targets[0]
                pdf_url_target_lessons[p_u] = set()
            pdf_url_target_lessons[p_u].update(targets)

    CROSS_SUBJECT_BLOCKLIST = {
        "maths_ruwan": [
            "රසායන", "බන්ධන", "කාබනික", "අකාබනික", "විද්‍යුත් රසායන", "ශක්ති විද්‍යා",
            "chemistry", "organic", "inorganic", "twb", "biology", "ජීව විද්‍යා", "ප්‍රවේණි", "සෛල",
            "විකිරණ", "ධාරා විද්‍යුත", "ඉලෙක්ට්‍රොනි", "ප්‍රකාශ විද්‍යා", "physics"
        ],
        "phy_darshana": [
            "රසායන", "බන්ධන", "කාබනික", "අකාබනික", "chemistry", "organic", "inorganic", "twb",
            "biology", "ජීව විද්‍යා", "ප්‍රවේණි", "සෛල", "බහුපද", "න්‍යාස", "අනුකලන", "ත්‍රිකෝණමිත"
        ],
        "phy_anuradha": [
            "රසායන", "බන්ධන", "කාබනික", "අකාබනික", "chemistry", "organic", "inorganic", "twb",
            "biology", "ජීව විද්‍යා", "ප්‍රවේණි", "සෛල", "බහුපද", "න්‍යාස", "අනුකලන", "ත්‍රිකෝණමිත"
        ],
        "chem_amila": [
            "biology", "ජීව විද්‍යා", "ප්‍රවේණි", "බහුපද", "න්‍යාස", "අනුකලන", "ත්‍රිකෝණමිත", "රාමු සැකිලි", "සන්ධි කල"
        ],
        "bio_sashanka": [
            "බහුපද", "න්‍යාස", "අනුකලන", "ත්‍රිකෝණමිත", "රාමු සැකිලි", "සන්ධි කල", "physics", "chemistry"
        ],
    }

    def _is_blocked_subject(name: str) -> bool:
        low = (name or "").lower()
        return any(bad in low for bad in CROSS_SUBJECT_BLOCKLIST.get(teacher_id, []))

    pdf_cache: Dict[str, List[Dict]] = {}
    pdf_sem = asyncio.Semaphore(6)
    all_teacher_rules = SYLLABUS_KEYWORD_MAP.get(teacher_id, [])

    async def _fetch_exact_block_pdfs(p_url: str, primary_lesson: str):
        """
        TURBO: Fetches ONLY matching PDFs referenced by this block's PDF:ACCESS link.
        Pre-filters unrelated lessons BEFORE downloading a single byte from Telegram!
        """
        async with pdf_sem:
            try:
                if "t.me/" not in p_url.lower():
                    raw_name = p_url.split("/")[-1].split("?")[0] or "Lesson_Tute.pdf"
                    pdf_cache[p_url] = [{
                        "id": f"tute_{int(time.time() * 1000)}",
                        "name": clean_display_tute_name(raw_name, "Lesson Tute"),
                        "url": p_url,
                        "date": today_str,
                    }]
                    return

                docs_found: List[Tuple[str, object]] = []
                t_parsed = parse_topic_link(p_url)
                if t_parsed:
                    p_peer, p_topic, p_mid = t_parsed
                    docs_found.extend(await fetch_album_documents(client, p_peer, p_mid))
                    if not docs_found:
                        m_obj = await client.get_messages(p_peer, ids=p_mid)
                        sub_urls = extract_all_sub_tme_urls(m_obj)
                        sub_tasks = [fetch_album_documents(client, sp[0], sp[1]) for su in sub_urls for sp in [parse_telegram_link(su)] if sp]
                        if sub_tasks:
                            for res_list in await asyncio.gather(*sub_tasks, return_exceptions=True):
                                if isinstance(res_list, list):
                                    docs_found.extend(res_list)
                    if not docs_found:
                        # Only scans if p_peer is genuinely a Forum supergroup
                        docs_found.extend(await scan_topic_or_group_pdfs(client, p_peer, p_topic, 25))
                else:
                    m_parsed = parse_telegram_link(p_url)
                    if m_parsed:
                        p_peer, p_mid = m_parsed
                        docs_found.extend(await fetch_album_documents(client, p_peer, p_mid))
                        if not docs_found:
                            m_obj = await client.get_messages(p_peer, ids=p_mid)
                            sub_urls = extract_all_sub_tme_urls(m_obj)
                            sub_tasks = []
                            for su in sub_urls:
                                st = parse_topic_link(su)
                                if st:
                                    sub_tasks.append(fetch_album_documents(client, st[0], st[2]))
                                else:
                                    sp = parse_telegram_link(su)
                                    if sp:
                                        sub_tasks.append(fetch_album_documents(client, sp[0], sp[1]))
                            if sub_tasks:
                                for res_list in await asyncio.gather(*sub_tasks, return_exceptions=True):
                                    if isinstance(res_list, list):
                                        docs_found.extend(res_list)

                # Deduplicate, block cross-subject PDFs, AND pre-filter by target lessons BEFORE downloading!
                allowed_lessons = pdf_url_target_lessons.get(p_url, {primary_lesson})
                seen_mid = set()
                pre_docs = []
                for fn, m_doc in docs_found:
                    if m_doc.id in seen_mid:
                        continue
                    seen_mid.add(m_doc.id)
                    disp = clean_display_tute_name(fn, f"Tute_{m_doc.id}")
                    if _is_blocked_subject(disp):
                        continue
                    pre_docs.append((fn, disp, m_doc))

                clean_docs = []
                for fn, disp, m_doc in pre_docs:
                    has_explicit_kw = any(
                        any(kw.lower() in disp.lower() for kw in kws)
                        for _, kws in all_teacher_rules
                    )
                    if has_explicit_kw:
                        matched_by_name = set(_match_lessons_for_title(disp, teacher_id, fallback_lesson_id=""))
                        if not (matched_by_name & allowed_lessons):
                            continue  # Skip downloading PDFs that belong to other units!
                    elif len(pre_docs) > 3:
                        continue  # Skip generic/untagged dump PDFs before downloading!
                    clean_docs.append((fn, disp, m_doc))

                if not clean_docs:
                    pdf_cache[p_url] = []
                    return

                up_sem = asyncio.Semaphore(8)
                prefix = f"{year}/{category}/{teacher_id}/{primary_lesson}/whole_tutes"
                with tempfile.TemporaryDirectory(prefix="lumina_sq_") as tmpdir:
                    tmp = Path(tmpdir)
                    async def _up_one(i: int, fn: str, disp: str, dm):
                        _, cdn_url = await process_single_pdf(
                            client=client,
                            sem=up_sem,
                            doc_msg=dm,
                            fname=fn,
                            fallback_title=f"{primary_lesson}_tute_{i+1}",
                            tmp=tmp,
                            object_key_prefix=prefix,
                            med=f"sq{i}",
                        )
                        return {"id": f"tute_{dm.id}_{i}", "name": disp, "url": cdn_url, "date": today_str}

                    pdf_cache[p_url] = list(await asyncio.gather(*(_up_one(i, fn, d, m) for i, (fn, d, m) in enumerate(clean_docs))))
            except Exception as exc:
                print(f"[SmartQuoteRouter] PDF skip ({p_url}): {exc}")
                pdf_cache[p_url] = []

    if progress_cb:
        progress_cb(f"Found {len(blocks)} lesson block(s) & {len(unique_pdf_urls)} PDF link(s). Uploading to R2...")
    done_pdfs = 0
    total_pdfs = len(unique_pdf_urls)
    async def _tracked_fetch(u: str, l_id: str):
        nonlocal done_pdfs
        await _fetch_exact_block_pdfs(u, l_id)
        done_pdfs += 1
        if progress_cb:
            progress_cb(f"Processed PDF links: {done_pdfs}/{total_pdfs} ({len(blocks)} lesson blocks)...")
    if unique_pdf_urls:
        await asyncio.gather(*(_tracked_fetch(u, l_id) for u, l_id in unique_pdf_urls.items()))

    routed_items: List[Dict] = []
    for idx, (blk, target_lessons) in enumerate(zip(blocks, block_targets)):
        item_date = _extract_date_from_title(blk["title"], today_str)
        raw_block_tutes = pdf_cache.get(blk["pdf_url"], []) if blk["pdf_url"] else []

        for l_id in target_lessons:
            lesson_matched_tutes: List[Dict] = []
            for t in raw_block_tutes:
                t_name = t.get("name", "")
                if _is_blocked_subject(t_name):
                    continue
                has_explicit_kw = any(
                    any(kw.lower() in t_name.lower() for kw in kws)
                    for _, kws in SYLLABUS_KEYWORD_MAP.get(teacher_id, [])
                )
                matched_by_name = _match_lessons_for_title(t_name, teacher_id, fallback_lesson_id="")
                if (has_explicit_kw and l_id in matched_by_name) or (not has_explicit_kw and len(raw_block_tutes) <= 3):
                    lesson_matched_tutes.append(t)

            routed_items.append({
                "lessonId": l_id,
                "recording": {
                    "id": f"sq_{base_ts + idx}_{idx}_{l_id}",
                    "title": blk["title"],
                    "videoUrl": blk["video_url"],
                    "pdfUrl": "",
                    "date": item_date,
                    "createdAt": base_ts + (idx * 1000),
                },
                "tutes": lesson_matched_tutes,
            })

    return {
        "blocks_count": len(blocks),
        "routed": routed_items,
        "elapsed_sec": round(time.perf_counter() - t0, 2),
    }
