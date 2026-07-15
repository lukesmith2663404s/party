
const app = document.getElementById('app');

const state = {
  screen: location.pathname.includes('phone') ? 'phone' : 'host',
  themes: [],
  selectedThemeId: 'tiree',
  room: null,
  me: null,
  socket: null,
  connected: false,
  pendingJoin: null,
  pendingCreateRoom: false,
  joinCode: new URLSearchParams(location.search).get('room') || '',
  name: localStorage.getItem('tiree_name') || '',
};

const COLORS = ['#2b8cbe','#74c476','#f46d43','#756bb1','#31a354','#fdae6b','#4cb5ae','#d95c5c'];

function qs(id){ return document.getElementById(id); }

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const child of children.flat()) {
    if (child == null) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

function theme() {
  return state.room?.theme || state.themes.find(t => t.id === state.selectedThemeId) || state.themes[0] || null;
}

function applyTheme(t) {
  if (!t) return;
  document.documentElement.style.setProperty('--bg', t.background || '#f6fbf8');
  document.documentElement.style.setProperty('--surface', t.surface || '#fff');
  document.documentElement.style.setProperty('--surface2', 'rgba(255,255,255,.72)');
  document.documentElement.style.setProperty('--text', t.text || '#183028');
  document.documentElement.style.setProperty('--accent', t.accent || '#1f8a70');
  document.documentElement.style.setProperty('--accent2', t.accent2 || '#f4d06f');
  document.documentElement.style.setProperty('--board-cols', t.board?.cols || 8);
  document.documentElement.style.setProperty('--board-rows', t.board?.rows || 6);
}

async function fetchJSON(url, opts) {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(await r.text());
  return await r.json();
}

function wsURL() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}`;
}

function connect() {
  const ws = new WebSocket(wsURL());
  state.socket = ws;
  ws.addEventListener('open', () => {
    state.connected = true;
    if (state.screen === 'host') {
      send({ type: 'host_ping' });
      if (state.pendingCreateRoom) {
        state.pendingCreateRoom = false;
        createRoom();
      }
    } else if (state.pendingJoin) {
      const { code } = state.pendingJoin;
      state.pendingJoin = null;
      joinRoom(code, true);
    } else if (state.joinCode) {
      joinRoom(state.joinCode, true);
    }
  });
  ws.addEventListener('message', ev => handle(JSON.parse(ev.data)));
  ws.addEventListener('close', () => { state.connected = false; setTimeout(connect, 1200); });
}

function send(msg) {
  if (!state.socket || state.socket.readyState !== WebSocket.OPEN) return;
  state.socket.send(JSON.stringify(msg));
}

function handle(msg) {
  if (msg.type === 'welcome') {
    state.me = msg.me;
    if (msg.room) {
      state.room = msg.room;
      applyTheme(msg.room.theme);
    }
    render();
    return;
  }
  if (msg.type === 'room_state') {
    state.room = msg.room;
    state.me = state.me || msg.room.players.find(p => p.id === msg.me?.id) || state.me;
    applyTheme(msg.room.theme);
    render();
    return;
  }
  if (msg.type === 'roll_result') {
    const themeName = theme()?.name || 'Theme';
    alert(`${msg.playerName} rolled ${msg.roll}.\n${msg.spaceText || ''}`);
    render();
    return;
  }
  if (msg.type === 'error') {
    alert(msg.message);
  }
}

async function init() {
  state.themes = await fetchJSON('/api/themes');
  if (!state.themes.find(t => t.id === state.selectedThemeId) && state.themes[0]) {
    state.selectedThemeId = state.themes[0].id;
  }
  const params = new URLSearchParams(location.search);
  const roomFromUrl = params.get('room');
  if (roomFromUrl) state.joinCode = roomFromUrl.toUpperCase();
  const nameFromUrl = params.get('name');
  if (nameFromUrl) {
    state.name = nameFromUrl;
    localStorage.setItem('tiree_name', nameFromUrl);
  }
  applyTheme(theme());
  connect();
  window.addEventListener('resize', render);
  render();
}

function render() {
  document.title = `${theme()?.name || 'Party'} Game`;
  app.innerHTML = '';
  if (state.screen === 'host') app.append(renderHost());
  else app.append(renderPhone());
}

function renderHost() {
  const t = theme();
  if (!state.room) {
    return el('div', { class: 'screen' }, [
      el('div', { class: 'header' }, [
        el('div', {}, [
          el('h1', {}, ['Choose a theme']),
          el('div', { class: 'sub' }, ['Create the room once you pick one.'])
        ]),
        el('button', { class: 'btn', onclick: createRoom }, ['Create room'])
      ]),
      el('div', { class: 'card' }, [
        el('div', { class: 'grid theme-grid' }, state.themes.map(th => {
          const active = th.id === state.selectedThemeId;
          return el('button', {
            class: `theme-card ${active ? 'active' : ''}`,
            onclick: () => { state.selectedThemeId = th.id; applyTheme(th); render(); }
          }, [
            el('div', { class: 'theme-chip' }, [th.name]),
            el('h3', { style: 'margin:12px 0 4px;' }, [th.subtitle || th.name]),
            el('div', { class: 'muted' }, [`${th.characters?.length || 0} characters • ${th.maxPlayers || 8} players • star ${th.starCost || 20}`])
          ]);
        }))
      ])
    ]);
  }

  const room = state.room;
  const players = room.players || [];
  const current = players[room.currentTurnIndex] || null;
  const joinLink = `${location.origin}/phone.html?room=${encodeURIComponent(room.code)}`;

  return el('div', { class: 'screen' }, [
    el('div', { class: 'header' }, [
      el('div', {}, [
        el('h1', {}, [`${t?.name || 'Game'} • ${room.code}`]),
        el('div', { class: 'sub' }, [`${room.phase} • ${players.length}/${t?.maxPlayers || 8} players`])
      ]),
      el('div', { class: 'row' }, [
        el('button', {
          class: 'btn secondary',
          disabled: !room,
          onclick: () => navigator.clipboard?.writeText(joinLink)
        }, ['Copy join link']),
        el('button', {
          class: 'btn',
          disabled: players.length < 2 || players.some(p => !p.characterId),
          onclick: () => send({ type: 'start_game' })
        }, ['Start game'])
      ])
    ]),
    room.phase === 'lobby' ? renderLobby(room, joinLink) : renderBoard(room, current),
  ]);
}

function renderLobby(room, joinLink) {
  const t = theme();
  return el('div', { class: 'two-col' }, [
    el('div', { class: 'stack' }, [
      el('div', { class: 'card' }, [
        el('div', { class: 'theme-chip' }, ['Lobby']),
        el('div', { style: 'margin-top:12px;' }, [
          el('div', { class: 'room-code' }, [room.code]),
          el('div', { class: 'small' }, ['Use the QR code or room link on the phones.'])
        ]),
        el('div', { class: 'row', style: 'margin-top:14px; justify-content:space-between; align-items:flex-start;' }, [
          el('div', { style: 'max-width:320px;' }, [
            el('div', { class: 'notice' }, [
              `Players choose characters before the board starts. The board uses ${t.board.diceSides}-sided dice, ${t.starCost}-coin stars, and +/-${t.board.coinGain} coin spaces.`
            ])
          ]),
          el('img', { class: 'qr', src: `/api/qr?text=${encodeURIComponent(joinLink)}` })
        ])
      ]),
      el('div', { class: 'card' }, [
        el('h2', { style: 'margin-top:0;' }, ['Connected players']),
        players.length ? el('div', { class: 'player-list' }, players.map((p, idx) => renderPlayerCard(p, idx === room.currentTurnIndex))) :
          el('div', { class: 'notice' }, ['No players yet.'])
      ])
    ]),
    el('div', { class: 'sidebar' }, [
      el('div', { class: 'card dice-panel' }, [
        el('div', { class: 'theme-chip' }, ['Rules']),
        settingRow('Dice', '1–12'),
        settingRow('Coins', 'Start with 10'),
        settingRow('Coin spaces', '+3 / -3'),
        settingRow('Star price', `${t.starCost || 20} coins`),
        settingRow('Items', 'None'),
      ]),
      el('div', { class: 'card' }, [
        el('div', { class: 'theme-chip' }, ['Coming later']),
        el('p', { class: 'muted' }, ['Minigames are placeholders in this build, but the room and board system is ready for them.'])
      ])
    ])
  ]);
}

function renderBoard(room, current) {
  const t = theme();
  return el('div', { class: 'board-wrap' }, [
    el('div', { class: 'board' }, [
      el('div', { class: 'row', style: 'justify-content:space-between; margin-bottom:12px;' }, [
        el('div', {}, [
          el('div', { class: 'theme-chip' }, ['Board']),
          el('h2', { style: 'margin:10px 0 4px;' }, [current ? `${current.name}'s turn` : 'Board']),
          el('div', { class: 'small' }, [`${t.currencyName || 'Coins'}: +${t.board.coinGain ?? 3} / -${t.board.coinLoss ?? 3} • ${t.starName || 'Star'} costs ${t.starCost || 20}`])
        ]),
        el('div', { class: 'pill' }, [`${room.pendingMinigame ? 'Minigame slot' : 'Board play'}`])
      ]),
      renderBoardGrid(room)
    ]),
    el('div', { class: 'sidebar' }, [
      el('div', { class: 'card dice-panel' }, [
        el('div', { class: 'theme-chip' }, ['Turn controls']),
        renderDice(room),
        el('div', { class: 'actions', style: 'justify-content:center;' }, [
          el('button', {
            class: 'btn',
            disabled: room.phase !== 'board',
            onclick: () => send({ type: 'roll_dice' })
          }, ['Roll dice']),
          el('button', {
            class: 'btn secondary',
            disabled: !room.pendingStarPurchase,
            onclick: () => send({ type: 'buy_star' })
          }, [`Buy ${t.starName || 'Star'}`]),
          el('button', {
            class: 'btn secondary',
            disabled: room.phase !== 'board',
            onclick: () => send({ type: 'end_turn' })
          }, ['End turn'])
        ])
      ]),
      el('div', { class: 'card' }, [
        el('div', { class: 'theme-chip' }, ['Scores']),
        el('div', { style: 'margin-top:12px;' }, room.players.map(p => {
          const ch = t.characters.find(c => c.id === p.characterId);
          return el('div', { class: 'score-line' }, [
            el('strong', {}, [p.name]),
            el('span', {}, [`${p.coins} ${t.currencyName || 'Coins'} • ${p.stars || 0} ${t.starName || 'Stars'}`])
          ]);
        }))
      ]),
      el('div', { class: 'card' }, [
        el('div', { class: 'theme-chip' }, ['Placeholder slot']),
        el('p', { class: 'muted' }, ['This space is where minigames will hook in later.'])
      ])
    ])
  ]);
}

