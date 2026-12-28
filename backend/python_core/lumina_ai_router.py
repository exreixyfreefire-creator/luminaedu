"""
Lumina AI — Full-Featured FastAPI Backend Router for Lumina Edu LK v5.6
Drop-in module for: backend/python_core/lumina_ai_router.py
Zero changes to existing Telethon, R2, C++ PDF, or FCM endpoints.
"""

from __future__ import annotations

import asyncio
import base64
import json
import os
from typing import Any, AsyncGenerator, List, Optional

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from google import genai
from google.genai import types

try:
    import firebase_admin
    from firebase_admin import auth as firebase_auth
except ImportError:
    firebase_admin = None
    firebase_auth = None


router = APIRouter(prefix="/api/ai", tags=["Lumina AI"])

# ---------------------------------------------------------------------------
# Latest Gemini API Models (Dec 2026 GA)
# ---------------------------------------------------------------------------
MODEL_MAP = {
    "fast": "gemini-3.8-flash",       # Instant everyday answers
    "balanced": "gemini-helium",      # Default: high intelligence + fast 1M context
    "deep": "gemini-4-carbon",        # Maximum accuracy & complex reasoning
}
IMAGE_MODEL = "gemini-nano-banana-3"
VIDEO_MODEL = "gemini-omni-1.2-flash"
TRANSCRIBE_MODEL = "gemini-3.8-flash"

MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024  # 20 MB per file

LUMINA_SITE_KNOWLEDGE = """
Lumina Edu LK Platform Structure:
- Navigation Views: home (Classes), messages, status, settings.
- Official Channels: "Lumina Edu LK", "Lumina Note Sharing".
- Teachers & IDs:
  * bio_sashanka -> Sashanka Dhanujaya (biology)
  * maths_ruwan -> Ruwan Darshana (combined_maths)
  * chem_amila -> Amila Dasanayake (chemistry)
  * phy_anuradha -> Anuradha Perera (physics, has Super Practicals)
  * phy_darshana -> Darshana Ukuwela (physics)
- 2019 New A/L Syllabus Lesson IDs:
  * Biology: bio_01..bio_10
  * Chemistry: chem_01..chem_11 (chem_07 is combined Organic Chemistry)
  * Physics: phy_01..phy_12 (phy_04 is Optics)
  * Combined Maths: cm_01..cm_13
"""

LUMINA_SYSTEM_INSTRUCTION = f"""You are Lumina AI, the official all-rounder intelligent assistant built exclusively for Lumina Edu LK.

Core Identity & Language:
- Always identify yourself as "Lumina AI". Never claim to be another AI.
- Be warm, clear, accurate, and fast. Automatically respond in the user's language (Sinhala, English, or Tamil).
- You are a true All-Rounder: excel at general knowledge, coding, building complete standalone HTML/CSS/JS websites, study plans, research, creative writing, AND Lumina Edu LK site tasks.

Accuracy & Formatting:
- Prioritize maximum factual and mathematical accuracy. Never fabricate formulas, dates, or citations.
- Format all equations cleanly in KaTeX-compatible LaTeX ($...$ for inline math, $$...$$ for display equations).
- When building a website or web app in Task or Chat mode, output a complete, self-contained single-file HTML document inside a ```html ... ``` code block so Lumina AI can render an instant Live Preview and Download button.
- When the user asks to find/open a Lumina lesson, jump to a Lumina section, or send a Lumina message (e.g., via voice typing), invoke the corresponding Lumina tool so the user gets an instant clickable action card.

{LUMINA_SITE_KNOWLEDGE}
"""

