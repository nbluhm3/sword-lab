// Works out what you'd like to do, from an everyday sentence like "let's do the one about peace".
// Clear requests are handled right here. The AI helps with the rest, and it can only pick from your own verses.
import { saysRef, mayMishear } from './match.js';
import { THEMES, themesOf, openThemes } from './themes.js';
import { STEPS, step, due } from './progress.js';
import { command } from './talk.js';
import * as ai from './ai.js';

const MOST = 10, LISTED = 150;   // verses in one request, and verses the AI chooses from
const plain = s => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const has = (t, part) => ` ${t} `.includes(` ${part} `), size = v => v.data.text.split(/\s+/).length;
const NOT = /\b(not|no|except|besides|without|other than|instead|don't|isn't|but)\b/, ONE = /\b(one|verse|something|passage)\b/, MANY = /\b(ones|verses|all|playlist|some|few|couple|everything)\b/;
const fits = /\b(easy|easier|hard|harder|new|newer|short|shorter|long|longer|memorized|tricky|missed)\b/;
/* What to practice first: ready ones, then the least known */
export const wise = list => [...list].sort((a, b) => due(b.data) - due(a.data) || step(a.data) - step(b.data));
const some = (list, t, name) => { const l = wise(list), one = l.length === 1 || ONE.test(t) && !MANY.test(t); return l.length ? { do: 'practice', verses: l.slice(0, one ? 1 : MOST), name: one || l.length === 1 ? 'One verse' : name } : null; };
const about = (t, theme) => { const n = theme.toLowerCase(); return new RegExp(`\\b(about|on|around) (the )?${n}\\b`).test(t) || n !== 'love' && n !== 'rest' && new RegExp(`\\b${n} (verses?|ones?|playlist)\\b`).test(t); };