function renderDice(room) {
  const t = theme();
  if (t?.dice?.spriteSheet) {
    const sheet = t.dice.spriteSheet;
    const cols = t.dice.framesAcross || 4;
    const rows = t.dice.framesDown || 3;
    const frame = Math.max(1, Math.min(t.dice.frameCount || 12, room.lastRoll?.roll || 1)) - 1;
    const x = frame % cols;
    const y = Math.floor(frame / cols);
    const px = cols > 1 ? (x * 100 / (cols - 1)) : 0;
    const py = rows > 1 ? (y * 100 / (rows - 1)) : 0;
    return el('div', { class: 'dice-sprite', style: `background-image:url('${sheet}');background-position:${px}% ${py}%;` });
  }
  return el('div', { class: 'dice-fallback' }, [String(room.lastRoll?.roll || '🎲')]);
}

function renderPhone() {
  const t = theme();
  const room = state.room;
  const me = room?.players.find(p => p.id === state.me?.id) || null;

  return el('div', { class: 'phone-view' }, [
    el('div', { class: 'header' }, [
      el('div', {}, [
        el('h1', { class: 'phone-title' }, [t?.name || 'Party Game']),
        el('div', { class: 'sub' }, [room ? `Room ${room.code}` : 'Join with the QR code'])
      ]),
      room ? el('div', { class: 'pill' }, [room.phase]) : null
    ]),
    !room ? el('div', { class: 'card' }, [
      el('div', { class: 'stack' }, [
        el('div', { class: 'notice' }, ['Open the QR code or type the room code to join.']),
        labelInput('Room code', state.joinCode, val => state.joinCode = val.toUpperCase().slice(0,6), 'ABCD'),
        labelInput('Your name', state.name, val => { state.name = val; localStorage.setItem('tiree_name', state.name); }, 'Luke'),
        el('button', { class: 'btn', onclick: () => joinRoom(state.joinCode) }, ['Join room'])
      ])
    ]) : [
      el('div', { class: 'card' }, [
        el('div', { class: 'row', style: 'justify-content:space-between;' }, [
          el('div', {}, [
            el('div', { class: 'theme-chip' }, ['Character select']),
            el('h2', { style: 'margin:10px 0 4px;' }, [me?.characterId ? 'Character chosen' : 'Choose your character']),
          ]),
          el('div', { class: 'pill' }, [`${room.players.length}/${t.maxPlayers || 8}`])
        ]),
        el('div', { class: 'sprites-grid', style: 'margin-top:14px;' }, t.characters.map(ch => {
          const taken = room.players.some(p => p.characterId === ch.id && p.id !== me?.id);
          const selected = me?.characterId === ch.id;
          return el('button', {
            class: `sprite-choice ${selected ? 'selected' : ''} ${taken && !selected ? 'disabled' : ''}`,
            disabled: taken && !selected,
            onclick: () => send({ type: 'select_character', characterId: ch.id })
          }, [
            el('img', { src: ch.sprite, alt: ch.name }),
            el('div', { style: 'font-weight:800; margin-top:8px;' }, [ch.name]),
            el('div', { class: 'small' }, [taken && !selected ? 'Taken' : selected ? 'Selected' : 'Tap to choose'])
          ]);
        }))
      ]),
      el('div', { class: 'card' }, [
        el('div', { class: 'theme-chip' }, ['Your status']),
        el('div', { class: 'score-line' }, [
          el('strong', {}, ['Coins']),
          el('span', {}, [`${me?.coins ?? t.startingCoins ?? 10}`])
        ]),
        el('div', { class: 'score-line' }, [
          el('strong', {}, ['Stars']),
          el('span', {}, [`${me?.stars || 0}`])
        ]),
        el('div', { class: 'notice', style: 'margin-top:12px;' }, [
          room.phase === 'board' ? `Wait for ${room.players[room.currentTurnIndex]?.name || 'the current player'} to roll.` : 'Wait for the host to start.'
        ]),
        el('div', { class: 'actions', style: 'margin-top:12px;' }, [
          el('button', { class: 'btn', disabled: !isCurrentTurn(room, me), onclick: () => send({ type: 'roll_dice' }) }, ['Roll dice']),
          el('button', { class: 'btn secondary', disabled: !room.pendingStarPurchase || room.pendingStarPurchase.playerId !== me?.id, onclick: () => send({ type: 'buy_star' }) }, [`Buy ${t.starName || 'Star'}`]),
          el('button', { class: 'btn secondary', disabled: room.phase !== 'board', onclick: () => send({ type: 'end_turn' }) }, ['End turn'])
        ])
      ]),
      el('div', { class: 'card' }, [
        el('div', { class: 'theme-chip' }, ['Players']),
        el('div', { class: 'stack', style: 'margin-top:12px;' }, room.players.map(p => {
          const ch = t.characters.find(c => c.id === p.characterId);
          return el('div', { class: 'player-card' }, [
            el('img', { class: 'avatar', src: ch?.sprite || t.characters[0].sprite }),
            el('div', { class: 'name-row' }, [
              el('div', {}, [
                el('div', { style: 'font-weight:800;' }, [p.name]),
                el('div', { class: 'small' }, [ch ? ch.name : 'No character yet'])
              ]),
              el('div', { class: 'pill' }, [`${p.coins}`])
            ])
          ]);
        }))
      ])
    ]
  ]);
}

