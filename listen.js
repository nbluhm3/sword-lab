// Squire's ears, using OpenAI instead of Chrome. The microphone is only on while Squire is listening.
// The sound goes straight from this device to OpenAI, with a short-lived pass from the relay, never the real key.
import * as ai from './ai.js';
import { openEar, unheard, loudness } from './talk.js';

const URL_ = 'wss://api.openai.com/v1/realtime?intent=transcription', RATE = 24000, LAST_WORDS = 4000;   // how long to wait for the last words
// Runs beside the page, and hands over the sound in tenths of a second
const WORKLET = `registerProcessor('ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Int16Array(${RATE / 10}); this.n = 0; }
  process([[c]]) { if (c) for (const x of c) { this.b[this.n++] = Math.max(-1, Math.min(1, x)) * 32767; if (this.n === this.b.length) { this.port.postMessage(this.b.slice()); this.n = 0; } } return true; }
});`;
let studio, inUse = null;   // studio: made once, because phones allow only a few. inUse: the microphone it's working for, so an older turn that ends late can't switch it off
async function getStudio() {
  studio ||= (async () => { const c = new AudioContext({ sampleRate: RATE }), at = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })); try { await c.audioWorklet.addModule(at); } finally { URL.revokeObjectURL(at); } return c; })();
  try { const c = await studio; await c.resume(); return c; } catch (e) { studio = null; throw e; }
}
const text64 = pcm => { const b = new Uint8Array(pcm.buffer); let s = ''; for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096)); return btoa(s); };

/* onText(everything heard so far) runs as you speak. onReady() runs when the microphone is really on. onFail(code) runs once if it can't go on */
function openAiEar({ onText, onFail, onReady }) {
  let socket, stream, source, node, open = true, ready = false, ending = null, sent = 0, late; const deaf = unheard(), waiting = [], parts = new Map();   // parts: the words of each stretch of speech
  const text = () => [...parts.values()].join(' ').replace(/\s+/g, ' ').trim();
  const micOff = () => { clearTimeout(late); const last = stream && inUse === stream; if (last) inUse = null; stream?.getTracks().forEach(t => t.stop()); try { source?.disconnect(); } catch {} if (node) node.port.onmessage = null; stream = source = node = null; if (last) studio?.then(c => { if (!inUse) c.suspend(); }).catch(() => {}); };
  const shut = () => { open = false; micOff(); if (socket) { socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null; try { socket.close(); } catch {} } };
  const settle = () => { if (!ending) return; const e = ending; ending = null; clearTimeout(e.timer); shut(); e.done(text()); };
  const fail = code => { if (!open) return; if (ending) { ai.deaf(code); return settle(); } shut(); onFail(code); };
  const post = m => socket.send(JSON.stringify(m));
  const check = pcm => { if (!open || ending) return; if (late) { clearTimeout(late); late = 0; onReady?.(); } if (ready && deaf.sound(loudness(pcm) / 32767, 100)) fail('unheard'); };
  const give = pcm => { if (!ready) return waiting.push(pcm); post({ type: 'input_audio_buffer.append', audio: text64(pcm) }); sent++; };
  const commit = () => sent ? post({ type: 'input_audio_buffer.commit' }) : settle();   // asks for the final words
  async function mic() {
    let s;
    // Echo canceling is off because it can make a phone play Squire like a phone call
    try { s = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { return fail(e.name === 'NotAllowedError' ? 'not-allowed' : e.name === 'NotFoundError' ? 'audio-capture' : 'sound'); }
    if (!open || ending) return s.getTracks().forEach(t => t.stop());
    stream = s; s.getTracks()[0].onended = () => fail('sound');
    late = setTimeout(() => fail('sound'), 4000);   // the microphone opened, but no sound ever came from it
    try {
      const c = await getStudio(); if (!open || stream !== s) return; inUse = s;
      source = c.createMediaStreamSource(s); node = new AudioWorkletNode(c, 'ear', { numberOfOutputs: 0 }); node.port.onmessage = e => { give(e.data); check(e.data); }; source.connect(node);
    } catch { fail('sound'); }
  }
  async function connect() {
    let pass; try { pass = await ai.earPass(); } catch (e) { return fail(e.message); }
    if (!open) return;
    socket = new WebSocket(URL_, ['realtime', 'openai-insecure-api-key.' + pass]);
    // What was said while it was connecting is sent first, so no words are lost
    socket.onopen = () => { ready = true; waiting.splice(0).forEach(give); if (ending) commit(); };
    socket.onmessage = ({ data }) => {
      const e = JSON.parse(data), done = e.type === 'conversation.item.input_audio_transcription.completed';
      if (done || e.type === 'conversation.item.input_audio_transcription.delta') { deaf.words(); parts.set(e.item_id, done ? e.transcript : (parts.get(e.item_id) || '') + e.delta); if (ending) return done ? settle() : undefined; onText(text()); }
      else if (e.type === 'conversation.item.input_audio_transcription.failed') ending ? settle() : fail('busy');
      else if (e.type === 'error') e.error?.code === 'input_audio_buffer_commit_empty' ? settle() : fail(ai.earTrouble(e.error));
    };
    socket.onerror = socket.onclose = () => fail('busy');
  }
  mic(); connect();
  return {
    text, close() { if (open) shut(); },
    finish: () => new Promise(done => { if (!open || ending) return done(text()); ending = { done, timer: setTimeout(settle, LAST_WORDS) }; micOff(); if (ready) commit(); })
  };
}

/* Listens with OpenAI if you chose it. If that fails, Chrome takes over and keeps the words so far */
export function openBestEar(on) {
  if (!ai.hearing()) return openEar(on);
  let before = '', closed = false, main; const all = t => `${before} ${t}`.trim();
  main = openAiEar({ onText: on.onText, onReady: on.onReady, onFail(code) {
    if (code === 'not-allowed' || code === 'audio-capture') { closed = true; return on.onTrouble(code); }
    ai.deaf(code); if (closed) return; before = main.text();
    main = openEar({ onText: t => on.onText(all(t)), onTrouble: on.onTrouble }); on.onSwitch?.(code);
  } });
  return { text: () => all(main.text()), close() { closed = true; main.close(); }, finish: async () => { closed = true; return all(await main.finish()); } };
}
