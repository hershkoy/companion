"""Local GPU chat model with tool calling."""

from __future__ import annotations

import json
import os
import threading
from datetime import datetime

import httpx

from assistant.tools import TOOL_SCHEMAS, run_tool

OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
MODEL = os.environ.get("OLLAMA_MODEL", "qwen3:8b")
TIMEOUT = httpx.Timeout(180.0, connect=5.0)
MAX_TOOL_ROUNDS = 4
CONTEXT_CHOICES = (2048, 4096, 8192, 16384, 32768, 40960)
MODEL_CONTEXT_MAX = 40960

_num_ctx = 4096
_last_usage = {"used": 0, "prompt_tokens": 0, "reply_tokens": 0, "size": 4096}


class BrainError(RuntimeError):
    pass


def context_size() -> int:
    return _num_ctx


def last_usage() -> dict:
    usage = dict(_last_usage)
    usage["size"] = _num_ctx
    return usage


def set_context_size(size: int) -> dict:
    """Apply a context window and keep it only if the model stays on the GPU."""
    global _num_ctx
    if size not in CONTEXT_CHOICES:
        raise BrainError("That context size is not available.")
    previous = _num_ctx
    previous_usage = dict(_last_usage)
    _num_ctx = size
    try:
        _chat([{"role": "user", "content": "Hi"}], tools=False, num_predict=1)
        placement = _processor()
        if placement and placement != "100% GPU":
            raise BrainError(f"The model did not stay on the GPU at {size} tokens ({placement}).")
    except Exception as exc:
        _num_ctx = previous
        _last_usage.clear()
        _last_usage.update(previous_usage)
        _last_usage["size"] = previous
        try:
            _chat([{"role": "user", "content": "Hi"}], tools=False, num_predict=1)
        except Exception:
            pass
        _last_usage.clear()
        _last_usage.update(previous_usage)
        _last_usage["size"] = previous
        if isinstance(exc, BrainError):
            raise
        raise BrainError(f"Could not set the context window to {size} tokens.") from exc
    _last_usage.clear()
    _last_usage.update(previous_usage)
    _last_usage["size"] = _num_ctx
    return last_usage()


def reply(history: list[dict], user_text: str) -> tuple[str, list[str], dict]:
    messages = [{"role": "system", "content": _system_prompt()}]
    for item in _fit_history(history, user_text):
        if item["role"] in {"user", "assistant"} and item["content"]:
            messages.append({"role": item["role"], "content": item["content"]})
    messages.append({"role": "user", "content": user_text})

    used: list[str] = []
    for _ in range(MAX_TOOL_ROUNDS):
        message = _chat(messages)
        tool_calls = message.get("tool_calls") or []
        if not tool_calls:
            text = _clean(message.get("content") or "")
            if not text:
                raise BrainError("The model returned an empty answer.")
            return text, used, last_usage()

        messages.append(
            {
                "role": "assistant",
                "content": message.get("content") or "",
                "tool_calls": tool_calls,
            }
        )
        for call in tool_calls:
            function = call.get("function") or {}
            name = function.get("name") or ""
            arguments = function.get("arguments") or {}
            if isinstance(arguments, str):
                try:
                    arguments = json.loads(arguments)
                except json.JSONDecodeError:
                    arguments = {}
            if not isinstance(arguments, dict):
                arguments = {}
            used.append(name)
            result = run_tool(name, arguments)
            messages.append({"role": "tool", "tool_name": name, "content": result})

    final = _chat(messages, tools=False)
    text = _clean(final.get("content") or "")
    if not text:
        raise BrainError("The model did not finish its answer.")
    return text, used, last_usage()


gpu_lock = threading.Lock()


def release_gpu() -> None:
    """Drop the chat model so speech synthesis can use the whole GPU."""
    try:
        httpx.post(
            f"{OLLAMA_URL}/api/generate",
            json={"model": MODEL, "keep_alive": 0},
            timeout=30.0,
        )
    except httpx.HTTPError:
        pass


def warm() -> None:
    if not gpu_lock.acquire(blocking=False):
        return
    try:
        _warm()
    finally:
        gpu_lock.release()


def _warm() -> None:
    try:
        httpx.post(
            f"{OLLAMA_URL}/api/chat",
            json={
                "model": MODEL,
                "messages": [{"role": "user", "content": "Hi"}],
                "stream": False,
                "think": False,
                "keep_alive": "30m",
                "options": {"num_ctx": _num_ctx, "num_predict": 1},
            },
            timeout=TIMEOUT,
        )
    except httpx.HTTPError:
        return


def model_ready() -> bool:
    try:
        response = httpx.get(f"{OLLAMA_URL}/api/tags", timeout=2.0)
        return response.status_code == 200
    except httpx.HTTPError:
        return False


def _chat(messages: list[dict], tools: bool = True, num_predict: int | None = None) -> dict:
    options = {"num_ctx": _num_ctx, "temperature": 0.4}
    if num_predict is not None:
        options["num_predict"] = num_predict
    payload = {
        "model": MODEL,
        "messages": messages,
        "stream": False,
        "think": False,
        "keep_alive": "30m",
        "options": options,
    }
    if tools:
        payload["tools"] = TOOL_SCHEMAS
    try:
        response = httpx.post(f"{OLLAMA_URL}/api/chat", json=payload, timeout=TIMEOUT)
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise BrainError(f"The local model did not answer: {exc}") from exc
    data = response.json()
    prompt_tokens = int(data.get("prompt_eval_count") or 0)
    reply_tokens = int(data.get("eval_count") or 0)
    _last_usage.update(
        {
            "prompt_tokens": prompt_tokens,
            "reply_tokens": reply_tokens,
            "used": prompt_tokens + reply_tokens,
            "size": _num_ctx,
        }
    )
    return data.get("message") or {}


def _fit_history(history: list[dict], user_text: str) -> list[dict]:
    """Keep the newest turns that should fit in the selected context window."""
    budget = max(256, int(_num_ctx * 0.7) - _estimate(_system_prompt()) - _estimate(user_text) - 400)
    kept: list[dict] = []
    used = 0
    for item in reversed(history):
        cost = _estimate(item.get("content") or "")
        if kept and used + cost > budget:
            break
        kept.append(item)
        used += cost
    kept.reverse()
    return kept


def _estimate(text: str) -> int:
    return max(1, len(text) // 4)


def _processor() -> str:
    try:
        response = httpx.get(f"{OLLAMA_URL}/api/ps", timeout=5.0)
        response.raise_for_status()
    except httpx.HTTPError:
        return ""
    for model in response.json().get("models") or []:
        if model.get("name") == MODEL or model.get("model") == MODEL:
            size = int(model.get("size") or 0)
            vram = int(model.get("size_vram") or 0)
            if size and vram < size:
                return "partial GPU"
            return "100% GPU"
    return ""


def _system_prompt() -> str:
    now = datetime.now().astimezone().strftime("%A, %B %d, %Y, %I:%M %p")
    return (
        "You are Kokoro, a spoken assistant running locally on this computer. "
        f"The current local date and time is {now}. "
        "Answer in plain spoken English, usually one to three short sentences. "
        "For news, give at most two headlines. "
        "Do not use markdown, lists, or emoji. "
        "If the user asks for the date, the time, the news, or any fact that can change, "
        "call a tool and answer from the tool result. "
        "If a tool fails or returns nothing useful, say that you could not check, and do not invent a headline, date, or number. "
        "For ordinary conversation, answer directly."
    )


def _clean(text: str) -> str:
    text = text.replace("<think>", "").replace("</think>", "")
    return " ".join(text.split()).strip()
