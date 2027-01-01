// Squire, the voice companion. It's a conversation: Squire speaks first, listens, and keeps a round moving. Tapping the knight interrupts, pauses or carries on.
// Results count the same way as typing a verse. The code decides what was right. The AI may only word things, and the lines here are used without it.
// Talking live (in Settings) keeps all of that, but Squire finds its own words, and you can chat in between. Each live part here is next to the usual one.
import { check, place, endRef, phrases, mayMishear } from './match.js';
import { spoken, firstLetters } from './words.js';
import { openThemes } from './themes.js';
import { knight, segments, clock as minutesLeft } from './look.js';
import { makeQuiz, judge, andList } from './questions.js';
import { dayName, known, due, step, slipped as slippedLately, STEPS } from './progress.js';
import * as voice from './voice.js';
import * as ai from './ai.js';
import { openBestEar } from './listen.js';
import { understand, wise, named as playlist } from './wishes.js';
import { startCall } from './live.js';
import { canTalk, openEar, aside, command, whileReciting, withoutEcho, echoed, interrupts } from './talk.js';

const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';
// How long a silence ends your turn, in thousandths of a second. Reciting gets much longer, because remembering takes time
const PAUSE = { command: 700, complete: 1000, reference: 2300, talking: 2000, answering: 4000, reciting: 10000, silent: 25000, greeting: 8000, result: 12000, gap: 2000 };
let app, session = null, chat = null, recap = null, held = null, loaded = false, onScreen = false, turn = 0, ear, timer, lock, orb;   // held: a session you left partway. turn: changes whenever Squire moves on, so older steps stop
const $ = id => document.getElementById(id);
// The choices in Settings. They stay on this device, because each phone has its own voices
export const interrupting = () => app.memory('interrupt') !== 'no';
const startsTalking = () => app.memory('squirestart') !== 'no', autoListen = () => app.memory('autolisten') !== 'no', hintsOn = () => app.memory('hints') !== 'no', minutes = () => session?.mins ?? usualMinutes();
/* The usual quiz length, for Squire and quiet quizzes. Five minutes until you choose. 0 is no limit */
export const usualMinutes = () => { const m = app.memory('squirelength'); return m === null || m === undefined ? 5 : +m || 0; };
const how = () => ({ voice: app.memory('squirevoice') || '', rate: { slow: .75, fast: 1.2 }[app.memory('squirespeed')] || .95 });
const say = (text, begun) => voice.say(text, { ...how(), sound: ai.voiceName() ? ai.sound : null, begun });
function setupChoices() {
  const tick = (id, key, on) => { const c = $(id); c.checked = on(); c.onchange = () => { app.memory(key, c.checked ? 'yes' : 'no'); $('interrupt').disabled = !autoListen(); }; };
  const tellLive = () => { const c = ai.liveCost(), v = ai.liveVoice(); $('livestate').textContent = join([ai.liveNote(), ai.liveChosen() && !ai.voiceName() ? `Talking live can’t use this device’s voice, so it uses ${ai.titled('marin')}, a woman’s voice. To change it, pick any voice from Mary to Paul.` : '', v ? `The last live conversation used ${ai.titled(v)}.` : '', c >= .005 ? `Talking live has cost about $${c.toFixed(2)} on this device this month.` : '']); };
  $('livebox').hidden = !ai.available; $('ailive').checked = ai.liveChosen(); $('ailive').onchange = () => { ai.liveChosen($('ailive').checked); ai.wake(); tellLive(); if (!$('ailive').checked) hangUp(); }; $('settings').addEventListener('click', tellLive);
  tick('squirestart', 'squirestart', startsTalking); tick('interrupt', 'interrupt', interrupting); tick('autolisten', 'autolisten', autoListen); tick('allowhints', 'hints', hintsOn); $('interrupt').disabled = !autoListen();
  app.choices($('squirespeed'), [['slow', 'Slower'], ['', 'Normal'], ['fast', 'Faster']], ['slow', 'fast'].find(s => s === app.memory('squirespeed')) || '', s => app.memory('squirespeed', s));
  app.choices($('squirelength'), [['5', '5 min'], ['10', '10 min'], ['15', '15 min'], ['', 'No limit']], usualMinutes() ? String(usualMinutes()) : '', s => { app.memory('squirelength', s); app.changed(); });
  const pick = $('squirevoice'), fill = () => {
    const list = voice.voices(), chosen = app.memory('squirevoice') || '', made = ai.voiceName(), ours = ai.available ? ai.VOICES.filter(n => ai.VOICE_NAMES[n] || n === made) : [], names = voice.shortNames(list, ours.map(ai.titled));
    pick.replaceChildren(new Option('Automatic', ''), ...ours.map(n => new Option(ai.titled(n), 'openai:' + n)), ...list.map((v, i) => new Option(names[i], v.voiceURI)));
    pick.value = made ? 'openai:' + made : list.some(v => v.voiceURI === chosen) ? chosen : ''; pick.disabled = !ai.available && list.length < 2; $('novoices').hidden = ai.available || list.length !== 1; $('voiceinfo').hidden = !ai.available;
  };
  $('aibox').hidden = !ai.available; $('useai').checked = ai.wanted(); $('aicode').value = ai.code();
  $('useai').onchange = () => { ai.wanted($('useai').checked); ai.wake(); draw(); }; $('aicode').onchange = () => { ai.code($('aicode').value.trim()); ai.wake(); $('aistate').textContent = ''; $('earstate').textContent = ai.earNote(); };
  $('aicheck').onclick = async () => {
    $('aicode').onchange(); const say = t => $('aistate').textContent = t; if (!ai.code()) return say('Type your Lab code first.');
    $('aicheck').disabled = true; say('Checking…'); say(await ai.check() || 'It works. Squire’s AI is ready.'); $('aicheck').disabled = false;
  };
  $('earbox').hidden = !ai.available; const tellEar = () => $('earstate').textContent = ai.earNote();
  $('aiear').checked = ai.earChosen(); $('aiear').onchange = () => { ai.earChosen($('aiear').checked); ai.wake(); tellEar(); }; $('settings').addEventListener('click', tellEar);
  fill(); window.speechSynthesis?.addEventListener?.('voiceschanged', fill); $('settings').addEventListener('click', fill);
  let trying = false;
  const sample = async () => {
    const tell = t => $('voicestate').textContent = t, line = 'Hi, I’m Squire. Let’s practice together.', began = performance.now(), made = ai.voiceName(); trying = true; tell('');
    if (!made) return say(line);
    $('aicode').onchange(); ai.forgetWrong(); if (!ai.code()) tell('Type your Lab code under AI and cost to use this voice.'); else tell('Asking OpenAI…');
    voice.say(line, { ...how(), sound: t => ai.sound(t, 12000), begun: kind => { if (ai.voiceName() === made && ai.code()) tell(kind === 'recording' ? `Started after ${((performance.now() - began) / 1000).toFixed(1)} seconds.` : ai.voiceNote() || 'OpenAI didn’t answer this time, so this is the device’s voice.'); } });
  };
  pick.onchange = () => { const [, made] = pick.value.split('openai:'); ai.voiceName(made || ''); if (!made) app.memory('squirevoice', pick.value); ai.wake(); newVoice(); tellLive(); sample(); }; $('squiretest').onclick = () => { ai.wake(); sample(); };
  $('panel').addEventListener('close', () => { if (trying) voice.hush(); trying = false; $('voicestate').textContent = ''; });
}

export function setupSquire(tools) {
  app = tools; draw(); setupChoices();
  // Never keeps listening behind another screen, or while the phone is locked. After that it waits for a tap
  document.addEventListener('visibilitychange', () => { if (document.hidden) session ? rest() : chat && !['paused', 'problem'].includes(chat.state) && pauseChat('', true); });
}
export function squireShown(on) {
  if (on === onScreen) return;
  onScreen = on; if (!app) return;
  if (on) return arrive();
  if (session) { rest(); clock(false); held = session; }   // so you can pick up where you left off
  hushAll(); awake(false); session = chat = recap = null; draw();
}
/* Squire speaks first, unless that's turned off. A moment's wait lets "Practice with Squire" go straight to the verse */
function arrive() {
  recap = null; chat = fresh(); draw();
  if (!canTalk || !loaded || !startsTalking()) return;
  hushAll(); const me = turn; timer = setTimeout(() => { if (me === turn) greet(); }, 60);
}
/* Your verses changed. Carry on, unless the current one is gone */
export function squireVerses() {
  if (!loaded) { loaded = true; if (ai.voiceName() && startsTalking() && !live()) ai.prepare(sayable(hello().line, [])); if (onScreen) return session ? undefined : arrive(); }
  if (!session) return draw();
  if (verse()) return;
  session.q = null; session.list = session.list.filter(find);
  if (session.at >= session.list.length) return finish('end');
  onScreen && !document.hidden && session.state !== 'rest' ? ask() : (session.then = ask, session.state = 'rest', draw());
}
const find = id => app.verses().find(v => v.id === id);
const verse = () => find(session.q ? session.q.id : session.list[session.at]);   // q: the quick question being asked, if any
const showing = () => session?.state === 'result' || session?.state === 'answer';
const inRound = () => session.list.length > 1;   // several verses: Squire keeps things moving by itself
/* References the way they're said out loud */
const sayable = (line, refs) => [...new Set(refs)].filter(Boolean).sort((a, b) => b.length - a.length).reduce((t, r) => t.replaceAll(r, spoken(r)), line);
const opts = v => ({ aloud: true, ref: v.data.ref, also: v.data.also || [] });
const join = parts => parts.filter(Boolean).join(' ');

