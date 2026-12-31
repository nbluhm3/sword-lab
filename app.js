// The main app: what you see and what the buttons do.
import { all, saveVerse, account } from './store.js';
import { asVersion, parseRef, order, readCards, tidy, pieces, firstLetters, keyWords } from './words.js';
import { check, place } from './match.js';
import { STEPS, known, step, due, practiced, advice, modeFor, dayName, tally, slipped } from './progress.js';
import { THEMES, themesOf, setTag, suggest } from './themes.js';
import { LOOKS, icon, knight, segments, clock as minutesLeft, dress } from './look.js';
import { canRemind, reminder, remindAt, stopReminding, testReminder, keepReminding, noteForReminder } from './reminders.js';
import * as together from './together.js';
import * as cloud from './sync.js';
import * as voice from './voice.js';
import { wise } from './wishes.js';
import { setupSquire, squireShown, squireVerses, quizWith, usualMinutes } from './squire.js';

/* ---------- Small helpers ---------- */
const $ = id => document.getElementById(id), keyOf = together.keyOf;
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const box = (cls, ...kids) => { const e = el('div', '', cls); e.append(...kids.filter(Boolean)); return e; };
const spans = (cls, ...kids) => { const e = el('span', '', cls); e.append(...kids.filter(Boolean)); return e; };   // for use inside buttons
const button = (text, cls, click) => { const b = el('button', text, cls); b.type = 'button'; b.onclick = click; return b; };
const withIcon = (b, name, size = 20, after) => { b.insertAdjacentHTML(after ? 'beforeend' : 'afterbegin', icon(name, size)); return b; };
const picture = html => { const e = el('span'); e.innerHTML = html; return e.firstChild; };
/* The big two-part button */
const cta = (text, sub, name, click) => { const b = button('', 'cta', click); b.append(spans('', el('strong', text), el('small', sub))); b.insertAdjacentHTML('beforeend', `<span class="end">${icon(name)}</span>`); return b; };
const meter = (part, whole, cls = '') => { const m = spans('meter ' + cls, el('i')); m.ariaHidden = 'true'; m.firstChild.style.width = `${whole ? part / whole * 100 : 0}%`; return m; };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const words = n => 'No One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve'.split(' ')[n] || String(n);
const memory = (key, value) => { try { if (value === undefined) return localStorage.getItem('swordlab-' + key); localStorage.setItem('swordlab-' + key, value); } catch {} };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const matches = text => { const q = text.toLowerCase().split(/\s+/).filter(Boolean); return ({ data: d }) => q.every(w => `${d.ref} ${d.version} ${d.text}`.toLowerCase().includes(w)); };
let toastTimer;
function toast(message, undo) {
  const t = $('toast'), b = t.querySelector('button'), hide = () => { try { t.hidePopover(); } catch {} };
  t.querySelector('span').textContent = message;
  b.hidden = !undo; b.onclick = () => { hide(); undo(); };
  hide(); try { t.showPopover(); } catch {}
  clearTimeout(toastTimer); toastTimer = setTimeout(hide, undo ? 9000 : 4000);
}
/* A row of choices where one is picked */
function choices(holder, options, picked, change) {
  const draw = () => holder.replaceChildren(...options.map(([value, label]) => {
    const b = button(label, '', () => { picked = value; draw(); change?.(value); holder.querySelector('[aria-pressed=true]').focus(); });
    b.setAttribute('aria-pressed', value === picked); return b;
  }));
  draw();
  return { get: () => picked, set: v => { picked = v; draw(); } };
}
dress();

/* ---------- Your verses ---------- */
let verses = [], lists = [], loaded = false;   // lists: the playlists you made
const seconds = v => 40 + v.data.text.split(/\s+/).length * .8;
const byBook = (a, b) => order(a.data.ref) - order(b.data.ref) || a.data.ref.localeCompare(b.data.ref);
const readyNow = () => verses.filter(v => due(v.data)).sort((a, b) => (a.data.due || 0) - (b.data.due || 0));
/* Enough verses for this many minutes: the ones that are ready, then others if there aren't many */
function timed(mins) {
  const ready = readyNow().slice(0, mins * 2), others = wise(verses.filter(v => !due(v.data)));
  return [...ready, ...others.slice(0, Math.max(0, mins - ready.length))];
}
function when(d) {
  if (due(d)) return 'today';
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const days = Math.round((d.due - midnight) / 864e5), date = new Date(d.due);
  return days <= 1 ? 'tomorrow' : days < 7 ? date.toLocaleDateString(undefined, { weekday: 'long' }) : date.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}
const onDay = d => { const w = when(d); return ['today', 'tomorrow'].includes(w) ? w : `on ${w}`; };
const tried = d => d.seen ? `Right ${d.right || 0} of ${plural(d.seen, 'time')}` : 'Not quizzed yet';
function dots(d) {
  const e = el('span', '', 'dots'); e.ariaHidden = 'true';
  for (let i = 1; i <= 3; i++) e.append(el('i', '', i <= step(d) ? 'on' : ''));
  return e;
}
function row(v, click = () => openVerse(v.id)) {
  const d = v.data, li = el('li'), b = button('', '', click);
  b.append(spans('line1', el('strong', d.ref), dots(d), el('span', STEPS[step(d) - 1], 'note')), el('span', d.text, 'snip')); li.append(b); return li;
}
async function refresh() {
  const saved = (await all()).filter(v => !v.deleted);
  verses = saved.filter(v => v.data.kind !== 'list').sort(byBook);
  lists = saved.filter(v => v.data.kind === 'list').sort((a, b) => a.data.name.localeCompare(b.data.name)); loaded = true;
  noteForReminder(verses.map(v => ({ due: v.data.due || 0, secs: seconds(v) })));
  draw();
}
function draw() {
  drawWaiting(); drawHome(); drawVerses(); drawLists(); drawQuiz(); drawStats(); drawUs(); squireVerses();
  if ($('playlist').open) drawList();
  if ($('detail').open) drawDetail();
}
const bringIn = () => $('file').click();
/* How many of the last seven days had practice */
function daysThisWeek() {
  const did = new Set(verses.flatMap(v => v.data.days || []));
  return [...Array(7)].filter((_, i) => { const t = new Date(); t.setHours(12, 0, 0, 0); t.setDate(t.getDate() - i); return did.has(dayName(t)); }).length;
}

/* ---------- Home ---------- */
function drawHome() {
  if (!loaded) return;
  if (!verses.length) {
    return $('home').replaceChildren(box('welcome', picture(knight(270, { happy: true })), el('h1', 'Hi, I’m Squire'), el('p', 'Add a verse you’d like to know by heart, and I’ll help you learn it.')),
      box('foot', cta('Add your first verse', '', 'plus', () => go('add')), button('Load a backup', 'link', bringIn)));
  }
  const n = readyNow().length, hour = new Date().getHours(), mins = usualMinutes(), hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening', at = $('home').querySelector('.cards')?.scrollLeft;
  const next = verses.reduce((a, b) => (a.data.due || 0) < (b.data.due || 0) ? a : b).data, shown = [...readyNow(), ...verses.filter(v => !due(v.data)).sort((a, b) => a.data.due - b.data.due)].slice(0, 10);
  const cards = box('cards', ...shown.map(v => {
    const d = v.data, b = button('', 'vcard', () => openVerse(v.id)), theme = themesOf(d)[0];
    b.append(spans('split', el('span', d.ref, 'display'), el('span', d.version, 'dim')), el('span', d.text, 'words'), spans('split mid', theme ? el('span', theme, 'tag') : '', el('span', tried(d), 'dim')), meter(d.right || 0, d.seen)); return b;
  }));
  const all = button(`See all ${verses.length}`, 'link', () => { showOnly(''); go('verses'); });
  $('home').replaceChildren(
    box('hello', box('', el('p', hello), el('h1', n ? `${words(n)} ${n === 1 ? 'verse is' : 'verses are'} ready for you` : 'You’re all caught up'), !n && el('p', `Your next review is ${onDay(next)}.`)), picture(knight(158))),
    cta(!n ? 'Practice anyway' : mins ? `Start today’s ${mins} minutes` : 'Start today’s quiz', 'With Squire, or quietly', 'play', () => choose(mins ? `Today’s ${mins} minutes` : 'Today’s quiz', n ? 'Today’s verses' : 'Extra practice', n || mins ? mins ? timed(mins) : readyNow() : wise(verses).slice(0, 10), mins)),
    box('split mid', el('h2', 'Your verses'), all), cards);
  if (at) $('home').querySelector('.cards').scrollLeft = at;
}
/* Asks how you'd like to practice: with Squire or quietly. title: what the top of the screen says */
function choose(title, name, list, mins = usualMinutes()) {
  $('howtitle').textContent = title; $('hownote').hidden = !mins || list.length < 2;
  $('howsquire').onclick = () => squireWith(name, list, mins);
  $('howquiet').onclick = () => { $('how').close(); begin(list, name, mins); };
  $('how').showModal(); $('how').scrollTop = 0;
}

