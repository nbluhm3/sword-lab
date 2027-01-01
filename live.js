// A live, two-way conversation with Squire, using OpenAI. You can talk over each other, like on a phone call.
// The sound goes straight between this device and OpenAI. This file only runs the call. squire.js decides what happens in it, and what was right.
import * as ai from './ai.js';
import { unheard, loudness } from './talk.js';

const JOINING = 15000, LAST_WORDS = 4000, BREATH = 1500, NO_ANSWER = 10000;   // how long to wait for the call to start, and for the last words of a verse. A gap that starts a new stretch of speech. How long to wait for OpenAI to do what it was asked
// In a chat, OpenAI judges when you've finished, and Squire answers by itself. Nothing is written down.
// While you recite, Squire never answers by itself. The words arrive as you say them, and squire.js decides when you've finished.
// Over a call like this one, OpenAI only writes down words with this model, and it needs turn_detection off. These replace what the relay asked for
const HEARD = 'One person saying a passage from memory, with long pauses. They may also ask their study partner something. Some words may be wrong, repeated or left out. Write exactly what was said, and don\u2019t correct it.';
const MODES = {
  chat: { transcription: null, turn_detection: { type: 'semantic_vad', eagerness: 'auto', create_response: true, interrupt_response: true } },
  recite: { transcription: { model: 'gpt-live-transcribe', languages: ['en'], prompt: HEARD }, turn_detection: null }
};
// Dollars for a million tokens, and for a minute of writing down what was said
const PRICE = { textIn: .6, textKept: .06, soundIn: 10, soundKept: .3, textOut: 2.4, soundOut: 20, minute: .017 };
function cost(u = {}) {
  const i = u.input_token_details || {}, k = i.cached_tokens_details || {}, o = u.output_token_details || {}, n = x => x || 0;
  return ((n(i.text_tokens) - n(k.text_tokens)) * PRICE.textIn + n(k.text_tokens) * PRICE.textKept + (n(i.audio_tokens) - n(k.audio_tokens)) * PRICE.soundIn + n(k.audio_tokens) * PRICE.soundKept + n(o.text_tokens) * PRICE.textOut + n(o.audio_tokens) * PRICE.soundOut) / 1e6;
}

/* onTurn(who): you, squire or quiet, whenever that changes. onWords(text): what Squire is saying, as it says it.
   onAsk(tool, details): Squire wants the app to do something. onLost(code): the call ended by itself */