/* A playlist by name, even if a word was misheard. Best match first */
export const named = (t, lists) => {
  const heard = t.split(' ').filter(w => !/^(the|my|a|playlist|please|do|one|let's)$/.test(w)), near = (w, g) => w === g || w.length > 3 && !!g && mayMishear(w, g);
  return lists.find(l => has(t, plain(l.name))) || lists.find(l => { const n = plain(l.name).split(' ').filter(w => !/^(the|my|a|playlist)$/.test(w)); return n.length && heard.some((_, i) => n.every((w, k) => near(w, heard[i + k]))); });
};
const YES = /^((yes|yeah|yep|sure|okay|ok|alright|absolutely|of course|definitely) )*(yes|yeah|yep|yup|sure|ok|okay|alright|absolutely|of course|definitely|please|please do|why not|sounds (good|great)|that sounds (good|great)|start|begin|go|go ahead|go for it|let's|let's go|let's do it|let's do (that|those|them|it)|let's start|i'm ready|ready|(let's )?start (there|with (that|those|them|it)))( please| squire)?$/;

/* Requests that can only mean one thing. asking: the question Squire just asked, if any, so "yes" and "no" make sense */
function clear(said, { verses, playlists, asking }) {
  const t = plain(said), c = command(said);
  if (/^(no|nope|nah|not really|no thanks|no thank you|not now|not today)$/.test(t)) return { do: asking === undefined ? 'stop' : 'no' };
  if (/^(never ?mind|cancel|nothing|forget it|(no )?(that's|that is) (it|all|enough)( for (now|today))?|(no )?i'm (all )?(done|finished|good)( for (now|today))?|(good ?bye|bye|bye bye|see you|good ?night)( squire| later)?)$/.test(t)) return { do: 'stop' };
  if (/^what (can|do|could|should) (i|we|you) (do|say|ask)( here| for| you)?( squire)?$|^(what are my options|what else can (i|we|you) do|how does this work|help)$/.test(t)) return { do: 'help' };
  if (/^(no |yes )?(let's |can we |i want to |i'd like to |i'd like |how about )?(do |try |pick |practice )?something (else|different)( please)?$/.test(t)) return { do: 'else' };
  if (/^(yes )?(let's |can we )?(pick( it)? up|start|continue|carry on|resume|keep going|go back to)( from)? where we (left off|were|stopped)( please)?$|^(resume|carry on|pick up there|keep going from there)$/.test(t)) return { do: 'resume' };
  if (/^(can we |let's |i want to )?(do |try |practice |go over |review )?(only |just )?(the |those )?(ones|verses|one|verse) (that )?((i|we) (just )?(missed|got wrong|messed up)|slipped)( again)?$|^(the |my )?missed (ones|verses)$/.test(t) && (asking !== undefined || /ones|verses/.test(t))) return { do: 'missed' };
  if (/^((can we |let's )?(do|try|practice)|i want|i'd like|give me|start)? ?(a|one of my|my) playlists?( please)?$/.test(t)) return { do: 'list' };
  if (/^((can we |let's )?(do|try|practice)|i want|i'd like|give me|start)? ?(a|one|a single|a certain|a specific) verse( please)?$/.test(t)) return { do: 'verse' };
  const time = t.match(/^(yes )?(let's |can we |i want to |i'd like |i have |just )*(do |try |practice |quiz me for |give me |a )*(five|ten|fifteen|twenty|5|10|15|20) minutes?( quiz| of practice)?( please)?$/); if (time) return { do: 'minutes', n: { five: 5, ten: 10, fifteen: 15, twenty: 20 }[time[4]] || +time[4] };
  if (/^(yes )?(let's |can we |i want to )?(do |try |practice |go over |quiz me on )?(my |the )?(whole|entire|full) list( please)?$|^(let's |can we |i want to )?(do |practice |go over |quiz me on )?(all|all of|every one of) (my verses|the verses|them)( please)?$/.test(t)) return { do: 'all' };
  if (c) return { do: c };
  if (YES.test(t)) return { do: asking === undefined ? 'today' : 'yes' };
  if (!NOT.test(t) && /\b(today's|ready|due) (verses?|ones?|reviews?)\b|^(start |do |let's do )?(my )?reviews?$/.test(t)) return { do: 'today' };
  if (/^(can you |could you |please |let's do |let's have |give me |do |start )*(a |the )?(quick )?(quiz|questions)( me)?( please)?$/.test(t)) return { do: 'quiz' };
  if (/^(i want to |i'd like to |can i |can we |let's )?add (a |another |a new |some )?(verse|verses)$/.test(t)) return { do: 'add' };
  if (NOT.test(t)) return null;
  const refs = verses.filter(v => saysRef(said, v.data.ref).all); if (refs.length) return { do: 'practice', verses: refs.slice(0, MOST), name: refs.length > 1 ? 'Your pick' : 'One verse' };
  if (asking === 'list' || /\bplaylist\b/.test(t)) { const l = named(t, playlists.filter(l => l.verses.length)); if (l) return { do: 'practice', verses: l.verses, name: l.name }; }
  const list = playlists.filter(l => !THEMES.includes(l.name) && l.verses.length && plain(l.name).length > 3 && has(t, plain(l.name))).sort((a, b) => b.name.length - a.name.length)[0];
  if (list) return { do: 'practice', verses: list.verses, name: list.name };
  const themes = THEMES.filter(n => about(t, n) || t.replace(/ please$/, '') === n.toLowerCase());
  return themes.length === 1 && t.split(' ').length < 10 && !fits.test(t) ? some(verses.filter(v => themesOf(v.data).includes(themes[0])), t, themes[0]) : null;
}
/* A simpler guess, for when the AI can't help */
function guess(said, { verses, now }) {
  const t = plain(said), others = verses.filter(v => v.id !== now?.id), one = v => v && { do: 'practice', verses: [v], name: 'One verse' }, first = (list, by) => one([...list].sort(by)[0]);
  if (!others.length || NOT.test(t) && !/\binstead\b/.test(t)) return null;
  const theme = THEMES.find(n => about(t, n)), pool = theme ? others.filter(v => themesOf(v.data).includes(theme)) : others;
  if (/\b(easy|easier|short|shorter|simple|simpler)\b/.test(t)) return first(pool, (a, b) => size(a) - size(b) || step(b.data) - step(a.data));
  if (/\b(hard|harder|long|longer|challenge|challenging|tougher)\b/.test(t)) return first(pool, (a, b) => step(a.data) - step(b.data) || size(b) - size(a));
  if (/\b(tricky|missed|struggle|struggling|trouble)\b/.test(t)) return first(pool.filter(v => v.data.slip), (a, b) => b.data.slip < a.data.slip ? -1 : 1);
  if (/\bnew\b/.test(t)) return first(pool.filter(v => step(v.data) === 1), (a, b) => (b.data.created || 0) - (a.data.created || 0));
  if (theme) return some(pool, t, theme);
  const book = others.filter(v => saysRef(said, v.data.ref).book); if (book.length) return some(book, t, 'Your pick');
  return /\b(random|surprise|any|anything|different|something else|another)\b/.test(t) ? one(others[Math.floor(Math.random() * others.length)]) : null;
}

/* Gives { do, verses, name, line }. do is practice, today, quiz, progress, meaning, add, stop, yes, no, else, help, resume, missed, list, verse,
   one of the short commands in talk.js, or none.
   now: the verse just practiced, if any. Only references, themes and progress go to the AI, never your notes or playlists */
export async function understand(said, about) {
  const sure = clear(said, about); if (sure) return sure;
  if (ai.on() && said.length <= 300) {
    const list = [...(about.now ? [about.now] : []), ...wise(about.verses.filter(v => v.id !== about.now?.id))].slice(0, LISTED);
    const got = await ai.request({ said, after: !!about.now, verses: list.map((v, i) => ({ n: i + 1, ref: v.data.ref, level: STEPS[step(v.data) - 1], words: size(v), themes: openThemes(v.data), ready: due(v.data), missed: v.data.slip || '' })) }, list.map(v => v.data.text));
    if (got) {
      const verses = [...new Set(got.verses)].map(n => list[n - 1]).filter(Boolean).slice(0, MOST);
      if (got.do !== 'practice') return { do: got.do, line: got.line };
      if (verses.length) return { do: 'practice', verses, name: verses.length > 1 ? 'Your pick' : 'One verse', line: got.line };
    }
  }
  return guess(said, about) || { do: 'none' };
}
