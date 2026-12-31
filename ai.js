// Squire's AI. This is the only file in the app that talks to it, and Squire works without it.
// It asks the relay in Sword Lab's own Supabase project, which holds the key. Grading never happens here.
import { AI_URL } from './config.js';

const url = AI_URL.trim(), WAIT = 3500, REST = 5 * 60000;   // how long Squire waits for words, and how long it stops asking after trouble
const memory = (key, value) => { try { if (value === undefined) return localStorage.getItem('swordlab-' + key); localStorage.setItem('swordlab-' + key, value); } catch {} };
export const available = !!url;   // false until the address is in config.js
export const code = value => memory('aicode', value) || '';
export const wanted = value => memory('ai', value === undefined ? undefined : value ? 'yes' : 'no') !== 'no';

let restUntil = 0, why = '', slow = 0, lately = [];
export const on = () => available && wanted() && !!code() && Date.now() >= restUntil;
const NOTES = {
  paused: 'Squire’s AI can’t be reached, so it’s using its built-in lines. The Supabase project may be paused.',
  limit: 'Squire’s AI has reached its limit for now, so it’s using its built-in lines.',
  busy: 'Squire’s AI is busy, so it’s using its built-in lines for a few minutes.',
  code: 'Squire’s AI didn’t accept the Lab code. Check it in Settings.',
  setup: 'Squire’s AI isn’t fully set up yet. The steps are in SETUP.md.',
  voicekey: 'OpenAI didn’t accept the key, or there isn’t one yet. Check the OPENAI_API_KEY secret in Supabase. Squire is using its built-in lines.',
  credit: 'OpenAI says your credits ran out or your spending limit was reached, so Squire is using its built-in lines.'
};
/* A short note when the AI isn't helping, or '' */
export const note = () => available && wanted() && code() && Date.now() < restUntil ? NOTES[why] : '';
export function wake() { restUntil = voiceRest = earRest = liveRest = 0; why = voiceWhy = ''; slow = voiceSlow = 0; }

