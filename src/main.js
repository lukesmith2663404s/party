import './styles.css';
import { createRoom, createRoomCode, playerRecord } from './engine/room.js';
import { firebase, setPlayer, startRoom, subscribeRoom, writeRoom } from './firebase/client.js';
import { renderBoard, renderHost, updateHost } from './screens/host.js';
import { renderJoined, renderPhone } from './screens/phone.js';
import { loadTheme } from './theme/load-theme.js';

const root = document.querySelector('#app');
let theme;

bootstrap();

async function bootstrap() {
  theme = await loadTheme('tiree');
  const roomCode = new URLSearchParams(location.search).get('room')?.toUpperCase();
  roomCode ? join(roomCode) : host();
}

async function host() {
  root.innerHTML = '<p class="loading">Creating your party…</p>';
  try {
    const { auth } = await firebase(); const room = createRoom(createRoomCode(), theme, auth.currentUser.uid);
    await writeRoom(room);
    await renderHost(root, { room, theme, onStart: () => startRoom(room.code, auth.currentUser.uid) });
    subscribeRoom(room.code, (updated) => { if (!updated) return; if (updated.state === 'board') renderBoard(root, theme); else updateHost(root, updated, theme); });
  } catch (error) { showError(error); }
}
async function join(code) {
  try {
    const { auth } = await firebase();
    renderPhone(root, { code, theme, onJoin: async (name, characterId) => {
      const character = theme.characters.find((entry) => entry.id === characterId);
      await setPlayer(code, playerRecord(auth.currentUser.uid, name, character)); renderJoined(root, code);
    }});
  } catch (error) { showError(error); }
}
function showError(error) { root.innerHTML = `<section class="screen"><h1>Unable to connect</h1><p class="muted">${error.message}</p><p class="muted">Check Anonymous Authentication and Realtime Database are enabled in Firebase.</p></section>`; }
