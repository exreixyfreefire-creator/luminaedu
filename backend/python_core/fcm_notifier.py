"""
Lumina Edu LK v2 — Firebase Cloud Messaging (FCM) Push Notification Engine
- Sends instant alerts when a new recording or paper is uploaded
- Sends chat notifications with the sender's DP (profile picture)
- Sends high-priority @mention notifications that BYPASS room mute
- Supports custom Admin Panel broadcast notifications
"""

import os
from typing import List, Optional

import firebase_admin
from firebase_admin import credentials, db, messaging

FIREBASE_CRED_PATH = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "serviceAccountKey.json")
FIREBASE_DB_URL = os.getenv("FIREBASE_DATABASE_URL", "")

_initialized = False


def init_firebase_admin() -> bool:
    global _initialized
    if _initialized:
        return True
    if os.path.exists(FIREBASE_CRED_PATH) and FIREBASE_DB_URL:
        cred = credentials.Certificate(FIREBASE_CRED_PATH)
        firebase_admin.initialize_app(cred, {"databaseURL": FIREBASE_DB_URL})
        _initialized = True
        return True
    return False


def send_topic_notification(
    topic: str,
    title: str,
    body: str,
    icon_url: Optional[str] = None,
    click_url: str = "./index.html",
) -> bool:
    if not init_firebase_admin():
        return False
    msg = messaging.Message(
        topic=topic,
        data={
            "title": title,
            "body": body,
            "senderDp": icon_url or "https://cdn-icons-png.flaticon.com/512/3135/3135715.png",
            "clickUrl": click_url,
            "type": "broadcast",
        },
        android=messaging.AndroidConfig(priority="high"),
        webpush=messaging.WebpushConfig(headers={"Urgency": "high"}),
    )
    messaging.send(msg)
    return True


def send_chat_and_mention_notifications(
    room_id: str,
    room_name: str,
    sender_id: str,
    sender_name: str,
    sender_dp: str,
    text: str,
    mentions: List[str],
) -> int:
    """
    Delivers chat notifications with sender DP.
    Users who are @mentioned receive a high-priority alert EVEN IF they muted the room.
    """
    if not init_firebase_admin():
        return 0

    users_snap = db.reference("users").get() or {}
    mention_set = {m.lower() for m in (mentions or [])}
    sent_count = 0

    for uid, udata in users_snap.items():
        if uid == sender_id or not isinstance(udata, dict):
            continue

        tokens_dict = udata.get("fcmTokens") or {}
        tokens = [v.get("token") for v in tokens_dict.values() if isinstance(v, dict) and v.get("token")]
        if not tokens:
            continue

        username = (udata.get("username") or "").lower()
        is_mentioned = username in mention_set
        muted_rooms = udata.get("mutedRooms") or {}
        is_muted = bool(muted_rooms.get(room_id))

        # Mute-bypass rule for @mentions!
        if is_muted and not is_mentioned:
            continue

        title = f"{sender_name} mentioned you in {room_name}" if is_mentioned else f"{sender_name} • {room_name}"
        multicast = messaging.MulticastMessage(
            tokens=tokens,
            data={
                "title": title,
                "body": text[:160],
                "senderDp": sender_dp,
                "roomId": room_id,
                "isMention": "true" if is_mentioned else "false",
                "type": "mention" if is_mentioned else "chat",
            },
            android=messaging.AndroidConfig(priority="high"),
            webpush=messaging.WebpushConfig(headers={"Urgency": "high"}),
        )
        resp = messaging.send_each_for_multicast(multicast)
        sent_count += resp.success_count

    return sent_count