export function startCall({ speed = 1, onTurn, onWords, onAsk, onLost }) {
  let open = true, up = false, pc, channel, stream, mode = '', interrupts = true, began = Date.now();
  let active = '', playing = '', talking = false, expecting = 0, owed = '', job = null, jobs = 0, ear = null, unread = false, sounds, watching, changing, muted = 0; const deaf = unheard();   // unread: words not yet committed. changing: waiting for OpenAI to confirm a new way of listening. active: the answer being made. playing: the one being heard. owed: a tool waiting for its result
  const words = new Map(), commits = [], old = new Set(), player = new Audio(); player.autoplay = true;   // words: what Squire said in each answer.
  const post = m => { if (up && open) channel.send(JSON.stringify(m)); }, add = item => post({ type: 'conversation.item.create', item });
  const mic = on => stream?.getAudioTracks().forEach(t => t.enabled = on);
  const busy = () => talking || !!active || !!playing || Date.now() < expecting;
  function close() {
    if (!open) return;
    open = false; clearInterval(watching); clearTimeout(changing); sounds?.close().catch(() => {}); ear?.done?.(); stream?.getTracks().forEach(t => t.stop()); player.pause(); player.srcObject = null;
    try { channel?.close(); pc?.close(); } catch {} settle('lost');
  }
  function lost(code) { if (!open) return; const live = up; close(); if (live) onLost(Date.now() - began > 55 * 60000 ? '' : code); }   // a call can last an hour, and then a new one is fine

  /* ---------- Squire's turns ---------- */
  function settle(how) { const j = job; if (!j) return; job = null; clearTimeout(j.timer); j.done(how); }
  function go() {
    if (!job || job.sent || active) return;
    if (!job.told) { owed ? add({ type: 'function_call_output', call_id: owed, output: job.brief }) : add({ type: 'message', role: 'system', content: [{ type: 'input_text', text: job.brief }] }); owed = ''; job.told = true; }
    const j = job; clearTimeout(j.timer); j.timer = setTimeout(() => { if (job === j && !j.id) lost('busy'); }, NO_ANSWER);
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
    if (spoke) { const wait = 4000 + (words.get(r.id) || '').length * 95 / speed; const t = setTimeout(() => heardOut(r.id, 'done'), wait); if (mine) { clearTimeout(job.timer); job.timer = t; } }
    else if (mine) settle('done');
    go();
  }

  /* ---------- What you say while reciting ----------
     The words come in one long stretch, until this asks for the final version by "committing" it */
  function commit(claim) { commits.push(claim || null); unread = false; post({ type: 'input_audio_buffer.commit' }); }
  function listenFor(onText) {
    if (unread) commit();   // words from before belong to whoever was listening then
    const me = ear = { parts: new Map(), split: 0, at: 0, onText: () => onText(text()) }, mine = () => ear === me, text = () => [...me.parts.values()].join(' ').replace(/\s+/g, ' ').trim();
    me.text = text; deaf.words();
    return {
      text,
      // The latest stretch of speech, apart from what came before it
      last: () => { const t = text(); return { before: t.slice(0, me.split).trim(), now: t.slice(me.split).trim() }; },
      close() { if (mine()) ear = null; },
      // Asks for the final words. Then Squire forgets the sound of it, so it can only go by what the app says was right
      async finish() {
        if (!mine()) return text();
        await new Promise(r => setTimeout(r, 150)); if (!mine()) return text();   // the last sound is still on its way
        mic(false);
        if (unread) await new Promise(done => { me.done = done; setTimeout(done, LAST_WORDS); commit(me); });
        if (mine()) ear = null; mic(true); return text();
      }
    };
  }
  function committed(id) {
    const claim = commits.shift(); if (claim === undefined) return;   // OpenAI did this one by itself, in a chat
    post({ type: 'conversation.item.delete', item_id: id });
    if (claim) claim.item = id; else { old.add(id); ear?.parts.delete(id); }
  }
  function written(id, t, final) {
    if (old.has(id)) return;
    const to = ear; if (!to) return; deaf.words();
    if (final) { if (t.trim()) to.parts.set(id, t); to.done?.(); return; }
    if (Date.now() - to.at > BREATH) to.split = to.text().length; to.at = Date.now();
    unread = true; to.parts.set(id, (to.parts.get(id) || '') + t);
    if (job && playing && interrupts && to.text().split(' ').length > 1) hush();   // you started before Squire was done
    to.onText();
  }
  /* If you're clearly talking and no words come, it's better to say so than to keep you waiting */
  function watch() {
    try {
      const c = sounds = new AudioContext(), track = stream.getAudioTracks()[0], look = c.createAnalyser(), wave = new Float32Array(1024); look.fftSize = 1024; c.createMediaStreamSource(stream).connect(look); c.resume().catch(() => {});
      watching = setInterval(() => { 
        if (mode !== 'recite' || !ear || playing) { muted = 0; return; }
        if (c.state === 'suspended') c.resume().catch(() => {});
        if ((muted = track?.muted ? muted + 200 : 0) > 3000) return lost('sound');   // the phone gave the microphone to something else
        look.getFloatTimeDomainData(wave); if (deaf.sound(loudness(wave), 200)) lost('unheard');
      }, 200);
    } catch {}
  }

  function hear(e) {
    switch (e.type) {
      case 'session.created': case 'session.updated': { if (e.type === 'session.updated') clearTimeout(changing); const v = e.session?.audio?.output?.voice; if (typeof v === 'string' && v) ai.liveVoice(v); return; }
      case 'response.created': active = e.response.id; expecting = 0; words.set(active, ''); if (job && e.response.metadata?.job === String(job.n)) job.id = active; return;
      case 'response.output_audio_transcript.delta': words.set(e.response_id, (words.get(e.response_id) || '') + e.delta); return onWords(words.get(e.response_id).trim());
      case 'response.done': return answered(e.response);
      case 'output_audio_buffer.started': playing = e.response_id; if (!interrupts) mic(false); return onTurn('squire');
      case 'output_audio_buffer.stopped': return heardOut(e.response_id, 'done');
      case 'output_audio_buffer.cleared': return heardOut(e.response_id, 'cut');
      case 'input_audio_buffer.speech_started': talking = true; return onTurn('you');
      case 'input_audio_buffer.speech_stopped': talking = false; expecting = Date.now() + 3000; return;
      case 'input_audio_buffer.committed': talking = false; return committed(e.item_id);
      case 'conversation.item.input_audio_transcription.delta': return written(e.item_id, e.delta || '');
      case 'conversation.item.input_audio_transcription.completed': if (e.usage?.seconds) ai.liveCost(e.usage.seconds / 60 * PRICE.minute); return written(e.item_id, e.transcript || '', true);
      case 'conversation.item.input_audio_transcription.failed': return old.has(e.item_id) || !ear ? undefined : lost('unheard');   // words it can't check are never counted against you
      case 'error': {
        const c = e.error?.code || '';
        if (c === 'input_audio_buffer_commit_empty') { commits.shift()?.done(); return; }
        if (e.error?.event_id?.startsWith('mode')) return lost('unheard');   // it wouldn't change how it listens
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
    await pc.setRemoteDescription({ type: 'answer', sdp: answer }); await ready; still(); began = Date.now(); watch();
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
      if (mode !== to) { mode = to; expecting = 0; talking = unread = false; post({ type: 'input_audio_buffer.clear' }); clearTimeout(changing); changing = setTimeout(() => lost('unheard'), NO_ANSWER); post({ type: 'session.update', event_id: 'mode-' + ++jobs, session: { type: 'realtime', audio: { input: MODES[to] } } }); }
    }
  };
}
