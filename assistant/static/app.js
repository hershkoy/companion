const thread = document.getElementById("thread");
const statusEl = document.getElementById("status");
const hint = document.getElementById("hint");
const form = document.getElementById("composer");
const textInput = document.getElementById("text");
const talk = document.getElementById("talk");
const voice = document.getElementById("voice");
const send = document.getElementById("send");
const stop = document.getElementById("stop");
const contextSize = document.getElementById("context-size");
const contextLabel = document.getElementById("context-label");
const contextMeter = document.getElementById("context-meter");
const contextFill = document.getElementById("context-fill");
const sessionList = document.getElementById("session-list");
const sessionTitle = document.getElementById("session-title");
const newSession = document.getElementById("new-session");
const renameSession = document.getElementById("rename-session");
const deleteSession = document.getElementById("delete-session");

let sessionId = localStorage.getItem("kokoro-session") || "";
let sessions = [];

const idleHint = "Wait until the reply finishes, or press Stop to interrupt speech. Headphones help.";

let recorder = null;
let chunks = [];
let busy = false;
let turnAbort = null;
let playback = null;
let usagePoll = null;
let contextChoices = [2048, 4096, 8192, 16384, 32768, 40960];

function renderContext(usage) {
  const size = Number(usage?.size || contextSize.value || 4096);
  const used = Math.max(0, Number(usage?.used || 0));
  const ratio = size ? Math.min(1, used / size) : 0;
  contextLabel.textContent = `Context ${used.toLocaleString()} / ${size.toLocaleString()}`;
  contextFill.style.width = `${Math.round(ratio * 1000) / 10}%`;
  contextFill.classList.toggle("hot", ratio >= 0.85);
  contextMeter.setAttribute("aria-valuemax", String(size));
  contextMeter.setAttribute("aria-valuenow", String(used));
  if ([...contextSize.options].some((option) => option.value === String(size))) {
    contextSize.value = String(size);
  }
}

function fillContextChoices(choices, selected) {
  contextChoices = choices?.length ? choices : contextChoices;
  contextSize.replaceChildren();
  for (const size of contextChoices) {
    const option = document.createElement("option");
    option.value = String(size);
    option.textContent = Number(size).toLocaleString();
    contextSize.append(option);
  }
  contextSize.value = String(selected || 4096);
}

async function refreshContext() {
  try {
    const response = await fetch("/api/context");
    const data = await response.json();
    if (!contextSize.options.length) fillContextChoices(data.choices, data.size);
    renderContext(data.usage || { size: data.size, used: 0 });
  } catch {
    // Status polling already reports an offline assistant.
  }
}

async function refreshStatus() {
  try {
    const response = await fetch("/api/status");
    const data = await response.json();
    const speech = data.speech ? "voice ready" : "voice offline";
    const model = data.model ? data.llm : "model offline";
    statusEl.textContent = `${speech} · ${model}`;
    if (data.context_choices && !contextSize.options.length) {
      fillContextChoices(data.context_choices, data.context?.size);
    }
  } catch {
    statusEl.textContent = "Assistant offline";
  }
}

function addBubble(role, text) {
  const empty = thread.querySelector(".empty");
  if (empty) empty.remove();
  const bubble = document.createElement("div");
  bubble.className = `bubble ${role}`;
  const label = document.createElement("small");
  label.textContent = role === "user" ? "You" : "Kokoro";
  const body = document.createElement("div");
  body.textContent = text;
  bubble.append(label, body);
  thread.append(bubble);
  bubble.scrollIntoView({ behavior: "smooth", block: "end" });
}

function renderThread(messages) {
  thread.replaceChildren();
  if (!messages.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "Start a conversation.";
    thread.append(empty);
    return;
  }
  for (const message of messages) addBubble(message.role, message.content);
}

function formatWhen(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function renderSessions() {
  sessionList.replaceChildren();
  if (!sessions.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No conversations yet.";
    sessionList.append(empty);
    return;
  }
  for (const session of sessions) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = `session-item${session.id === sessionId ? " active" : ""}`;
    item.disabled = busy;
    const title = document.createElement("strong");
    title.textContent = session.title || "New conversation";
    const meta = document.createElement("span");
    const count = Number(session.message_count || 0);
    meta.textContent = `${count} message${count === 1 ? "" : "s"} · ${formatWhen(session.updated_at)}`;
    item.append(title, meta);
    item.addEventListener("click", () => openSession(session.id));
    sessionList.append(item);
  }
}

function setActiveSession(session) {
  sessionId = session.id;
  localStorage.setItem("kokoro-session", sessionId);
  sessionTitle.textContent = session.title || "Kokoro";
  renderThread(session.messages || []);
  renderContext(session.usage || { size: Number(contextSize.value || 4096), used: 0 });
  renderSessions();
}

async function refreshSessions() {
  const response = await fetch("/api/sessions");
  if (!response.ok) throw new Error(await readError(response));
  sessions = await response.json();
  renderSessions();
}

