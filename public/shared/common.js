// Utilità condivise tra schermo principale e telefoni.

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Sostituisce [[id]] con il nome colorato del tributo.
export function renderNames(text, byId) {
  return esc(text).replace(/\[\[(\w+)\]\]/g, (_, id) => {
    const t = byId(id);
    if (!t) return '???';
    const style = t.isHuman ? ` style="--c:${t.color}"` : '';
    return `<span class="tname${t.isHuman ? ' human' : ''}"${style}>${esc(t.name)} ${esc(t.surname)}</span>`;
  });
}

export function initials(t) {
  return (t.name[0] || '?').toUpperCase() + (t.surname[0] || '').toUpperCase();
}

// Orologio sincronizzato con il server.
let offset = 0;
export function syncClock(serverNow) {
  if (serverNow) offset = serverNow - Date.now();
}
export function secondsLeft(timerEnd) {
  if (!timerEnd) return 0;
  return Math.max(0, Math.ceil((timerEnd - (Date.now() + offset)) / 1000));
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
