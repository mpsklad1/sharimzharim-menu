// Шарим-Шеф voice: live conversation over the relay (/api/chef/voice/ws) with OpenAI Realtime.
// Audio is PCM16 24 kHz both ways. Ported from the SPHERE voice client (aihub), which is proven in
// Telegram iOS WKWebView: ScriptProcessor (AudioWorklet is unreliable there), full duplex with a
// BargeGuard so rustle and background talk don't interrupt the chef, jitter buffer on playback.

const SAMPLE_RATE = 24000;
const PREBUFFER_SEC = 0.12;
const BARGE_PREBUFFER_FRAMES = 8;
const AC = window.AudioContext || window.webkitAudioContext;

export const voiceSupported = () => Boolean(AC && navigator.mediaDevices?.getUserMedia && window.WebSocket);

function downsample(buffer, inputRate) {
  if (inputRate <= SAMPLE_RATE) return buffer;
  const ratio = inputRate / SAMPLE_RATE;
  const out = new Float32Array(Math.round(buffer.length / ratio));
  let from = 0;
  for (let i = 0; i < out.length; i++) {
    const to = Math.round((i + 1) * ratio);
    let sum = 0, count = 0;
    for (let j = from; j < to && j < buffer.length; j++) { sum += buffer[j]; count++; }
    out[i] = count ? sum / count : 0;
    from = to;
  }
  return out;
}

function pcm16Base64(samples) {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function int16FromBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
}

// "Loud AND long enough" — tells a deliberate interruption from a short noise. Thresholds are low on
// purpose: iOS echo cancellation in Telegram also damps the user's own voice while the chef plays.
class BargeGuard {
  voicedMs = 0;
  push(rms, frameMs) {
    if (rms >= 0.03) this.voicedMs += frameMs;
    else this.voicedMs = Math.max(0, this.voicedMs - frameMs);
    return this.voicedMs >= 220;
  }
  reset() { this.voicedMs = 0; }
}

/**
 * cb: onPhase(phase) connecting|listening|thinking|speaking|ended, onLevel(rms),
 *     onUser(text), onChef(text, responseKey), onMenu(items), onRecipe(recipe), onEnd(reason)
 */
export class ChefVoice {
  constructor(api, cb) {
    this.api = api;
    this.cb = cb;
    this.phase = "idle";
    this.stopped = false;
    this.scheduled = [];
    this.playHead = 0;
    this.responseActive = false;
    this.chefText = "";
    this.responseKey = 0;
    this.item = null; // {id, startedAt, playedTo} — for truncate on interruption
    this.guard = new BargeGuard();
    this.bargeOpen = false;
    this.pendingMic = [];
  }

  setPhase(phase) {
    if (phase === this.phase) return;
    this.phase = phase;
    if (phase === "listening") { this.guard.reset(); this.bargeOpen = false; this.pendingMic = []; }
    this.cb.onPhase?.(phase);
  }