function isCurrentTurn(room, me) {
  if (!room || !me) return false;
  return room.players[room.currentTurnIndex]?.id === me.id;
}

function renderBoardGrid(room) {
  const t = theme();
  const positions = buildBoardPositions(t.board);
  return el('div', { class: 'board-grid' }, positions.map((pos, idx) => {
    const type = spaceType(t.board, idx);
    const playersHere = room.players.filter(p => p.position === idx);
    const star = room.starSpaceIndex === idx;
    const classes = ['space'];
    if (type === 'start') classes.push('start');
    if (type === 'plus') classes.push('plus');
    if (type === 'minus') classes.push('minus');
    if (type === 'event') classes.push('event');
    if (star) classes.push('star-space');
    return el('div', { class: classes.join(' '), style: `grid-column:${pos.col}; grid-row:${pos.row};` }, [
      el('div', { class: 'index' }, [idx]),
      el('div', { class: 'label' }, [spaceLabel(t.board, idx, type)]),
      star ? el('div', { style: 'position:absolute; top:8px; right:8px; font-size:1.2rem;' }, [t.starSymbol || '★']) : null,
      el('div', { class: 'player-stack' }, playersHere.map((p, i) => {
        const color = COLORS[i % COLORS.length];
        return el('div', { class: 'token-mini', style: `background:${color}` }, [p.name[0].toUpperCase()]);
      }))
    ]);
  }));
}