async function openSession(id) {
  if (busy || !id) return;
  if (id === sessionId && thread.querySelector(".bubble, .empty")) return;
  const response = await fetch(`/api/sessions/${encodeURIComponent(id)}`);
  if (response.status === 404) {
    await refreshSessions();
    return;
  }
  if (!response.ok) throw new Error(await readError(response));
  setActiveSession(await response.json());
}

async function createSession() {
  if (busy) return;
  const current = sessions.find((session) => session.id === sessionId);
  if (current && Number(current.message_count || 0) === 0) {
    hint.textContent = "This conversation is already empty.";
    return;
  }
  const response = await fetch("/api/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!response.ok) throw new Error(await readError(response));
  const session = await response.json();
  await refreshSessions();
  setActiveSession(session);
  hint.textContent = "New conversation.";
  textInput.focus();
}

async function renameCurrentSession() {
  if (busy || !sessionId) return;
  const current = sessions.find((session) => session.id === sessionId);
  const next = window.prompt("Conversation name", current?.title || sessionTitle.textContent || "");
  if (next == null) return;
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: next }),
  });
  if (!response.ok) throw new Error(await readError(response));
  const session = await response.json();
  sessionTitle.textContent = session.title;
  await refreshSessions();
  hint.textContent = "Conversation renamed.";
}

async function deleteCurrentSession() {
  if (busy || !sessionId) return;
  const current = sessions.find((session) => session.id === sessionId);
  const label = current?.title || "this conversation";
  if (!window.confirm(`Delete "${label}"?`)) return;
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
  if (!response.ok) throw new Error(await readError(response));
  sessionId = "";
  localStorage.removeItem("kokoro-session");
  await refreshSessions();
  if (sessions.length) await openSession(sessions[0].id);
  else await createSession();
  hint.textContent = "Conversation deleted.";
}

async function bootSessions() {
  await refreshSessions();
  const saved = localStorage.getItem("kokoro-session");
  if (saved && sessions.some((session) => session.id === saved)) {
    await openSession(saved);
    return;
  }
  if (sessions.length) {
    await openSession(sessions[0].id);
    return;
  }
  await createSession();
}

function setBusy(next, message) {
  busy = next;
  send.disabled = next;
  talk.disabled = next;
  textInput.disabled = next;
  contextSize.disabled = next;
  stop.disabled = !next;
  newSession.disabled = next;
  renameSession.disabled = next;
  deleteSession.disabled = next;
  renderSessions();
  if (message) hint.textContent = message;
}

function startUsagePoll() {
  stopUsagePoll();
  usagePoll = setInterval(refreshContext, 400);
}

function stopUsagePoll() {
  if (usagePoll) {
    clearInterval(usagePoll);
    usagePoll = null;
  }
}

function concatBytes(left, right) {
  const joined = new Uint8Array(left.length + right.length);
  joined.set(left, 0);
  joined.set(right, left.length);
  return joined;
}

function stopPlayback() {
  if (!playback) return;
  playback.stopped = true;
  for (const source of playback.sources) {
    try { source.stop(); } catch { /* already stopped */ }
  }
  playback.sources.clear();
  if (playback.reader) playback.reader.cancel().catch(() => {});
  if (playback.ctx && playback.ctx.state !== "closed") playback.ctx.close().catch(() => {});
  if (playback.finish) playback.finish();
}

function interruptTurn() {
  if (turnAbort) turnAbort.abort();
  stopPlayback();
}

async function playPcmStream(response) {
  const rate = Number(response.headers.get("X-Sample-Rate") || 24000);
  const ctx = new AudioContext({ sampleRate: rate });
  const reader = response.body.getReader();
  const sources = new Set();
  let finish;
  const ended = new Promise((resolve) => { finish = resolve; });
  playback = { ctx, reader, sources, stopped: false, finish };

  let pending = new Uint8Array(0);
  let nextTime = ctx.currentTime + 0.04;

  try {
    while (!playback.stopped) {
      const { value, done } = await reader.read();
      if (done || playback.stopped) break;
      pending = concatBytes(pending, value);
      const usable = pending.length - (pending.length % 2);
      if (usable < 2) continue;
      const samples = new Int16Array(usable / 2);
      const view = new DataView(pending.buffer, pending.byteOffset, usable);
      for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * 2, true);
      pending = pending.slice(usable);

      const buffer = ctx.createBuffer(1, samples.length, rate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      sources.add(source);
      source.onended = () => sources.delete(source);
      const startAt = Math.max(nextTime, ctx.currentTime + 0.01);
      source.start(startAt);
      nextTime = startAt + buffer.duration;
    }

    if (!playback.stopped) {
      const waitMs = Math.max(0, (nextTime - ctx.currentTime) * 1000);
      await Promise.race([
        new Promise((resolve) => setTimeout(resolve, waitMs)),
        ended,
      ]);
    }
  } finally {
    const stopped = playback?.stopped;
    playback = null;
    if (ctx.state !== "closed") await ctx.close().catch(() => {});
    return stopped;
  }
}

async function readError(response) {
  try {
    const data = await response.json();
    return data.detail || "The assistant could not answer.";
  } catch {
    return "The assistant could not answer.";
  }
}