/* ---------- Taking turns ---------- */
function hushAll() { turn++; if (session) session.thinking = session.opening = false; clearTimeout(timer); ear?.close(); ear = null; voice.hush(); call?.hush(); }
function awake(on) {   // keeps the screen on while you talk together
  if (!on) hangUp();   // a live conversation ends too, so it never listens or costs anything while you're away
  if (!on) { lock?.then(l => l?.release()).catch(() => {}); lock = null; }
  else lock ||= navigator.wakeLock?.request('screen').catch(() => null);
}
function to(state) { session.state = state; clock(!['rest', 'problem', 'ready'].includes(state)); draw(); scrollTo(0, 0); }
/* Counts only the time you're really practicing, for the session length */
function clock(on) { if (!on) session.held ||= Date.now(); else if (session.held) { session.began += Date.now() - session.held; session.held = 0; } }
const timeUp = () => { const m = minutes(); return m > 0 && (session.held || Date.now()) - session.began >= m * 6e4; };

/* Says the parts in order. If the OpenAI voice can't do one, this device's voice says that and the rest. false: the phone won't play sound yet */
async function sayAll(parts, wanted, begun) {
  if (!ai.voiceName()) return say(join(parts), begun);
  parts.slice(1).forEach(ai.prepare); let kind = '';
  for (let i = 0; i < parts.length && wanted(); i++) {
    if (kind === 'device') return voice.say(join(parts.slice(i)), how());
    if (await say(parts[i], k => { kind = k; begun?.(); }) === false) return false;
  }
}
/* Says one line, then calls after(). The microphone may already be open so you can talk over it.
   Not with an OpenAI voice: on a phone, the microphone can pause the sound, or hear Squire and take it for you.
   A list of parts is said one after another, so an OpenAI voice can start on the first while the others get ready */
function speak(line, after, state = 'talk', brief = '', exact = []) { return live() ? speakLive(line, after, state, brief, exact) : speakLine(line, after, state); }
async function speakLine(line, after, state) {
  hushAll(); awake(true);
  const parts = [line].flat().filter(Boolean), aloud = t => sayable(t, [verse()?.data.ref, ...(session.q?.refs || [])]);
  const me = turn, loud = session.loud = aloud(join(parts)); let began = Date.now();
  session.line = join(parts); session.after = after; session.speaking = true; to(state);
  if (autoListen() && interrupting() && !session.oneAtATime && !ai.voiceName() && !ai.hearing()) ear = openEar({ onText: t => { if (me === turn && session.speaking && interrupts(t, loud)) cutIn(); else if (me === turn && !session.speaking) session.onText?.(t); }, onTrouble: code => { if (me !== turn) return; ear = null; if (!session.speaking) session.onTrouble?.(code); } });
  const withEar = !!ear; if (autoListen() && ai.hearing()) ai.earPass().catch(() => {});   // so listening can start right away
  const went = await sayAll(parts.map(aloud), () => me === turn && session.speaking, () => began = Date.now());
  if (me !== turn || !session.speaking) return;
  if (went === false) { session.speaking = false; return rest(BLOCKED, () => speak(line, after, state)); }
  // If the open microphone seems to choke the voice, take strict turns for the rest of this session
  if (withEar && Date.now() - began > 4000 + loud.length * 150 * .95 / how().rate) session.oneAtATime = true;
  session.speaking = false; after();
}
/* Shows where things stand while the AI finds its words. Falls back to the built-in line, and gives null if you moved on */
async function wording(asking, state, built) {
  hushAll(); const me = turn; session.thinking = true; to(state);
  const line = await asking();
  if (me !== turn || !session) return null;
  session.thinking = false; return line || built;
}
/* You talked over Squire, or tapped Squire */
function cutIn() {
  if (!session?.speaking) return call?.hush();   // it was only chatting
  session.speaking = false; call?.hush(); voice.hush(); session.after(true);
}
/* Opens the microphone, or keeps the one already open, leaving out anything Squire said */
function listen(onText, onQuiet, wait) {
  const me = turn, mine = t => session.loud ? echoed(t, session.loud) ? '' : withoutEcho(t, session.loud) : t;
  const hear = raw => { if (me !== turn) return; clearTimeout(timer); const t = mine(raw).trim(); timer = setTimeout(() => { if (me === turn) onQuiet(t); }, wait(t)); onText?.(t); };
  session.onText = hear; session.onTrouble = code => { if (me === turn) trouble(code); };
  if (ear) return hear(ear.text());
  session.loud = '';
  if (call) { call.listen('recite', interrupting()); ear = call.listenFor(t => { if (me === turn) session?.onText(t); }); return hear(''); }
  // The screen only says it's your turn once the microphone is really on
  session.opening = ai.hearing(); const on = () => { if (me !== turn || !session?.opening) return; session.opening = false; draw(); };
  ear = openBestEar({ onText: t => { if (me === turn) session?.onText(t); }, onReady: on, onTrouble: code => { if (me === turn) { ear = null; trouble(code); } }, onSwitch: code => {
    if (me !== turn) return; session.opening = false; if (code !== 'unheard') return draw();
    session.before = `${session.before} ${heard()}`.trim(); speak(MISSED + (session.before ? 'Carry on from where you were.' : 'Could you say that again?'), recite);
  } });
  hear(''); draw();
}
const MISSED = 'Sorry, I missed what you said. ';
const problem = code => code === 'stopped' ? 'Listening keeps stopping on this device.' : app.trouble({ message: code });
function trouble(code) { hushAll(); awake(false); session.problem = problem(code); session.then = resume; to('problem'); }
/* back: you left and came back, so Squire says where you are */
function resume(back) {
  if (live() && !call && !showing()) back = true;   // a new conversation, so Squire says where you are
  session.problem = session.why = ''; awake(true);
  if (showing()) { if (back === true || inRound()) return next(); session.loud = ''; return choose(true); }
  if (!session.heardYou) return session.q ? pose() : ask();
  back === true ? speak(session.q ? session.q.line : `${verse().data.ref}. ${session.before ? 'Carry on from where you were.' : 'Whenever you’re ready.'}`, recite, 'talk', session.q ? '' : briefs.back(verse().data.ref, session.before)) : recite(true);
}
/* Stops talking and listening, and waits for a tap. What you've said of the verse so far is kept */
function rest(line, then) {
  if (!session || session.state === 'rest' || session.state === 'problem') return;
  if (showing() && !then) return quiet();
  if (session.state === 'listen' && !session.q) session.before = `${session.before} ${heard()}`.trim();
  hushAll(); awake(false); session.speaking = false; session.why = line || ''; session.then = then || resume; to('rest');
}
/* On the result screen: the microphone goes off, and the result stays */
function quiet() { if (!showing()) return; hushAll(); awake(false); session.speaking = false; session.micOff = true; clock(false); draw(); }

/* ---------- A session ---------- */
/* mins: how long, if it isn't the usual length */
export function quizWith(name, list, mins) { hushAll(); session = held = null; start(name, list, null, '', mins); }
function start(name, list, quick, lead = '', mins = usualMinutes()) {
  hushAll(); recap = chat = held = null;
  session = { name, list: list.map(v => v.id), at: 0, tried: {}, skipped: [], line: '', before: '', done: 0, right: 0, streak: 0, asked: 0, knew: 0, log: [], quick, lead, lost: 0, silent: 0, began: Date.now(), held: 0, mins };
  if (navigator.onLine === false) return trouble('network');
  ask();
}
/* Quick questions, about the verses you've already started learning */
function startQuick() { const qs = makeQuiz(app.verses(), 8); start('Quick quiz', qs.map(q => find(q.id)), qs, line('quiz')); }
function ask() {
  if (session.quick) return pose(session.quick[session.at]);
  const v = verse(); if (!v) return next();
  session.before = session.clue = ''; session.hints = session.silent = 0; session.first = session.tried[v.id] || null; session.heardYou = session.nudged = session.helped = false;
  const lead = session.lead; session.lead = ''; speak(intro(v.data, session.at, lead), recite, 'talk', briefs.verse(v.data, lead));
}
/* What Squire says before each verse. In a round it's mostly just the reference */
function intro(d, at, lead) {
  const slip = slipped(d), n = session.list.length, half = n > 3 && at === Math.ceil(n / 2), last = n > 2 && at === n - 1;
  return [lead || (!at ? line('begin') : last ? 'Last one!' : half ? 'You’re halfway there, and doing great.' : ''), `${d.ref}.`, slip ? `It was tricky ${slip}, but you’ve got this.` : n === 1 ? 'Whenever you’re ready.' : ''].filter(Boolean);
}
/* While you recite, an AI voice gets the next opening line ready, so you don't wait for it */
function lookAhead() {
  const at = session.at + 1, q = session.quick?.[at], v = !session.quick && find(session.list[at]); if (!ai.voiceName() || call || session.ahead === at || !q && !v || timeUp()) return;
  session.ahead = at; if (q) ai.prepare(sayable(q.line, [find(q.id)?.data.ref, ...(q.refs || [])])); else for (const part of intro(v.data, at)) ai.prepare(sayable(part, [v.data.ref]));
}
/* Asks a quick question. Nothing about it is saved to the verse, because it isn't the whole passage */
function pose(q = session.q) {
  const v = find(q.id); if (!v) { session.q = null; return next(); }
  session.q = q; session.before = session.clue = ''; session.hints = session.silent = 0; session.heardYou = session.nudged = session.helped = false;
  const lead = session.lead; session.lead = ''; speak([lead, q.line], recite);
}
/* When was it last missed? Only if it hasn't gone well since, and not too long ago */
function slipped(d) {
  if (!d.slip || (d.winDay || '') > d.slip) return '';
  const days = Math.round((new Date(dayName() + 'T12:00') - new Date(d.slip + 'T12:00')) / 864e5);
  return days < 0 || days > 13 ? '' : !days ? 'earlier today' : days === 1 ? 'yesterday' : days < 7 ? `on ${new Date(d.slip + 'T12:00').toLocaleDateString('en-US', { weekday: 'long' })}` : 'last week';
}
function next() {
  const lead = session.lead; session.prior = showing() && !session.q && session.first ? { id: verse()?.id, first: session.first, result: session.result } : null;
  if (!inRound() && !session.quick) {   // one verse: on to whatever you'd like
    const n = app.ready().length; toChat(); chat.after = true;
    return n ? talk([lead, `${ready(n)} ready.`, `Want to go through ${n === 1 ? 'it' : 'them'}, or do something else?`], 'today') : talk([lead, line('anything')], 'extra');
  }
  session.q = null; session.at++;
  if (session.at < session.list.length && !timeUp()) return ask();
  finish('end', session.at < session.list.length && minutes());
}
/* You skipped back to the verse before. Only its first try is ever saved */
function goBack() {
  if (session.quick || !session.at) return session.quick ? pose() : (session.lead = 'Sure.', ask());
  session.q = null; session.at--; session.lead = 'Sure, let’s go back.'; ask();
}
/* how: 'end' of the list, or you asked to 'stop'. up: how many minutes, when the time ran out before the verses did */
function finish(how, up) {
  const s = session, over = showing(); hushAll(); session = held = null; chat = fresh(); recap = null;
  const did = s.done || s.asked, left = how === 'stop' ? s.list.slice(s.at + (over ? 1 : 0)) : up ? s.list.slice(s.at) : [];
  const missed = [...new Set([...s.log.filter(l => !l.good).map(l => l.id), ...s.skipped])].filter(find);
  if (did) recap = { ...s, left, missed, from: s.list.length - left.length };
  const lead = s.lead, close = [lead, up ? up % 1 || up === 1 ? 'That’s our time.' : `That’s ${up} minutes.` : '', did ? ending(s) : ''];
  if (how === 'stop') return bye(close);
  if (!did) return talk([...close, 'That’s the end of the list. Want to do something else?'], 'else');
  if (missed.length && !s.quick) return talk([...close, missed.length === 1 ? 'Want to go over the one that slipped?' : `Want to go over the ${missed.length} that slipped?`], 'missed');
  if (left.length) return talk([...close, 'Want to keep going, or call it a day?'], 'more');
  talk([...close, line('anything')], 'else');
}