function buildBoardPositions(board) {
  const cols = board.cols || 8, rows = board.rows || 6;
  const positions = [];
  for (let c = 1; c <= cols; c++) positions.push({ row: 1, col: c });
  for (let r = 2; r <= rows; r++) positions.push({ row: r, col: cols });
  for (let c = cols - 1; c >= 1; c--) positions.push({ row: rows, col: c });
  for (let r = rows - 1; r >= 2; r--) positions.push({ row: r, col: 1 });
  return positions;
}

function spaceType(board, idx) {
  if (idx === board.startIndex) return 'start';
  if ((board.coinPlusIndices || []).includes(idx)) return 'plus';
  if ((board.coinMinusIndices || []).includes(idx)) return 'minus';
  if ((board.eventIndices || []).includes(idx)) return 'event';
  return '';
}

function spaceLabel(board, idx, type) {
  if (idx === board.startIndex) return board.spaceLabels?.start || 'Start';
  if (type === 'plus') return board.spaceLabels?.coinPlus || '+3';
  if (type === 'minus') return board.spaceLabels?.coinMinus || '-3';
  if (type === 'event') return board.spaceLabels?.event || '?';
  return '';
}

function settingRow(label, value) {
  return el('div', { class: 'score-line' }, [
    el('strong', {}, [label]),
    el('span', { class: 'muted' }, [value])
  ]);
}

