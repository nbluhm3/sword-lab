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
  setup: 'Squire’s AI isn’t fully set up yet. The README has the steps.'
};
/* A short note when the AI isn't helping, or '' */
export const note = () => available && wanted() && code() && Date.now() < restUntil ? NOTES[why] : '';
export function wake() { restUntil = 0; why = ''; slow = 0; }

async function send(what, wait, sound) {
  const stop = AbortSignal.timeout(wait);
  let r; try { r = await fetch(url, { method: 'POST', signal: stop, headers: { 'Content-Type': 'application/json', 'x-lab-code': code() }, body: JSON.stringify(what) }); }
  catch (e) { throw Object.assign(new Error('no answer'), { code: stop.aborted ? 'slow' : 'paused' }); }
  if (r.ok && sound) return r.blob().catch(() => { throw Object.assign(new Error('no answer'), { code: stop.aborted ? 'slow' : 'paused' }); });
  const got = await r.json().catch(() => { throw Object.assign(new Error('no answer'), { code: stop.aborted ? 'slow' : 'paused' }); });
  // A paused project answers 540, or with something that didn't come from the relay
  if (!r.ok) throw Object.assign(new Error('refused'), { reply: got.code, code: r.status === 540 ? 'paused' : got.code === 'stranger' || got.code === 'bad' ? 'setup' : NOTES[got.code] ? got.code : 'paused' });
  return String(got.line || '');
}
/* Asks for one line. Gives back '' if it isn't usable, so Squire says its own */
async function ask(what) {
  if (!on()) return '';
  try {
    const line = tidyLine(await send(what, WAIT)); slow = 0;
    if (!fits(line, what)) return '';
    lately = [...lately, line].slice(-3); return line;
  } catch (e) {
    // One slow answer is nothing. Two in a row means it's having trouble
    if (e.code === 'slow' && ++slow < 2) return '';
    why = e.code === 'slow' ? 'busy' : e.code; slow = 0; restUntil = Date.now() + REST; return '';
  }
}
export const reaction = facts => ask({ kind: 'reaction', ...facts, lately });
export const hint = facts => ask({ kind: facts.word ? 'word' : 'idea', ...facts });
/* For the button in Settings. Uses one of the day's turns */
export async function check() {
  wake();
  try { await send({ kind: 'check' }, 12000); return ''; } catch (e) { return e.code === 'slow' ? NOTES.busy : NOTES[e.code]; }
}

/* The voice test in Settings. Gives back a sound, or throws a message to show. Trouble here doesn't stop Squire's words */
export async function speech(text, voice, model) {
  try { return await send({ kind: 'say', text, voice, model }, 30000, true); }
  catch (e) { throw new Error(e.reply === 'bad' ? 'The relay in Supabase doesn’t know about voices yet. Send it again with: supabase functions deploy squire' : e.code === 'limit' ? 'The free limit was reached. Try again later, or look at your limits in Google AI Studio.' : e.code === 'slow' || e.code === 'busy' ? 'Gemini didn’t answer this time. Try again in a minute.' : NOTES[e.code]); }
}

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
