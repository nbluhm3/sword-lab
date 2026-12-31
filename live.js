// A live, two-way conversation with Squire, using OpenAI. You can talk over each other, like on a phone call.
// The sound goes straight between this device and OpenAI. This file only runs the call. squire.js decides what happens in it, and what was right.
import * as ai from './ai.js';

const JOINING = 15000, LAST_WORDS = 5000;   // how long to wait for the call to start, and for the last words of a verse
// When has someone finished talking? In a chat, OpenAI judges by the words, and Squire answers by itself.
// While you recite, a short silence only means those words can be written down, and Squire never answers by itself
const TURNS = {
  chat: { type: 'semantic_vad', eagerness: 'auto', create_response: true, interrupt_response: true },
  recite: { type: 'server_vad', threshold: .5, prefix_padding_ms: 300, silence_duration_ms: 800, create_response: false, interrupt_response: true }
};
// Dollars for a million tokens, and for a minute of writing down what was said
const PRICE = { textIn: .6, textKept: .06, soundIn: 10, soundKept: .3, textOut: 2.4, soundOut: 20, minute: .0045 };
function cost(u = {}) {
  const i = u.input_token_details || {}, k = i.cached_tokens_details || {}, o = u.output_token_details || {}, n = x => x || 0;
  return ((n(i.text_tokens) - n(k.text_tokens)) * PRICE.textIn + n(k.text_tokens) * PRICE.textKept + (n(i.audio_tokens) - n(k.audio_tokens)) * PRICE.soundIn + n(k.audio_tokens) * PRICE.soundKept + n(o.text_tokens) * PRICE.textOut + n(o.audio_tokens) * PRICE.soundOut) / 1e6;
}

/* onTurn(who): you, squire or quiet, whenever that changes. onWords(text): what Squire is saying, as it says it.
   onAsk(tool, details): Squire wants the app to do something. onLost(code): the call ended by itself */
