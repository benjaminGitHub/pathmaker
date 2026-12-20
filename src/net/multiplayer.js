// Pathmaker Peer-to-Peer Online Multiplayer (Host-Authoritative WebRTC via PeerJS)
// Zero backend required — deploys cleanly on GitHub Pages!
// Includes automatic BroadcastChannel fallback for local multi-tab testing (?local=1).

import {
  addLog,
  castPathVote,
  equipTreasureFromHand,
  placePathCard,
  playConsumableTreasure,
  playMaidenInstant,
  rescueMaidenToCamp,
  resolveActiveAttackRoll,
  resolvePendingPrompt,
  revealNextPathCard,
  rollActiveAttackerDice,
  rollEnemyDangerDice,
  setMaidenAsCompanion,
  switchRoundPlaymat,
  useBackgroundAbility,
  useDarkAcolyteAscend,
  useIgnoreInjuryAbility,
  useLighteater,
  useMahaginsStaff,
  useRedMageHeal,
} from '../engine/gameEngine.js';

const PEER_PREFIX = 'pathmaker-v1-';
const DEFAULT_BOT_NAMES = ['Host', 'Rowan', 'Elara', 'Thorne'];

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function getOrCreateSeatToken() {
  try {
    let tok = sessionStorage.getItem('pathmaker_seat_token');
    if (!tok) {
      tok = 'tok_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      sessionStorage.setItem('pathmaker_seat_token', tok);
    }
    return tok;
  } catch {
    return 'tok_' + Math.random().toString(36).slice(2, 10);
  }
}

function makeHiddenDeck(len, topIsBoss = false) {
  return Array.from({ length: len }, (_, i) => ({
    uid: `deck_${i}`,
    hidden: true,
    isBoss: topIsBoss && i === len - 1,
  }));
}

function makeHiddenCard(uid = 'hidden', cardType = 'path', isBoss = false) {
  return { uid, name: isBoss ? 'Face-Down Boss' : 'Face-Down', hidden: true, cardType, isBoss: Boolean(isBoss) };
}

function sanitizeSlot(slot, seatIndex, godmode) {
  if (!slot) return null;
  if (godmode || slot.faceUp || slot.placedBy === seatIndex) {
    return { ...slot, card: slot.card ? { ...slot.card } : null };
  }
  return {
    ...slot,
    card: makeHiddenCard(slot.card?.uid || 'hidden_slot', 'path', Boolean(slot.card?.isBoss)),
  };
}

/**
 * Produces a strictly sanitized game state snapshot for a specific seat.
 * Remote guests NEVER receive other players' hands, unrevealed decks, or hidden Camp/Path cards,
 * except for public Boss card backs (isBoss) on face-down Path slots, opponent hands, and top of Path deck.
 */
