// How Sword Lab looks: the color themes, Squire the knight, and the small icons. The colors themselves are at the top of style.css.
export const LOOKS = { forge: 'Forge', banner: 'Royal banner', sherbet: 'Sherbet', arcade: 'Arcade' };

const ICONS = {
  pen: '<path d="M5 19l1-4L16 5l3 3L9 18zM13.5 7.5l3 3"/>',
  trash: '<path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13"/>',
  flip: '<path d="M4 9a8 8 0 0 1 14-2l2 2M20 4v5h-5M20 15a8 8 0 0 1-14 2l-2-2M4 20v-5h5"/>',
  home: '<path d="M4 11l8-7 8 7v8.5a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  book: '<path d="M6 3.5h13v17H6.5A2.5 2.5 0 0 1 4 18V5.5a2 2 0 0 1 2-2zM4 18a2.5 2.5 0 0 1 2.5-2.5H19"/>',
  quiz: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  chart: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
  gear: '<path d="M10.4 5.2L10.6 2.4L13.4 2.4L13.6 5.2L15.7 6L17.8 4.2L19.8 6.2L18 8.3L18.8 10.4L21.6 10.6L21.6 13.4L18.8 13.6L18 15.7L19.8 17.8L17.8 19.8L15.7 18L13.6 18.8L13.4 21.6L10.6 21.6L10.4 18.8L8.3 18L6.2 19.8L4.2 17.8L6 15.7L5.2 13.6L2.4 13.4L2.4 10.6L5.2 10.4L6 8.3L4.2 6.2L6.2 4.2L8.3 6Z"/><circle cx="12" cy="12" r="2.8"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  up: '<path d="M5 15l7-7 7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  keys: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>',
  play: '<path d="M8 5.5l10 6.5-10 6.5z" fill="currentColor"/>'
};
export const icon = (name, size = 24) => `<svg class="ic" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24">${ICONS[name]}</svg>`;

