# Kokoro

A local, turn-based voice assistant. You speak or type, a GPU model answers, and the reply is spoken back. Questions about the date, the news, or other changing facts are looked up before the answer is spoken.

The earlier Flask, React, Whisper, and Kokoro-82M setup is still in this folder. This assistant replaces it for day-to-day use.

## What runs

| Piece | Choice | Why |
| --- | --- | --- |
| Brain | `qwen3:8b` through Ollama, on the NVIDIA GPU | Tool calling, and it can stay loaded beside the speech models. `qwen3:14b` fills the card and makes the next spoken reply several times slower |
| Speech recognition | Qwen3-ASR 1.7B in speech.cpp | Already available locally, and more accurate than the 0.6B model |
| Voice | Qwen3-TTS 1.7B, voice `ryan` or `aiden` | The strongest English voice speech.cpp can run here. Its English preset voices are male |
| Lookup | Local clock, Google News, Wikipedia | Used when the question needs a current fact |

Haru cannot share the GPU with this assistant. Stop a Haru session before starting Kokoro.

## Start

Ollama must be running, and `qwen3:8b` must already be pulled.

```powershell
cd D:\WORK\Projs\AI\audio\kokoro
.\start.ps1
```

Then open http://127.0.0.1:8787

Hold **Hold to talk**, speak, and release. You can also type. The page starts speaking as soon as the first audio arrives. `qwen3:14b` can be selected with `OLLAMA_MODEL`, but on this 12 GB card it crowds out the speech models and the reply gets much slower.

Conversation text is saved in `assistant\data\conversations\latest.md`.

## Requirements

- NVIDIA GPU with about 12 GB of memory
- [speech.cpp](https://github.com/nyosegawa/speech.cpp) 0.20 or newer
- Ollama with `qwen3:8b`
- ffmpeg, for microphone recordings
- Python 3.14 environment in `.venv`

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r assistant\requirements.txt
ollama pull qwen3:8b
speech pull qwen3-tts-1.7b
speech pull qwen3-asr-1.7b
speech pull silero-vad
```

`start.ps1` picks the NVIDIA device by name. On this machine the device order can change, so the assistant does not assume the NVIDIA card is `Vulkan0`.
