"""Speech recognition and synthesis through the local speech.cpp server."""

from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path

import httpx

SPEECH_URL = os.environ.get("SPEECH_URL", "http://127.0.0.1:8091").rstrip("/")
VOICE = os.environ.get("KOKORO_VOICE", "ryan")
TIMEOUT = httpx.Timeout(180.0, connect=5.0)


class VoiceError(RuntimeError):
    pass


def speech_ready() -> bool:
    try:
        response = httpx.get(f"{SPEECH_URL}/health", timeout=2.0)
        return response.status_code == 200
    except httpx.HTTPError:
        return False


def to_wav(source: Path) -> Path:
    """Convert any recording ffmpeg can read into 16 kHz mono WAV."""
    target = source.with_suffix(".converted.wav")
    command = [
        "ffmpeg",
        "-y",
        "-i",
        str(source),
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "pcm_s16le",
        str(target),
    ]
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0 or not target.exists():
        detail = (result.stderr or result.stdout or "ffmpeg failed").strip().splitlines()
        raise VoiceError(detail[-1] if detail else "Could not convert the recording.")
    return target


def transcribe(wav_path: Path) -> str:
    try:
        with wav_path.open("rb") as handle:
            response = httpx.post(
                f"{SPEECH_URL}/v1/audio/transcriptions",
                data={"language": "en"},
                files={"file": (wav_path.name, handle, "audio/wav")},
                timeout=TIMEOUT,
            )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise VoiceError(f"Speech recognition failed: {exc}") from exc

    payload = response.json()
    text = (payload.get("text") or "").strip()
    return text


def speak(text: str, voice: str | None = None) -> bytes:
    chunks = bytearray()
    for chunk in stream_pcm(text, voice):
        chunks.extend(chunk)
    if not chunks:
        raise VoiceError("Speech synthesis returned no audio.")
    return _pcm_to_wav(bytes(chunks), sample_rate())


def stream_pcm(text: str, voice: str | None = None):
    spoken = _for_speech(text)
    if not spoken:
        raise VoiceError("There was nothing to speak.")
    try:
        with httpx.stream(
            "POST",
            f"{SPEECH_URL}/v1/audio/speech",
            json={
                "input": spoken,
                "voice": voice or VOICE,
                "language": "en",
                "response_format": "pcm",
                # A speaking-style instruction makes this model several times slower.
                # Greedy decoding is faster still, but it often never stops talking.
                "max_seconds": min(45.0, max(8.0, len(spoken) / 10.0)),
            },
            timeout=TIMEOUT,
        ) as response:
            response.raise_for_status()
            rate = response.headers.get("x-sample-rate")
            if rate:
                stream_pcm.sample_rate = int(rate)
            for chunk in response.iter_bytes():
                if chunk:
                    yield chunk
    except httpx.HTTPError as exc:
        raise VoiceError(f"Speech synthesis failed: {exc}") from exc


def sample_rate() -> int:
    return int(getattr(stream_pcm, "sample_rate", 24000))


def _pcm_to_wav(pcm: bytes, rate: int) -> bytes:
    import io
    import wave

    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(pcm)
    return buffer.getvalue()


def save_upload(data: bytes, suffix: str) -> Path:
    folder = Path(tempfile.mkdtemp(prefix="kokoro-"))
    path = folder / f"clip{suffix}"
    path.write_bytes(data)
    return path


def _for_speech(text: str) -> str:
    cleaned = text.replace("*", "").replace("#", "").replace("`", "")
    cleaned = " ".join(cleaned.split())
    return cleaned[:1200]