export function sanitizeStateForSeat(state, seatIndex, godmode = false) {
  if (!state) return null;
  const players = state.players.map(p => {
    const isSelf = p.index === seatIndex;
    if (isSelf || godmode) {
      return {
        ...p,
        background: { ...p.background },
        equipment: p.equipment ? { ...p.equipment } : null,
        companion: p.companion ? { ...p.companion } : null,
        pathHand: p.pathHand.map(c => ({ ...c })),
        maidenHand: p.maidenHand.map(c => ({ ...c })),
        treasureHand: p.treasureHand.map(c => ({ ...c })),
        nextAttackBonusDice: { ...p.nextAttackBonusDice },
        knownPathCards: isSelf ? { ...p.knownPathCards } : {},
        peekedTopPath: isSelf && p.peekedTopPath ? { ...p.peekedTopPath } : null,
      };
    }
    return {
      ...p,
      background: { ...p.background },
      equipment: p.equipment ? { ...p.equipment } : null,
      companion: p.companion ? { ...p.companion } : null,
      pathHand: p.pathHand.map((c, i) => makeHiddenCard(`h_path_${p.index}_${i}`, 'path', Boolean(c?.isBoss))),
      maidenHand: p.maidenHand.map((_, i) => makeHiddenCard(`h_maiden_${p.index}_${i}`, 'maiden')),
      treasureHand: p.treasureHand.map((_, i) => makeHiddenCard(`h_treasure_${p.index}_${i}`, 'treasure')),
      nextAttackBonusDice: { ...p.nextAttackBonusDice },
      knownPathCards: {},
      peekedTopPath: null,
    };
  });

  const camp = state.camp.map((m, idx) => {
    if (godmode || m.faceUpInCamp) return { ...m };
    return { uid: `camp_hidden_${idx}`, name: 'Face-Down', hidden: true, faceUpInCamp: false };
  });

  let pendingPrompt = null;
  if (state.pendingPrompt) {
    const pr = state.pendingPrompt;
    if (pr.playerIndex === seatIndex || godmode) {
      pendingPrompt = { ...pr };
    } else {
      pendingPrompt = {
        type: pr.type,
        eventId: pr.eventId || null,
        playerIndex: pr.playerIndex,
        title: pr.title,
        subtitle: `Waiting for ${state.players[pr.playerIndex]?.name || 'teammate'} to choose...`,
        options: [],
        isOtherPlayer: true,
      };
    }
  }

  const topPathIsBoss = Boolean(state.pathDeck[state.pathDeck.length - 1]?.isBoss);

  return {
    status: state.status,
    endReason: state.endReason,
    playerCount: state.playerCount || state.players.length,
    duoMode: Boolean(state.duoMode || state.players.length === 2),
    turnNumber: state.turnNumber,
    leaderIndex: state.leaderIndex,
    activePlayerIndex: state.activePlayerIndex,
    phase: state.phase,
    placedAThisTurn: state.leaderPlacedMain1,
    placedBThisTurn: state.leaderPlacedDest,
    leaderPlacedMain1: state.leaderPlacedMain1,
    leaderPlacedDest: state.leaderPlacedDest,
    placedCountThisRound: [...(state.placedCountThisRound || state.players.map(() => 0))],
    placedThisRound: [...(state.placedThisRound || state.players.map(() => false))],
    pathDeckExhaustedNotified: Boolean(state.pathDeckExhaustedNotified),
    maidenDeckExhaustedNotified: Boolean(state.maidenDeckExhaustedNotified),
    maidenPlayedThisTurn: state.maidenPlayedThisTurn,

    pathDeck: godmode ? state.pathDeck : makeHiddenDeck(state.pathDeck.length, topPathIsBoss),
    pathDiscard: state.pathDiscard.map(c => ({ ...c })),
    maidenDeck: godmode ? state.maidenDeck : makeHiddenDeck(state.maidenDeck.length),
    maidenDiscard: state.maidenDiscard.map(c => ({ ...c })),
    treasureDeck: godmode ? state.treasureDeck : makeHiddenDeck(state.treasureDeck.length),
    treasureDiscard: state.treasureDiscard.map(c => ({ ...c })),

    playmatId: state.playmatId || 'crossroads',
    gateRoad: (state.gateRoad || []).map(sl => sanitizeSlot(sl, seatIndex, godmode)),
    mainRoad: (state.mainRoad || []).map(sl => sanitizeSlot(sl, seatIndex, godmode)),
    shortcut: (state.shortcut || []).map(sl => sanitizeSlot(sl, seatIndex, godmode)),
    destination: sanitizeSlot(state.destination, seatIndex, godmode),
    camp,
    escapedBosses: state.escapedBosses.map(b => ({ ...b })),

    votes: [...state.votes],
    voteReasons: godmode ? [...state.voteReasons] : state.players.map(() => ''),
    chosenPath: state.chosenPath,
    activePath: state.activePath.map(sl => sanitizeSlot(sl, seatIndex, godmode)),
    pathProgress: state.pathProgress,
    pathSubstep: state.pathSubstep,

    battle: state.battle ? JSON.parse(JSON.stringify(state.battle)) : null,
    pendingPrompt,
    players,
    log: state.log.map(entry => ({
      ...entry,
      aiReason: godmode ? entry.aiReason : null,
    })),
    lastCampReveal: state.lastCampReveal ? JSON.parse(JSON.stringify(state.lastCampReveal)) : null,
    winningBoss: state.winningBoss ? JSON.parse(JSON.stringify(state.winningBoss)) : null,
    lastRevealedCard: state.lastRevealedCard ? JSON.parse(JSON.stringify(state.lastRevealedCard)) : null,
    lastConsumableFx: state.lastConsumableFx ? { ...state.lastConsumableFx } : null,
    lastDiceEvent: state.lastDiceEvent ? JSON.parse(JSON.stringify(state.lastDiceEvent)) : null,
    lastResolvedAttack: state.lastResolvedAttack ? JSON.parse(JSON.stringify(state.lastResolvedAttack)) : null,
    lastRedDragonBreath: state.lastRedDragonBreath ? JSON.parse(JSON.stringify(state.lastRedDragonBreath)) : null,
    lastEnemyDangerSpecial: state.lastEnemyDangerSpecial ? JSON.parse(JSON.stringify(state.lastEnemyDangerSpecial)) : null,
    enemyFxQueue: Array.isArray(state.enemyFxQueue) ? JSON.parse(JSON.stringify(state.enemyFxQueue)) : [],
    eventFxSeq: state.eventFxSeq || 0,
    eventFxQueue: Array.isArray(state.eventFxQueue) ? JSON.parse(JSON.stringify(state.eventFxQueue)) : [],
    storyEvent: state.storyEvent ? { ...state.storyEvent } : null,
    storyEventQueue: Array.isArray(state.storyEventQueue)
      ? state.storyEventQueue.map(ev => ({ ...ev }))
      : [],
  };
}

