import QRCode from 'qrcode';

export async function renderHostLobby(root, { room, theme, onStart, demoMode }) {
  const joinUrl = new URL(window.location.href);
  joinUrl.search = `room=${room.code}`;
  root.innerHTML = `
    <section class="screen lobby">
      <div class="eyebrow">${demoMode ? 'DEMO MODE · ' : ''}${escapeHtml(theme.name)} party</div>
      <h1>Get the gang together.</h1>
      <div class="lobby-grid">
        <article class="join-card"><canvas id="qr-code" aria-label="QR code to join room"></canvas><p>Scan to join on your phone</p></article>
        <article class="room-card"><span class="label">Room code</span><strong>${room.code}</strong><button class="copy-button" type="button">Copy link</button><p>${demoMode ? 'Add Firebase credentials for live phones.' : 'Waiting for players…'}</p></article>
      </div>
      <section class="players"><div><span class="label">Players</span><h2 id="player-count">0 / ${theme.maxPlayers}</h2></div><div id="player-list" class="player-list"><p class="empty">Phones will appear here when they join.</p></div></section>
      <button id="start-button" class="primary" type="button" disabled>Start party</button>
    </section>`;
  await QRCode.toCanvas(root.querySelector('#qr-code'), joinUrl.href, { width: 250, margin: 1, color: { dark: '#183a54', light: '#ffffff' } });
  root.querySelector('.copy-button').addEventListener('click', async () => {
    await navigator.clipboard.writeText(joinUrl.href);
    root.querySelector('.copy-button').textContent = 'Copied!';
  });
  root.querySelector('#start-button').addEventListener('click', onStart);
}

export function updateLobby(root, room, theme) {
  const players = Object.values(room.players ?? {});
  root.querySelector('#player-count').textContent = `${players.length} / ${theme.maxPlayers}`;
  const list = root.querySelector('#player-list');
  list.innerHTML = players.length ? players.map((player) => `<div class="player"><span style="background:${escapeHtml(player.colour || '#789')}">${escapeHtml(player.emoji || '🎲')}</span>${escapeHtml(player.name)}</div>`).join('') : '<p class="empty">Phones will appear here when they join.</p>';
  root.querySelector('#start-button').disabled = players.length < 2;
}

function escapeHtml(value) { return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]); }