/* ---------- All verses ---------- */
let filter = '';   // '' for all, a theme's name, or @1 to @3 for a level, or @learning
const LEVELS = { '@1': 'New', '@2': 'Familiar', '@3': 'Memorized', '@learning': 'Still learning' };
const fits = f => v => !f || (f === '@learning' ? !known(v.data) : LEVELS[f] ? step(v.data) === +f[1] : themesOf(v.data).includes(f));
/* Every theme that has a verse, with the built-in ones first */
const usedThemes = () => { const used = new Set(verses.flatMap(v => themesOf(v.data))); return [...THEMES.filter(t => used.has(t)), ...[...used].filter(t => !THEMES.includes(t)).sort()]; };
function showOnly(f) { filter = f; $('search').value = ''; part.set('all'); drawPart(); drawVerses(); }
$('sort').value = ['due', 'new', 'book'].find(s => s === memory('sort')) || 'due';
$('sort').onchange = () => { memory('sort', $('sort').value); drawVerses(); };
function drawVerses() {
  const n = verses.length, text = $('search').value.trim(), sort = $('sort').value, themes = usedThemes();
  if (filter && !LEVELS[filter] && !themes.includes(filter)) filter = '';
  const hits = verses.filter(v => fits(text ? '' : filter)(v) && matches(text)(v));
  if (sort === 'due') hits.sort((a, b) => (a.data.due || 0) - (b.data.due || 0));
  if (sort === 'new') hits.sort((a, b) => (b.data.created || 0) - (a.data.created || 0));
  $('find').hidden = !n; $('unsearch').hidden = !text; $('only').hidden = !n || !!text; $('sort').hidden = hits.length < 2;
  const chip = (f, label) => { const b = button(label, 'chip', () => { filter = f; drawVerses(); }); b.setAttribute('aria-pressed', f === filter); return b; }, at = $('only').scrollLeft;
  $('only').replaceChildren(chip('', `All ${n}`), ...(LEVELS[filter] ? [chip(filter, LEVELS[filter])] : []), ...themes.map(t => chip(t, t))); $('only').scrollLeft = at;
  $('status').textContent = !loaded ? 'Opening your verses…' : !n ? 'Verses you add will show up here.' : text ? hits.length ? `${plural(hits.length, 'verse')} with “${text}”` : `No verses with “${text}”` : hits.length ? plural(hits.length, 'verse') : 'No verses here yet. They move up as you practice.';
  $('list').replaceChildren(...hits.map(v => row(v)));
  const found = text ? everyOwn().filter(l => l.verses.length && l.name.toLowerCase().includes(text.toLowerCase())) : [];
  $('foundthemes').replaceChildren(...found.length ? [el('h2', 'Themes and playlists'), ...found.map(l => { const b = button('', 'found', () => openList(l.theme ? { theme: l.theme } : { id: l.id })); b.append(el('strong', l.name), el('span', plural(l.verses.length, 'verse'), 'note')); return withIcon(b, 'next', 20, true); })] : []);
}
$('search').oninput = drawVerses;
$('unsearch').onclick = () => { $('search').value = ''; drawVerses(); $('search').focus(); };
$('toadd').onclick = () => go('add');
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
// Once a window is scrolled, its top buttons get a solid back so they stay easy to see
document.querySelectorAll('dialog').forEach(d => d.addEventListener('scroll', () => d.classList.toggle('scrolled', d.scrollTop > 8), { passive: true }));

/* ---------- Playlists. Themes fill themselves, and you can make your own ---------- */
const part = choices($('part'), [['all', 'All verses'], ['lists', 'Playlists']], 'all', () => drawPart());
function drawPart() { const mine = part.get() === 'lists'; $('allpart').hidden = mine; $('listpart').hidden = !mine; }
const themeList = name => ({ theme: name, name, verses: verses.filter(v => themesOf(v.data).includes(name)) });
// Verses keep the order they were added in. One you deleted is skipped, and comes back if you undo
const ownList = l => ({ id: l.id, name: l.data.name, verses: l.data.verses.map(id => verses.find(v => v.id === id)).filter(Boolean) });
const everyOwn = () => [...lists.map(ownList), ...usedThemes().map(themeList)];
function drawLists() {
  const LOOK = ['hot', '', '', 'dark', '', ''];   // tiles take turns being colorful
  const tile = (l, i) => { const b = button('', `tile ${LOOK[i % 6]}`, () => openList(l.theme ? { theme: l.theme } : { id: l.id })); b.append(el('span', l.name, 'display'), withIcon(spans('line1', el('span', plural(l.verses.length, 'verse'))), 'next', 20, true)); return b; };
  const add = button('New playlist', 'tile new', () => editList()); withIcon(add, 'plus', 24);
  $('listpart').replaceChildren(box('tiles', ...everyOwn().map(tile), add), el('p', 'Each theme makes its own playlist. You can also mix your own.', 'dim'));
}

let playing;   // which playlist is open: { theme }, { id } or { shared }
const openedList = () => { if (playing?.theme) return themeList(playing.theme); const l = lists.find(l => l.id === playing?.id); return l && ownList(l); };
function openList(which) { playing = which; drawList(); if (!$('playlist').open) $('playlist').showModal(); $('playlist').scrollTop = 0; }
function drawList() {
  if (playing?.shared) return drawOurs();
  const l = openedList();
  if (!l) return $('playlist').close();
  const n = l.verses.length, rows = el('ul', '', 'rows'); rows.append(...l.verses.map(v => row(v)));
  $('listtitle').textContent = l.name; $('listedit').hidden = !!l.theme;
  $('listbody').replaceChildren(...[
    el('p', n ? `${plural(n, 'verse')}, ${l.verses.filter(v => known(v.data)).length} memorized` : 'No verses yet.', 'dim'),
    n ? box('ghosts', withIcon(button('Squire', '', () => squireWith(l.name, l.verses)), 'quiz'), withIcon(button('Quietly', '', () => begin(l.verses, l.name)), 'keys'))
      : !l.theme && button('Choose verses', 'strong', () => editList(l.id)),
    rows, l.theme && el('p', `Verses with the theme ${l.name} join this playlist by themselves.`, 'hint'),
    !l.theme && n && others().length && button(`Share a copy with ${others().length === 1 && others()[0].name || 'your partner'}`, 'link', () => editShared(null, l))
  ].filter(Boolean));
}