/* tapped: you asked it to listen. Without that, it waits if listening by itself is turned off */
function recite(tapped) {
  session.heardYou = true; session.speaking = false;
  if (!autoListen() && tapped !== true) return to('ready');
  to('listen'); lookAhead();
  const v = verse(), q = session.q, all = t => `${session.before} ${t}`.trim(), text = verseWords();
  const whole = t => { if (q) return judge(q, all(t), v.data.also).ok; const p = place(v.data.text, split(all(t), v).text, opts(v)); return p.at === p.total && p.got >= p.total * .85; };
  // After the verse there's a moment for the reference. Saying it means you're finished
  const long = t => {
    if (!t) return PAUSE.silent; if (ask4(t, text).command) return PAUSE.command; if (chatting()) return PAUSE.talking;
    if (q) return whole(t) ? PAUSE.complete : PAUSE.answering;
    const said = split(all(t), v), full = whole(t); return full ? said.right ? PAUSE.complete : PAUSE.reference : said.heard && said.text ? PAUSE.reference : PAUSE.reciting;
  };
  listen(t => { orb?.classList.toggle('heard', !!t); showHeard(); }, t => {
    const c = ask4(t, text), say = chatting();
    if (c.command && c.command !== 'done') return during(c.command, c.text);
    if (say) { session.before = all(ear.last().before); return speak('', recite, 'talk', briefs.aside(q ? '' : v.data.ref, say)); }
    if (all(c.text)) return grade();
    if (session.nudged) return rest('Tap Squire when you’re ready.');
    session.nudged = true; speak(line('patient'), recite, 'talk', briefs.patient);
  }, long);
}
/* Something you asked for in the middle of a verse. said: what you'd recited before asking */
function during(c, said = '') {
  const v = verse(), q = session.q, p = session.prior;
  if (c === 'hint') return hint(said);
  if (c === 'skip') { if (!q) session.skipped.push(v.id); session.lead = line('skip'); return next(); }
  if (c === 'stop') return finish('stop');
  if (c === 'wait') return rest();
  if (c === 'back') return goBack();
  if (c === 'count') { if (!p?.result.mayCount || q) return speak('Sorry about that! Go ahead and say it once more.', recite); p.result.mayCount = false; return credit(p).then(() => session && speak(['Sorry about that! I’ve counted it.', `Now, ${v.data.ref}.`], recite)); }
  if (c === 'repeat') return q ? pose() : ask();
  speak(REPLIES[c](), recite);
}
/* The short commands. Live, the latest stretch of speech can be one by itself, even after part of the verse */
function ask4(t, text) {
  const c = whileReciting(t, text); if (c.command || !call || !ear?.last) return c;
  const { before, now } = ear.last(), late = before && !has(verseText(), now) ? command(now) : '';
  return late && late !== 'again' ? { command: late === 'next' ? 'skip' : late, text: before } : c;
}
/* Live: words that were meant for Squire, and aren't the verse. Gives them back, or '' */
const chatting = () => { const now = call && ear?.last?.().now; return now && aside(now, session.q ? `${session.q.rest || ''} ${verseText()}` : verseText()) ? now : ''; };
const verseText = () => verse()?.data.text || '';
/* Takes the closing reference off what you said */
const split = (t, v) => endRef(t, v.data.ref, v.data.text, opts(v));
/* The words you're expected to begin with, so they're never taken for a command */
const verseWords = () => session.before ? '' : session.q ? session.q.rest || '' : verse().data.text;
const REPLIES = { progress: () => report(), meaning: () => 'I’ll leave that for you to explore. I’m here to help you memorize it.' };
/* How the last seven days went */
function report() {
  const all = app.verses().map(v => v.data), week = new Set([...Array(7)].map((_, i) => { const t = new Date(); t.setHours(12, 0, 0, 0); t.setDate(t.getDate() - i); return dayName(t); }));
  const days = new Set(all.flatMap(d => d.days || []).filter(d => week.has(d))).size, worked = all.filter(d => (d.days || []).some(t => week.has(t))).length, memorized = all.filter(known).length, ready = app.ready().length, { plural } = app;
  return `${days ? `You’ve practiced on ${days} of the last 7 days, with ${plural(worked, 'verse')}.` : 'You haven’t practiced in the last 7 days, and today is a good day to begin.'} ${memorized ? `You have ${memorized} memorized.` : 'Your first memorized verse is on its way.'} ${ready ? `${ready} ${ready === 1 ? 'is' : 'are'} ready to review.` : 'Nothing is waiting for review.'}`;
}
/* Hints build up: the theme, then the next word, then the first letter of every word.
   What you said before a hint is kept, so you can carry on from there */
