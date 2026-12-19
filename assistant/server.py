"""Turn-based voice assistant: listen, look things up, then speak."""

from __future__ import annotations

import asyncio
import uuid
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from assistant import brain, memory, voice

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
AUDIO_DIR = ROOT / "data" / "audio"

app = FastAPI(title="Kokoro")
app.mount("/static", StaticFiles(directory=STATIC), name="static")


class TextTurn(BaseModel):
    session_id: str
    text: str
    voice: str | None = None


class ContextSize(BaseModel):
    size: int


class SessionCreate(BaseModel):
    title: str | None = None


class SessionRename(BaseModel):
    title: str


_usage_by_session: dict[str, dict] = {}


@app.on_event("startup")
def startup() -> None:
    memory.init_db()
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)


@app.get("/")
def index() -> FileResponse:
    return FileResponse(STATIC / "index.html")


@app.get("/api/status")
def status() -> dict:
    return {
        "speech": voice.speech_ready(),
        "model": brain.model_ready(),
        "voice": voice.VOICE,
        "llm": brain.MODEL,
        "context": brain.last_usage(),
        "context_choices": list(brain.CONTEXT_CHOICES),
    }


@app.get("/api/context")
def context_status() -> dict:
    return {
        "size": brain.context_size(),
        "choices": list(brain.CONTEXT_CHOICES),
        "max": brain.MODEL_CONTEXT_MAX,
        "usage": brain.last_usage(),
    }


@app.post("/api/context")
async def set_context(body: ContextSize) -> dict:
    try:
        usage = await asyncio.to_thread(brain.set_context_size, body.size)
    except brain.BrainError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"size": brain.context_size(), "usage": usage}


@app.get("/api/sessions")
def sessions() -> list[dict]:
    return memory.list_sessions()


@app.post("/api/sessions")
def create_session(body: SessionCreate | None = None) -> dict:
    title = (body.title if body and body.title else "New conversation")
    session = memory.create_session(title)
    session["messages"] = []
    session["usage"] = _session_usage(session["id"])
    return session


@app.get("/api/sessions/{session_id}")
def session_detail(session_id: str) -> dict:
    session = memory.get_session(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    session["messages"] = memory.session_messages(session_id)
    session["usage"] = _session_usage(session_id)
    return session


@app.patch("/api/sessions/{session_id}")
def rename_session(session_id: str, body: SessionRename) -> dict:
    try:
        session = memory.rename_session(session_id, body.title)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if session is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return session


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str) -> dict:
    audio_paths = memory.delete_session(session_id)
    if audio_paths is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    for name in audio_paths:
        path = (AUDIO_DIR / Path(name).name).resolve()
        if path.parent == AUDIO_DIR.resolve() and path.exists():
            path.unlink()
    log_path = ROOT / "data" / "conversations" / f"{session_id}.md"
    if log_path.exists():
        log_path.unlink()
    _usage_by_session.pop(session_id, None)
    _refresh_latest_log(session_id)
    return {"deleted": session_id}


@app.get("/api/audio/{name}")
def audio(name: str) -> FileResponse:
    path = (AUDIO_DIR / name).resolve()
    if path.parent != AUDIO_DIR.resolve() or not path.exists():
        raise HTTPException(status_code=404, detail="Audio not found")
    return FileResponse(path, media_type="audio/wav")


@app.post("/api/turn")
async def text_turn(turn: TextTurn, request: Request) -> StreamingResponse:
    text = turn.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Say something first.")
    return await _answer(turn.session_id, text, turn.voice, request)


@app.post("/api/voice")
async def voice_turn(
    request: Request,
    session_id: str = Form(...),
    voice_name: str | None = Form(None),
    audio: UploadFile = File(...),
) -> StreamingResponse:
    raw = await audio.read()
    if not raw:
        raise HTTPException(status_code=400, detail="The recording was empty.")
    suffix = Path(audio.filename or "clip.webm").suffix or ".webm"
    source = voice.save_upload(raw, suffix)
    try:
        wav = voice.to_wav(source)
        heard = voice.transcribe(wav)
    except voice.VoiceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    if not heard:
        raise HTTPException(status_code=400, detail="I could not hear any speech in that recording.")
    return await _answer(session_id, heard, voice_name, request)


async def _answer(session_id: str, user_text: str, voice_name: str | None, request: Request) -> StreamingResponse:
    session_id = session_id.strip() or uuid.uuid4().hex
    prior = memory.history(session_id)
    memory.add_message(session_id, "user", user_text)
    try:
        answer, tools_used, usage = await asyncio.to_thread(brain.reply, prior, user_text)
    except brain.BrainError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    filename = f"{uuid.uuid4().hex}.wav"
    memory.add_message(session_id, "assistant", answer, filename)
    _usage_by_session[session_id] = usage
    _write_log(session_id)

    async def chunks():
        pcm = bytearray()
        stream = voice.stream_pcm(answer, voice_name)
        sentinel = object()
        try:
            while True:
                if await request.is_disconnected():
                    break
                chunk = await asyncio.to_thread(next, stream, sentinel)
                if chunk is sentinel:
                    break
                pcm.extend(chunk)
                yield chunk
        except voice.VoiceError:
            return
        finally:
            stream.close()
        if pcm:
            (AUDIO_DIR / filename).write_bytes(voice._pcm_to_wav(bytes(pcm), voice.sample_rate()))

    return StreamingResponse(
        chunks(),
        media_type="application/octet-stream",
        headers={
            "X-Session-Id": session_id,
            "X-Heard": quote(user_text),
            "X-Reply": quote(answer),
            "X-Tools": quote(",".join(tools_used)),
            "X-Sample-Rate": str(voice.sample_rate()),
            "X-Context-Size": str(usage["size"]),
            "X-Context-Used": str(usage["used"]),
            "X-Prompt-Tokens": str(usage["prompt_tokens"]),
            "X-Reply-Tokens": str(usage["reply_tokens"]),
            "Cache-Control": "no-store",
        },
    )


def _session_usage(session_id: str) -> dict:
    usage = dict(_usage_by_session.get(session_id) or {})
    usage.setdefault("used", 0)
    usage.setdefault("prompt_tokens", 0)
    usage.setdefault("reply_tokens", 0)
    usage["size"] = brain.context_size()
    return usage


def _write_log(session_id: str) -> None:
    log_dir = ROOT / "data" / "conversations"
    log_dir.mkdir(parents=True, exist_ok=True)
    lines = [f"# {session_id}", ""]
    for message in memory.session_messages(session_id):
        speaker = "You" if message["role"] == "user" else "Kokoro"
        lines.append(f"**{speaker}:** {message['content']}")
        lines.append("")
    text = "\n".join(lines)
    (log_dir / "latest.md").write_text(text, encoding="utf-8")
    (log_dir / f"{session_id}.md").write_text(text, encoding="utf-8")


def _refresh_latest_log(deleted_id: str) -> None:
    latest = ROOT / "data" / "conversations" / "latest.md"
    if not latest.exists():
        return
    current = latest.read_text(encoding="utf-8")
    if not current.startswith(f"# {deleted_id}"):
        return
    remaining = memory.list_sessions()
    if not remaining:
        latest.write_text("", encoding="utf-8")
        return
    _write_log(remaining[0]["id"])