  /** Must be called from a tap: iOS only allows audio started inside the gesture. */
  async start({ sessionId, initData }) {
    this.setPhase("connecting");
    this.outCtx = new AC({ sampleRate: SAMPLE_RATE });
    this.inCtx = new AC();
    void this.outCtx.resume().catch(() => {});
    void this.inCtx.resume().catch(() => {});
    // Microphone first: a refused permission must not cost the visitor a voice attempt.
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch { return this.end("mic"); }
    if (this.stopped) return this.cleanup();

    let ticket;
    try {
      const res = await fetch(`${this.api}/voice/start`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, init_data: initData || "" }),
      });
      ticket = await res.json().catch(() => ({}));
      if (!res.ok || !ticket.token) return this.end(ticket.error === "voice_limit" ? "limit" : "busy", ticket.html);
    } catch { return this.end("network"); }
    if (this.stopped) return this.cleanup();

    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    this.ws = new WebSocket(`${proto}//${location.host}${ticket.ws}?token=${encodeURIComponent(ticket.token)}`);
    this.ws.onmessage = event => this.onEvent(event.data);
    this.ws.onclose = () => { if (!this.stopped) this.end(this.endReason || "closed"); };
    this.ws.onerror = () => { this.endReason = this.endReason || "network"; };
  }

  send(obj) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj)); }

  startCapture() {
    const ctx = this.inCtx;
    const source = ctx.createMediaStreamSource(this.mic);
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const silence = ctx.createGain();
    silence.gain.value = 0;
    processor.onaudioprocess = event => {
      if (this.stopped || this.ws?.readyState !== WebSocket.OPEN) return;
      const input = event.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
      const rms = Math.sqrt(sum / (input.length || 1));
      this.cb.onLevel?.(rms);
      const b64 = pcm16Base64(downsample(new Float32Array(input), ctx.sampleRate));
      const busy = this.phase === "speaking" || this.phase === "thinking";
      if (busy && !this.bargeOpen) {
        this.pendingMic.push(b64);
        if (this.pendingMic.length > BARGE_PREBUFFER_FRAMES) this.pendingMic.shift();
        if (!this.guard.push(rms, (input.length / ctx.sampleRate) * 1000)) return;
        this.bargeOpen = true;
        for (const chunk of this.pendingMic) this.send({ type: "input_audio_buffer.append", audio: chunk });
        this.pendingMic = [];
        return;
      }
      this.send({ type: "input_audio_buffer.append", audio: b64 });
    };
    source.connect(processor);
    processor.connect(silence);
    silence.connect(ctx.destination);
    Object.assign(this, { source, processor, silence });
  }

  onEvent(data) {
    let ev;
    try { ev = JSON.parse(data); } catch { return; }
    switch (ev.type) {
      case "chef.ready":
        this.startCapture();
        this.setPhase("thinking");
        return;
      case "chef.menu":
        this.cb.onMenu?.(ev.items || []);
        return;
      case "chef.recipe":
        if (ev.recipe) this.cb.onRecipe?.(ev.recipe, ev.share_url ? { share_url: ev.share_url, tg_url: ev.tg_url, share_text: ev.share_text, recipe_id: ev.recipe_id, image_url: ev.image_url || null } : null);
        return;
      case "chef.limit":
        this.endReason = "time";
        return;
      case "chef.error":
        this.endReason = ev.reason === "daily" ? "limit" : ev.reason === "quiet" ? "quiet" : "busy";
        return;
      case "input_audio_buffer.speech_started":
        this.interrupt();
        this.setPhase("listening");
        return;
      case "response.created":
        this.responseActive = true;
        this.chefText = "";
        this.responseKey += 1;
        this.setPhase("thinking");
        return;
      case "response.output_audio.delta":
        if (typeof ev.delta === "string") this.enqueue(ev.delta, ev.item_id);
        this.setPhase("speaking");
        return;
      case "response.output_audio_transcript.delta":
        if (typeof ev.delta === "string") { this.chefText += ev.delta; this.cb.onChef?.(this.chefText, this.responseKey); }
        return;
      case "conversation.item.input_audio_transcription.completed":
        if (ev.transcript?.trim()) this.cb.onUser?.(ev.transcript.trim());
        return;
      case "response.done":
        this.responseActive = false;
        if (!this.scheduled.length && this.phase !== "listening") this.setPhase("listening");
        return;
      default:
    }
  }

  enqueue(b64, itemId) {
    const ctx = this.outCtx;
    const pcm = int16FromBase64(b64);
    if (!pcm.length) return;
    const buffer = ctx.createBuffer(1, pcm.length, SAMPLE_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 0x8000;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    const now = ctx.currentTime;
    const startAt = this.playHead > now ? this.playHead : now + PREBUFFER_SEC;
    if (itemId && this.item?.id !== itemId) this.item = { id: itemId, startedAt: startAt };
    src.start(startAt);
    this.playHead = startAt + buffer.duration;
    this.scheduled.push(src);
    src.onended = () => {
      this.scheduled = this.scheduled.filter(s => s !== src);
      if (!this.stopped && !this.scheduled.length && !this.responseActive && this.phase === "speaking") this.setPhase("listening");
    };
  }

  /** User tapped the chef: cut the answer right now, no matter what the microphone hears. */
  interruptNow() {
    if (this.stopped) return false;
    const wasBusy = this.phase === "speaking" || this.phase === "thinking";
    if (this.responseActive) this.send({ type: "response.cancel" });
    this.interrupt();
    this.responseActive = false;
    this.bargeOpen = true;
    this.setPhase("listening");
    return wasBusy;
  }

  /** Stop playback and tell the model how much of its answer was actually heard. */
  interrupt() {
    if (this.item && this.scheduled.length && this.outCtx) {
      const heardMs = Math.max(0, Math.round((this.outCtx.currentTime - this.item.startedAt) * 1000));
      this.send({ type: "conversation.item.truncate", item_id: this.item.id, content_index: 0, audio_end_ms: heardMs });
    }
    for (const src of this.scheduled) { try { src.onended = null; src.stop(); } catch { /* already stopped */ } }
    this.scheduled = [];
    if (this.outCtx) this.playHead = this.outCtx.currentTime;
  }

  end(reason, html) {
    if (this.stopped) return;
    this.stopped = true;
    this.cleanup();
    this.setPhase("ended");
    this.cb.onEnd?.(reason, html);
  }

  stop() { this.endReason = "user"; this.end("user"); }

  cleanup() {
    this.interrupt();
    try {
      if (this.processor) this.processor.onaudioprocess = null;
      this.source?.disconnect(); this.processor?.disconnect(); this.silence?.disconnect();
    } catch { /* already disconnected */ }
    this.mic?.getTracks().forEach(track => track.stop());
    void this.inCtx?.close().catch(() => {});
    void this.outCtx?.close().catch(() => {});
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) { try { this.ws.close(); } catch { /* ok */ } }
  }
}