async function hint(said = heard()) {
  if (!hintsOn()) { session.before = `${session.before} ${said}`.trim(); return speak('We’re practicing without help for now. Take your time.', recite); }
  if (session.q) {
    const { hints } = session.q, h = hints[Math.min(session.hints++, hints.length - 1)];
    session.before = `${session.before} ${said}`.trim(); session.clue = h.show; session.helped = true;
    return speak(h.say, recite);
  }
  const v = verse(), d = v.data;
  session.before = `${session.before} ${said}`.trim(); session.helped = true;
  const p = place(d.text, session.before, opts(v)), begun = !!session.before && p.at > 0, themes = openThemes(d).map(t => t.toLowerCase());
  if (begun && !p.next) { hushAll(); return grade(); }   // nothing left to hint at
  const facts = { ref: d.ref, text: d.text, themes, begun, at: p.at };
  if (!session.hints && !begun && (themes.length || ai.on() && !call)) {
    session.hints = 1;
    const built = !themes.length ? '' : themes.length === 1 ? `The theme is ${themes[0]}.` : `The themes are ${themes.slice(0, -1).join(', ')} and ${themes.at(-1)}.`;
    const line = ai.on() && !call ? await wording(() => ai.hint(facts), 'think', built) : built;
    if (line) return speak(line, recite);
    if (line === null) return;
  }
  if (session.hints < 2) {
    const word = (p.next || d.text).split(/\s+/)[0].replace(/[^\p{L}\p{N}’'-]/gu, ''), which = begun ? 'next' : 'first';
    session.hints = 2; session.clue = `${begun ? 'Next' : 'First'} word: ${word}`;
    const built = `The ${which} word is “${word}”.`, line = ai.on() && !call ? await wording(() => ai.hint({ ...facts, word }), 'think', built) : built;
    return line === null ? undefined : speak(line, recite);
  }
  session.hints = 3; session.clue = firstLetters(d.text); speak('The first letters are on your screen. Carry on from where you were.', recite);
}
const heard = () => { if (!ear || session.speaking) return ''; const t = session.loud ? withoutEcho(ear.text(), session.loud) : ear.text(); return whileReciting(t, verseWords()).text; };

async function grade() {
  const me = ++turn, v = verse(), mine = ear, loud = session.loud, words = verseWords(), before = session.before, part = heard(), q = session.q; clearTimeout(timer); ear = null;
  session.before = `${before} ${part}`.trim();   // kept in case you pause while the last words arrive
  to('think');
  const raw = await mine?.finish() || '';
  if (me !== turn || !session) return;
  const said = `${before} ${whileReciting(loud ? withoutEcho(raw, loud) : raw, words).text}`.trim();
  session.before = '';
  if (!said) return speak('I didn’t catch any words. Let’s give it another go.', recite);
  if (q) {
    const { ok, near } = judge(q, said, v.data.also), again = q.answered; q.answered = true;
    if (!again) { session.asked++; if (ok) session.knew++; }
    session.clue = ''; session.result = { ok, said, mayCount: !ok && !again }; session.micOff = false;
    return speak(ok ? line(session.helped ? 'helped' : 'knew') : [near && q.kind === 'where' ? 'Right book!' : line('unsure'), q.answer], choose, 'answer', briefs.answer(ok, session.helped, near && q.kind === 'where', q.answer));
  }
  const { text, heard: named, right: namedRight } = split(said, v);
  if (!text.trim()) return speak('I heard the reference. Now the verse, whenever you’re ready.', recite);
  const r = check(v.data.text, text, opts(v)), first = !session.first;
  session.clue = '';
  // Your first try at a verse is the one that's saved. A hint means it comes back tomorrow
  if (first) { session.first = session.tried[v.id] = { data: v.data, good: r.perfect && !session.helped }; session.done++; if (session.first.good) session.right++; session.streak = session.first.good ? session.streak + 1 : 0; }
  const memorized = first && await app.record(v.id, session.first.data, session.first.good), slips = r.total - r.right + r.extra;
  const familiar = first && step(session?.first?.data || v.data) === 1 && step(find(v.id)?.data || v.data) === 2;
  if (first) session?.log.push(session.first.log = { id: v.id, ref: v.data.ref, good: session.first.good, note: memorized ? 'Memorized now' : familiar ? 'Now Familiar' : !r.perfect ? `${app.plural(slips, 'word')} to work on` : session.helped ? 'With a hint' : 'Word for word', memorized });
  if (me !== turn || !session) return;
  session.result = { r, said, first, mayCount: first && !r.perfect && !session.helped }; session.micOff = false; session.silent = 0;
  const tricky = first && r.perfect && !session.helped && slipped(session.first.data), built = reaction(r, first, session.helped, memorized, tricky);
  const missed = r.pieces.filter(p => p.kind !== 'ok' && p.kind !== 'extra').map(p => p.show), extra = r.pieces.filter(p => p.kind === 'extra').map(p => p.said);
  // In a round, Squire answers at once with its own words. Only this goes to the AI, never your notes, names or playlists
  const words1 = ai.on() && !live() && !inRound() ? await wording(() => ai.reaction({ ref: v.data.ref, text: v.data.text, themes: openThemes(v.data), perfect: r.perfect, right: r.right, total: r.total, slips, missed, extra, said: text, first, helped: session.helped, memorized: !!memorized, tricky: tricky || '' }), 'result', built) : built;
  if (words1 === null) return;
  const cheer = first && session.streak > 2 && (session.streak === 3 || session.streak % 5 === 0) ? `That’s ${count(session.streak)} in a row!` : '', reference = named && !namedRight ? `${r.perfect ? 'And that' : 'That'} one is ${v.data.ref}.` : '';
  session.prompt = inRound() ? '' : line(r.perfect ? 'after' : 'retry'); session.asking = r.perfect ? '' : 'again';
  speak([words1, cheer, fix(v.data.text, r), reference, session.prompt], choose, 'result', ...briefs.result({ ref: v.data.ref, text: v.data.text, r, slips, missed, extra, first, helped: session.helped, memorized, tricky, cheer, reference, round: inRound() }));
}
/* The right words, said back to you: the phrase around a slip or two, or the whole verse if more got away */
function fix(text, r) {
  if (r.perfect) return '';
  const slips = r.total - r.right + r.extra; if (slips > 2 && text.length <= 500) return `Here’s how it goes. ${text}`;
  const said = phrases(r.pieces).map(p => `“${p}”`);
  return `It’s ${andList(said)}.${slips > 3 ? ' The rest is marked on your screen.' : ''}`;
}
/* It misheard you. The try is saved again as a good one, from where the verse was before.
   One or two words that sound close are remembered for this verse, so the same mix-up is accepted next time */
async function credit({ id, first, result }) {
  const slips = result.r.pieces.filter(p => p.kind !== 'ok');
  first.good = true; session.right++; session.streak++;
  first.log.memorized = await app.record(id, first.data, true); first.log.good = true; first.log.note = first.log.memorized ? 'Memorized now' : 'Counted as right';
  if (slips.length < 3) await app.learn(id, slips.map(p => p.misheard).filter(m => m && mayMishear(m.want, m.heard)));
}
async function countIt() {
  if (!session.result.mayCount) return next();
  session.result.mayCount = false; session.lead = 'Sorry about that! I’ve counted it.';
  if (session.q) { session.knew++; return next(); }
  hushAll(); const me = turn; await credit({ id: verse().id, first: session.first, result: session.result });
  if (me === turn && session) next();
}

/* ---------- What Squire says. Warm and short. None of these is a command by itself, in case the microphone hears it ---------- */
const LINES = {
  begin: ['Let’s do it!', 'Great, here we go!', 'Perfect, let’s begin.', 'All right, you’ve got this!'],
  quiz: ['Ooh, fun. Here’s your first question.', 'Quiz time! Here we go.', 'Love it. Let’s see what you know.'],
  memorized: ['Word for word, and that one is memorized now. Wonderful!', 'That’s it, you’ve got this one memorized!'],
  perfect: ['You got it!', 'Yes! Word for word.', 'Beautiful, every word.', 'That’s exactly it. Well done!', 'Spot on!', 'Perfect. That was lovely.', 'You really know that one!'],
  knew: ['You got it!', 'Yes, that’s right!', 'You know it well.', 'Exactly right!'],
  unsure: ['Not quite, but good try!', 'Ooh, that’s a tricky one.', 'Good guess!'],
  helped: ['You got there, with a little help. Nice!', 'That’s it! A little help never hurts.'],
  retried: ['There it is! All the words this time.', 'Yes! You fixed it. Well done!'],
  one: ['So close! Just one little word.', 'Almost! One word got away.', 'Really good, just one small slip.'],
  two: ['So close! Just two words.', 'Nearly all of it! Two words got away.'],
  few: ['You’ve got most of it. Nice work!', 'You’re getting there!', 'Good, it’s really coming together.'],
  many: ['Good try, that’s a tough one.', 'That one takes time, and you’re working on it. Good for you.', 'It’s okay, this one will come.'],
  after: ['Want to do another?', 'Shall we do another one?', 'Want to keep the good work going?'],
  retry: ['Want to give it another try?', 'Shall we give that one another go?', 'Want one more try at it?'],
  retrying: ['You’ve got this.', 'Take your time.', 'Here we go.'],
  skip: ['No problem.', 'That’s okay, we can come back to it.', 'Sure thing.'],
  patient: ['Take your time. I’m listening.', 'No rush at all. I’m right here.', 'You can ask for a hint if you’d like one.'],
  still: ['I’m still here! What would you like to do?', 'No rush. What sounds good?', 'Take your time. What shall we do?'],
  anything: ['Is there anything else you’d like to practice?', 'Would you like to do some more?', 'Want to do a little more together?'],
  what: ['I’m here! What would you like to do?', 'Good to hear from you. What shall we do?', 'Hello again! What sounds good?'],
  other: ['Sure! You can name a verse, a theme or a playlist, or have a quick quiz. What sounds good?', 'Of course. What would you like? A theme, a playlist, or maybe one verse?', 'Happy to! Tell me a verse, a book or a theme.'],
  unclear: ['Sorry, I didn’t quite get that. What would you like to practice?', 'Hmm, I’m not sure what you’d like. Could you say it another way?'],
  bye: ['I’m here whenever you want me.', 'I enjoyed that. See you soon!', 'Have a lovely day!', 'Nice spending time with you.']
};
const EXAMPLES = ['You could say “the one about peace”, or “quiz me”.', 'Try something like “an easier one”, or “Romans 8:28”.'];
const BLOCKED = 'Tap Squire to start.', LATER = 'Tap Squire when you’re ready.';
const said = {};
/* Takes turns, so you don't hear the same line twice in a row */
const line = kind => LINES[kind][said[kind] = ((said[kind] ?? Math.floor(Math.random() * 9)) + 1) % LINES[kind].length];
const count = n => 'no one two three four five six seven eight nine ten'.split(' ')[n] || String(n), cap = s => s[0].toUpperCase() + s.slice(1);
const ready = n => `${cap(count(n))} ${n === 1 ? 'verse is' : 'verses are'}`;
/* The greetings. They take turns, and are built in, so there's no wait for AI words */
const HELLO = {
  empty: () => ['Hey, I’m Squire! You don’t have any verses yet. Want to add your first one?', 'Hi there! Let’s get you started. Shall we add your first verse?', 'Hello, I’m Squire, and I’ll help you learn your verses. Want to add one now?'],
  ready: n => { const it = n === 1 ? 'it' : 'them'; return [`Hey! ${ready(n)} ready today. Want to start there, or do something else?`, `Hi, it’s good to see you! ${ready(n)} ready. Shall we go through ${it}, or is there something else you’d like?`, `Hello! You have ${count(n)} ${n === 1 ? 'verse' : 'verses'} waiting. Want to jump right in, or pick something else?`, `There you are! ${ready(n)} ready for you. Want to do ${it} now, or try something different?`]; },
  none: () => ['Hey! You’re all caught up, nice work. Want a little extra practice, or something else?', 'Hi there! Nothing is due today. Want to go over a few just for fun, or pick something yourself?', 'Hello! You’re right on track. Shall we do some extra practice, or is there something else you’d like?']
};
const BACK = ref => ['Welcome back! Want to pick up where we left off, or do something else?', `Hey, you’re back! Shall we pick up at ${ref}, or do something else?`, `Good to have you back. Want to keep going from ${ref}, or try something different?`];
function hello() {
  const all = app.verses().length, n = app.ready().length, list = (!all ? HELLO.empty : n ? HELLO.ready : HELLO.none)(n);
  return { line: list[(+app.memory('squirehello') || 0) % list.length], ask: !all ? 'add' : n ? 'today' : 'extra' };
}
function reaction(r, first, helped, memorized, slip) {
  const slips = r.total - r.right + r.extra;
  if (r.perfect && first && !helped && !memorized && slip) return `This one was tricky ${slip}, and you just got every word!`;
  if (r.perfect) return line(memorized ? 'memorized' : helped ? 'helped' : first ? 'perfect' : 'retried');
  return line(slips === 1 ? 'one' : slips === 2 ? 'two' : r.right / r.total >= .7 ? 'few' : 'many');
}
function ending({ done, right, list, asked, knew, log }) {
  const got = log.filter(l => l.memorized).map(l => l.ref), extra = got.length ? ` ${got.length > 3 ? `${got.length} verses are` : `${andList(got)} ${got.length === 1 ? 'is' : 'are'}`} memorized now!` : '';
  if (!done) return knew === asked ? asked === 1 ? 'You got it. Well done!' : `All ${asked} right. You know your verses well!` : `You got ${knew} of ${asked}. Nice work!`;
  return score(done, right, list) + extra;
}
function score(done, right, list) {
  if (list.length === 1) return right ? 'Well done today!' : 'Good work. It comes back tomorrow, so it stays fresh.';
  return right === done && done > 1 ? `${done === 2 ? 'Both' : `All ${done}`} right. What a session!` : right ? `You got ${right} of ${done} on the first try. Good work today!` : 'Good work today. These come back tomorrow, and they’ll be easier.';
}

/* After a result. In a round there's a short gap to say something, and then Squire moves on. With one verse, it asks what you'd like */
const gap = () => ai.hearing() ? PAUSE.gap + 800 : PAUSE.gap;   // OpenAI's words take a little longer to arrive
function choose(tapped) {
  session.speaking = false; const full = tapped === true, round = inRound();
  if (!autoListen() && !full) { if (!round) return quiet(); draw(); const me = turn; timer = setTimeout(() => { if (me === turn) next(); }, PAUSE.gap); return; }
  if (live() && !call) return speak(line('still'), choose, session.state);   // back after a pause
  session.micOff = false; clock(true);
  if (call) { call.listen('chat', interrupting()); whenQuiet(!round ? PAUSE.result : full ? PAUSE.greeting : PAUSE.gap, () => act('')); return draw(); }
  listen(null, t => act(t), t => !t ? !round ? PAUSE.result : full ? PAUSE.greeting : gap() : command(t) ? PAUSE.command : PAUSE.talking);
  draw();   // after the microphone opens, so the screen shows it's listening
}
function act(t, c = command(t)) {
  const q = session.q, round = inRound(), more = l => speak(l, choose, session.state), perfect = q || session.result.r.perfect;
  if (!t) { if (round) return next(); if (session.silent++) { session.why = LATER; return quiet(); } return more(session.prompt || line('still')); }
  session.silent = 0; if (c) session.lost = 0;
  if (c === 'wait') return quiet();
  if (c === 'again') { if (q) return pose(); retry(); return speak([line('retrying'), `${verse().data.ref}.`], recite); }
  if (c === 'hint' && !perfect) { retry(); return hint(''); }
  if (c === 'count') return countIt();
  if (c === 'back') return goBack();
  if (c === 'next' || c === 'skip' || c === 'done' && round) return next();
  if (c === 'stop' || c === 'done') return finish('stop');
  if (c === 'repeat') return more(session.line);
  if (REPLIES[c]) return more([REPLIES[c](), session.prompt]);
  if (round && (t.split(/\s+/).length < 2 || session.lost > 1)) return next();
  asked(t);
}
function retry() { session.before = session.clue = ''; session.nudged = false; }

/* ---------- Everyday requests ---------- */
const wishFrom = asking => ({ verses: app.verses(), playlists: app.playlists(), asking, now: session && !session.quick && !session.q ? verse() : null });
/* After a result, you said something that isn't one of the short commands */
async function asked(t) {
  session.micOff = false; const state = session.state, want = await wording(() => understand(t, wishFrom(session.asking || '')), state, null);
  if (want) follow(want, t);
}
/* Does what you asked for after a result */
function follow(want, t) {
  const state = session.state, round = inRound(), go = want.do === 'yes' ? session.asking || 'more' : want.do === 'no' ? session.asking === 'again' ? 'next' : 'stop' : want.do;
  if (round && ['yes', 'no'].includes(want.do)) return next();
  session.lost = go === 'none' ? session.lost + 1 : 0;
  if (go === 'practice' || go === 'today' && round) {
    const list = go === 'today' ? app.ready() : want.verses, same = !session.q && list.length === 1 && list[0].id === verse().id;
    if (same) return act(t, 'again');
    if (round && !session.quick && list.length) {
      // These come next, and whatever was left in the list comes after them
      const ids = list.map(v => v.id).filter(id => go !== 'today' || id !== session.list[session.at]), later = session.list.slice(session.at + 1).filter(id => !ids.includes(id));
      session.list = [...session.list.slice(0, session.at + 1), ...ids, ...later]; session.q = null; session.lead = want.line || line('begin'); session.ahead = 0; session.at++;
      return session.at < session.list.length ? ask() : finish('end');
    }
  }
  if (go === 'none') return speak(session.lost > 1 ? EXAMPLES[0] : want.line || line('unclear'), choose, state);
  if (go === 'hint') return toChat(round, { do: 'help' });
  if (['again', 'repeat', 'count', 'next', 'skip', 'stop', 'done', 'wait', 'back', 'progress', 'meaning'].includes(go)) return act(t, go);
  toChat(round, { ...want, do: go });
}
/* Leaves the verse and talks about what to do. keep: the rest of the round is still there to come back to */
function toChat(keep, want) { const s = session; hushAll(); session = null; recap = null; held = keep ? s : null; chat = fresh(); if (want) grant(want); }

/* ---------- Talking about what to do: the greeting, and after the last verse ----------
   chat.ask: what "yes" would mean, after Squire's last question */
const fresh = () => ({ state: 'paused', line: '', ask: '', heard: '', silent: 0, lost: 0, wake: greet });
function greet() {
  if (held) { held.list = held.list.filter(id => find(id)); if (!find(held.q ? held.q.id : held.list[held.at])) held = null; }
  recap = null; chat = fresh();
  if (!held) { const { line, ask } = hello(); app.memory('squirehello', String((+app.memory('squirehello') || 0) + 1)); return talk(line, ask, false, briefs.hello(app.verses().length, app.ready().length)); }
  const { ref } = find(held.q ? held.q.id : held.list[held.at]).data, back = BACK(ref); talk(back[said.back = ((said.back ?? 2) + 1) % back.length], 'resume', false, briefs.again(ref));
}
/* Says something, then listens for what you'd like */
function talk(line, ask = '', over = false, brief = '') { return live() ? talkLive(line, ask, over, brief) : talkLine(line, ask, over); }
async function talkLine(line, ask, over) {
  hushAll(); awake(true); const me = turn, parts = [line].flat().filter(Boolean), aloud = t => sayable(t, app.verses().map(v => v.data.ref));
  Object.assign(chat, { state: 'talk', line: join(parts), ask, why: '', wake: () => talk(line, ask, over) }); draw(); scrollTo(0, 0);
  if (navigator.onLine === false && !over) return chatTrouble('network');
  if (!over && autoListen() && ai.hearing()) ai.earPass().catch(() => {});
  const went = await sayAll(parts.map(aloud), () => me === turn && chat); if (me !== turn || !chat) return;
  if (went === false) return pauseChat(BLOCKED, true);
  over ? pauseChat('', false, again) : tune();
}
const bye = lead => talk([lead, line('bye')].flat(), '', true);
/* Squire was tapped after goodbye */
const again = () => { if (held) return greet(); const n = app.ready().length; if (!app.verses().length) return greet(); recap = null; chat = fresh(); talk(line('what'), n ? 'today' : 'extra'); };
function tune(tapped) {
  if (live()) return tuneLive(tapped);
  if (!autoListen() && tapped !== true) return pauseChat('', false, () => tune(true));
  hushAll(); awake(true); const me = turn; Object.assign(chat, { state: 'listen', why: '' }); draw();
  const quiet = async () => {
    const mine = ear; ear = null; chat.state = 'think'; draw(); const t = (await mine?.finish() || '').trim(); if (me !== turn || !chat) return;
    if (!t) { if (chat.silent++) { chat.silent = 0; return pauseChat(LATER); } return talk(line('still'), chat.ask); }
    chat.silent = 0; chat.heard = t; const want = await understand(t, wishFrom(chat.ask)); if (me === turn && chat) grant(want);
  };
  const hear = t => { if (me !== turn) return; orb?.classList.toggle('heard', !!t); clearTimeout(timer); timer = setTimeout(quiet, !t ? PAUSE.greeting : command(t) ? PAUSE.command : PAUSE.talking - 500); };
  ear = openBestEar({ onText: hear, onTrouble: code => { if (me === turn) { ear = null; chatTrouble(code); } }, onSwitch: () => { if (me === turn) draw(); } });
  hear('');
}
/* why: what the screen says. repeat: say the question again after a tap, instead of only listening */
function pauseChat(why = '', repeat, wake) { hushAll(); awake(false); const say = chat.wake; Object.assign(chat, { state: 'paused', why, wake: wake || (repeat ? say : () => tune(true)) }); draw(); }
function chatTrouble(code) { hushAll(); awake(false); Object.assign(chat, { state: 'problem', why: problem(code), wake: greet }); draw(); }
/* Does what you asked for */
function grant(want) {
  const now = app.ready(), ask = chat.ask, go = want.do === 'yes' ? ask || (now.length ? 'today' : 'extra') : want.do, names = app.playlists().filter(l => l.verses.length).map(l => l.name), all = app.verses();
  if (go !== 'none') chat.lost = 0;
  const back = held ? 'resume' : ask === 'add' ? 'add' : now.length ? 'today' : all.length ? 'extra' : 'add', begin = (name, list, quick, mins) => start(name, list, quick, want.line || '', mins);
  switch (go) {
    case 'practice': return begin(want.name, want.verses);
    case 'minutes': { const list = app.timed(want.n); return list.length ? begin(`${want.n} minutes`, list, null, want.n) : talk(HELLO.empty()[1], 'add'); }
    case 'all': return all.length ? begin('My whole list', wise(all), null, 0) : talk(HELLO.empty()[1], 'add');
    case 'extra': return all.length ? begin('Extra practice', wise(all).slice(0, 5)) : talk(HELLO.empty()[1], 'add');
    case 'more': if (recap?.left.length) { const { left, quick, from, name } = recap, more = left.map((id, i) => [find(id), quick?.[from + i]]).filter(([v]) => v); return more.length ? begin(name, more.map(m => m[0]), quick && more.map(m => m[1])) : grant({ do: 'today' }); }   // falls through
    case 'resume': if (held) { session = held; held = null; chat = recap = null; clock(true); return resume(true); }   // falls through
    case 'today': case 'skip': return now.length ? begin('Today’s verses', now) : all.length ? talk('Nothing is due right now, so you’re all caught up! Want a little extra practice?', 'extra') : talk(HELLO.empty()[1], 'add');
    case 'next': return grant({ do: 'more' });
    case 'again': { const v = recap && find(recap.log.at(-1)?.id); return v ? begin('One verse', [v]) : grant({ do: 'more' }); }
    case 'missed': { const list = recap?.missed.length ? recap.missed.map(find).filter(Boolean) : all.filter(v => slipped(v.data)); return list.length ? begin(list.length > 1 ? 'One more time' : 'One verse', list) : talk('Good news, nothing has slipped lately! Want to do something else?', 'else'); }
    case 'quiz': return makeQuiz(all, 1).length ? startQuick() : talk('I need a few more verses before I can quiz you. Would you like to practice instead?', back);
    case 'add': return app.go('add');
    case 'else': return talk(all.length ? line('other') : HELLO.empty()[1], all.length ? '' : 'add');
    case 'list': return names.length ? talk(`Sure, which one? You have ${andList(names.slice(0, 3))}${names.length > 3 ? `, and ${names.length - 3} more` : ''}.`, 'list') : talk('You don’t have any playlists yet, but you can name a verse or a theme. What sounds good?', '');
    case 'verse': return talk('Sure, which one? You can say the reference.', 'verse');
    case 'help': return talk('You could say “today’s verses”, “the one about peace”, “something easier” or “quiz me”. What sounds good?', back);
    case 'progress': return talk([report(), now.length ? 'Want to go through them?' : 'Would you like some extra practice?'], now.length ? 'today' : 'extra');
    case 'meaning': return talk([REPLIES.meaning(), 'What shall we practice?'], back);
    case 'repeat': return talk(chat.line, ask);
    case 'hint': return grant({ do: 'help' });
    case 'count': return talk('Sorry about that! What did you say?', ask);
    case 'wait': return pauseChat(LATER);
    case 'back': return held ? grant({ do: 'resume' }) : grant({ do: 'again' });
    case 'no': if (!recap && !chat.after && ask && ask !== 'add') return talk(line('other'), '');   // falls through
    case 'stop': case 'done': return bye('');
  }
  // Not understood. The second time in a row, Squire gives examples. After a few, it waits for a tap
  if (++chat.lost > 3) { chat.lost = 0; return pauseChat(LATER); }
  talk(chat.lost === 1 ? want.line || line('unclear') : EXAMPLES[chat.lost % 2], ask);
}

/* ---------- Talking live ----------
   One open call, in live.js. Squire chats by itself in between, and calls a tool when you want something. The app does it, and tells Squire what to get across.
   It needs the microphone to open by itself. If the call ends or can't start, everything above carries on the usual way */
const live = () => autoListen() && ai.live(), has = (whole, part) => ` ${bare(whole)} `.includes(` ${bare(part)} `), bare = s => s.toLowerCase().replace(/['’‘]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
let call = null, dialing = null, listed = [];   // listed: the verses Squire knows by number
function hangUp() { const c = call, d = dialing; call = dialing = null; c?.close(); d?.close(); }
/* A call keeps the voice it started with, so a new voice needs a new call. It starts when you tap Squire */
function newVoice() { if (!call && !dialing) return; const why = 'Tap Squire to carry on with the new voice.'; session ? rest(why) : chat ? pauseChat(why) : hangUp(); }
/* Starts the call. Gives back '' if it worked, or the reason */
async function dial() {
  const mine = dialing = startCall({
    speed: { slow: .85, fast: 1.15 }[app.memory('squirespeed')] || 1, onAsk: (name, details) => { if (call === mine) does(name, details); }, onLost: code => { if (call === mine) dropped(code); },
    onTurn: who => { if (call === mine) heardTurn?.(who); }, onWords: t => { if (call === mine) showWords(t); }
  });
  try { await mine.ready; } catch (e) { if (dialing === mine) dialing = null; if (!['closed', 'not-allowed', 'audio-capture'].includes(e.code)) ai.liveDown(e.code); return e.code; }
  if (dialing !== mine) { mine.close(); return 'closed'; }
  dialing = null; call = mine; listed = wise(app.verses()).slice(0, 150).map(v => v.id);
  // Only references, themes and progress. Never the words of a verse, your notes, or the names of your playlists
  mine.tell(briefs.verses(listed.map(find))); return '';
}
/* The call ended by itself. Squire carries on from the same place */
function dropped(code) {
  if (code) ai.liveDown(code); call = null; const going = session ? !session.micOff && !['rest', 'problem', 'ready'].includes(session.state) : chat && ['talk', 'listen', 'think'].includes(chat.state);
  if (!going) return; if (session?.state === 'listen') session.before = `${session.before} ${heard()}`.trim();   // what you'd said so far is kept
  hushAll();
  if (!session) return greet();
  session.speaking = false; if (showing()) return choose(true);
  if (code !== 'unheard' || !session.heardYou) return resume(true);
  awake(true); speak(MISSED + (session.before ? 'Carry on from where you were.' : 'Could you say that again?'), recite);
}
let heardTurn = null;
/* What Squire is really saying, on the screen as it's said */
function showWords(t) { if (session) session.line = t; else if (chat) chat.line = t; const p = $('squirebody').querySelector('.line'); if (p) p.textContent = t; }
/* Waits until nobody has said anything for a while. Every word starts the wait again */
function whenQuiet(ms, then, spoke) {
  const me = turn, arm = t => { clearTimeout(timer); timer = setTimeout(() => { if (me !== turn) return; call?.busy() ? arm(300) : then(); }, t); };
  heardTurn = who => { if (me !== turn) return; if (who === 'you') { spoke?.(); if (session) session.silent = 0; } orb?.classList.toggle('heard', who === 'you'); arm(Math.max(ms, 5000)); if (who !== 'you') draw(); }; arm(ms);
}
async function speakLive(line, after, state, brief, exact) {
  hushAll(); awake(true); const me = turn, text = join([line].flat());
  Object.assign(session, { line: '', loud: '', after }); heardTurn = null;
  if (!call) {
    session.thinking = true; to(state); const why = await dial(); if (me !== turn || !session) return;
    session.thinking = false; if (['not-allowed', 'audio-capture'].includes(why)) return trouble(why); if (why) return speakLine(line, after, state);
  }
  session.speaking = true; to(state);
  // You can start the verse before Squire has finished, and none of it is lost
  call.listen(after === recite ? 'recite' : 'chat', interrupting());
  if (after === recite) ear = call.listenFor(t => { if (me === turn && !session.speaking) session.onText?.(t); });
  let how = await call.speak(brief || briefs.say(text));
  const off = () => me !== turn || !session?.speaking;
  // The right words have to be exactly right. If they weren't, Squire says them once more
  if (!off() && how === 'done' && exact.some(p => !has(call.said(), p))) how = await call.speak(briefs.exact(exact));
  if (off() || how === 'asked' || how === 'lost') return;
  session.speaking = false; after(how === 'cut');
}
async function talkLive(line, ask, over, brief) {
  hushAll(); awake(true); const me = turn; heardTurn = null;
  Object.assign(chat, { state: call ? 'talk' : 'think', line: '', ask, why: '', wake: () => talk(line, ask, over, brief) }); draw(); scrollTo(0, 0);
  if (navigator.onLine === false && !over) return chatTrouble('network');
  if (!call) { const why = await dial(); if (me !== turn || !chat) return; if (['not-allowed', 'audio-capture'].includes(why)) return chatTrouble(why); if (why) return talkLine(line, ask, over); chat.state = 'talk'; draw(); }
  call.listen('chat', interrupting());
  const how = await call.speak(brief || briefs.say(join([line].flat()))); if (me !== turn || !chat || how === 'asked' || how === 'lost') return;
  over && how !== 'cut' ? pauseChat('', false, again) : tuneLive();
}
/* An open chat. Squire answers by itself, until you ask for something or it goes quiet */
function tuneLive(tapped) {
  if (tapped && !call) return talk(line('what'), chat.ask, false, briefs.returned);
  if (tapped) hushAll(); else { turn++; clearTimeout(timer); }
  awake(true); Object.assign(chat, { state: 'listen', why: '' }); call.listen('chat', interrupting()); draw();
  whenQuiet(PAUSE.greeting, () => { if (chat.silent++) { chat.silent = 0; return pauseChat(LATER); } talk(line('still'), chat.ask, false, briefs.still); }, () => chat.silent = 0);
}
/* Squire used a tool. Everything here is something you could also ask for the usual way */
const TOOLS = { quiz: 'quiz', hint: 'hint', try_again: 'again', next_verse: 'next', go_back: 'back', misheard: 'count', progress: 'progress', add_verse: 'add', pause: 'wait', finish: 'stop' };
function does(name, a) {
  if (name === 'stay_quiet' || !session && !chat) { call.nothing(); if (session?.speaking) { session.speaking = false; return session.after(true); } if (chat?.state === 'talk') tuneLive(); return; }
  clearTimeout(timer); const at = session && showing(); if (session) session.speaking = false;
  if (name === 'read_verse') return read();
  let want = { do: TOOLS[name] || 'none' };
  if (name === 'practice') {
    want = { do: a.what };
    if (a.what === 'chosen') { const verses = [...new Set(Array.isArray(a.verses) ? a.verses : [])].map(n => find(listed[n - 1])).filter(Boolean).slice(0, 10); want = verses.length ? { do: 'practice', verses, name: verses.length > 1 ? 'Your pick' : 'One verse' } : { do: 'none' }; }
    if (a.what === 'playlist') { const l = a.playlist && playlist(bare(String(a.playlist)), app.playlists().filter(l => l.verses.length)); want = l ? { do: 'practice', verses: l.verses, name: l.name } : { do: 'list' }; }
    if (!['chosen', 'playlist', 'today', 'extra', 'missed', 'resume'].includes(a.what)) want = { do: 'none' };
  }
  if (!session) return grant(want);
  const short = want.do !== 'quiz' && Object.values(TOOLS).includes(want.do) && want.do !== 'add';
  if (at) return want.do === 'hint' && (session.q || session.result.r.perfect) ? speak('No hint needed. That one is done, and it was right.', choose, session.state) : short ? act('yes', want.do) : want.do === 'resume' ? next() : follow(want, 'yes');
  if (want.do === 'resume' || want.do === 'none') return speak('', recite, 'talk', briefs.back(session.q ? '' : verse().data.ref, session.before));
  short ? during({ next: 'skip', again: 'repeat' }[want.do] || want.do) : toChat(inRound(), want);
}
/* Reads the whole verse to you. Before you've said it, that's help, so the verse comes back tomorrow */
function read() {
  const v = session && verse(); if (!v) return talk('Pick a verse first, and then I can read it to you.', '');
  if (!showing() && (session.q || !hintsOn())) return during('hint');
  if (!showing()) { session.helped = true; session.before = ''; }
  speak(v.data.text, showing() ? choose : recite, showing() ? session.state : 'talk', briefs.read(v.data, showing()), [v.data.text]);
}
/* What the app tells Squire. These are facts and aims, and Squire finds the words */
const briefs = {
  say: t => `Get this across in your own words, briefly, as part of the conversation. Keep every reference, number and result the same, and say anything in quotation marks exactly: ${t}`,
  verses: list => `Today is ${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}. ${list.length ? 'Their verses, by number, as information only. Best known is Memorized, then Familiar, then New:' : 'They have no verses yet.'}\n${list.map((v, i) => [`${i + 1}. ${v.data.ref}`, known(v.data) ? 'Memorized' : STEPS[step(v.data) - 1], `${v.data.text.split(/\s+/).length} words`, openThemes(v.data).join('/'), due(v.data) && 'ready', v.data.slip && `missed ${v.data.slip}`].filter(Boolean).join(', ')).join('\n')}`,
  hello: (all, n) => `They just opened the app. ${!all ? 'They have no verses yet, so offer to add the first one.' : n ? `${n} ${n === 1 ? 'verse is' : 'verses are'} ready for review today.` : 'Nothing is due today, so they’re caught up. Extra practice is just for fun.'} Greet them the way a friend would and see what they feel like doing. Keep it short, and don’t list what you can do.`,
  again: ref => `They’re back after leaving partway through ${ref}. Welcome them, and find out if they’d like to pick it up again or do something else. For picking it up, call practice with resume.`,
  returned: 'They paused for a bit, and just tapped to talk again. Say a word or two to show you’re listening. Don’t greet them as if they’re new.',
  still: 'They’ve been quiet for a little while. Say something short and easy, with no pressure.',
  patient: 'They haven’t started the verse yet. In a few words, let them know there’s no rush. Don’t say any of the verse.',
  verse: (d, lead) => { const n = session.list.length, at = session.at, slip = slipped(d); return [lead ? `First, in a few words: ${lead}` : '', `${at ? 'The next' : 'The'} verse to recite is ${d.ref}.`, n > 1 && !at ? `It’s the first of ${n}.` : n > 2 && at === n - 1 ? 'It’s the last one.' : n > 3 && at === Math.ceil(n / 2) ? 'They’re halfway through.' : '', slip ? `It was tricky for them ${slip}.` : '', at ? 'Lead into it in a few words. Often just the reference is plenty.' : 'Lead into it in one short sentence.', 'Say the reference, and then stop so they can recite. Don’t say any of the verse or what it’s about.'].filter(Boolean).join(' '); },
  back: (ref, before) => `${ref ? `They’re on ${ref}${before ? ', and have said part of it already. They can carry on from there' : ', and haven’t said it yet'}.` : 'They’re on a quiz question.'} In a few words, let them know it’s their turn. Don’t say any of the verse.`,
  aside: (ref, said) => `They’re in the middle of ${ref ? `reciting ${ref}` : 'a quiz question'} and said this to you: “${said}”. Answer it in one short sentence, or call the tool that fits. If they’re stuck, call hint. Then it’s their turn again. Don’t say any of the verse, or whether they have it right so far.`,
  exact: list => `Those weren’t the exact words. Say a couple of words to correct yourself, and then say exactly this: ${list.map(p => `“${p}”`).join(' and ')}`,
  read: (d, done) => `They’d like to hear ${d.ref}. Read exactly this, warmly and unhurried: “${d.text}” ${done ? 'Then see what they’d like to do.' : 'Then, in a few words, invite them to try it.'}`,
  answer: (ok, helped, near, answer) => ok ? `They answered the quiz question right${helped ? ', with a hint' : ''}. React in a few words. Don’t ask anything, because the next question comes by itself.` : `They didn’t get that quiz question${near ? ', but they had the right book' : ''}. Be easy about it, and give the answer, with anything in quotation marks said exactly: ${answer} Don’t ask anything, because the next question comes by itself.`,
  /* Gives the facts about a try, and the words that have to be said exactly */
  result({ ref, text, r, slips, missed, extra, first, helped, memorized, tricky, cheer, reference, round }) {
    const whole = slips > 2 && text.length <= 500, exact = r.perfect ? [] : whole ? [text] : phrases(r.pieces);
    return [[`The app checked ${ref}, and this result is final. ${r.perfect ? 'Every word was right.' : `${r.right} of ${r.total} words were right.`}${first ? '' : ' It wasn’t their first try, and only the first one is saved.'}`,
      missed.length ? `Words they missed or changed: ${missed.slice(0, 8).join(', ')}.` : '', extra.length ? `Words they added: ${extra.slice(0, 8).join(', ')}.` : '', helped ? 'They had some help.' : '', memorized ? 'This verse now counts as memorized, which is a big moment.' : '', tricky ? `They last missed it ${tricky}, so this is a comeback.` : '', cheer, reference && `They said a different reference at the end. ${reference}`,
      'React in one short sentence that fits this try.', r.perfect ? '' : `Then ${whole ? 'say how it goes' : 'give them the right words'}, exactly: ${exact.map(p => `“${p}”`).join(' and ')}`,
      round ? 'Don’t ask anything. The next verse comes by itself.' : r.perfect ? 'Then see if they’d like to do another.' : 'Then see if they’d like another try.'].filter(Boolean).join(' '), exact];
  }
};

/* ---------- Squire himself. Tap him to interrupt, pause or carry on ---------- */
const FACES = { talking: '<i></i>'.repeat(5), listening: MIC, thinking: '<b></b>'.repeat(3), paused: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>' };
FACES.ready = MIC;
function mode() {
  if (!session) return chat?.state === 'listen' && call?.speaking() ? 'talking' : { talk: 'talking', listen: 'listening', think: 'thinking' }[chat?.state] || 'paused';
  if (session.speaking || showing() && call?.speaking()) return 'talking';
  if (session.thinking || session.opening || session.state === 'think') return 'thinking';
  if (session.state === 'listen') return 'listening';
  if (session.state === 'ready') return 'ready';
  return showing() && !session.micOff ? ear || call ? 'listening' : 'ready' : 'paused';
}
function circle(small, happy = false) {
  const m = mode(), start = !session && !chat?.line, look = m + happy;
  if (!orb) { orb = app.button('', '', tap); }
  if (orb.dataset.look !== look) { orb.dataset.look = look; orb.dataset.mode = m; orb.innerHTML = `${knight(214, { happy })}<span class="face1">${FACES[m]}</span>`; }
  orb.className = `orb ${m}${small ? ' small' : ''}`;
  orb.ariaLabel = { talking: 'Squire is talking. Tap to interrupt', listening: 'Squire is listening. Tap to pause', thinking: 'Squire is thinking. Tap to pause', ready: 'Your turn. Tap to talk', paused: start ? 'Tap to start' : 'Paused. Tap to keep going' }[m];
  return orb;
}
function tap() {
  const m = mode(), go = () => { hushAll(); session.loud = ''; awake(true); };
  if (session) {
    if (m === 'talking') return cutIn();
    if (m === 'listening' || m === 'thinking') return rest();
    if (session.state === 'ready') { go(); return recite(true); }
    if (showing()) { go(); session.why = ''; return session.micOff && inRound() ? next() : choose(true); }
    return session.then();
  }
  if (!canTalk || !loaded) return;
  if (!chat) return greet();
  if (m === 'talking') return tune(true);
  if (m === 'paused') return chat.wake();
  pauseChat();
}

/* ---------- The screen ---------- */
const hears = () => call ? 'Listening live' : ai.hearing() ? 'Listening with OpenAI' : 'I’m listening';
const yours = () => session?.state === 'listen' || session?.state === 'ready' ? `${session.before} ${heard()}`.trim() : '';
/* What you've said of the verse so far */
function showHeard() { const p = $('squireheard'); if (p) p.textContent = yours() && yours() + '…'; }
/* The time left. Pauses don't count */
let ticker;
function tick() {
  const m = session ? minutes() : 0, left = m * 6e4 - ((session?.held || Date.now()) - session?.began), text = !m ? '' : left > 0 ? `${minutesLeft(left)} left` : 'Time’s up';
  if (text === 'Time’s up' && $('squiretime').textContent.endsWith('left') && session.state === 'listen') { $('squiretime').textContent = text; draw(); }
  $('squiretime').textContent = text;
}
/* Things to tap instead of saying them */
function ideas() {
  const { el, box, button } = app, all = app.verses(), lists = app.playlists().filter(l => l.verses.length), ask = want => () => { chat ||= fresh(); grant(want); };
  const chips = !all.length ? [['Add your first verse', () => app.go('add')]]
    : chat?.ask === 'list' && lists.length ? lists.slice(0, 9).map(l => [l.name, ask({ do: 'practice', verses: l.verses, name: l.name })])
    : [held && ['Pick up where we left off', ask({ do: 'resume' })], ['5 minutes', ask({ do: 'minutes', n: 5 })], ['10 minutes', ask({ do: 'minutes', n: 10 })], lists.length && ['A playlist', ask({ do: 'list' })], ['My whole list', ask({ do: 'all' })], all.some(v => slippedLately(v.data)) && ['Ones I missed', ask({ do: 'missed' })]].filter(Boolean);
  return box('ideas', ...chips.map(([text, click], i) => button(text, i ? 'chip' : 'chip first', click)));
}
function draw() {
  if (!app) return;
  const { el, box, button } = app, body = $('squirebody'), focused = document.activeElement === orb && !!orb, state = session?.state || (recap ? 'summary' : chat?.state === 'problem' ? 'problem' : 'talk');
  const page = (...kids) => { body.replaceChildren(...kids.filter(Boolean)); if (focused && orb.isConnected) orb.focus({ preventScroll: true }); };
  $('squiretop').hidden = !session; $('squiresub').textContent = session ? `${session.name} · ${session.at + 1} of ${session.list.length}` : 'Your study partner';
  if (session) segments($('squiresegs'), session.at + (showing() ? 1 : 0), session.list.length);
  clearInterval(ticker); tick(); if (session) ticker = setInterval(tick, 1000);
  body.className = `squire ${state}`;
  const m = mode(), label = { talking: 'Squire is talking', listening: hears(), thinking: 'One moment…', ready: 'Your turn', paused: 'Paused' }[m];
  const head = (title, text, cls) => { const e = box('headline', el('h1', title, cls), text && el('p', text)); if (m !== 'talking') e.setAttribute('role', 'status'); return e; };   // read out by a screen reader only when Squire isn't already saying it
  const foot = (...kids) => box('foot', ...kids), link = (text, click) => button(text, 'link', click), quietly = () => link('Practice quietly instead', () => app.go('quiz'));
  // When talking can't work
  const stuck = (text, again, without) => page(head('Something’s in the way', text), circle(), foot(button('Try again', 'main strong', again), button('Practice without Squire', '', without)));
  if (!canTalk) return stuck('I can’t listen in this browser. Chrome works best.', draw, () => app.go('quiz'));
  const notes = () => { const n = ai.liveNote() || ai.note() || ai.voiceNote() || ai.earNote(); return n && el('p', n, 'hint center'); };
  if (!session) {
    if (chat?.state === 'problem') return stuck(chat.why, () => chat.wake(), () => app.go('quiz'));
    const sub = m === 'paused' ? chat?.why || (chat?.line ? LATER : BLOCKED) : m === 'thinking' && chat?.heard ? `You said: “${chat.heard}”` : m === 'listening' ? `${hears()}. Tell me, or tap one.` : label;
    if (recap) return page(...summary(sub), notes());
    return page(head(chat?.line || 'What should we practice?', sub, 'line'), circle(), box('caption', ideas()), notes(), foot(quietly()));
  }
  if (state === 'problem') return stuck(session.problem, () => session.then(), () => { const left = session.list.slice(session.at).map(find).filter(Boolean), { name, mins } = session; session = null; chat = fresh(); draw(); app.begin(left, name, mins); });
  const v = verse(), q = session.q, title = q ? q.title : v?.data.ref || '', quote = q?.show && el('p', `“${q.show}”`, 'verse'), clue = session.clue && el('p', session.clue, !q && session.hints === 3 ? 'verse letters' : 'clue');
  const mine = () => { const p = el('p', '', 'heard1'), t = yours(); p.id = 'squireheard'; p.textContent = t && t + '…'; return p; };
  if (state === 'rest') return page(head('Paused', session.why || 'The microphone is off.'), circle(), box('caption', el('p', title, 'line'), quote, clue, el('p', session.before ? 'I’ve kept what you said. Tap Squire to carry on.' : 'Tap Squire to carry on.', 'dim')), foot(link('End and see how I did', () => finish('stop'))));
  if (state === 'talk') return page(head(title, label), circle(), box('caption', el('p', session.line, 'line'), q?.show && !session.line.includes(q.show) && quote, session.hints > 2 && clue), notes());
  if (!showing()) {
    const last = timeUp() && session.list.length > 1, tip = m === 'ready' ? 'Tap Squire when you’re ready to talk.' : 'Say “hint”, “skip” or “stop”. Tap Squire to pause.';
    return page(head(title, last && m === 'listening' ? 'Finish this one, then we’re done.' : m === 'listening' ? `Your turn. ${hears()}.` : label), circle(), box('caption', quote, clue, mine()), foot(el('p', tip, 'hint')));
  }
  // The result
  const right = q ? session.result.ok : session.result.r.perfect;
  const hint = session.speaking || session.thinking ? '' : m === 'paused' ? session.why || LATER : inRound() ? session.result.mayCount ? 'Say “wait”, “try again” or “you misheard me”.' : 'Say “wait” if you’d like a moment.' : 'Say “try again”, “something else” or “stop”.';
  const says = box('caption', el('p', session.thinking ? 'One moment…' : session.line, 'line')), under = foot(el('p', hint, 'hint')); under.setAttribute('role', 'status');
  if (q) return page(head(title, label), circle(true, right), says, answered(v, q), under, notes());
  const { r, said, first } = session.result, text = el('p', '', 'verse');
  for (const p of r.pieces) text.append(p.kind === 'ok' ? p.show : el('span', p.kind === 'extra' ? p.said : p.show, p.kind === 'extra' ? 's-extra' : 's-missed'), ' ');
  page(head(v.data.ref, label), circle(true, right), says, box('card', box('split', el('strong', `${r.right} of ${app.plural(r.total, 'word')}`), el('span', v.data.version, 'note')), text, !r.perfect && el('p', `You said: “${said}”`, 'note'),
    el('p', `${first ? 'Saved.' : 'Your first try is the one that’s saved.'} Next review: ${app.when(v.data)}.`, 'hint')), under, notes());
}
/* The answer to a quick question */
function answered(v, q) {
  const { el, box } = app, { ok, said } = session.result, card = box('card', el('strong', ok ? 'Right' : 'The answer'));
  if (q.kind === 'theme') card.append(el('h2', q.theme), el('p', q.refs.length > 6 ? `${q.refs.slice(0, 6).join(', ')} and ${q.refs.length - 6} more` : andList(q.refs)));
  else { const text = el('p', '', 'verse'); text.append(q.parts[0], ' ', el('strong', q.parts[1]), ' ', q.parts[2]); card.append(box('split', el('h2', v.data.ref), el('span', v.data.version, 'note')), text); }
  if (!ok) card.append(el('p', `You said: “${said}”`, 'note'));
  return card;
}
/* What you did together, after the last verse. Squire is still there, so you can talk or tap */
function summary(sub) {
  const { el, box, button } = app, { log, done, right, asked, knew, missed, left } = recap, rows = el('ul', '', 'sums'), score = done ? [right, done] : [knew, asked];
  rows.append(...log.map(l => { const li = el('li'); li.append(el('strong', l.ref), el('span', l.note, l.good ? 'good' : 'note')); return li; }));
  const again = done && missed.length ? button(missed.length === 1 ? `Practice ${find(missed[0])?.data.ref} again` : `Practice those ${missed.length} again`, 'strong', () => grant({ do: 'missed' })) : left.length ? button('Keep going', 'strong', () => grant({ do: 'more' })) : '';
  const head = box('headline', el('h1', score[0] ? `${score[0]} of ${score[1]} right!` : 'Good try!'), el('p', sub)); if (mode() !== 'talking') head.setAttribute('role', 'status');
  return [head, circle(true, score[0] >= score[1] / 2), box('caption', el('p', chat?.line || '', 'line')), log.length > 0 && box('card', rows), box('foot', again, button('Done for today', 'link', () => app.go('today')))];
}