/**
 * Authoritative Host action validator & executor for any seatIndex (0..3).
 */
export function executePlayerAction(state, seatIndex, action, payload = {}) {
  if (!state) return false;
  const p = state.players[seatIndex];
  if (!p) return false;

  switch (action) {
    case 'chat': {
      const text = String(payload.text || '').trim().slice(0, 180);
      if (!text) return false;
      addLog(state, 'chat', `${p.name}: ${text}`);
      return true;
    }

    case 'place-path-card':
      if (state.phase !== 'placement' || state.activePlayerIndex !== seatIndex) return false;
      return placePathCard(state, seatIndex, payload.uid, payload.pathKey, payload.slotIdx);

    case 'cast-vote':
      if (state.phase !== 'voting' || state.votes[seatIndex] !== null) return false;
      return castPathVote(state, seatIndex, payload.pathKey);

    case 'reveal-path':
      if (state.phase !== 'pathing' || state.pathSubstep !== 'prep' || state.activePlayerIndex !== seatIndex) return false;
      return revealNextPathCard(state);

    case 'roll-danger':
      if (state.phase !== 'battle' || state.battle?.substep !== 'roll_danger' || state.leaderIndex !== seatIndex) return false;
      return rollEnemyDangerDice(state);

    case 'roll-attack': {
      if (state.phase !== 'battle' || state.battle?.substep !== 'attacker_prep') return false;
      const curAttacker = state.battle.attackerOrder[state.battle.attackerPos];
      if (curAttacker !== seatIndex) return false;
      return rollActiveAttackerDice(state);
    }

    case 'confirm-roll':
      if (state.phase !== 'battle' || state.battle?.substep !== 'post_roll' || state.battle?.lastRoll?.playerIndex !== seatIndex) {
        return false;
      }
      return resolveActiveAttackRoll(state);

    case 'resolve-prompt':
      if (!state.pendingPrompt || state.pendingPrompt.playerIndex !== seatIndex) return false;
      return resolvePendingPrompt(state, payload.optionId, null, payload.paymentUid ?? null);

    case 'equip-treasure':
      return equipTreasureFromHand(state, seatIndex, payload.uid);

    case 'use-treasure':
      return playConsumableTreasure(state, seatIndex, payload.uid, payload.targetArg ?? null);

    case 'rescue-maiden':
      return rescueMaidenToCamp(state, seatIndex, payload.uid);

    case 'set-companion':
      return setMaidenAsCompanion(state, seatIndex, payload.uid);

    case 'play-maiden':
      return playMaidenInstant(state, seatIndex, payload.uid);

    case 'use-background':
      return useBackgroundAbility(state, seatIndex, payload.targetArg ?? null);

    case 'dark-acolyte-ascend':
      return useDarkAcolyteAscend(state, seatIndex, payload.uid);

    case 'lighteater':
      return useLighteater(state, seatIndex);

    case 'mahagins-staff':
      return useMahaginsStaff(state, seatIndex);

    case 'ignore-injury':
      return useIgnoreInjuryAbility(state, seatIndex);

    case 'red-mage-heal':
      return useRedMageHeal(state, seatIndex, payload.targetIdx);

    case 'switch-playmat':
      if (seatIndex !== 0) return false;
      return switchRoundPlaymat(state, payload.playmatId);

    default:
      return false;
  }
}