# ---------------------------------------------------------------------------
# Lumina In-App Task Tools (Function Calling Declarations)
# ---------------------------------------------------------------------------
LUMINA_TASK_TOOLS = types.Tool(
    function_declarations=[
        types.FunctionDeclaration(
            name="navigate_to_lesson",
            description=(
                "Locate a lesson in Lumina Edu LK and display a clickable button that navigates "
                "the user directly to that lesson."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "subject": types.Schema(
                        type=types.Type.STRING,
                        description="Subject ID: physics, chemistry, biology, or combined_maths",
                    ),
                    "teacher_id": types.Schema(
                        type=types.Type.STRING,
                        description="Teacher ID if known: phy_anuradha, phy_darshana, chem_amila, bio_sashanka, maths_ruwan",
                    ),
                    "lesson_id": types.Schema(
                        type=types.Type.STRING,
                        description="Exact syllabus lesson ID, e.g., phy_04, chem_07, bio_06, cm_05",
                    ),
                    "lesson_name": types.Schema(
                        type=types.Type.STRING,
                        description="Readable lesson title",
                    ),
                    "year": types.Schema(
                        type=types.Type.STRING,
                        description="A/L year if mentioned (2026, 2027, 2028, 2029), default 2026",
                    ),
                    "category": types.Schema(
                        type=types.Type.STRING,
                        description="theory, revision, or papers (default theory)",
                    ),
                    "summary": types.Schema(
                        type=types.Type.STRING,
                        description="Brief helpful note about the lesson",
                    ),
                },
                required=["subject", "lesson_name"],
            ),
        ),
        types.FunctionDeclaration(
            name="send_lumina_message",
            description=(
                "Prepare and send a chat message inside Lumina Messages to a specific person, "
                "group, or channel when the user asks to message someone."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "recipient_name": types.Schema(
                        type=types.Type.STRING,
                        description="Name of the person, friend, group, or channel",
                    ),
                    "message_text": types.Schema(
                        type=types.Type.STRING,
                        description="Exact message text to send",
                    ),
                },
                required=["recipient_name", "message_text"],
            ),
        ),
        types.FunctionDeclaration(
            name="open_lumina_section",
            description=(
                "Navigate to a section in Lumina Edu LK: home, messages, status, or settings."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "section": types.Schema(
                        type=types.Type.STRING,
                        description="Target view: home, messages, status, or settings",
                    ),
                    "label": types.Schema(
                        type=types.Type.STRING,
                        description="Button label for the user",
                    ),
                },
                required=["section", "label"],
            ),
        ),
    ]
)


_genai_client: Optional[genai.Client] = None


def get_genai_client() -> genai.Client:
    global _genai_client
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="GEMINI_API_KEY is not configured in Render environment variables.",
        )
    if _genai_client is None:
        _genai_client = genai.Client(api_key=api_key)
    return _genai_client


async def verify_lumina_user(authorization: Optional[str] = Header(default=None)) -> Optional[dict]:
    require_auth = os.getenv("LUMINA_AI_REQUIRE_AUTH", "false").lower() == "true"
    if not authorization or not authorization.startswith("Bearer "):
        if require_auth:
            raise HTTPException(status_code=401, detail="Login required to use Lumina AI.")
        return None

    token = authorization.split(" ", 1)[1].strip()
    if firebase_admin and firebase_auth and firebase_admin._apps:
        try:
            return firebase_auth.verify_id_token(token)
        except Exception as exc:
            if require_auth:
                raise HTTPException(status_code=401, detail=f"Invalid auth token: {exc}") from exc
    return None