function labelInput(label, value, oninput, placeholder='') {
  return el('div', { class: 'stack' }, [
    el('label', {}, [label]),
    el('input', { class: 'input', value, placeholder, oninput: e => oninput(e.target.value) })
  ]);
}

function createRoom() {
  const t = theme();
  if (!t) return;
  if (!state.connected) { state.pendingCreateRoom = true; return; }
  send({ type: 'create_room', themeId: t.id });
}

function joinRoom(code, fromSocket = false) {
  const cleaned = String(code || '').toUpperCase().trim();
  if (!cleaned) return;
  const params = new URLSearchParams(location.search);
  params.set('room', cleaned);
  if (state.name) params.set('name', state.name);
  history.replaceState(null, '', `${location.pathname}?${params.toString()}`);
  if (!state.connected) {
    state.pendingJoin = { code: cleaned };
    return;
  }
  send({ type: 'join_room', code: cleaned, name: state.name || 'Player', characterId: state.me?.characterId || null });
}

async function boot() {
  state.themes = await fetchJSON('/api/themes');
  if (!state.themes.some(t => t.id === state.selectedThemeId) && state.themes[0]) {
    state.selectedThemeId = state.themes[0].id;
  }
  const params = new URLSearchParams(location.search);
  if (params.get('room')) state.joinCode = params.get('room').toUpperCase();
  const nm = params.get('name');
  if (nm) state.name = nm;
  applyTheme(theme());
  connect();
  render();
}

boot().catch(err => {
  app.innerHTML = `<div class="screen"><div class="card"><h1>Could not load</h1><pre>${err.stack || err.message}</pre></div></div>`;
});
