import QRCode from 'qrcode';

export async function renderHost(root, { room, theme, onStart }) {
  const link = new URL(window.location.href); link.search = `room=${room.code}`;
  root.innerHTML = `<section class="screen"><p class="eyebrow">${escape(theme.name)} party</p><h1>Bring everyone in.</h1><div class="lobby"><article><canvas id="qr"></canvas><p>Scan with a phone to join</p></article><article class="code"><span>Room code</span><strong>${room.code}</strong><button id="copy" class="quiet">Copy join link</button></article></div><section class="players"><div><p class="eyebrow">Players</p><h2 id="count">0 / ${theme.maxPlayers}</h2></div><div id="list" class="list"><p class="muted">Waiting for phones…</p></div></section><button id="start" class="primary" disabled>Start party</button></section>`;
  await QRCode.toCanvas(root.querySelector('#qr'), link.href, { width: 240, margin: 1, color: { dark: '#17455b', light: '#ffffff' } });
  root.querySelector('#copy').onclick = async () => { await navigator.clipboard.writeText(link.href); root.querySelector('#copy').textContent = 'Copied'; };
  root.querySelector('#start').onclick = onStart;
}
export function updateHost(root, room, theme) {
  const players = Object.values(room.players || {}), list = root.querySelector('#list');
  root.querySelector('#count').textContent = `${players.length} / ${theme.maxPlayers}`;
  list.innerHTML = players.length ? players.map((p) => `<div class="player">${escape(p.name)} <span>${escape(p.characterId)}</span></div>`).join('') : '<p class="muted">Waiting for phones…</p>';
  root.querySelector('#start').disabled = players.length < 2;
}
export function renderBoard(root, theme) { root.innerHTML = `<section class="screen"><p class="eyebrow">${escape(theme.name)} · Board round</p><h1>The party begins.</h1><div class="board">${theme.board.spaces.map((space, i) => `<div class="space ${space}">${space === 'start' ? '🏁' : space === 'star' ? '⭐' : space === 'event' ? '?' : i}</div>`).join('')}</div><p class="muted">The board is loaded from theme data. Turn and movement gameplay is the next milestone.</p></section>`; }
function escape(value) { return String(value).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