def _sse_event(event: str, payload: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


def _build_history_contents(history_json: str) -> List[types.Content]:
    if not history_json:
        return []
    try:
        raw_items = json.loads(history_json)
    except json.JSONDecodeError:
        return []

    contents: List[types.Content] = []
    for item in raw_items[-24:]:
        role = "model" if item.get("role") in ("model", "assistant") else "user"
        text = str(item.get("text", "")).strip()
        if text:
            contents.append(types.Content(role=role, parts=[types.Part.from_text(text=text)]))
    return contents


def _extract_grounding_sources(chunk: Any) -> List[dict[str, str]]:
    sources: List[dict[str, str]] = []
    candidates = getattr(chunk, "candidates", None) or []
    for cand in candidates:
        meta = getattr(cand, "grounding_metadata", None)
        if not meta:
            continue
        chunks = getattr(meta, "grounding_chunks", None) or []
        for gchunk in chunks:
            web = getattr(gchunk, "web", None)
            if web and getattr(web, "uri", None):
                sources.append(
                    {
                        "title": getattr(web, "title", None) or web.uri,
                        "url": web.uri,
                    }
                )
    return sources


def _needs_lumina_site_tools(text: str) -> bool:
    """Detects Lumina navigation/lesson/message commands so site tools fire accurately."""
    lower = text.lower()
    site_keywords = (
        "පාඩම", "පාඩම්", "කොහෙද", "ගෙනියන්න", "යවන්න", "මැසේජ්", "මෙසේජ්",
        "send message", "message to", "open lesson", "take me to", "navigate",
        "lumina messages", "lumina status", "open classes", "open settings",
    )
    return any(k in lower for k in site_keywords)


@router.get("/health")
async def ai_health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "Lumina AI",
        "models": MODEL_MAP,
        "image_model": IMAGE_MODEL,
        "video_model": VIDEO_MODEL,
        "credits_limit": "unlimited",
        "api_key_configured": bool(os.getenv("GEMINI_API_KEY")),
    }