/* Making or changing a playlist, your own or a shared one */
function openMaker(m) {
  const name = $('listname'), find = $('listfind'), week = $('listweek'), chosen = new Set(m.chosen), labels = new Map(m.items.map(i => [i.key, i.label]));
  const wrong = text => { $('listerror').textContent = text; $('listerror').hidden = !text; if (text) $('listmaker').scrollTop = 0; };
  const tell = () => {
    const list = [...chosen].filter(k => labels.has(k)), was = week.value;
    $('listpicked').textContent = m.items.length ? plural(list.length, 'verse') : 'Add some verses first, then you can choose them here.';
    week.replaceChildren(new Option('None', ''), ...list.map(k => new Option(labels.get(k), k))); week.value = list.includes(was) ? was : '';
  };
  name.value = m.name; find.value = ''; wrong(''); $('makertitle').textContent = m.title;
  $('listdelete').hidden = !m.remove; $('sharedbox').hidden = !m.shared; $('listends').value = m.ends || '';
  const all = m.items.map(i => {
    const l = el('label', '', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = chosen.has(i.key);
    c.onchange = () => { c.checked ? chosen.add(i.key) : chosen.delete(i.key); tell(); };
    l.append(el('span', i.label), c); return { l, words: i.words.toLowerCase() };
  });
  find.oninput = () => { const q = find.value.toLowerCase().split(/\s+/).filter(Boolean); all.forEach(a => a.l.hidden = !q.every(w => a.words.includes(w))); };
  $('listsave').querySelector('strong').textContent = m.name ? 'Save changes' : 'Save playlist'; find.parentElement.hidden = !m.items.length;
  $('listchoices').replaceChildren(...all.map(a => a.l)); tell(); week.value = m.week || '';
  const busy = async work => { $('listsave').disabled = $('listdelete').disabled = true; try { await work(); } catch (e) { wrong(e.message); } $('listsave').disabled = $('listdelete').disabled = false; };
  $('listsave').disabled = $('listdelete').disabled = false;
  $('listsave').onclick = () => {
    const title = tidy(name.value), taken = title && m.taken(title.toLowerCase());
    if (!title || taken) { wrong(taken || 'Give your playlist a name.'); return name.focus(); }
    wrong(''); busy(async () => { const which = await m.save({ name: title, chosen: [...chosen].filter(k => labels.has(k) || !m.shared), ends: $('listends').value, week: week.value }); $('listmaker').close(); openList(which); });
  };
  $('listdelete').onclick = () => busy(async () => { await m.remove(); $('listmaker').close(); $('playlist').close(); });
  $('listmaker').showModal(); $('listmaker').scrollTop = 0;
  if (!m.name) name.focus();
}
function editList(id) {
  const old = lists.find(l => l.id === id)?.data;
  openMaker({
    title: old ? 'Edit playlist' : 'New playlist', name: old?.name || '', chosen: old?.verses || [],
    items: verses.map(v => ({ key: v.id, label: `${v.data.ref} · ${v.data.version}`, words: `${v.data.ref} ${v.data.version} ${v.data.text}` })),
    taken: t => lists.some(l => l.id !== id && l.data.name.toLowerCase() === t) && 'You already have a playlist with that name.',
    save: async m => {
      const key = id || crypto.randomUUID();
      try { await saveList(key, { ...(lists.find(l => l.id === id)?.data || {}), name: m.name, verses: m.chosen }); } catch { throw new Error('This playlist could not be saved. Your device may be out of space.'); }
      await refresh(); syncSoon(); return { id: key };
    },
    remove: old && (async () => {
      const l = lists.find(l => l.id === id); if (!l) return;
      await saveList(l.id, l.data, true); await refresh(); syncSoon();
      toast(`${l.data.name} deleted. Its verses are still here.`, async () => { await saveList(l.id, l.data); await refresh(); syncSoon(); });
    })
  });
}
// Playlists are stored next to the verses, so they sync the same way. The empty fields keep an older copy of Sword from tripping over them
const saveList = (id, d, deleted) => saveVerse(id, { created: Date.now(), ...d, kind: 'list', ref: '', version: '', text: '' }, deleted);
$('listedit').onclick = () => playing.shared ? editShared(playing.shared) : editList(playing.id);
/* On a verse's own screen: tap a playlist to put the verse in it or take it out */
function inLists(v) {
  return box('stack inlists', box('row', ...lists.map(l => {
    const on = l.data.verses.includes(v.id), b = button(l.data.name, 'chip', async () => {
      const now = lists.find(x => x.id === l.id).data;
      try { await saveList(l.id, { ...now, verses: on ? now.verses.filter(id => id !== v.id) : [...now.verses, v.id] }); } catch { return toast('That could not be saved.'); }
      await refresh(); syncSoon(); [...document.querySelectorAll('#detbody .inlists button')].find(x => x.textContent === l.data.name)?.focus();
    });
    b.setAttribute('aria-pressed', on); return b;
  })), el('p', 'Tap a playlist to add this verse or take it out.', 'hint'));
}

/* ---------- Us: what the two of you share. Its tab is hidden for now, and the code is kept for later ---------- */
const us = () => { const me = account()?.user; return me && together.us.me === me ? together.us : together.blank(me); };
const others = () => us().people.filter(p => p.user_id !== us().me);
const nameOf = p => p?.name || (others().length > 1 ? 'Someone' : 'Your partner');
const person = id => us().people.find(p => p.user_id === id);
const mineFor = e => verses.find(v => keyOf(v.data) === keyOf(e));
const longDay = day => new Date(day + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
const lasts = l => l.ends ? ` · ${together.ended(l) ? 'ended' : 'ends'} ${longDay(l.ends)}` : '';

async function usNow(tell) {
  if (account()) await together.load();
  drawShared();
  // Only after a full sync, so a new device never reports that you know nothing
  if (tell && us().status === 'ok') await together.publish(e => { const v = mineFor(e); return v ? step(v.data) : 0; }).catch(() => {});
}
function drawShared() { drawUs(); if ($('playlist').open && playing?.shared) drawList(); }

/* One line and bar for each person */
function race(l) {
  const u = us(), n = l.verses.length, everyone = [...u.people].sort((a, b) => (b.user_id === u.me) - (a.user_id === u.me));
  return spans('race', ...everyone.map(p => {
    const steps = u.progress.find(x => x.list_id === l.id && x.user_id === p.user_id)?.steps || {}, at = e => { if (p.user_id !== u.me) return steps[keyOf(e)] || 0; const v = mineFor(e); return v ? step(v.data) : 0; };
    const done = l.verses.filter(e => at(e) === 3).length, going = l.verses.filter(e => at(e) === 2).length, meter = spans('meter', el('i', '', 'done'), el('i'));
    meter.ariaHidden = 'true'; meter.children[0].style.width = `${n && done / n * 100}%`; meter.children[1].style.width = `${n && going / n * 100}%`;
    return spans('', spans('split', el('span', p.user_id === u.me ? 'You' : nameOf(p)), el('span', `${done} of ${n}${going ? `, ${going} familiar` : ''}`, 'note')), meter);
  }));
}
function cheerCards() {
  return us().cheers.filter(c => c.to_id === us().me && !c.seen).map(c => {
    const card = box('card cheer', el('p', `A cheer from ${nameOf(person(c.from_id))}`, 'kicker'), el('p', c.message, 'verse'), button('Got it', '', () => { together.sawCheer(c); drawUs(); }));
    return card;
  });
}
let naming = false;
function drawUs() {
  const u = us(), fresh = cheerCards(), tab = document.querySelector('[data-tab=us]');
  tab.querySelector('.badge').hidden = !fresh.length; fresh.length ? tab.setAttribute('aria-label', 'Us, new cheer') : tab.removeAttribute('aria-label');
  $('cheers').replaceChildren(...fresh); $('cheers').hidden = !fresh.length;
  if (document.activeElement?.id === 'myname') return;   // don't interrupt typing
  const says = (title, text, ...more) => $('usbody').replaceChildren(box('card', el('h2', title), el('p', text), ...more));
  if (u.status === 'out') return says('Memorize together', 'Sign in to share playlists, see each other’s progress and send cheers.', button('Sign in', 'strong', () => { $('settings').click(); $('email').focus(); }));
  if (u.status === 'setup') return says('One more step', 'The shared area isn’t set up in Supabase yet. The README has the steps, under “Set up the Us tab”.', button('Check again', '', () => usNow()));
  if (u.status === 'member') return says('Almost there', 'Your account was made after the shared area. In Supabase, run us.sql once more to join it.', button('Check again', '', () => usNow()));
  if (!u.people.length) return u.status === 'loading' ? $('usbody').replaceChildren(el('p', 'Opening…', 'sub')) : says('Not connected', u.status === 'offline' ? 'You’re offline. What you share will show up here when you have internet.' : 'Sword Lab couldn’t open the shared area just now.', button('Try again', '', () => usNow()));
  const me = person(u.me), sorted = [...u.lists].sort((a, b) => together.ended(a) - together.ended(b));
  const tile = l => { const b = button('', 'tile ours', () => openList({ shared: l.id })), w = together.weekVerse(l); b.append(spans('', el('strong', l.name), el('span', plural(l.verses.length, 'verse') + lasts(l), 'note')), ...(w ? [el('span', `This week: ${w.ref}`, 'note')] : []), race(l)); return b; };
  const add = button('', 'tile new', () => editShared()); add.append(el('strong', '+ New shared playlist'), el('span', 'You can both change it', 'note'));
  const log = el('ul', '', 'log');
  log.append(...u.cheers.filter(c => c.seen || c.from_id === u.me).slice(0, 6).map(c => { const li = el('li'), out = c.from_id === u.me; li.append(el('span', `“${c.message}”`), el('span', `${out ? `You to ${nameOf(person(c.to_id))}` : `From ${nameOf(person(c.from_id))}`} · ${new Date(c.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${out && c.seen ? ' · seen' : ''}`, 'note')); return li; }));
  $('usbody').replaceChildren(...[
    u.status !== 'ok' && u.status !== 'loading' && el('p', u.status === 'offline' ? 'You’re offline. This is how things looked last time.' : 'Sword Lab couldn’t get the newest version just now. This is how things looked last time.', 'sub'),
    (!me.name || naming) && nameForm(me), ...cheerCards(),
    box('', el('h2', 'Shared playlists'), box('stack', ...sorted.map(tile), add)),
    ...others().map(p => box('card', el('h3', `Encourage ${p.name || 'your partner'}`), el('p', 'It shows up when they open Sword.', 'sub'), button('Send a cheer', '', () => openCheer(p)))),
    !others().length && box('card', el('h3', 'Just you so far'), el('p', 'The other person needs a Sword account in Supabase. After you add it, run us.sql once more.')),
    log.children.length && box('', el('h2', 'Cheers', 'label'), log),
    me.name && !naming && button(`You’re “${me.name}” here. Change`, 'link', () => { naming = true; drawUs(); $('myname').focus(); })
  ].filter(Boolean));
}
function nameForm(me) {
  const form = el('form', '', 'card'), l = el('label', me.name ? 'Your name' : 'What’s your name?'), i = el('input'), wrong = el('p', '', 'error'), save = el('button', 'Save', 'main');
  l.htmlFor = i.id = 'myname'; i.maxLength = 40; i.value = me.name; i.autocomplete = 'given-name'; wrong.hidden = true; wrong.setAttribute('role', 'alert');
  form.append(box('', l, i, el('p', 'Shown to the person you share with.', 'hint')), wrong, save);
  form.onsubmit = async e => {
    e.preventDefault(); const name = tidy(i.value); if (!name) return i.focus();
    save.disabled = true;
    try { await together.saveName(name); naming = false; i.blur(); drawUs(); } catch (err) { wrong.textContent = err.message; wrong.hidden = false; save.disabled = false; }
  };
  return form;
}

/* Sending a cheer */
const CHEERS = ['Keep going!', 'Proud of you!', 'You’ve got this!', 'Praying for you today'];
function openCheer(p) {
  const text = $('cheertext'), wrong = $('cheererror'), send = $('cheersend');
  $('cheertitle').textContent = `Cheer for ${p.name || 'your partner'}`; text.value = ''; wrong.hidden = true; send.disabled = false;
  $('cheerpicks').replaceChildren(...CHEERS.map(c => button(c, '', () => { text.value = c; send.focus(); })));
  send.onclick = async () => {
    const message = tidy(text.value); if (!message) { wrong.textContent = 'Pick one, or write your own.'; wrong.hidden = false; return; }
    send.disabled = true; wrong.hidden = true;
    try { await together.cheer(p.user_id, message); $('cheer').close(); drawUs(); toast(`Sent to ${nameOf(p)}`); }
    catch (e) { wrong.textContent = e.message; wrong.hidden = false; send.disabled = false; }
  };
  $('cheer').showModal();
}

/* One shared playlist */
let adding = '';
function drawOurs() {
  const l = us().lists.find(l => l.id === playing.shared);
  if (!l) return $('playlist').close();
  const have = l.verses.map(mineFor).filter(Boolean), need = l.verses.length - have.length, w = together.weekVerse(l), rows = el('ul', '', 'rows');
  rows.append(...l.verses.map(e => {
    const v = mineFor(e); if (v) return row(v);
    const li = el('li', '', 'absent'); li.append(el('strong', e.ref), el('span', `${e.version} · not in your verses yet`, 'note')); return li;
  }));
  $('listtitle').textContent = l.name; $('listedit').hidden = false;
  const play = button('Play', have.length > 1 ? 'main' : 'strong', () => begin(have, l.name)), get = button(adding || `Add ${need === 1 ? 'the missing verse' : `the ${need} missing verses`}`, have.length ? '' : 'strong', () => addMissing(l)); get.disabled = !!adding;
  $('listbody').replaceChildren(...[
    el('p', plural(l.verses.length, 'verse') + lasts(l), 'sub'),
    w && box('card', el('p', 'This week’s verse', 'kicker'), el('h3', `${w.ref} · ${w.version}`), (mineFor(w)?.data.text || w.text) && el('p', mineFor(w)?.data.text || w.text, 'verse')),
    have.length > 1 ? box('two', play, button('Shuffle', '', () => begin(shuffle([...have]), l.name))) : have.length ? play : '',
    have.length && button('Quiz me with Squire', '', () => squireWith(l.name, have)),
    need && box('', get, el('p', `${need === 1 ? 'One verse here isn’t' : `${need} verses here aren’t`} in your own verses yet. Adding lets you practice.`, 'hint')),
    box('card', el('h3', 'Memorized so far'), race(l)), rows
  ].filter(Boolean));
}
/* Copies the verses you don't have into your own. A few may have come without their words */
async function addMissing(l) {
  const need = l.verses.filter(e => !mineFor(e)), me = account()?.user; let n = 0, bad = 0, stopped = '';
  for (const e of need) {
    adding = `Adding ${n + bad + 1} of ${need.length}…`; drawShared();
    if (mineFor(e)) continue;
    try {
      if (!e.text) { bad++; continue; }
      const d = { ref: e.ref, version: e.version, text: e.text };
      if (account()?.user !== me) break;
      await saveVerse(crypto.randomUUID(), fresh(d)); n++;
    } catch (err) { stopped = err.message || 'Your device may be out of space.'; break; }
  }
  adding = ''; await refresh(); syncSoon();
  toast(`${plural(n, 'verse')} added.${bad ? ` ${bad} came without the words, so add ${bad === 1 ? 'it' : 'those'} yourself.` : ''}${stopped ? ` ${stopped}` : ''}`);
}
/* Making or changing one. start: an own playlist to copy */
function editShared(id, start) {
  const old = us().lists.find(l => l.id === id), known = new Map((old?.verses || []).map(e => [keyOf(e), e]));
  // Notes and progress are left out
  for (const { data: d } of verses) if (!known.has(keyOf(d))) known.set(keyOf(d), { ref: d.ref, version: d.version, text: d.text });
  openMaker({
    title: old ? 'Edit shared playlist' : 'New shared playlist', name: old?.name || start?.name || '', shared: true, ends: old?.ends || '', week: old && together.weekVerse(old) ? keyOf(together.weekVerse(old)) : '',
    items: [...known].map(([key, e]) => ({ key, label: `${e.ref} · ${e.version}`, words: `${e.ref} ${e.version} ${e.text || mineFor(e)?.data.text || ''}` })),
    chosen: old ? old.verses.map(keyOf) : start ? start.verses.map(v => keyOf(v.data)) : [],
    taken: t => us().lists.some(l => l.id !== id && l.name.toLowerCase() === t) && 'You already share a playlist with that name.',
    save: async m => {
      if (!m.chosen.length) throw new Error('Choose at least one verse.');
      const saved = await together.saveShared({ id: id || crypto.randomUUID(), updated: old?.updated, name: m.name, verses: m.chosen.map(k => known.get(k)), ends: m.ends, week: m.week ? { key: m.week, start: together.sunday() } : null });
      drawUs(); syncSoon(); return { shared: saved.id };
    },
    remove: old && (async () => {
      const gone = await together.saveShared(old, true); drawUs();
      toast(`${old.name} deleted for both of you. Your verses are still here.`, async () => { try { await together.saveShared(gone); drawUs(); } catch (e) { toast(e.message); } });
    })
  });
}

/* ---------- Tabs. The phone's back button returns to where you came from ---------- */
const TABS = ['today', 'verses', 'quiz', 'squire', 'progress', 'add', 'us'];
function showTab(tab) {
  TABS.forEach(t => $('view-' + t).hidden = t !== tab); $('tabs').hidden = tab === 'add';
  document.querySelectorAll('#tabs [data-tab]').forEach(b => b.dataset.tab === (tab === 'squire' ? 'quiz' : tab) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  scrollTo(0, 0); squireShown(tab === 'squire');
}
const tabNow = () => TABS.find(t => t === history.state?.tab) || 'today';
function go(tab) {
  const now = tabNow(), deep = history.state?.deep || (now === 'today' ? 0 : 1);   // deep: how many steps back Home is
  if (tab !== now) {
    if (tab === 'today') return history.go(-deep);
    if (tab === 'add') blankAdd();
    !deep || tab === 'add' ? history.pushState({ tab, deep: deep + 1 }, '') : history.replaceState({ tab, deep }, '');
  }
  showTab(tab);
  if (tab === 'us') usNow();
}
addEventListener('popstate', () => showTab(tabNow()));
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
$('closeadd').onclick = () => history.back();
drawPart();
/* Opens Squire with these verses. mins: how long, if it isn't the usual length */
function squireWith(name, list, mins) { ['detail', 'playlist', 'how', 'quiz'].forEach(d => $(d).close()); go('squire'); quizWith(name, list, mins); }
/* Saves a try with Squire. before: the verse as it was, so "count it anyway" can replace the first answer. Says if it just became memorized */
async function record(id, before, good) {
  const v = verses.find(v => v.id === id); if (!v) return false;
  const was = Object.fromEntries(['box', 'wait', 'wins', 'winDay', 'mem', 'due', 'seen', 'right', 'days', 'slip', 'kinds'].map(k => [k, before[k]])), after = practiced({ ...v.data, ...was }, good, true);
  await patch(v, { ...after, kinds: tally(before, 'squire') });
  return !known(before) && known(after);
}
/* Remembers how this device mishears words in one verse. They show on the verse's page, where you can remove them */
async function learn(id, list) {
  const v = verses.find(v => v.id === id), known = v?.data.also || [], fresh = list.filter(a => !known.some(k => k.want === a.want && k.heard === a.heard));
  if (v && fresh.length) await patch(v, { also: [...known, ...fresh].slice(-30) });
}
const everyList = () => [...everyOwn(), ...us().lists.map(l => ({ name: l.name, verses: l.verses.map(mineFor).filter(Boolean) }))];
setupSquire({ el, box, button, choices, plural, go, memory, begin, when, record, learn, timed, changed: () => draw(), playlists: everyList, trouble: e => trouble(e), verses: () => verses, ready: readyNow });
showTab(tabNow());
/* What to say when listening doesn't work */
function trouble(e) { return { 'not-allowed': 'Sword Lab isn’t allowed to use the microphone. Allow it in Chrome’s settings for this site, then try again.', 'service-not-allowed': 'Voice typing is turned off on this device.', 'audio-capture': 'No microphone was found.', network: 'Listening needs internet, and it couldn’t connect.' }[e.message] || 'Listening stopped unexpectedly.'; }

/* ---------- One verse ---------- */
let shown;
const current = () => verses.find(v => v.id === shown);
const opened = new Set();   // the parts of the verse's page you opened, so they stay open while you use them
const KINDS = { squire: 'With Squire', type: 'Typed it', blanks: 'Blanks', letters: 'First letters', cards: 'Flashcards' };
function openVerse(id) { shown = id; opened.clear(); drawDetail(); if (!$('detail').open) $('detail').showModal(); $('detail').scrollTop = 0; }
function drawDetail() {
  const v = current();
  if (!v) return $('detail').close();
  if (document.activeElement?.id === 'note') return;   // don't interrupt typing
  const d = v.data, at = step(d), seen = d.seen || 0, right = d.right || 0, kinds = Object.entries(KINDS).map(([k, name]) => [name, d.kinds?.[k] || 0]).filter(k => k[1]), before = seen - kinds.reduce((s, k) => s + k[1], 0), most = Math.max(before, ...kinds.map(k => k[1]));
  const number = (n, text) => spans('', el('strong', n), el('span', text)), level = box('level', ...STEPS.map((s, i) => el('span', s, i === at - 1 ? 'now' : '')));
  const kind = ([name, n]) => box('kind', el('span', name), meter(n, most, 'good1'), el('strong', String(n)));
  const label = el('label', 'Why this verse matters to me'), note = el('textarea'), saved = el('p', '', 'hint');
  label.htmlFor = note.id = 'note'; note.rows = 3; note.value = d.note || ''; saved.setAttribute('role', 'status');
  note.onchange = async () => {
    try { v.data = { ...current()?.data || v.data, note: note.value.trim() }; await saveVerse(v.id, v.data); saved.textContent = 'Note saved'; verses = verses.map(x => x.id === v.id ? { ...x, data: v.data } : x); syncSoon(); }
    catch { saved.textContent = 'The note could not be saved.'; }
  };
  const tags = box('themes'); themePicker(tags, () => (current() || v).data, t => { patch(v, { themes: t }); drawVerses(); drawLists(); drawHome(); if ($('playlist').open) drawList(); });
  const more = (name, ...kids) => { const e = el('details', '', 'card slim'); e.append(el('summary', name), ...kids); e.open = opened.has(name); e.ontoggle = () => { if (e.isConnected) e.open ? opened.add(name) : opened.delete(name); }; return e; };
  const doneBar = meter(at === 3 ? 1 : at === 2 ? .5 : .12, 1, 'tall'); if (at === 3) doneBar.firstChild.className = 'done';
  $('dettitle').textContent = d.ref; $('detversion').textContent = d.version;
  $('detbody').replaceChildren(...[el('p', d.text, 'passage'), tags,
    box('card', box('numbers', number(String(right), 'times right'), number(String(seen), 'times quizzed'), number(seen ? `${Math.round(right / seen * 100)}%` : '–', 'right')), box('', doneBar, level), el('p', due(d) ? `Ready to practice today. ${advice(d)}` : `It comes back ${onDay(d)}. ${advice(d)}`, 'hint')),
    seen > 0 && box('card', el('h3', 'How you’ve practiced'), ...kinds.map(kind), before > 0 && kind(['Earlier', before]), before > 0 && el('p', '“Earlier” is from before the app kept track of quiz types.', 'hint')),
    more('My note', box('', label, note, saved)), lists.length > 0 && more('Playlists', inLists(v)), d.also?.length > 0 && more('Also accepted out loud', accepted(v)),
    d.created > 1e12 && el('p', `Added ${new Date(d.created).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}`, 'dim center'),
    box('foot', cta('Quiz me on this verse', '', 'play', () => choose(d.ref, 'One verse', [current()])))].filter(Boolean));
}
/* Spellings Squire learned to accept */
function accepted(v) {
  const list = v.data.also || [];
  return box('stack', ...list.map(a => box('split mid', el('span', `“${a.show}” is “${a.word}”`), button('Remove', '', async () => { await patch(v, { also: list.filter(x => x !== a) }); drawDetail(); }))));
}
/* Saves a change to one verse without touching its progress */
async function patch(v, change) {
  v.data = { ...verses.find(x => x.id === v.id)?.data || v.data, ...change };
  verses = verses.map(x => x.id === v.id ? { ...x, data: v.data } : x);
  try { await saveVerse(v.id, v.data); syncSoon(); } catch { toast('That could not be saved.'); }
}

/* ---------- Add or change one verse ---------- */
const twin = (d, but) => verses.find(v => v.id !== but && v.data.ref === d.ref && v.data.version === d.version);
const fresh = d => ({ ref: d.ref, version: d.version, text: d.text, ...(d.themes && { themes: d.themes }), created: Date.now(), wait: 0, wins: 0, due: 0, seen: 0, right: 0 });
const favorite = () => memory('version') || 'NKJV';
/* A box for the version label. Any words will do */
function labelBox(i, value) { i.value = value; i.maxLength = 40; i.autocomplete = 'off'; i.placeholder = 'NKJV'; i.setAttribute('autocapitalize', 'characters'); return i; }
/* The themes on a verse. Tap one to take it off. The plus shows the rest, and a box for one of your own */
function themePicker(holder, get, change, open = false) {
  const on = themesOf(get()), redraw = now => { themePicker(holder, get, change, now); }, set = (name, yes) => { change(setTag(get().themes, name, yes)); redraw(open); };
  const chip = (name, yes) => { const b = button(name, 'chip', () => set(name, !yes)); b.setAttribute('aria-pressed', yes); if (yes) b.title = 'Tap to take it off'; return b; };
  const plus = button(open ? 'Done' : on.length ? 'Change' : 'Add a theme', '', () => { redraw(!open); holder.querySelector('.plus').focus(); }); plus.classList.add('plus'); plus.setAttribute('aria-expanded', open); withIcon(plus, open ? 'check' : 'plus', 18);
  const kids = open ? [...on.map(n => chip(n, true)), ...[...new Set([...THEMES, ...usedThemes()])].filter(n => !on.includes(n)).map(n => chip(n, false))] : on.map(n => { const s = el('span', n, 'tag'); return s; });
  const own = el('form', '', 'own'), i = el('input'), save = el('button', 'Add'); i.maxLength = 30; i.placeholder = 'Your own theme'; i.ariaLabel = 'Your own theme'; i.autocomplete = 'off'; own.append(i, save);
  own.onsubmit = e => { e.preventDefault(); const typed = tidy(i.value); if (!typed) return i.focus(); set([...THEMES, ...usedThemes()].find(t => t.toLowerCase() === typed.toLowerCase()) || typed, true); holder.querySelector('.own input').focus(); };
  holder.replaceChildren(box('row', ...kids, !open && plus), open ? own : '', open ? plus : '');
}
/* Builds the form used by Add and by Edit */
function verseForm(holder, v, after) {
  const id = v ? 'edit' : 'add', form = el(v ? 'form' : 'form', '', 'stack'), field = (tag, name, label) => { const l = el('label', label), i = el(tag); l.htmlFor = i.id = `${id}-${name}`; i.autocomplete = 'off'; return [box('', l, i), i]; };
  const [refBox, ref] = field('input', 'ref', 'Reference'), [versionBox, version] = field('input', 'version', 'Version'), [textBox, text] = field('textarea', 'text', 'Words of the verse');
  const wrong = el('p', '', 'error'), themed = el('fieldset'), tags = box('stack'), idea = box('idea', picture(knight(64, { full: false })), el('p')); let themes = v?.data.themes;
  themed.append(el('legend', 'Themes'), tags); wrong.setAttribute('role', 'alert'); wrong.hidden = true;
  ref.placeholder = 'John 3:16'; ref.value = v?.data.ref || ''; labelBox(version, v ? v.data.version : favorite());
  text.rows = v ? 7 : 5; text.value = v?.data.text || ''; text.placeholder = 'Type or paste the verse'; textBox.append(el('p', 'Quizzes check every word against this, so it needs to be exact.', 'hint'));
  let open = false; const data = () => ({ text: text.value, themes });
  const tell = () => { const auto = suggest(text.value).filter(t => themesOf(data()).includes(t)); idea.hidden = !!v || !auto.length; idea.lastChild.textContent = `${new Intl.ListFormat('en').format(auto)} ${auto.length === 1 ? 'is my suggestion' : 'are my suggestions'}. You can change ${auto.length === 1 ? 'it' : 'them'}.`; };
  const retheme = () => { themed.hidden = !text.value.trim(); if (!themed.hidden) themePicker(tags, data, t => { themes = t; tell(); }, open = tags.querySelector('.plus')?.ariaExpanded === 'true'); tell(); };
  const complain = m => { wrong.textContent = m; wrong.hidden = !m; if (m) wrong.scrollIntoView({ block: 'center' }); return !!m; };
  ref.oninput = () => { const r = parseRef(ref.value); if (r?.version) version.value = r.version; };   // "John 3:16 NIV" fills in both
  text.oninput = retheme;
  const save = async () => {
    const d = { ref: parseRef(ref.value)?.ref || tidy(ref.value), version: asVersion(version.value), text: tidy(text.value), themes }, key = v?.id || crypto.randomUUID();
    if (complain(!d.ref || !d.text ? 'Fill in the reference and the verse.' : !d.version ? 'Add a version, like NKJV.' : twin(d, v?.id) ? `You already have ${d.ref} in the ${d.version}.` : '')) return;
    try { await saveVerse(key, { ...(v ? verses.find(x => x.id === key)?.data || v.data : fresh(d)), ...d }); }
    catch { return complain('This verse could not be saved. Your device may be out of space.'); }
    await refresh(); syncSoon(); toast(`${d.ref} saved`); after(key);
  };
  // The themes box has a small form of its own, so this one is saved by its button and by Enter in the first two boxes
  const whole = box('stack', wrong, box('card', box('two', refBox, versionBox), textBox, themed), idea, box('foot', cta(v ? 'Save changes' : 'Save verse', '', 'check', save)));
  for (const i of [ref, version]) i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
  retheme(); holder.replaceChildren(whole);
}
function blankAdd() { verseForm($('addform'), null, () => { if (tabNow() === 'add') history.back(); blankAdd(); }); }
blankAdd();
$('edit').onclick = () => { verseForm($('editform'), current(), () => $('editor').close()); $('editor').showModal(); $('editor').scrollTop = 0; };
$('delete').onclick = async () => {
  const v = current(); await saveVerse(v.id, v.data, true); $('editor').close(); $('detail').close(); await refresh(); syncSoon();
  toast(`${v.data.ref} deleted`, async () => { await saveVerse(v.id, v.data); await refresh(); syncSoon(); });
};

/* ---------- Add many, from pasted text ---------- */
let found = [];
const manyLabel = () => asVersion($('manyversion').value) || favorite();
labelBox($('manyversion'), favorite()).oninput = () => preview();
$('addmany').onclick = () => { $('paste').value = ''; preview(); $('many').showModal(); $('many').scrollTop = 0; };
$('paste').oninput = () => preview();
function preview() {
  const { cards, loose } = readCards($('paste').value, manyLabel());
  if (loose) cards.unshift({ ref: '', version: manyLabel(), text: loose });
  found = cards;
  $('preview').replaceChildren(...found.map((c, i) => {
    const item = box('card'), ref = el('input'), label = labelBox(el('input'), c.version), text = el('textarea'), note = el('p', '', 'hint');
    ref.value = c.ref; ref.placeholder = 'Reference'; ref.setAttribute('aria-label', `Reference for verse ${i + 1}`); label.setAttribute('aria-label', `Version for verse ${i + 1}`);
    text.value = c.text; text.rows = 4; text.placeholder = 'Verse'; text.setAttribute('aria-label', `Words of verse ${i + 1}`);
    const tell = c.tell = () => { note.textContent = !c.ref.trim() ? 'Add the reference for this one.' : !c.text.trim() ? 'The words are missing.' : !c.version ? 'Add a version, like NKJV.' : twin({ ...c, ref: parseRef(c.ref)?.ref || c.ref }) ? 'You already have this one, so it will be skipped.' : ''; count(); };
    ref.oninput = () => { c.ref = ref.value; tell(); }; label.oninput = () => { c.version = asVersion(label.value); tell(); }; text.oninput = () => { c.text = text.value; tell(); };
    item.append(box('two', ref, label), text, note, button('Leave this one out', 'link', () => { found.splice(found.indexOf(c), 1); item.remove(); count(); }));
    return item;
  }));
  found.forEach(c => c.tell()); count();
}
function usable() {
  const seen = new Set();
  return found.map(c => ({ ref: parseRef(c.ref)?.ref || tidy(c.ref), version: c.version, text: tidy(c.text) }))
    .filter(c => c.ref && c.version && c.text && !twin(c) && !seen.has(c.ref + c.version) && seen.add(c.ref + c.version));
}
function count() {
  const n = usable().length;
  $('savemany').disabled = !n; $('savemany').querySelector('strong').textContent = n ? `Add ${plural(n, 'verse')}` : 'Add';
  $('found').textContent = found.length ? `Found ${plural(found.length, 'verse')}` : '';
}
$('savemany').onclick = async () => {
  const cards = usable();
  try { for (const c of cards) await saveVerse(crypto.randomUUID(), fresh(c)); } catch { toast('Some verses could not be saved.'); await refresh(); return; }
  $('many').close(); if (tabNow() === 'add') history.back(); toast(`${plural(cards.length, 'verse')} added`); await refresh(); syncSoon();
};

/* References brought in from Sword without their words. They wait here until you add them */
function waiting(list) {
  if (list) memory('waiting', JSON.stringify([...new Map(list.map(w => [w.join('|'), w])).values()]));
  try { return JSON.parse(memory('waiting') || '[]').filter(([ref, version]) => !twin({ ref, version })); } catch { return []; }
}
function drawWaiting() {
  const list = waiting(); $('waiting').hidden = !list.length; if (!list.length) return;
  $('waiting').replaceChildren(el('h2', `${plural(list.length, 'verse')} still need${list.length === 1 ? 's' : ''} the words`), el('p', 'These came from Sword as references only. Type or paste each one when you have a moment.'),
    button('Add the words', 'strong', () => { $('paste').value = list.map(([ref, version]) => `${ref} ${version}`).join('\n'); preview(); $('many').showModal(); }), button('Forget these', 'link', () => { const old = list; waiting([]); drawWaiting(); toast('Removed from the list', () => { waiting(old); drawWaiting(); }); }));
}

/* ---------- The Quiz tab: what to go over ---------- */
let want = '5', picked = null;   // want: the chosen bubble. picked: the verse you picked, if any
const missed = () => verses.filter(v => slipped(v.data));
function bubbles() {
  const own = everyOwn().filter(l => l.verses.length), mine = own.filter(l => !l.theme).slice(0, 2), themes = own.filter(l => l.theme).sort((a, b) => b.verses.length - a.verses.length).slice(0, 4 - mine.length), four = [...mine, ...themes];
  // Where each bubble sits: size, left, top. The last three are see-through
  const list = (i, spot) => four[i] && { key: (four[i].theme ? 'theme:' : 'list:') + four[i].name, label: four[i].name, name: four[i].name, list: () => four[i].verses, spot };
  return [
    { key: '5', label: '5 minutes', name: '5 minutes', list: () => timed(5), mins: 5, spot: [134, 108, 88] }, { key: '10', label: '10 minutes', name: '10 minutes', list: () => timed(10), mins: 10, spot: [106, 8, 34] },
    { key: 'all', label: 'Whole list', name: 'My whole list', list: () => wise(verses), mins: 0, spot: [104, 242, 24] },
    list(0, [102, 0, 148]), list(1, [94, 254, 144]), list(2, [76, 137, 0, 1]), list(3, [74, 146, 246, 1]),
    { key: 'pick', label: picked ? picked.data.ref : 'Pick a verse', name: 'One verse', list: () => picked ? [picked] : [], spot: [84, 234, 241, 1] },
    missed().length && { key: 'missed', label: 'Missed', name: 'Ones I missed', list: missed, spot: [74, 62, 251, 1] }
  ].filter(Boolean);
}
function drawQuiz() {
  picked = picked && verses.find(v => v.id === picked.id) || null;
  const all = bubbles(); if (!all.some(b => b.key === want) || want === 'pick' && !picked) want = '5';
  const now = all.find(b => b.key === want), n = now.list().length;
  $('bubbles').hidden = $('whattitle').hidden = !verses.length;
  $('bubbles').replaceChildren(...all.map(b => {
    const [size, x, y, see] = b.spot, e = button('', `bubble${see ? ' see' : ''}`, () => { if (b.key === 'pick') return openPick(); want = b.key; drawQuiz(); $('bubbles').querySelector('[aria-pressed=true]').focus({ preventScroll: true }); });
    e.append(el('span', b.label)); e.style.cssText = `left:${x / 3.5}%;top:${y}px;width:${size}px;height:${size}px;${size > 115 ? 'font-size:18px' : size < 80 ? 'font-size:14px' : ''}`; e.setAttribute('aria-pressed', b.key === want); return e;
  }));
  $('quizstart').replaceChildren(verses.length ? cta('Start quietly', now.key === 'pick' ? picked.data.ref : now.mins ? `Up to ${plural(n, 'verse')}` : plural(n, 'verse'), 'play', () => begin(now.list(), now.name, now.mins)) : cta('Add your first verse', 'Then you can practice it here', 'plus', () => go('add')));
}
function openPick() { $('pickfind').value = ''; drawPick(); $('pick').showModal(); $('pick').scrollTop = 0; }
const drawPick = () => $('picklist').replaceChildren(...verses.filter(matches($('pickfind').value)).map(v => row(v, () => { picked = v; want = 'pick'; $('pick').close(); drawQuiz(); })));
$('pickfind').oninput = drawPick;

/* ---------- A quiet quiz ---------- */
const QUIET = { blanks: 'Fill in the blanks', letters: 'First letters', type: 'Type it', cards: 'Flashcards' };
const allowed = () => Object.keys(QUIET).filter(k => memory('use-' + k) !== 'no');
/* The kind that suits a verse right now, out of the ones turned on in Settings */
function kindFor(d) {
  const m = modeFor(d), kind = { fade: 'blanks', voice: 'type' }[m.kind] || m.kind, on = allowed();
  return on.includes(kind) ? { kind, back: m.back } : { kind: on[(d.seen || 0) % on.length] || 'blanks' };
}
let turn = 0, game = null, ticking;   // turn: changes whenever practice moves on or stops, so old steps know to give up
$('quiz').addEventListener('close', () => {
  if ($('quiz').open) return;   // the browser can report a close late, after practice was opened again
  turn++; game = null; clearInterval(ticking); voice.hush(); refresh(); syncSoon();
});
const show = (...kids) => { $('stage').replaceChildren(...kids.filter(Boolean)); $('quiz').scrollTop = 0; };
/* Starts a quiz with these verses. mins: how long, where 0 is no limit */
function begin(list, name = 'Quiz', mins = usualMinutes()) {
  if (!list.length) return;
  turn++; voice.hush(); if (!$('quiz').open) $('quiz').showModal();
  play({ name, queue: [...list], right: 0, done: 0, missed: [], reached: [], kind: '', ends: mins && list.length > 1 ? Date.now() + mins * 6e4 : 0 });
  clearInterval(ticking); ticking = setInterval(tick, 1000); tick();
}
const late = () => !!game?.ends && Date.now() >= game.ends;
function tick() { $('quiztime').textContent = !game?.ends || game.over ? '' : late() ? 'Last one' : minutesLeft(game.ends - Date.now()); }
/* Time away from the app doesn't count */
let away = 0;
document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (away) { if (game?.ends) game.ends += Date.now() - away; away = 0; } });
$('quizclose').onclick = () => game?.done && !game.over ? finish() : $('quiz').close();
$('modes').onchange = () => { if ($('stage').querySelector('.w-missed, .w-wrong')) game.helped = game.queue[game.done].id; game.kind = $('modes').value; play(game); };

/* Saves how it went. good is true, false, or null for skipped. Repeat practice in the same round doesn't count */
async function score(v, good, kind, r) {
  const g = game, recall = g.helped !== v.id && (kind === 'type' || kind === 'cards');
  g.done++;
  if (good) g.right++; else g.missed.push({ v, r, skipped: good === null });
  if (g.review || good === null) return;
  const before = step(v.data), now = verses.find(x => x.id === v.id)?.data || v.data;
  v.data = { ...practiced(now, good, recall), kinds: tally(now, kind) };
  verses = verses.map(x => x.id === v.id ? { ...x, data: v.data } : x);
  if (step(v.data) > before) g.reached.push(v);
  try { await saveVerse(v.id, v.data); } catch { toast('Your progress could not be saved.'); }
}
const SCREENS = { cards: showCard, letters: showLetters, blanks: showBlanks, type: showType };
function play(g) {
  game = g; const me = ++turn, v = g.queue[g.done];
  if (!v || g.done && late()) return finish();
  const auto = g.kind ? { kind: g.kind } : kindFor(v.data), kind = auto.kind;
  segments($('quizsegs'), g.done, g.queue.length); $('qtitle').textContent = '';
  $('modes').hidden = false; $('modes').replaceChildren(...Object.keys(QUIET).filter(k => k === kind || allowed().includes(k)).map(k => new Option(QUIET[k], k))); $('modes').value = kind;
  const next = async (good, r) => {
    if (me !== turn) return;
    turn++; await score(v, good, kind, r);
    if ($('quiz').open) play(g);
  };
  SCREENS[kind](v, next, auto.back); tick();
  if (v.data.note) { const why = el('p', '', 'why dim'); why.append(el('b', 'Why it matters to me: '), v.data.note); $('stage').prepend(why); }
}
/* The bottom of every question: a way to carry on with Squire, then the buttons */
function under(...kids) {
  const b = button('', 'switchover', () => { const g = game, left = g.queue.slice(g.done), mins = g.ends ? Math.max(1, (g.ends - Date.now()) / 6e4) : 0; squireWith(g.name, left, mins); });
  b.append(picture(knight(48, { full: false })), el('span', 'Switch to Squire')); withIcon(b, 'next', 20, true);
  return box('foot', b, ...kids);
}
const title = d => box('split', el('h2', d.ref), el('span', d.version, 'note'));
/* You decide how it went */
const judge = next => [el('p', 'Did you know it?', 'center'), box('ghosts', button('Not yet', '', () => next(false)), withIcon(button('I knew it', 'strong', () => next(true)), 'check'))];

function finish() {
  const g = game, tries = g.done, left = g.queue.slice(g.done), week = daysThisWeek(); g.over = true; turn++;
  $('modes').hidden = true; $('qtitle').textContent = 'How it went'; segments($('quizsegs'), tries, g.queue.length); tick();
  const again = g.missed, name = again.length === 1 ? again[0].v.data.ref : `those ${again.length}`, some = again.slice(0, 3).map(m => { const e = box('', el('strong', m.v.data.ref)); if (m.r) e.append(marked(m.r, 'verse small')); return e; });
  show(box('results', picture(knight(190, { happy: g.right >= tries / 2 })), el('h1', !g.right ? 'Good try!' : tries === 1 ? 'You got it!' : `${g.right} of ${tries} right!`), week > 0 && el('p', `You’ve practiced ${plural(week, 'day')} this week.`)),
    again.length && box('card', box('split mid', el('h3', again.length === 1 ? 'One to try again' : `${words(again.length)} to try again`), !g.review && again.every(m => !m.skipped) && el('span', 'Back tomorrow', 'tag')), ...some, again.length > 3 && el('p', `And ${again.length - 3} more.`, 'hint')),
    ...g.reached.map(v => { const s = el('span', `${v.data.ref} is now `); s.append(el('strong', STEPS[step(v.data) - 1])); return box('card now', s, picture(icon('check'))); }),
    box('foot', again.length ? cta(`Practice ${name} again`, 'Just for practice', 'play', () => play({ ...g, queue: shuffle(again.map(m => m.v)), missed: [], reached: [], right: 0, done: 0, review: true, helped: null, ends: 0, over: false })) : left.length ? cta('Keep going', plural(left.length, 'more verse'), 'play', () => begin(left, g.name)) : cta('Done for today', '', 'check', () => $('quiz').close()),
      again.length && left.length && button('Keep going', '', () => begin(left, g.name)), (again.length || left.length) && button('Done for today', 'link', () => $('quiz').close())));
}

/* Flashcards. back: the words come first, and you name the reference */
function showCard(v, next, back) {
  const d = v.data, card = button('', 'flip', () => { turned ? flip() : ask.querySelector('.cta').click(); }), inner = spans('inner1'); let turned = false;
  const name = spans('card face', spans('', el('span', d.ref, 'display'), el('br'), el('span', d.version, 'dim'))), text = spans('card face', el('span', d.text, 'words')), faces = back ? [text, name] : [name, text];
  if (!back) text.prepend(spans('split', el('strong', d.ref), el('span', d.version, 'note')));
  faces[1].classList.add('back'); faces[1].ariaHidden = 'true'; inner.append(...faces); card.append(inner);
  const flip = () => { turned = card.classList.toggle('turned'); faces[0].ariaHidden = String(turned); faces[1].ariaHidden = String(!turned); };
  const ask = under(cta(back ? 'Show the reference' : 'Show the verse', back ? 'Which verse is this?' : 'Say it to yourself first', 'flip', () => { flip(); ask.replaceChildren(...judge(next)); }));
  show(card, ask);
}

/* First letters */
function showLetters(v, next) {
  const d = v.data, p = el('p', firstLetters(d.text), 'letters'), say = el('p', 'Say it to yourself, then see the verse.', 'dim');
  const ask = under(cta('Show the verse', '', 'flip', () => { p.textContent = d.text; p.className = 'verse'; say.remove(); ask.replaceChildren(...judge(next)); }));
  show(box('card ask', title(d), p), say, ask);
}

/* Fill in the blanks, by tapping words */
function showBlanks(v, next) {
  const d = v.data, all = pieces(d.text), keys = keyWords(all, shuffle), p = el('p', '', 'gaps'), blanks = [];
  const answers = [...keys].map(i => all[i].show), low = s => s.toLowerCase(), others = shuffle(verses.filter(x => x.id !== v.id)).slice(0, 6).flatMap(x => { const l = pieces(x.data.text); return [...keyWords(l, shuffle)].map(i => l[i].show); });
  const extra = [...new Map(others.filter(w => !d.text.toLowerCase().includes(low(w))).map(w => [low(w), w])).values()].slice(0, 2);
  const chips = shuffle([...answers, ...extra]).map(w => { const b = button(w, 'chip', () => put(b)); return b; });
  let at = 0;   // the blank that gets the next word
  const draw = () => { blanks.forEach((b, i) => { b.e.textContent = b.chip?.textContent || ''; b.e.className = b.chip ? 'full' : i === at ? 'next' : ''; b.e.ariaLabel = `Blank ${i + 1}, ${b.chip ? `${b.chip.textContent}. Tap to take it out` : 'empty'}`; }); chips.forEach(c => c.disabled = blanks.some(b => b.chip === c)); say.textContent = at < 0 ? 'Tap a word to take it out.' : 'Tap the next word'; };
  const free = () => blanks.findIndex(b => !b.chip), put = c => { if (at < 0) return; blanks[at].chip = c; const after = blanks.findIndex((b, i) => i > at && !b.chip); at = after < 0 ? free() : after; draw(); };
  const say = el('p', '', 'dim'); say.setAttribute('role', 'status');
  all.forEach((piece, i) => { if (!keys.has(i)) return p.append(piece.show); const n = blanks.length, e = button('', '', () => { blanks[n].chip = null; at = n; draw(); }); blanks.push({ e, chip: null, i }); p.append(e); });
  draw();
  show(box('card ask', title(d), p), say, box('words1', ...chips), under(cta('Check my answer', '', 'check', () => {
    const typed = all.map((piece, i) => { const b = blanks.find(b => b.i === i); return !b ? piece.show : b.chip?.textContent || ' '; }).join('');
    checked(v, check(d.text, typed), 'blanks', next);
  })));
}

/* The verse, with the words you missed marked */
function marked(r, cls) {
  const p = el('p', '', cls);
  for (const w of r.pieces) {
    if (w.kind === 'extra') p.append(el('span', w.said, 'w-extra'), ' ');
    else if (w.kind === 'ok') p.append(w.show + ' ');
    else { p.append(el('span', w.show, 'w-' + w.kind), ' '); if (w.kind === 'wrong') p.append(el('span', `(you said “${w.said}”)`, 'w-said'), ' '); }
  }
  return p;
}
/* What you got right, after typing or filling in blanks */
function checked(v, r, kind, next) {
  const helped = game.helped === v.id, good = r.perfect && !(helped && kind === 'type'), last = game.done + 1 >= game.queue.length || late(), after = practiced(v.data, good, kind === 'type' && !helped);
  const head = box('', el('h1', r.perfect ? helped ? 'Right, with a hint' : 'You got it!' : r.right / r.total >= .8 ? 'So close!' : 'Keep at it'), el('p', r.perfect ? 'Every word is right.' : `${r.right} of ${plural(r.total, 'word')} right${r.extra ? `, and ${plural(r.extra, 'extra word')}` : ''}.`, 'dim')); head.setAttribute('role', 'status');
  const on = cta(last ? 'See how I did' : 'Next verse', '', 'next', () => next(good, good ? null : r));
  $('modes').hidden = true; $('qtitle').textContent = QUIET[kind];
  show(box('verdict', picture(knight(92, { full: false, happy: r.perfect })), head),
    box('card ask', title(v.data), marked(r, 'verse'), el('p', game.review ? 'This one was just for practice, so nothing is saved.' : `Right ${after.right} of ${plural(after.seen, 'time')}. It comes back ${onDay(after)}.`, 'hint')),
    box('foot', !good && !helped && kind === 'type' && button('Count it anyway', '', () => next(true)), on));
  on.focus({ preventScroll: true });
}

/* Typing */
function showType(v, next) {
  const d = v.data, t = el('textarea'), l = el('label', 'Type the verse from memory'), hint = el('p', 'Capital letters and punctuation don’t count.', 'dim');
  t.rows = 6; t.id = l.htmlFor = 'answer'; t.autocomplete = 'off'; t.spellcheck = false; hint.setAttribute('role', 'status');
  const help = button('Give me a hint', '', () => { game.helped = v.id; const p = place(d.text, t.value, { ref: d.ref }); hint.textContent = p.next ? `Next words: ${p.next}` : 'That’s the whole verse.'; t.focus(); });
  show(box('card', title(d), box('', l, t)), hint, under(box('ghosts', help, button('Skip', '', () => next(null))), cta('Check my answer', '', 'check', () => checked(v, check(d.text, t.value, { ref: d.ref }), 'type', next))));
}

/* ---------- Progress ---------- */
function drawStats() {
  const seen = verses.reduce((s, v) => s + (v.data.seen || 0), 0), right = verses.reduce((s, v) => s + (v.data.right || 0), 0), rate = seen ? Math.round(right / seen * 100) : 0, week = daysThisWeek(), round = 2 * Math.PI * 84;
  if (!verses.length) return $('stats').replaceChildren(box('welcome', picture(knight(220)), el('p', 'Add a verse and take a quiz, and your progress shows up here.')), box('foot', cta('Add your first verse', '', 'plus', () => go('add'))));
  const ring = box('ring'); ring.innerHTML = `<svg aria-hidden="true" width="200" height="200" viewBox="0 0 200 200"><circle cx="100" cy="100" r="84"/>${rate ? `<circle class="part" cx="100" cy="100" r="84" stroke-dasharray="${round * rate / 100} ${round}" transform="rotate(-90 100 100)"/>` : ''}</svg>`;
  ring.append(box('', el('strong', seen ? `${rate}%` : '–'), el('span', 'right')));
  const going = verses.filter(v => !known(v.data)), works = going.filter(v => v.data.seen).sort((a, b) => (b.data.days?.at(-1) || '').localeCompare(a.data.days?.at(-1) || '') || a.data.right / a.data.seen - b.data.right / b.data.seen).slice(0, 5);
  const level = (n, i) => { const b = button('', '', () => { showOnly('@' + (i + 1)); go('verses'); }); b.append(el('strong', String(verses.filter(v => step(v.data) === i + 1).length)), el('span', n)); return b; };
  const work = v => { const b = button('', 'wip', () => openVerse(v.id)); b.append(spans('split', el('strong', v.data.ref), el('span', tried(v.data), 'note')), meter(v.data.right || 0, v.data.seen)); return b; };
  $('stats').replaceChildren(ring, box('center', el('p', seen ? `${right} right out of ${seen === 1 ? '1 quiz' : `${seen} quizzes`}` : 'No quizzes yet', 'strong1'), el('p', week ? `You’ve practiced on ${week} of the last 7 days.` : 'Today is a good day to begin.', 'dim')),
    box('levels', ...STEPS.map(level)),
    going.length ? box('card', box('split mid', el('h3', 'Works in progress'), button(`See all ${going.length}`, 'link', () => { showOnly('@learning'); go('verses'); })), ...works.map(work), !works.length && el('p', 'The verses you practice will show up here until they’re memorized.', 'hint')) : box('card', el('h3', 'Everything is memorized'), el('p', 'They still come back now and then, so they stay.')));
}

/* ---------- Syncing, settings and backup ---------- */
let syncTimer;
const syncSoon = () => { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 800); };
async function syncNow() {
  paint();
  if (!cloud.connected || !account()) return drawUs();
  try { await cloud.sync(); syncState('Synced.'); if (!$('quiz').open) await refresh(); usNow(true); }
  catch (e) { syncState(navigator.onLine === false ? 'You’re offline. Changes are saved here and will sync later.' : `Not synced yet, but everything is saved on this device. (${e.message})`); paint(true); usNow(); }
}
const syncState = text => document.querySelectorAll('.syncstate').forEach(e => e.textContent = text);
function paint(keepState) {
  const a = account();
  $('signin').hidden = !!a; $('signedin').hidden = !a;
  $('syncinfo').textContent = a ? `Signed in as ${a.email}. Your verses match on every device where you sign in.` : 'Sign in with your Sword email and password. Your verses stay private, apart from what you share in Us.';
  if (!a && !keepState) syncState(verses.length ? cloud.connected ? 'Saved on this device only. Sign in under Settings to sync.' : 'Saved on this device only.' : '');
}
// Without a Supabase project, the parts that need one stay out of sight
for (const e of document.querySelectorAll('.needs-cloud')) e.hidden = !cloud.connected;
$('settings').onclick = () => { paint(true); drawReminder(); document.querySelectorAll('.sec').forEach(s => s.open = false); $('panel').showModal(); $('panel').scrollTop = 0; };