/**
 * Unified PeerJS (WebRTC) + BroadcastChannel (local multi-tab fallback) Multiplayer Manager.
 */
export class MultiplayerManager {
  constructor(callbacks = {}) {
    this.cb = callbacks; // { onLobbyUpdate, onStateUpdate, onStatusChange, onRemoteAction, onError }
    this.mode = 'solo'; // 'solo' | 'host' | 'guest'
    this.transport = 'peerjs'; // 'peerjs' | 'local'
    this.roomCode = '';
    this.mySeatIndex = 0;
    this.myToken = getOrCreateSeatToken();
    this.peer = null;
    this.hostConn = null;
    this.guestConns = new Map(); // seatIndex -> conn
    this.bc = null;
    this.status = 'idle'; // 'idle' | 'connecting' | 'lobby' | 'playing' | 'disconnected' | 'error'
    this.statusText = '';
    this.inGame = false;
    this.allowHostGodmode = false;
    this.playerCount = 4;
    this.lobbySeats = this.makeDefaultLobby('You', 'heroic', 4);
  }

  makeDefaultLobby(hostName = 'You', hostBgId = 'heroic', playerCount = 4) {
    const count = playerCount === 2 ? 2 : 4;
    return Array.from({ length: count }, (_, idx) => ({
      index: idx,
      mode: idx === 0 ? 'human' : 'bot',
      name: idx === 0 ? hostName : DEFAULT_BOT_NAMES[idx],
      bgId: idx === 0 ? hostBgId : null,
      connected: idx === 0,
      seatToken: idx === 0 ? this.myToken : null,
      isHost: idx === 0,
    }));
  }