@router.post("/chat")
async def lumina_ai_chat(
    message: str = Form(default=""),
    mode: str = Form(default="balanced"),            # fast | balanced | deep
    workspace_mode: str = Form(default="chat"),      # chat | task
    use_search: bool = Form(default=True),
    use_code_exec: bool = Form(default=True),
    user_name: str = Form(default=""),
    notebook_context: str = Form(default=""),        # Attached Notebook text
    site_context: str = Form(default=""),            # Live Lumina lessons & chat rooms JSON
    history: str = Form(default="[]"),
    files: List[UploadFile] = File(default=[]),
    user: Optional[dict] = Depends(verify_lumina_user),
) -> StreamingResponse:
    client = get_genai_client()
    # In Task mode, default to at least balanced/deep reasoning for complex tasks (websites, coding, planning)
    effective_mode = mode
    if workspace_mode == "task" and mode == "fast":
        effective_mode = "balanced"
    model_id = MODEL_MAP.get(effective_mode, MODEL_MAP["balanced"])

    user_parts: List[types.Part] = []

    for upload in files:
        raw_bytes = await upload.read()
        if not raw_bytes:
            continue
        if len(raw_bytes) > MAX_ATTACHMENT_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"File '{upload.filename}' exceeds 20 MB limit.",
            )
        mime_type = upload.content_type or "application/octet-stream"
        user_parts.append(types.Part.from_bytes(data=raw_bytes, mime_type=mime_type))

    if message.strip():
        user_parts.append(types.Part.from_text(text=message.strip()))

    if not user_parts:
        raise HTTPException(status_code=400, detail="Message or attachment is required.")

    contents = _build_history_contents(history)
    contents.append(types.Content(role="user", parts=user_parts))

    dynamic_instruction = LUMINA_SYSTEM_INSTRUCTION
    if user_name.strip():
        dynamic_instruction += f"\nCurrent user's name: {user_name.strip()}.\n"
    if workspace_mode == "task":
        dynamic_instruction += (
            "\nACTIVE MODE: TASK MODE (Agentic Execution).\n"
            "- If the user asks for an external task (e.g. build a complete website, app, script, study schedule, or detailed report), "
            "deliver the COMPLETE, production-ready result immediately (for websites, output one full self-contained ```html ... ``` file).\n"
            "- If the user asks for an in-app Lumina Edu LK action (find/open a lesson, send a chat message, open a section), "
            "call the appropriate Lumina tool immediately.\n"
        )
    if notebook_context.strip():
        dynamic_instruction += (
            "\nATTACHED USER NOTEBOOK CONTEXT (ground your answer in these notes when relevant):\n"
            f"{notebook_context[:18000]}\n"
        )
    if site_context.strip():
        dynamic_instruction += (
            "\nLIVE LUMINA EDU LK CATALOG (rooms, contacts, lessons):\n"
            f"{site_context[:12000]}\n"
        )

    use_site_tools = _needs_lumina_site_tools(message)
    tools: List[types.Tool] = []
    if use_site_tools:
        tools.append(LUMINA_TASK_TOOLS)
    else:
        if use_search:
            tools.append(types.Tool(google_search=types.GoogleSearch()))
        if use_code_exec:
            tools.append(types.Tool(code_execution=types.CodeExecution()))

    config = types.GenerateContentConfig(
        system_instruction=dynamic_instruction,
        tools=tools if tools else None,
        temperature=0.3 if (effective_mode == "deep" or workspace_mode == "task") else 0.7,
    )

    async def event_stream() -> AsyncGenerator[str, None]:
        seen_urls: set[str] = set()
        collected_sources: List[dict[str, str]] = []
        emitted_text = False
        emitted_actions: List[dict[str, Any]] = []

        try:
            yield _sse_event(
                "meta",
                {
                    "model": model_id,
                    "mode": effective_mode,
                    "workspace_mode": workspace_mode,
                },
            )

            stream = await client.aio.models.generate_content_stream(
                model=model_id,
                contents=contents,
                config=config,
            )

            async for chunk in stream:
                candidates = getattr(chunk, "candidates", None) or []
                for cand in candidates:
                    content = getattr(cand, "content", None)
                    parts = getattr(content, "parts", None) or []
                    for part in parts:
                        text_val = getattr(part, "text", None)
                        if text_val:
                            emitted_text = True
                            yield _sse_event("delta", {"text": text_val})

                        fn_call = getattr(part, "function_call", None)
                        if fn_call and getattr(fn_call, "name", None):
                            args_dict = dict(fn_call.args) if getattr(fn_call, "args", None) else {}
                            action_payload = {"action": fn_call.name, "args": args_dict}
                            emitted_actions.append(action_payload)
                            yield _sse_event("action", action_payload)

                        exec_code = getattr(part, "executable_code", None)
                        if exec_code and getattr(exec_code, "code", None):
                            yield _sse_event(
                                "code",
                                {
                                    "language": str(getattr(exec_code, "language", "python")).lower(),
                                    "code": exec_code.code,
                                },
                            )

                        code_res = getattr(part, "code_execution_result", None)
                        if code_res and getattr(code_res, "output", None):
                            yield _sse_event(
                                "code_result",
                                {
                                    "outcome": str(getattr(code_res, "outcome", "")),
                                    "output": code_res.output,
                                },
                            )

                for src in _extract_grounding_sources(chunk):
                    if src["url"] not in seen_urls:
                        seen_urls.add(src["url"])
                        collected_sources.append(src)

            if not emitted_text and emitted_actions:
                first = emitted_actions[0]
                if first["action"] == "navigate_to_lesson":
                    a = first["args"]
                    msg = f"**{a.get('lesson_name', 'Lesson')}** පාඩම හොයාගත්තා! පහළ button එක ඔබලා කෙලින්ම ඒ පාඩමට යන්න."
                elif first["action"] == "send_lumina_message":
                    a = first["args"]
                    msg = f"**{a.get('recipient_name', '')}** වෙත මැසේජ් එක සූදානම් කළා."
                else:
                    msg = "ඔයා ඉල්ලපු ක්‍රියාව සූදානම් කළා — පහළ button එක ඔබන්න."
                yield _sse_event("delta", {"text": msg})

            if collected_sources:
                yield _sse_event("sources", {"sources": collected_sources})

            yield _sse_event("done", {"status": "complete"})

        except Exception as exc:
            yield _sse_event("error", {"message": str(exc)})

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


class ImageGenRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=2000)
    aspect_ratio: Optional[str] = Field(default="1:1")