function usageFromHeaders(response) {
  const size = Number(response.headers.get("X-Context-Size") || 0);
  const used = Number(response.headers.get("X-Context-Used") || 0);
  if (!size) return null;
  return {
    size,
    used,
    prompt_tokens: Number(response.headers.get("X-Prompt-Tokens") || 0),
    reply_tokens: Number(response.headers.get("X-Reply-Tokens") || 0),
  };
}

async function handleSpeech(response) {
  if (!response.ok) throw new Error(await readError(response));
  const heard = decodeURIComponent(response.headers.get("X-Heard") || "");
  const reply = decodeURIComponent(response.headers.get("X-Reply") || "");
  const tools = decodeURIComponent(response.headers.get("X-Tools") || "");
  const usage = usageFromHeaders(response);
  if (usage) renderContext(usage);
  addBubble("user", heard);
  addBubble("assistant", reply);
  setBusy(true, tools ? `Speaking. Looked up: ${tools}.` : "Speaking.");
  const stopped = await playPcmStream(response);
  stopUsagePoll();
  await refreshSessions();
  const current = sessions.find((session) => session.id === sessionId);
  if (current) sessionTitle.textContent = current.title;
  setBusy(false, stopped ? "Speech stopped." : idleHint);
}

async function sendText(text) {
  if (!sessionId) await createSession();
  setBusy(true, "Thinking…");
  turnAbort = new AbortController();
  startUsagePoll();
  try {
    const response = await fetch("/api/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId, text, voice: voice.value }),
      signal: turnAbort.signal,
    });
    await handleSpeech(response);
  } finally {
    turnAbort = null;
    stopUsagePoll();
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = textInput.value.trim();
  if (!text || busy) return;
  textInput.value = "";
  try {
    await sendText(text);
  } catch (error) {
    stopUsagePoll();
    if (error.name === "AbortError") setBusy(false, "Stopped.");
    else setBusy(false, error.message);
  }
});

stop.addEventListener("click", () => {
  interruptTurn();
});

async function startTalk() {
  if (busy || recorder) return;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.start();
  talk.classList.add("hot");
  talk.textContent = "Listening… release to send";
}

async function stopTalk() {
  if (!recorder) return;
  const active = recorder;
  recorder = null;
  talk.classList.remove("hot");
  talk.textContent = "Hold to talk";
  const blob = await new Promise((resolve) => {
    active.onstop = () => resolve(new Blob(chunks, { type: active.mimeType || "audio/webm" }));
    active.stop();
    active.stream.getTracks().forEach((track) => track.stop());
  });
  if (!blob.size) return;
  if (!sessionId) await createSession();
  setBusy(true, "Listening back, then thinking…");
  turnAbort = new AbortController();
  startUsagePoll();
  const body = new FormData();
  body.append("session_id", sessionId);
  body.append("voice_name", voice.value);
  body.append("audio", blob, "clip.webm");
  try {
    const response = await fetch("/api/voice", {
      method: "POST",
      body,
      signal: turnAbort.signal,
    });
    await handleSpeech(response);
  } catch (error) {
    if (error.name === "AbortError") setBusy(false, "Stopped.");
    else setBusy(false, error.message);
  } finally {
    turnAbort = null;
    stopUsagePoll();
  }
}

talk.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  startTalk().catch((error) => {
    hint.textContent = error.message;
  });
});
talk.addEventListener("pointerup", () => { stopTalk(); });
talk.addEventListener("pointerleave", () => { if (recorder) stopTalk(); });

contextSize.addEventListener("change", async () => {
  const size = Number(contextSize.value);
  const previous = contextLabel.textContent;
  contextSize.disabled = true;
  hint.textContent = `Loading a ${size.toLocaleString()} token window…`;
  try {
    const response = await fetch("/api/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ size }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Could not change the context window.");
    localStorage.setItem("kokoro-context", String(data.size));
    renderContext(data.usage);
    hint.textContent = `Context window set to ${data.size.toLocaleString()} tokens.`;
  } catch (error) {
    hint.textContent = error.message;
    await refreshContext();
    if (!contextSize.value) hint.textContent = previous;
  } finally {
    contextSize.disabled = busy;
  }
});

newSession.addEventListener("click", () => {
  createSession().catch((error) => { hint.textContent = error.message; });
});
renameSession.addEventListener("click", () => {
  renameCurrentSession().catch((error) => { hint.textContent = error.message; });
});
deleteSession.addEventListener("click", () => {
  deleteCurrentSession().catch((error) => { hint.textContent = error.message; });
});

async function restoreContext() {
  await refreshContext();
  const saved = Number(localStorage.getItem("kokoro-context") || 0);
  if (saved && saved !== Number(contextSize.value) && contextChoices.includes(saved)) {
    contextSize.value = String(saved);
    contextSize.dispatchEvent(new Event("change"));
  }
}

refreshStatus();
restoreContext();
bootSessions().catch((error) => { hint.textContent = error.message; });
setInterval(refreshStatus, 8000);