  useLocalTransport() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('local') === '1') return true;
    return typeof window.Peer === 'undefined';
  }

  getInviteUrl() {
    if (!this.roomCode) return '';
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('join', this.roomCode);
      if (this.transport === 'local') url.searchParams.set('local', '1');
      else url.searchParams.delete('local');
      return url.toString();
    } catch {
      return `?join=${this.roomCode}`;
    }
  }

  setStatus(status, text = '') {
    this.status = status;
    this.statusText = text;
    if (this.cb.onStatusChange) this.cb.onStatusChange(status, text);
  }

  reset() {
    if (this.hostConn) {
      try { this.hostConn.close(); } catch {}
      this.hostConn = null;
    }
    for (const c of this.guestConns.values()) {
      try { c.close(); } catch {}
    }
    this.guestConns.clear();
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
    if (this.bc) {
      try { this.bc.close(); } catch {}
      this.bc = null;
    }
    this.mode = 'solo';
    this.roomCode = '';
    this.mySeatIndex = 0;
    this.inGame = false;
    this.setStatus('idle', '');
  }

  // ---------- HOST FLOW ----------

  startHost({ hostName = 'You', hostBgId = 'heroic', allowHostGodmode = false, customCode = null, playerCount = 4 } = {}) {
    this.reset();
    const count = playerCount === 2 ? 2 : 4;
    this.mode = 'host';
    this.mySeatIndex = 0;
    this.allowHostGodmode = allowHostGodmode;
    this.playerCount = count;
    this.roomCode = (customCode || generateRoomCode()).toUpperCase().replace(/[^A-Z0-9]/g, '');
    this.lobbySeats = this.makeDefaultLobby(hostName || 'Host', hostBgId, count);
    this.transport = this.useLocalTransport() ? 'local' : 'peerjs';

    if (this.transport === 'local') {
      this._startLocalHost();
      return;
    }

    this.setStatus('connecting', `Creating online room ${this.roomCode}...`);
    const peerId = PEER_PREFIX + this.roomCode;
    try {
      this.peer = new window.Peer(peerId, { debug: 1 });
    } catch (err) {
      this.setStatus('error', `Could not start PeerJS: ${err.message}`);
      return;
    }

    this.peer.on('open', () => {
      this.setStatus('lobby', `Room ${this.roomCode} is LIVE! Share the invite link with friends.`);
      this._emitLobby();
    });

    this.peer.on('connection', conn => {
      conn.on('data', msg => this._handleHostReceive(conn, msg));
      conn.on('close', () => this._handleGuestDisconnect(conn));
      conn.on('error', () => this._handleGuestDisconnect(conn));
    });

    this.peer.on('error', err => {
      if (err.type === 'unavailable-id') {
        // Collision — retry with fresh code!
        this.startHost({ hostName, hostBgId, allowHostGodmode, playerCount: count });
        return;
      }
      this.setStatus('error', `Network error (${err.type || 'unknown'}): ${err.message || err}`);
      if (this.cb.onError) this.cb.onError(err);
    });
  }

  _startLocalHost() {
    this.bc = new BroadcastChannel(`pathmaker_room_${this.roomCode}`);
    this.bc.onmessage = ev => {
      const msg = ev.data;
      if (!msg || msg._from === 'HOST') return;
      const virtualConn = {
        _localId: msg._from,
        send: data => this.bc && this.bc.postMessage({ ...data, _to: msg._from, _from: 'HOST' }),
        close: () => {},
      };
      this._handleHostReceive(virtualConn, msg);
    };
    this.setStatus('lobby', `Local Room ${this.roomCode} ready (same-browser multi-tab mode).`);
    this._emitLobby();
  }

  setPartySize(playerCount) {
    if (this.mode !== 'host' || this.inGame) return;
    const count = playerCount === 2 ? 2 : 4;
    if (this.lobbySeats.length === count) return;
    this.playerCount = count;
    if (count === 2) {
      for (let seatIdx = 2; seatIdx < this.lobbySeats.length; seatIdx++) {
        const conn = this.guestConns.get(seatIdx);
        if (conn) {
          try { conn.send({ type: 'KICKED', reason: 'Host switched room to 2-Adventurer Duo Mode.' }); } catch {}
          try { conn.close(); } catch {}
          this.guestConns.delete(seatIdx);
        }
      }
      this.lobbySeats = this.lobbySeats.slice(0, 2);
    } else {
      while (this.lobbySeats.length < 4) {
        const idx = this.lobbySeats.length;
        this.lobbySeats.push({
          index: idx,
          mode: 'bot',
          name: DEFAULT_BOT_NAMES[idx],
          bgId: null,
          connected: false,
          seatToken: null,
          isHost: false,
        });
      }
    }
    this._broadcastLobby();
  }

  updateHostProfile({ name, bgId, allowHostGodmode }) {
    if (this.mode !== 'host') return;
    if (name !== undefined) this.lobbySeats[0].name = name || 'Host';
    if (bgId !== undefined) this.lobbySeats[0].bgId = bgId;
    if (allowHostGodmode !== undefined) this.allowHostGodmode = allowHostGodmode;
    this._broadcastLobby();
  }

  kickOrBotSeat(seatIndex) {
    if (this.mode !== 'host' || seatIndex === 0) return;
    const conn = this.guestConns.get(seatIndex);
    if (conn) {
      try { conn.send({ type: 'KICKED', reason: 'Host converted seat to AI Bot.' }); } catch {}
      try { conn.close(); } catch {}
      this.guestConns.delete(seatIndex);
    }
    this.lobbySeats[seatIndex] = {
      index: seatIndex,
      mode: 'bot',
      name: DEFAULT_BOT_NAMES[seatIndex],
      bgId: null,
      connected: false,
      seatToken: null,
      isHost: false,
    };
    this._broadcastLobby();
    if (this.inGame && this.cb.onSeatConvertedToBot) {
      this.cb.onSeatConvertedToBot(seatIndex);
    }
  }

  _handleHostReceive(conn, msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'HELLO') {
      const name = String(msg.name || 'Friend').trim().slice(0, 18) || 'Friend';
      const bgId = msg.bgId || null;
      const token = msg.seatToken || '';

      // 1. Check for reconnect via seatToken!
      let seat = this.lobbySeats.find(s => s.index > 0 && s.seatToken && s.seatToken === token);
      if (seat) {
        seat.connected = true;
        seat.name = name;
        if (!this.inGame && bgId) seat.bgId = bgId;
        this.guestConns.set(seat.index, conn);
        conn._seatIndex = seat.index;
        conn.send({ type: 'WELCOME', seatIndex: seat.index, roomCode: this.roomCode, inGame: this.inGame, lobbySeats: this._publicLobby() });
        this._broadcastLobby();
        if (this.inGame && this.cb.onGuestReconnected) this.cb.onGuestReconnected(seat.index);
        return;
      }

      if (this.inGame) {
        conn.send({ type: 'REJECTED', reason: 'Game already in progress (seat not reserved).' });
        return;
      }

      // 2. Assign first Bot seat (1..3)
      seat = this.lobbySeats.find(s => s.index > 0 && s.mode === 'bot');
      if (!seat) {
        conn.send({ type: 'REJECTED', reason: 'Room is full (4/4 human players).' });
        return;
      }

      seat.mode = 'human';
      seat.name = name;
      seat.bgId = bgId;
      seat.connected = true;
      seat.seatToken = token;
      this.guestConns.set(seat.index, conn);
      conn._seatIndex = seat.index;

      conn.send({
        type: 'WELCOME',
        seatIndex: seat.index,
        roomCode: this.roomCode,
        inGame: false,
        lobbySeats: this._publicLobby(),
      });
      this._broadcastLobby();
      return;
    }

    if (msg.type === 'UPDATE_PROFILE') {
      let sIdx = conn._seatIndex;
      if (typeof sIdx !== 'number' && typeof msg.seatIndex === 'number') {
        const candidate = this.lobbySeats[msg.seatIndex];
        if (candidate && candidate.seatToken === msg.seatToken) sIdx = msg.seatIndex;
      }
      const seat = typeof sIdx === 'number' ? this.lobbySeats[sIdx] : null;
      if (seat && !this.inGame) {
        if (msg.name) seat.name = String(msg.name).trim().slice(0, 18);
        if (msg.bgId) seat.bgId = msg.bgId;
        this._broadcastLobby();
      }
      return;
    }

    if (msg.type === 'ACTION') {
      // Find seat index (works for both PeerJS conn and local virtualConn)
      let sIdx = conn._seatIndex;
      if (typeof sIdx !== 'number' && typeof msg.seatIndex === 'number') {
        const seat = this.lobbySeats[msg.seatIndex];
        if (seat && seat.seatToken === msg.seatToken) sIdx = msg.seatIndex;
      }
      if (typeof sIdx === 'number' && this.cb.onRemoteAction) {
        this.cb.onRemoteAction(sIdx, msg.action, msg.payload || {});
      }
    }
  }

  _handleGuestDisconnect(conn) {
    const sIdx = conn._seatIndex;
    if (typeof sIdx !== 'number') return;
    if (this.guestConns.get(sIdx) === conn) {
      this.guestConns.delete(sIdx);
    }
    const seat = this.lobbySeats[sIdx];
    if (!seat) return;
    if (!this.inGame) {
      // Free up seat in lobby
      this.lobbySeats[sIdx] = {
        index: sIdx,
        mode: 'bot',
        name: DEFAULT_BOT_NAMES[sIdx],
        bgId: null,
        connected: false,
        seatToken: null,
        isHost: false,
      };
    } else {
      // Mark disconnected so they can refresh & reclaim their seat!
      seat.connected = false;
    }
    this._broadcastLobby();
  }

  _publicLobby() {
    return this.lobbySeats.map(s => ({
      index: s.index,
      mode: s.mode,
      name: s.name,
      bgId: s.bgId,
      connected: s.connected,
      isHost: s.isHost,
    }));
  }

  _emitLobby() {
    if (this.cb.onLobbyUpdate) this.cb.onLobbyUpdate(this._publicLobby(), this.inGame);
  }

  _broadcastLobby() {
    const payload = { type: 'LOBBY', lobbySeats: this._publicLobby(), inGame: this.inGame, allowHostGodmode: this.allowHostGodmode };
    for (const conn of this.guestConns.values()) {
      try { conn.send(payload); } catch {}
    }
    this._emitLobby();
  }

  broadcastGameState(authoritativeState) {
    if (this.mode !== 'host' || !authoritativeState) return;
    this.inGame = true;
    for (const [seatIdx, conn] of this.guestConns.entries()) {
      const sanitized = sanitizeStateForSeat(authoritativeState, seatIdx, false);
      try {
        conn.send({ type: 'STATE', state: sanitized, lobbySeats: this._publicLobby() });
      } catch {}
    }
  }

  // ---------- GUEST FLOW ----------

  joinRoom({ roomCode, playerName = 'Friend', bgId = 'wizard' } = {}) {
    this.reset();
    const cleanCode = String(roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanCode) {
      this.setStatus('error', 'Please enter a valid Room Code.');
      return;
    }
    this.mode = 'guest';
    this.roomCode = cleanCode;
    this.transport = this.useLocalTransport() ? 'local' : 'peerjs';
    this.setStatus('connecting', `Connecting to room ${cleanCode}...`);

    if (this.transport === 'local') {
      this._joinLocalRoom(playerName, bgId);
      return;
    }

    try {
      this.peer = new window.Peer({ debug: 1 });
    } catch (err) {
      this.setStatus('error', `Could not initialize PeerJS: ${err.message}`);
      return;
    }

    this.peer.on('open', () => {
      const conn = this.peer.connect(PEER_PREFIX + cleanCode, { reliable: true });
      this.hostConn = conn;
      conn.on('open', () => {
        conn.send({ type: 'HELLO', name: playerName, bgId, seatToken: this.myToken });
      });
      conn.on('data', msg => this._handleGuestReceive(msg));
      conn.on('close', () => {
        this.setStatus('disconnected', 'Disconnected from Host. Refresh or re-join with the same link to reconnect.');
      });
      conn.on('error', err => {
        this.setStatus('error', `Connection error: ${err.message || err}`);
      });
    });

    this.peer.on('error', err => {
      const friendly =
        err.type === 'peer-unavailable'
          ? `Room "${cleanCode}" not found. Make sure the Host's tab is open!`
          : `Network error (${err.type || 'unknown'}): ${err.message || err}`;
      this.setStatus('error', friendly);
      if (this.cb.onError) this.cb.onError(err);
    });
  }

  _joinLocalRoom(playerName, bgId) {
    this.bc = new BroadcastChannel(`pathmaker_room_${this.roomCode}`);
    this.bc.onmessage = ev => {
      const msg = ev.data;
      if (!msg || msg._from !== 'HOST') return;
      if (msg._to && msg._to !== this.myToken) return;
      this._handleGuestReceive(msg);
    };
    this.hostConn = {
      send: data => this.bc && this.bc.postMessage({ ...data, _from: this.myToken, seatToken: this.myToken, seatIndex: this.mySeatIndex }),
      close: () => {},
    };
    this.hostConn.send({ type: 'HELLO', name: playerName, bgId, seatToken: this.myToken });
  }

  updateGuestProfile({ name, bgId }) {
    if (this.mode !== 'guest' || !this.hostConn) return;
    try {
      this.hostConn.send({ type: 'UPDATE_PROFILE', name, bgId });
    } catch {}
  }

  sendActionToHost(action, payload = {}) {
    if (this.mode !== 'guest' || !this.hostConn) return false;
    try {
      this.hostConn.send({
        type: 'ACTION',
        action,
        payload,
        seatIndex: this.mySeatIndex,
        seatToken: this.myToken,
      });
      return true;
    } catch {
      return false;
    }
  }

  _handleGuestReceive(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'WELCOME') {
      this.mySeatIndex = msg.seatIndex;
      this.inGame = Boolean(msg.inGame);
      this.lobbySeats = msg.lobbySeats || this.lobbySeats;
      this.setStatus(this.inGame ? 'playing' : 'lobby', `Connected to Room ${this.roomCode} as Seat ${this.mySeatIndex + 1}!`);
      this._emitLobby();
      return;
    }
    if (msg.type === 'REJECTED' || msg.type === 'KICKED') {
      this.setStatus('error', msg.reason || 'Could not join room.');
      return;
    }
    if (msg.type === 'LOBBY') {
      this.lobbySeats = msg.lobbySeats || this.lobbySeats;
      this.inGame = Boolean(msg.inGame);
      this._emitLobby();
      return;
    }
    if (msg.type === 'STATE') {
      this.inGame = true;
      if (msg.lobbySeats) this.lobbySeats = msg.lobbySeats;
      if (this.status !== 'playing') this.setStatus('playing', `Playing in Room ${this.roomCode}`);
      if (this.cb.onStateUpdate) this.cb.onStateUpdate(msg.state);
    }
  }
}