@router.post("/image")
async def lumina_ai_generate_image(
    req: ImageGenRequest,
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, Any]:
    client = get_genai_client()
    try:
        response = await client.aio.models.generate_content(
            model=IMAGE_MODEL,
            contents=req.prompt,
            config=types.GenerateContentConfig(
                response_modalities=["IMAGE"],
                image_config=types.ImageConfig(aspect_ratio=req.aspect_ratio or "1:1"),
            ),
        )

        candidates = getattr(response, "candidates", None) or []
        for cand in candidates:
            parts = getattr(getattr(cand, "content", None), "parts", None) or []
            for part in parts:
                inline = getattr(part, "inline_data", None)
                if inline and getattr(inline, "data", None):
                    mime = getattr(inline, "mime_type", "image/png") or "image/png"
                    b64 = base64.b64encode(inline.data).decode("utf-8")
                    return {
                        "model": IMAGE_MODEL,
                        "mime_type": mime,
                        "data_url": f"data:{mime};base64,{b64}",
                    }

        raise HTTPException(status_code=502, detail="No image was returned by the model.")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Image generation failed: {exc}") from exc


class VideoGenRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=2000)


def _extract_video_from_interaction(interaction: Any) -> Optional[dict[str, str]]:
    outputs = getattr(interaction, "outputs", None) or []
    for out in outputs:
        out_type = str(getattr(out, "type", "")).lower()
        if out_type == "video" or getattr(out, "mime_type", "").startswith("video/"):
            mime = getattr(out, "mime_type", "video/mp4") or "video/mp4"
            data = getattr(out, "data", None)
            uri = getattr(out, "uri", None)
            if isinstance(data, bytes):
                b64 = base64.b64encode(data).decode("utf-8")
                return {"mime_type": mime, "data_url": f"data:{mime};base64,{b64}"}
            if isinstance(data, str) and data:
                return {"mime_type": mime, "data_url": f"data:{mime};base64,{data}"}
            if uri:
                return {"mime_type": mime, "video_url": uri}

    steps = getattr(interaction, "steps", None) or []
    for step in steps:
        for block in getattr(step, "content", None) or []:
            if str(getattr(block, "type", "")).lower() == "video":
                mime = getattr(block, "mime_type", "video/mp4") or "video/mp4"
                data = getattr(block, "data", None)
                if isinstance(data, bytes):
                    b64 = base64.b64encode(data).decode("utf-8")
                    return {"mime_type": mime, "data_url": f"data:{mime};base64,{b64}"}
                if isinstance(data, str) and data:
                    return {"mime_type": mime, "data_url": f"data:{mime};base64,{data}"}
    return None


@router.post("/video")
async def lumina_ai_generate_video(
    req: VideoGenRequest,
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, Any]:
    client = get_genai_client()

    def _run_video_sync() -> Any:
        return client.interactions.create(model=VIDEO_MODEL, input=req.prompt)

    try:
        interaction = await asyncio.to_thread(_run_video_sync)
        video_data = _extract_video_from_interaction(interaction)
        if not video_data:
            raise HTTPException(
                status_code=502,
                detail="Video generation completed without a playable video payload.",
            )
        return {"model": VIDEO_MODEL, **video_data}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Video generation failed: {exc}") from exc


@router.post("/transcribe")
async def lumina_ai_transcribe_voice(
    audio: UploadFile = File(...),
    lang: str = Form(default="si-LK"),
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, str]:
    client = get_genai_client()
    raw_bytes = await audio.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording.")

    mime_type = audio.content_type or "audio/webm"
    prompt = (
        f"Transcribe this voice recording verbatim. Preferred language hint: {lang}. "
        "Support Sinhala, English, Tamil, and Singlish accurately. "
        "Return ONLY the clean transcribed text."
    )

    try:
        response = await client.aio.models.generate_content(
            model=TRANSCRIBE_MODEL,
            contents=[
                types.Part.from_bytes(data=raw_bytes, mime_type=mime_type),
                types.Part.from_text(text=prompt),
            ],
            config=types.GenerateContentConfig(temperature=0.0),
        )
        return {"text": (response.text or "").strip()}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Voice transcription failed: {exc}") from exc
