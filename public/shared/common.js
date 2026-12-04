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
    const img = t.avatar ? `<img class="tav" src="${esc(t.avatar)}" alt="">` : '';
    return `<span class="tname${t.isHuman ? ' human' : ''}"${style}>${img}${esc(fullName(t))}</span>`;
  });
}

// nome mostrato: il nickname dei giocatori, nome e cognome dei tributi automatici
export function fullName(t) {
  return [t.name, t.surname].filter(Boolean).join(' ');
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

// Volto del tributo: foto/avatar se c'è, altrimenti le iniziali su sfondo colorato.
export function face(t, cls = '') {
  const bg = t.isHuman ? `--c:${t.color};` : '';
  if (t.avatar) return `<span class="face has-img ${cls}" style="${bg}background-image:url('${esc(t.avatar)}')"></span>`;
  return `<span class="face ${t.isHuman ? 'human' : 'bot'} ${cls}" style="${bg}">${esc(initials(t))}</span>`;
}