async function send(what, wait, sound, whole) {
  const stop = AbortSignal.timeout(wait);
  let r; try { r = await fetch(url, { method: 'POST', signal: stop, headers: { 'Content-Type': 'application/json', 'x-lab-code': code() }, body: JSON.stringify(what) }); }
  catch (e) { throw Object.assign(new Error('no answer'), { code: stop.aborted ? 'slow' : 'paused' }); }
  if (r.ok && sound) return r.blob().catch(() => { throw Object.assign(new Error('no answer'), { code: stop.aborted ? 'slow' : 'paused' }); });
  const got = await r.json().catch(() => { throw Object.assign(new Error('no answer'), { code: stop.aborted ? 'slow' : 'paused' }); });
  // A paused project answers 540, or with something that didn't come from the relay
  if (!r.ok) throw Object.assign(new Error('refused'), { reply: got.code, code: r.status === 540 ? 'paused' : got.code === 'stranger' || got.code === 'bad' ? 'setup' : NOTES[got.code] ? got.code : 'paused' });
  return whole ? got : String(got.line || '');
}
/* Asks for one line. Gives back '' if it isn't usable, so Squire says its own */
async function ask(what) {
  const line = tidyLine(await careful(what, WAIT) || '');
  if (!line || !fits(line, what)) return '';
  lately = [...lately, line].slice(-3); return line;
}
/* Sends a request, and stops asking for a while after trouble. Gives back null if there's no answer */
async function careful(what, wait, whole) {
  if (!on()) return null;
  try { const got = await send(what, wait, false, whole); slow = 0; return got; }
  catch (e) {
    // The relay from before Squire understood requests. Its other work still goes on
    if (e.reply === 'bad' && what.kind === 'talk') { old = true; return null; }
    // One slow answer is nothing. Two in a row means it's having trouble
    if (e.code === 'slow' && ++slow < 2) return null;
    why = e.code === 'slow' ? 'busy' : e.code; slow = 0; restUntil = Date.now() + REST; return null;
  }
}
/* What did you ask for? texts: the verses, to make sure the AI doesn't quote them */
let old = false;
export async function request(facts, texts) {
  if (old) return null;
  const got = await careful({ kind: 'talk', ...facts }, 6000, true); if (!got?.do) return null;
  const line = tidyLine(String(got.line || '')), said = plain(line), quotes = texts.some(t => { const w = plain(t).split(' '); return w.some((_, i) => i + 4 <= w.length && inside(w.slice(i, i + 4).join(' '), said)); });
  return { do: String(got.do), verses: Array.isArray(got.verses) ? got.verses.filter(Number.isInteger) : [], line: line.length > 160 || /[\d“”"]/.test(line) || quotes ? '' : line };
}
export const reaction = facts => ask({ kind: 'reaction', ...facts, lately });
export const hint = facts => ask({ kind: facts.word ? 'word' : 'idea', ...facts });
/* For the button in Settings. Uses one of the day's turns */
export async function check() {
  wake();
  try { await send({ kind: 'check' }, 12000); return ''; } catch (e) { return e.code === 'slow' ? NOTES.busy : NOTES[e.code]; }
}

/* ---------- Squire's voice ----------
   OpenAI speaks the line, and a copy is kept on this device so a repeated line plays at once and costs nothing.
   Trouble here never stops the AI's words, and Squire uses this device's own voice instead */
// The names shown in Settings. Change the ones on the right freely. The ones on the left are OpenAI's own, and have to stay as they are.
// The first four sound like women and the next four like men. Marin and Cedar are the ones OpenAI recommends
export const VOICE_NAMES = { marin: 'Mary', coral: 'Sarah', sage: 'Ruth', shimmer: 'Esther', cedar: 'David', ash: 'Joshua', ballad: 'Peter', echo: 'Paul' };
const UNLISTED = ['verse', 'alloy'];   // these still work, but only show in the list if you'd already chosen one
export const VOICES = [...Object.keys(VOICE_NAMES), ...UNLISTED], titled = name => VOICE_NAMES[name] || name[0].toUpperCase() + name.slice(1);
export const voiceName = value => { const v = memory('aivoice', value) || ''; return available && VOICES.includes(v) ? v : ''; };
const KEPT = 120, DEVICE = ' Squire is using this device’s voice.', VOICE_NOTES = {
  paused: 'The AI voice can’t be reached. The Supabase project may be paused.' + DEVICE, limit: 'The AI voice has reached today’s limit.' + DEVICE, busy: 'The AI voice is slow right now.' + DEVICE,
  code: 'The AI voice needs your Lab code. Check it in Settings.' + DEVICE, setup: 'The AI voice isn’t fully set up yet. The steps are in SETUP.md.' + DEVICE,
  bad: 'The relay in Supabase doesn’t know this voice yet. Send it again with: supabase functions deploy squire', voicekey: 'OpenAI didn’t accept the key, or there isn’t one yet. Check the OPENAI_API_KEY secret in Supabase.' + DEVICE,
  credit: 'OpenAI says your credits ran out or your spending limit was reached.' + DEVICE, differs: 'OpenAI didn’t say that line exactly.' + DEVICE
};
let voiceRest = 0, voiceWhy = '', voiceSlow = 0; const coming = new Map(), wrong = new Set();
export const voiceNote = () => voiceName() ? !code() ? VOICE_NOTES.code : Date.now() < voiceRest ? VOICE_NOTES[voiceWhy] : '' : '';
const shelf = () => caches.open('swordlab-voice');
async function make(text, name, at) {
  try {
    const c = await shelf().catch(() => null), saved = await c?.match(at);
    if (saved) { const b = await saved.blob(); await c.delete(at); c.put(at, new Response(b)).catch(() => {}); return b; }   // moves to the end, so the least used go first
    if (!code() || Date.now() < voiceRest || text.length > 600) return null;
    const b = await send({ kind: 'say', text, voice: name }, 28000, true); if (!b.size) return null;
    if (c) (async () => { await c.put(at, new Response(b)); const all = await c.keys(); for (const old of all.slice(0, Math.max(0, all.length - KEPT))) await c.delete(old); })().catch(() => {});
    return b;
  } catch (e) {
    const what = VOICE_NOTES[e.reply] ? e.reply : e.code === 'slow' ? 'busy' : e.code || 'busy';
    if (what === 'differs') { wrong.add(at); return null; }   // only this line
    voiceWhy = what; voiceRest = Date.now() + REST; return null;
  }
}
/* Gives back the sound of a line, or null if this device's voice should say it. A slow one is still kept for next time */
export async function sound(text, patience = 5000) {
  const name = voiceName(); if (!name) return null;
  const at = `${location.origin}/voice/${name}/${encodeURIComponent(text)}`; if (wrong.has(at)) return null;
  if (!coming.has(at)) coming.set(at, make(text, name, at).finally(() => coming.delete(at)));
  let timer; const late = Symbol(), got = await Promise.race([coming.get(at), new Promise(r => timer = setTimeout(() => r(late), patience))]); clearTimeout(timer);
  if (got !== late) { if (got) voiceSlow = 0; return got; }
  if (++voiceSlow > 2) { voiceSlow = 0; voiceWhy = 'busy'; voiceRest = Date.now() + REST; }
  return null;
}

/* ---------- Listening with OpenAI ----------
   The relay gives a pass that works for ten minutes. It's kept in memory only. Trouble here means Chrome listens instead */
export const earChosen = value => memory('aiear', value === undefined ? undefined : value ? 'yes' : 'no') === 'yes';
let earRest = 0, earWhy = '', ticket = null;
const EAR_NOTES = { ...VOICE_NOTES, differs: '', sound: 'This browser couldn’t send the microphone to OpenAI.', bad: 'The relay in Supabase doesn’t know how to listen yet. Send it again with: supabase functions deploy squire' };
export const hearing = () => available && earChosen() && !!code() && Date.now() >= earRest && !!navigator.mediaDevices?.getUserMedia && 'AudioWorkletNode' in window;
export function deaf(why) { ticket = null; earWhy = EAR_NOTES[why] ? why : 'busy'; earRest = Date.now() + REST; }
export const earNote = () => available && earChosen() ? !code() ? 'Listening with OpenAI needs your Lab code. Chrome is listening for now.' : Date.now() < earRest ? EAR_NOTES[earWhy].replace('The AI voice', 'Listening with OpenAI').replace(DEVICE, '') + ' Chrome is listening for now.' : '' : '';
export const earTrouble = e => /credit|spend_limit|usage_limit|quota|billing/.test(`${e?.code} ${e?.type}`) ? 'credit' : 'busy';
let asking;
export const earPass = () => ticket && ticket.until * 1000 - Date.now() > 60000 ? Promise.resolve(ticket.pass) : asking ||= getPass().finally(() => asking = null);
async function getPass() {
  try { const got = await send({ kind: 'listen' }, 12000, false, true); if (!got.pass) throw Object.assign(new Error(), { code: 'busy' }); ticket = got; return got.pass; }
  catch (e) { throw new Error(EAR_NOTES[e.reply] ? e.reply : e.code === 'slow' ? 'busy' : e.code || 'busy'); }
}

/* ---------- Talking live ----------
   One open conversation with OpenAI, in live.js. Trouble here means Squire goes back to its usual way of talking */
export const liveChosen = value => memory('ailive', value === undefined ? undefined : value ? 'yes' : 'no') === 'yes';
let liveRest = 0, liveWhy = '';
const LIVE_NOTES = { ...EAR_NOTES, sound: 'This browser couldn’t open a live conversation.', unheard: 'OpenAI couldn’t write down what you said.', bad: 'The relay in Supabase doesn’t know live conversations yet. Send it again with: supabase functions deploy squire' };
export const live = () => available && liveChosen() && !!code() && Date.now() >= liveRest && !!navigator.mediaDevices?.getUserMedia && 'RTCPeerConnection' in window;
export function liveDown(why) { liveWhy = LIVE_NOTES[why] ? why : 'busy'; liveRest = Date.now() + REST; }
export const liveNote = () => available && liveChosen() ? !code() ? 'Talking live needs your Lab code. Squire is talking the usual way for now.' : Date.now() < liveRest ? LIVE_NOTES[liveWhy].replace('The AI voice', 'Talking live').replace(DEVICE, '') + ' Squire is talking the usual way for now.' : '' : '';
export async function dial(sdp, speed) {
  try { const got = await send({ kind: 'call', sdp, voice: voiceName() || 'marin', speed }, 14000, false, true); if (!got.sdp) throw Object.assign(new Error(), { code: 'busy' }); return got.sdp; }
  catch (e) { throw Object.assign(new Error('no call'), { code: LIVE_NOTES[e.reply] ? e.reply : e.code === 'slow' ? 'busy' : e.code || 'busy' }); }
}
/* The voice OpenAI says it used in the last live conversation, for Settings */
export const liveVoice = value => memory('livevoice', value) || '';
/* About what live conversations have cost on this device this month, in dollars. It's worked out from OpenAI's December 2026 prices */
export function liveCost(more = 0) {
  const month = new Date().toISOString().slice(0, 7); let kept; try { kept = JSON.parse(memory('livecost')); } catch {}
  const total = (kept?.month === month ? kept.total : 0) + more; if (more) memory('livecost', JSON.stringify({ month, total })); return total;
}

/* Gets a line ready before it's needed */
export const prepare = text => { sound(text, 30000).catch(() => {}); };
export const forgetWrong = () => wrong.clear();

/* ---------- Making sure the AI keeps to the facts ---------- */
export const tidyLine = s => s.replace(/[*_#`]+/g, '').replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/\s+/g, ' ').trim();
const plain = s => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const inside = (part, whole) => ` ${whole} `.includes(` ${part} `);
const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
export function fits(line, f) {
  if (line.length < 3 || line.length > 260) return false;
  const said = plain(line), verse = plain(f.text || '');
  // Anything in quotation marks has to come from the verse, or be what you said
  for (const [, q] of line.matchAll(/[“"]([^”"]+)[”"]/g)) if (!inside(plain(q), verse) && !inside(plain(q), plain(`${f.said || ''} ${(f.extra || []).join(' ')} ${f.word || ''}`))) return false;
  if (f.kind === 'reaction') {
    if (!f.perfect && /\b(perfect(ly)?|word for word|flawless(ly)?|spot on|nailed|no mistakes|(every|all the) (single )?words?)\b/.test(said)) return false;
    if (f.perfect && /\b(almost|nearly|not quite|so close|try again)\b/.test(said)) return false;
    if (f.perfect && !f.tricky && /\b(missed|slipped|mistakes?)\b/.test(said)) return false;
    if (!f.memorized && /\bmemorized\b/.test(said)) return false;
    if (!f.perfect) for (const [, n] of said.matchAll(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) (?:(?:little|small|tiny|missed) )?words?\b/g)) if ((+n || NUMBERS.indexOf(n)) !== f.slips) return false;
    return true;
  }
  if (f.kind === 'word' && !inside(plain(f.word), said)) return false;
  // A hint can't give away a run of the verse
  const w = verse.split(' '), run = Math.min(3, w.length);
  for (let i = 0; i + run <= w.length; i++) if (inside(w.slice(i, i + run).join(' '), said)) return false;
  return f.kind === 'word' || !inside(w.slice(0, 2).join(' '), said);
}
