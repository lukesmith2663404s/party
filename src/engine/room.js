const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function createRoomCode() {
  return [...crypto.getRandomValues(new Uint32Array(4))].map((n) => CHARS[n % CHARS.length]).join('');
}

export function createRoom(code, theme, hostUid) {
  return { code, hostUid, themeId: theme.id, state: 'character_select', createdAt: Date.now(), players: {}, board: { starPosition: 7, turn: 0 } };
}

export function playerRecord(uid, name, character) {
  return { uid, name: name.trim().slice(0, 20), characterId: character.id, coins: 10, stars: 0, position: 0, ready: true, connected: true };
}
