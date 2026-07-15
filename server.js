
const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const QRCode = require('qrcode');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const THEMES = path.join(ROOT, 'themes');

app.use(express.static(PUBLIC));
app.use('/themes', express.static(THEMES));

function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function loadThemes() {
  const result = [];
  for (const folder of fs.readdirSync(THEMES, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    const themeFile = path.join(THEMES, folder.name, 'theme.json');
    if (fs.existsSync(themeFile)) {
      const theme = readJSON(themeFile);
      theme.assetFolder = `/themes/${folder.name}`;
      result.push(theme);
    }
  }
  return result;
}
const THEMES_CACHE = loadThemes();

function themeById(id) {
  return THEMES_CACHE.find(t => t.id === id) || THEMES_CACHE[0];
}

function buildBoardSpaces(theme) {
  const board = theme.board;
  const total = 2 * (board.cols + board.rows) - 4;
  const arr = [];
  for (let i = 0; i < total; i++) {
    let type = 'normal';
    if (i === board.startIndex) type = 'start';
    else if ((board.coinPlusIndices || []).includes(i)) type = 'plus';
    else if ((board.coinMinusIndices || []).includes(i)) type = 'minus';
    else if ((board.eventIndices || []).includes(i)) type = 'event';
    arr.push({ index: i, type });
  }
  return arr;
}

function randomStarIndex(theme, occupied = []) {
  const total = 2 * (theme.board.cols + theme.board.rows) - 4;
  const candidates = [];
  for (let i = 0; i < total; i++) {
    if (i === theme.board.startIndex) continue;
    candidates.push(i);
  }
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function colorForIndex(i) {
  const colors = ['#2b8cbe','#74c476','#f46d43','#756bb1','#31a354','#fdae6b','#4cb5ae','#d95c5c'];
  return colors[i % colors.length];
}

const rooms = new Map(); // code -> room
const sockets = new Map(); // ws -> client meta

function publicRoomState(room) {
  return {
    code: room.code,
    theme: room.theme,
    phase: room.phase,
    players: room.players.map((p, idx) => ({
      id: p.id,
      name: p.name,
      characterId: p.characterId,
      coins: p.coins,
      stars: p.stars,
      position: p.position,
      connected: p.connected,
      color: p.color || colorForIndex(idx)
    })),
    currentTurnIndex: room.currentTurnIndex,
    starSpaceIndex: room.starSpaceIndex,
    pendingStarPurchase: room.pendingStarPurchase,
    pendingMinigame: room.pendingMinigame,
    lastRoll: room.lastRoll,
    rolling: room.rolling
  };
}

function send(ws, msg) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(room) {
  const payload = JSON.stringify({ type: 'room_state', room: publicRoomState(room) });
  for (const ws of room.clients) {
    if (ws.readyState === WebSocket.OPEN) ws.send(payload);
  }
}

function sendError(ws, message) {
  send(ws, { type: 'error', message });
}

function getClient(ws) {
  return sockets.get(ws);
}

function attachRoom(client, room) {
  client.roomCode = room.code;
  room.clients.add(client.ws);
}

function detachRoom(client) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  if (room) room.clients.delete(client.ws);
  client.roomCode = null;
}

function ensureRoom(code) {
  return rooms.get(code);
}

function syncCharacterSlots(room) {
  for (const player of room.players) {
    const same = room.players.find(p => p.characterId === player.characterId);
    if (same && same.id !== player.id) {
      // keep first claim only; duplicates are prevented before this.
    }
  }
}

function initRoom(themeId) {
  const theme = themeById(themeId);
  const code = makeCode();
  const room = {
    code,
    theme,
    phase: 'lobby',
    hostId: null,
    clients: new Set(),
    players: [],
    currentTurnIndex: 0,
    starSpaceIndex: randomStarIndex(theme),
    lastRoll: null,
    rolling: false,
    pendingStarPurchase: null,
    pendingMinigame: null,
    turnCount: 0
  };
  rooms.set(code, room);
  return room;
}

function getPlayer(room, id) {
  return room.players.find(p => p.id === id);
}

function activePlayer(room) {
  return room.players[room.currentTurnIndex];
}

function movePlayer(room, player, steps) {
  const totalSpaces = 2 * (room.theme.board.cols + room.theme.board.rows) - 4;
  player.position = (player.position + steps) % totalSpaces;
  player.laps = (player.laps || 0) + ((player.position + steps) >= totalSpaces ? 1 : 0);
}

function resolveLanding(room, player) {
  const board = room.theme.board;
  const idx = player.position;
  let text = '';
  if (idx === board.startIndex) {
    text = 'Landed on Start.';
  } else if ((board.coinPlusIndices || []).includes(idx)) {
    player.coins += board.coinGain ?? 3;
    text = `Gain +${board.coinGain ?? 3} coins.`;
  } else if ((board.coinMinusIndices || []).includes(idx)) {
    player.coins = Math.max(0, player.coins - (board.coinLoss ?? 3));
    text = `Lose ${(board.coinLoss ?? 3)} coins.`;
  } else if ((board.eventIndices || []).includes(idx)) {
    text = 'Event space coming soon.';
  }
  if (idx === room.starSpaceIndex) {
    room.pendingStarPurchase = { playerId: player.id };
    text += ' You found the star!';
  }
  return text;
}

function advanceTurn(room) {
  if (room.players.length === 0) return;
  room.currentTurnIndex = (room.currentTurnIndex + 1) % room.players.length;
  room.turnCount += 1;
  room.pendingStarPurchase = null;
  room.rolling = false;
  if (room.turnCount % room.players.length === 0) {
    room.pendingMinigame = { id: 'placeholder', label: 'Minigames coming soon' };
  } else {
    room.pendingMinigame = null;
  }
  broadcast(room);
}

function startTurn(room) {
  room.pendingStarPurchase = null;
  room.pendingMinigame = null;
  room.rolling = false;
  broadcast(room);
}

function buildRoomSnapshotForJoin(room, ws, client) {
  client.roomCode = room.code;
  room.clients.add(ws);
  send(ws, { type: 'welcome', me: {
    id: client.id,
    isHost: client.isHost,
    name: client.name
  }, room: publicRoomState(room) });
  broadcast(room);
}

function createPlayerState(client, name) {
  return {
    id: client.id,
    name: name || 'Player',
    characterId: null,
    coins: client.room?.theme?.startingCoins ?? 10,
    stars: 0,
    position: 0,
    connected: true,
    color: client.color || '#2b8cbe',
    ready: false
  };
}

app.get('/api/themes', (req, res) => {
  res.json(THEMES_CACHE.map(t => t));
});

app.get('/api/qr', async (req, res) => {
  const text = req.query.text || '';
  if (!text) return res.status(400).send('Missing text');
  try {
    const svg = await QRCode.toString(text, { type: 'svg', margin: 1, width: 512 });
    res.type('image/svg+xml').send(svg);
  } catch (e) {
    res.status(500).send(String(e));
  }
});

app.get('/', (req, res) => res.sendFile(path.join(PUBLIC, 'index.html')));
app.get('/phone.html', (req, res) => res.sendFile(path.join(PUBLIC, 'phone.html')));

wss.on('connection', (ws) => {
  const id = Math.random().toString(36).slice(2, 10);
  const client = { ws, id, isHost: false, roomCode: null, name: 'Player', color: colorForIndex(0) };
  sockets.set(ws, client);
  send(ws, { type: 'welcome', me: { id, isHost: false, name: client.name } });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (e) { return sendError(ws, 'Invalid message'); }
    const c = getClient(ws);
    if (!c) return;

    try {
      if (msg.type === 'host_ping') {
        c.isHost = true;
        send(ws, { type: 'welcome', me: { id: c.id, isHost: true, name: 'Host' } });
        return;
      }

      if (msg.type === 'create_room') {
        const theme = themeById(msg.themeId);
        if (!theme) return sendError(ws, 'Unknown theme');
        if (c.roomCode) detachRoom(c);
        const room = initRoom(theme.id);
        room.hostId = c.id;
        c.isHost = true;
        c.room = room;
        c.name = 'Host';
        c.color = '#1f8a70';
        attachRoom(c, room);
        send(ws, { type: 'welcome', me: { id: c.id, isHost: true, name: 'Host' }, room: publicRoomState(room) });
        broadcast(room);
        return;
      }

      if (msg.type === 'join_room') {
        const code = String(msg.code || '').toUpperCase().trim();
        const room = rooms.get(code);
        if (!room) return sendError(ws, 'Room not found');
        if (room.players.length >= (room.theme.maxPlayers || 8) && !room.players.some(p => p.id === c.id)) {
          return sendError(ws, 'Room is full');
        }
        if (msg.name) c.name = String(msg.name).trim().slice(0, 20) || 'Player';
        c.color = colorForIndex(room.players.length);
        if (!room.players.some(p => p.id === c.id)) {
          room.players.push({
            id: c.id,
            name: c.name,
            characterId: msg.characterId || null,
            coins: room.theme.startingCoins ?? 10,
            stars: 0,
            position: 0,
            connected: true,
            color: c.color,
            ready: false
          });
        } else {
          const p = room.players.find(p => p.id === c.id);
          p.connected = true;
          p.name = c.name;
        }
        attachRoom(c, room);
        c.room = room;
        send(ws, { type: 'welcome', me: { id: c.id, isHost: c.isHost, name: c.name }, room: publicRoomState(room) });
        broadcast(room);
        return;
      }

      const room = c.roomCode ? rooms.get(c.roomCode) : null;
      if (!room) return sendError(ws, 'Join a room first');

      if (msg.type === 'select_character') {
        const player = getPlayer(room, c.id);
        if (!player) return;
        const chosen = String(msg.characterId || '');
        if (!room.theme.characters.some(ch => ch.id === chosen)) return sendError(ws, 'Unknown character');
        const taken = room.players.some(p => p.id !== player.id && p.characterId === chosen);
        if (taken) return sendError(ws, 'That character is already taken');
        player.characterId = chosen;
        player.ready = true;
        broadcast(room);
        return;
      }

      if (msg.type === 'start_game') {
        if (room.hostId !== c.id) return sendError(ws, 'Only the host can start the game');
        if (room.players.length < 2) return sendError(ws, 'Need at least 2 players');
        if (room.players.some(p => !p.characterId)) return sendError(ws, 'Every player needs a character');
        room.phase = 'board';
        room.currentTurnIndex = 0;
        room.starSpaceIndex = randomStarIndex(room.theme);
        room.lastRoll = null;
        room.pendingStarPurchase = null;
        room.pendingMinigame = null;
        room.turnCount = 0;
        broadcast(room);
        return;
      }

      const current = activePlayer(room);
      const isCurrent = current && current.id === c.id;
      const isHost = room.hostId === c.id;

      if (msg.type === 'roll_dice') {
        if (room.phase !== 'board') return sendError(ws, 'Not on the board yet');
        if (!isCurrent && !isHost) return sendError(ws, 'Not your turn');
        if (room.rolling) return;
        room.rolling = true;
        broadcast(room);
        const roll = 1 + Math.floor(Math.random() * (room.theme.board.diceSides || 12));
        const totalSpaces = 2 * (room.theme.board.cols + room.theme.board.rows) - 4;
        current.position = (current.position + roll) % totalSpaces;
        const landed = resolveLanding(room, current);
        if (current.position === room.starSpaceIndex) {
          room.pendingStarPurchase = { playerId: current.id };
        }
        room.lastRoll = { playerName: current.name, roll, spaceText: landed };
        broadcast(room);
        send(ws, { type: 'roll_result', playerName: current.name, roll, spaceText: landed });
        setTimeout(() => {
          room.rolling = false;
          broadcast(room);
        }, 250);
        return;
      }

      if (msg.type === 'buy_star') {
        const player = getPlayer(room, c.id);
        if (!player) return;
        if (!room.pendingStarPurchase || room.pendingStarPurchase.playerId !== player.id) return sendError(ws, 'No star to buy');
        if (player.coins < (room.theme.starCost || 20)) return sendError(ws, 'Not enough coins');
        player.coins -= room.theme.starCost || 20;
        player.stars += 1;
        room.starSpaceIndex = randomStarIndex(room.theme);
        room.pendingStarPurchase = null;
        room.lastRoll = { playerName: player.name, roll: 0, spaceText: `${player.name} bought a ${room.theme.starName || 'Star'}!` };
        broadcast(room);
        return;
      }

      if (msg.type === 'end_turn') {
        if (!isCurrent && !isHost) return sendError(ws, 'Not your turn');
        advanceTurn(room);
        return;
      }

      if (msg.type === 'open_placeholder_minigame') {
        if (room.hostId !== c.id) return sendError(ws, 'Only host');
        room.pendingMinigame = { id: 'placeholder', label: 'Minigames coming soon' };
        broadcast(room);
        return;
      }

    } catch (e) {
      sendError(ws, e.message || String(e));
    }
  });

  ws.on('close', () => {
    const c = sockets.get(ws);
    if (!c) return;
    if (c.roomCode) {
      const room = rooms.get(c.roomCode);
      if (room) {
        const p = room.players.find(p => p.id === c.id);
        if (p) p.connected = false;
        room.clients.delete(ws);
        if (room.hostId === c.id) {
          room.hostId = room.players[0]?.id || null;
        }
        broadcast(room);
      }
    }
    sockets.delete(ws);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Tiree Party Game running on http://localhost:${PORT}`);
});