/* Squire. The colors come from the theme, so the armor changes with it */
const HEAD = id => `<path d="M94 32C82 4 110 -12 140 -2C174 8 190 46 178 92C172 68 158 54 142 48C124 42 110 38 102 38Z" fill="var(--plume)"/><path d="M112 14C138 12 160 30 168 58M108 26C130 26 148 36 158 50" fill="none" stroke="var(--deep)" stroke-opacity=".28" stroke-width="4" stroke-linecap="round"/><path d="M38 94C38 50 64 30 100 30C136 30 162 50 162 94L157 138C152 160 126 172 100 182C74 172 48 160 43 138Z" fill="url(#${id})" stroke="var(--deep)" stroke-width="5" stroke-linejoin="round"/><path d="M100 30C136 30 162 50 162 94L157 138C152 160 126 172 100 182Z" fill="var(--deep)" fill-opacity=".13"/><path d="M50 88Q50 78 60 78H140Q150 78 150 88V106Q150 116 140 116H113L109 160Q100 166 91 160L87 116H60Q50 116 50 106Z" fill="var(--deep)" stroke="var(--trim)" stroke-width="7" stroke-linejoin="round"/><path d="M95 29h10v46H95z" fill="var(--trim)"/><g fill="var(--deep)"><circle cx="60" cy="131" r="3.5"/><circle cx="73" cy="131" r="3.5"/><circle cx="66" cy="143" r="3.5"/><circle cx="78" cy="145" r="3.5"/><circle cx="140" cy="131" r="3.5"/><circle cx="127" cy="131" r="3.5"/><circle cx="134" cy="143" r="3.5"/><circle cx="122" cy="145" r="3.5"/></g>`;
const BODY = id => `<path d="M40 40L49 62V214H31V62Z" fill="var(--m1)" stroke="var(--deep)" stroke-width="4" stroke-linejoin="round"/><path d="M40 60V210" stroke="var(--m2)" stroke-width="4"/><rect x="12" y="210" width="56" height="13" rx="6" fill="var(--trim)" stroke="var(--deep)" stroke-width="4"/><rect x="34" y="222" width="12" height="36" fill="var(--deep)"/><circle cx="40" cy="264" r="9" fill="var(--trim)" stroke="var(--deep)" stroke-width="4"/><g fill="url(#${id})" stroke="var(--deep)" stroke-width="5" stroke-linejoin="round"><path d="M108 272h38v46q0 6-6 6h-38q-6 0-4-8zM154 272h38l10 44q2 8-4 8h-38q-6 0-6-6z"/><path d="M96 190H204L212 236L196 288H104L88 236Z"/><path d="M92 206C70 206 52 220 44 238"/><path d="M208 204C230 210 238 226 240 246L216 250Z"/><ellipse cx="86" cy="208" rx="28" ry="23"/><ellipse cx="214" cy="208" rx="28" ry="23"/><circle cx="40" cy="240" r="17"/></g><path d="M100 262H200" stroke="var(--trim)" stroke-width="11"/><path d="M150 196V256" stroke="var(--deep)" stroke-opacity=".3" stroke-width="4"/><path d="M192 222Q232 224 276 216Q286 284 234 316Q190 288 192 222Z" fill="var(--shield)" stroke="var(--deep)" stroke-width="5" stroke-linejoin="round"/><path d="M234 230V300M206 254H264" stroke="var(--m1)" stroke-width="12" stroke-linecap="round"/>`;
const EYES = { calm: '<g class="eyes" fill="var(--glow)"><ellipse cx="76" cy="97" rx="8" ry="11"/><ellipse cx="124" cy="97" rx="8" ry="11"/></g>', happy: '<path d="M66 102q11-15 22 0M112 102q11-15 22 0" fill="none" stroke="var(--glow)" stroke-width="7" stroke-linecap="round"/>' };
let made = 0;
/* full: head to foot, with sword and shield. Otherwise only the helmet */
export function knight(size, { full = true, happy = false } = {}) {
  const id = 'metal' + ++made, metal = `<defs><linearGradient id="${id}" x1=".15" y1="0" x2=".85" y2="1"><stop offset="0" stop-color="var(--m1)"/><stop offset="1" stop-color="var(--m2)"/></linearGradient></defs>`, eyes = EYES[happy ? 'happy' : 'calm'];
  return full ? `<svg class="knight" aria-hidden="true" width="${Math.round(size * .9)}" height="${size}" viewBox="4 0 297 330">${metal}${BODY(id)}<g transform="translate(50 18)">${HEAD(id)}${eyes}</g></svg>`
    : `<svg class="knight" aria-hidden="true" width="${size}" height="${size}" viewBox="-4 -10 208 208">${metal}${HEAD(id)}${eyes}</svg>`;
}

/* Small bars that show how far along you are. A long list gets one bar */
export function segments(holder, done, total) {
  holder.hidden = total < 2; holder.ariaHidden = 'true';
  if (total > 15) { holder.innerHTML = '<i class="whole"><b></b></i>'; holder.querySelector('b').style.width = `${done / total * 100}%`; return; }
  holder.replaceChildren(...Array.from({ length: total }, (_, i) => { const e = document.createElement('i'); if (i < done) e.className = 'on'; return e; }));
}
export const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/* Icons and knights that are already in index.html */
export function dress(root = document) {
  for (const e of root.querySelectorAll('[data-icon]')) e.insertAdjacentHTML('afterbegin', icon(e.dataset.icon, +e.dataset.size || 22));
  for (const e of root.querySelectorAll('[data-end]')) e.insertAdjacentHTML('beforeend', `<span class="end">${icon(e.dataset.end)}</span>`);
  for (const e of root.querySelectorAll('[data-knight]')) e.insertAdjacentHTML('afterbegin', knight(+e.dataset.knight, { full: 'full' in e.dataset }));
}