/* The daily reminder, for this device */
const clock = at => new Date(`2000-01-01T${at}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
function drawReminder(error = '', note = '') {
  const at = reminder();
  $('remind').checked = !!at; $('remind').disabled = !canRemind; $('remindat').disabled = false;
  if (!$('remindat').value || at) $('remindat').value = at || memory('remindat') || '07:00';
  $('remindtime').hidden = !canRemind; $('remindtest').hidden = !at; $('remindtest').disabled = false;
  $('reminderror').textContent = error; $('reminderror').hidden = !error;
  $('remindinfo').textContent = note || (!canRemind ? 'This browser can’t show reminders. On your phone, open Sword Lab in Chrome.' : at ? `This device will remind you at about ${clock(at)}, on days when verses are ready.` : 'Off on this device. Each phone or computer has its own setting.');
}
async function setReminder(work, note) {
  for (const id of ['remind', 'remindat', 'remindtest']) $(id).disabled = true;
  $('reminderror').hidden = true; $('remindinfo').textContent = 'One moment…';
  try { await work(); drawReminder('', note); } catch (e) { drawReminder(e.message); }
}
$('remind').onchange = () => { const at = $('remindat').value || '07:00', on = $('remind').checked; setReminder(() => on ? remindAt(at) : stopReminding()); };
$('remindat').onchange = () => { const at = $('remindat').value; if (!at) return; memory('remindat', at); if (reminder()) setReminder(() => remindAt(at)); };
$('remindtest').onclick = () => setReminder(testReminder, 'Sent. It should appear within a minute.');

/* Chrome offers this when Sword Lab can be installed */
let installer;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; $('installbox').hidden = false; });
addEventListener('appinstalled', () => $('installbox').hidden = true);
$('install').onclick = async () => { const i = installer; installer = null; $('installbox').hidden = true; await i?.prompt(); };

$('signin').onsubmit = async e => {
  e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; $('signerror').hidden = true;
  try { await cloud.signIn($('email').value.trim(), $('password').value); $('password').value = ''; await refresh(); await syncNow(); toast('Signed in'); }
  catch (err) { $('signerror').textContent = `That didn’t work: ${err.message}`; $('signerror').hidden = false; }
  b.disabled = false;
};
$('signout').onclick = async () => { await stopReminding().catch(() => {}); drawReminder(); await cloud.signOut(); await refresh(); paint(); toast('Signed out. Your verses come back when you sign in.'); };
$('syncnow').onclick = async () => { await syncNow(); toast(document.querySelector('.syncstate').textContent); };
/* The four color themes. Each swatch wears its own colors */
function drawLooks() {
  const now = document.documentElement.dataset.theme; $('lookname').textContent = LOOKS[now];
  $('theme').replaceChildren(...Object.entries(LOOKS).map(([key, name]) => {
    const b = button('', 'look', () => { memory('theme', key); setTheme(key); drawLooks(); $('theme').querySelector('[aria-pressed=true]').focus({ preventScroll: true }); });
    b.dataset.theme = key; b.innerHTML = knight(100); b.append(el('span', name)); b.setAttribute('aria-pressed', key === now); if (key === now) b.insertAdjacentHTML('beforeend', `<span class="tick">${icon('check', 18)}</span>`); return b;
  }));
}
drawLooks();
/* Which quiet quizzes to use. At least one stays on */
$('kinds').append(...Object.entries(QUIET).map(([key, name]) => {
  const l = el('label', '', 'check'), c = el('input'); c.type = 'checkbox'; c.id = 'use-' + key; c.checked = memory('use-' + key) !== 'no';
  c.onchange = () => { memory('use-' + key, c.checked ? 'yes' : 'no'); if (!allowed().length) { c.checked = true; memory('use-' + key, 'yes'); toast('Keep at least one, so there’s something to do.'); } }; l.append(el('span', name), c); return l;
}));
labelBox($('defversion'), favorite()).onchange = () => { const v = asVersion($('defversion').value); memory('version', v); $('defversion').value = $('manyversion').value = favorite(); if (!$('add-ref').value && !$('add-text').value) blankAdd(); };
$('export').onclick = () => {
  const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'sword-lab', verses: verses.map(v => v.data), playlists: lists.map(ownList).map(l => ({ name: l.name, verses: l.verses.map(v => [v.data.ref, v.data.version]) })) }, null, 2)], { type: 'application/json' }));
  a.download = `sword-lab-backup-${new Date().toLocaleDateString('en-CA')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('import').onclick = bringIn;
$('file').onchange = async () => {
  try {
    const data = JSON.parse(await $('file').files[0].text()); if (!['sword', 'sword-lab'].includes(data.app)) throw 0;
    let n = 0, later = [];
    for (const d of data.verses) if (d.ref && d.text && !twin(d)) {
      if (d.src) { later.push([String(d.ref), String(d.version || '')]); continue; }   // Sword fetched these words online, and Lab only keeps words you typed
      const num = k => Number(d[k]) || 0;
      await saveVerse(crypto.randomUUID(), { ref: String(d.ref), version: String(d.version || ''), text: String(d.text), note: String(d.note || ''), also: Array.isArray(d.also) ? d.also.slice(-30).map(a => ({ want: String(a?.want), heard: String(a?.heard), show: String(a?.show), word: String(a?.word) })) : [], ...(d.themes && { themes: { add: Array.isArray(d.themes.add) ? d.themes.add.slice(0, 40).map(t => tidy(String(t)).slice(0, 30)).filter(Boolean) : [], drop: THEMES.filter(t => d.themes.drop?.includes?.(t)) } }), ...(d.kinds && { kinds: Object.fromEntries(Object.keys(KINDS).filter(k => +d.kinds[k] > 0).map(k => [k, +d.kinds[k]])) }), created: num('created') || Date.now(), ...(d.wait === undefined ? { box: num('box') } : { wait: num('wait'), wins: num('wins'), winDay: String(d.winDay || ''), mem: d.mem === true, days: Array.isArray(d.days) ? d.days.map(String).slice(-10) : [] }), due: num('due'), seen: num('seen'), right: num('right'), ...(d.slip && { slip: String(d.slip) }) }); n++;
    }
    await refresh();
    let m = 0;   // playlists you don't have yet
    for (const l of Array.isArray(data.playlists) ? data.playlists : []) {
      const name = tidy(String(l?.name || '')); if (!name || !Array.isArray(l.verses) || lists.some(x => x.data.name.toLowerCase() === name.toLowerCase())) continue;
      await saveList(crypto.randomUUID(), { name, verses: l.verses.map(r => verses.find(v => v.data.ref === r?.[0] && v.data.version === r?.[1])?.id).filter(Boolean) }); m++;
    }
    if (later.length) waiting([...waiting(), ...later]);
    await refresh(); syncSoon(); toast(`${plural(n, 'verse')}${m ? ` and ${plural(m, 'playlist')}` : ''} added.${later.length ? ` ${waiting().length} more need${waiting().length === 1 ? 's' : ''} the words. See Verses.` : ''}`);
  } catch { toast('That file isn’t a backup from Sword or Sword Lab.'); }
  $('file').value = '';
};
addEventListener('online', syncSoon);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (!$('quiz').open) draw(); syncSoon(); } });
navigator.serviceWorker?.register('sw.js').catch(() => {});
navigator.storage?.persist?.();
refresh().then(syncNow).then(() => keepReminding().catch(() => {})).catch(() => $('status').textContent = 'Your verses could not be opened. Close the app and open it again.');