export function startCall({ speed = 1, onTurn, onWords, onAsk, onLost }) {
  let open = true, up = false, pc, channel, stream, mode = '', interrupts = true, began = Date.now();
  let active = '', playing = '', talking = false, expecting = 0, owed = '', job = null, jobs = 0, ear = null;   // active: the answer being made. playing: the one being heard. owed: a tool waiting for its result
  const words = new Map(), waiting = new Set(), player = new Audio(); player.autoplay = true;   // words: what Squire said in each answer. waiting: speech still being written down
  const post = m => { if (up && open) channel.send(JSON.stringify(m)); }, add = item => post({ type: 'conversation.item.create', item });
  const mic = on => stream?.getAudioTracks().forEach(t => t.enabled = on);
  const busy = () => talking || !!active || !!playing || waiting.size > 0 && mode === 'recite' || Date.now() < expecting;
  function close() {
    if (!open) return;
    open = false; stream?.getTracks().forEach(t => t.stop()); player.pause(); player.srcObject = null;
    try { channel?.close(); pc?.close(); } catch {} settle('lost');
  }
  function lost(code) { if (!open) return; const live = up; close(); if (live) onLost(Date.now() - began > 55 * 60000 ? '' : code); }   // a call can last an hour, and then a new one is fine

  /* ---------- Squire's turns ---------- */
  function settle(how) { const j = job; if (!j) return; job = null; clearTimeout(j.timer); j.done(how); }
  function go() {
    if (!job || job.sent || active) return;
    if (!job.told) { owed ? add({ type: 'function_call_output', call_id: owed, output: job.brief }) : add({ type: 'message', role: 'system', content: [{ type: 'input_text', text: job.brief }] }); owed = ''; job.told = true; }
    job.sent = true; post({ type: 'response.create', response: { metadata: { job: String(job.n) } } });
  }
  /* Stops Squire, unless it's leading into something you just asked for */
  function hush() {
    settle('cut'); if (owed) return;
    if (active) post({ type: 'response.cancel' });
    if (active || playing) post({ type: 'output_audio_buffer.clear' });
  }
  /* Tells Squire what to get across, and lets it find the words. Ends with done, cut (you talked over it), asked (it used a tool) or lost */
  function speak(brief) { hush(); return new Promise(done => { if (!open) return done('lost'); job = { n: ++jobs, brief, done, id: '' }; go(); }); }
  function heardOut(id, how) {   // the sound of an answer ended
    if (playing === id) playing = '';
    if (!interrupts && !playing) mic(true);
    if (job && job.id === id) settle(how);
    if (!busy()) onTurn('quiet');
  }
  function answered(r) {
    if (active === r.id) active = '';
    ai.liveCost(cost(r.usage));
    if (r.status === 'failed') { const e = r.status_details?.error; return lost(ai.earTrouble(e)); }
    const mine = job && job.id === r.id, asks = (r.output || []).filter(o => o.type === 'function_call'), spoke = (r.output || []).some(o => o.type === 'message');
    if (r.status === 'cancelled') { if (mine) settle('cut'); go(); if (!busy()) onTurn('quiet'); return; }
    if (asks.length) {
      owed = asks[0].call_id; for (const a of asks.slice(1)) add({ type: 'function_call_output', call_id: a.call_id, output: 'Not done. Ask for one thing at a time.' });
      if (mine) settle('asked'); else if (job) return go();   // the app has already moved on, so this answers it
      let details = {}; try { details = JSON.parse(asks[0].arguments) || {}; } catch {}
      return onAsk(asks[0].name, details);
    }
    // In case the end of the sound is never reported
    if (spoke) { const wait = 4000 + (words.get(r.id) || '').length * 95 / speed; const t = setTimeout(() => heardOut(r.id, 'done'), wait); if (mine) job.timer = t; }
    else if (mine) settle('done');
    go();
  }

  /* ---------- What you say while reciting ---------- */
  function listenFor(onText) {
    const parts = new Map(), list = () => [...parts.values()].map(t => t.trim()).filter(Boolean), text = () => list().join(' ');
    const me = ear = { parts, onText: () => onText(text()) }, mine = () => ear === me;
    return {
      text, busy: () => mine() && (talking || waiting.size > 0),
      // The latest stretch of speech, apart from what came before it
      last: () => { const l = list(); return { before: l.slice(0, -1).join(' '), now: l.at(-1) || '' }; },
      close() { if (mine()) ear = null; },
      // Waits for the last words. Then Squire forgets the sound of it, so it can only go by what the app says was right
      async finish() {
        if (!mine()) return text();
        mic(false); if (talking) post({ type: 'input_audio_buffer.commit' });
        const until = Date.now() + LAST_WORDS; while (open && mine() && (talking || waiting.size) && Date.now() < until) await new Promise(r => setTimeout(r, 40));
        for (const id of parts.keys()) post({ type: 'conversation.item.delete', item_id: id });
        if (mine()) ear = null; talking = false; waiting.clear(); mic(true); return text();
      }
    };
  }

  function hear(e) {
    switch (e.type) {
      case 'response.created': active = e.response.id; expecting = 0; words.set(active, ''); if (job && e.response.metadata?.job === String(job.n)) job.id = active; return;
      case 'response.output_audio_transcript.delta': words.set(e.response_id, (words.get(e.response_id) || '') + e.delta); return onWords(words.get(e.response_id).trim());
      case 'response.done': return answered(e.response);
      case 'output_audio_buffer.started': playing = e.response_id; if (!interrupts) mic(false); return onTurn('squire');
      case 'output_audio_buffer.stopped': return heardOut(e.response_id, 'done');
      case 'output_audio_buffer.cleared': return heardOut(e.response_id, 'cut');
      case 'input_audio_buffer.speech_started': talking = true; return onTurn('you');
      case 'input_audio_buffer.speech_stopped': talking = false; if (mode === 'chat') expecting = Date.now() + 3000; return;
      case 'input_audio_buffer.committed': talking = false; if (ear && mode === 'recite') { waiting.add(e.item_id); ear.parts.set(e.item_id, ''); } return;
      case 'conversation.item.input_audio_transcription.completed': if (e.usage?.seconds) ai.liveCost(e.usage.seconds / 60 * PRICE.minute); waiting.delete(e.item_id); if (ear?.parts.has(e.item_id)) { ear.parts.set(e.item_id, e.transcript); ear.onText(); } return;
      case 'conversation.item.input_audio_transcription.failed': waiting.delete(e.item_id); if (ear?.parts.has(e.item_id)) lost('busy'); return;   // words it can't check are never counted against you
      case 'error': {
        const c = e.error?.code || '';
        if (c === 'conversation_already_has_active_response') { if (job) { job.sent = false; if (!active) setTimeout(go, 250); } return; }   // it was already answering, so it says this next
        if (/credit|spend_limit|usage_limit|quota|billing/.test(`${c} ${e.error?.type}`)) return lost('credit');
        if (e.error?.type === 'server_error') return lost('busy');
        return;   // the rest are small, such as stopping an answer that had just ended
      }
    }
  }

  async function join() {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { throw Object.assign(new Error('microphone'), { code: e.name === 'NotAllowedError' ? 'not-allowed' : e.name === 'NotFoundError' ? 'audio-capture' : 'sound' }); }
    const still = () => { if (!open) { stream.getTracks().forEach(t => t.stop()); throw Object.assign(new Error('closed'), { code: 'closed' }); } }; still();
    mic(false);   // nothing is heard until Squire is ready to listen
    pc = new RTCPeerConnection(); stream.getAudioTracks().forEach(t => { pc.addTrack(t, stream); t.onended = () => lost('sound'); });
    pc.ontrack = e => { player.srcObject = e.streams[0]; player.play().catch(x => { if (x.name === 'NotAllowedError') lost('sound'); }); };
    channel = pc.createDataChannel('oai-events'); channel.onmessage = ({ data }) => { if (open) hear(JSON.parse(data)); };
    const ready = new Promise((ok, no) => { channel.onopen = () => { up = true; ok(); }; channel.onclose = () => { no(Object.assign(new Error('closed'), { code: 'busy' })); lost('busy'); }; }); ready.catch(() => {});
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') lost('busy'); };
    await pc.setLocalDescription(await pc.createOffer()); still();
    const answer = await ai.dial(pc.localDescription.sdp, speed); still();
    await pc.setRemoteDescription({ type: 'answer', sdp: answer }); await ready; still(); began = Date.now();
  }
  let late; const ready = Promise.race([join(), new Promise((_, no) => late = setTimeout(() => no(Object.assign(new Error('slow'), { code: 'busy' })), JOINING))])
    .catch(e => { const code = open ? e.code || 'sound' : 'closed'; close(); throw Object.assign(new Error('no call'), { code }); }).finally(() => clearTimeout(late));
  return {
    ready, close, hush, speak, busy, listenFor,
    /* A fact for Squire to know. It doesn't answer */
    tell: text => add({ type: 'message', role: 'system', content: [{ type: 'input_text', text }] }),
    /* It asked for a tool, but there's nothing to say */
    nothing() { if (owed) add({ type: 'function_call_output', call_id: owed, output: 'Okay. Say nothing.' }); owed = ''; },
    speaking: () => !!playing, said: () => [...words.values()].at(-1)?.trim() || '',
    /* chat: talk freely. recite: you say a verse, and Squire keeps still. interrupt: may you talk over Squire? */
    listen(to, interrupt = true) {
      interrupts = interrupt; mic(interrupt || !playing);
      if (mode !== to) { mode = to; expecting = 0; post({ type: 'session.update', session: { type: 'realtime', audio: { input: { turn_detection: TURNS[to] } } } }); }
    }
  };
}
