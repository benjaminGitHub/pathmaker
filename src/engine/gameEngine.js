// Pathmaker Core Rules Engine
// Implements the Dec 6, 2026 Rulebook + First 7 Tabs of the Master Spreadsheet

import {
  BACKGROUNDS,
  CLASS_BY_ID,
  CLASS_PAIRS,
  CLASS_PAIR_BY_FACE,
  DICE_DEFS,
  ENEMY_DEFS,
  PLAYMAT_BY_ID,
  PLAYMAT_LAYOUTS,
  SPECIAL_LIVING_WEAPON_EQUIP,
  SPECIAL_WARRIOR_PRINCESS_COMP,
  TREASURE_DEFS,
  buildMaidenDeck,
  buildPathDeck,
  buildTreasureDeck,
  rollDie,
  shuffle,
} from '../data/cards.js';

const BOT_NAMES = ['Rowan', 'Elara', 'Thorne'];

export const DEFAULT_DUO_SCALING = {
  hpScale: 0.58,
  bossHpScale: 0.60,
  dangerMap: { 1: 1, 2: 1, 3: 2, 4: 3, 5: 3, 6: 3 },
  blankThresholds: {
    eternal_demon: 2,
    unjust_despot: 2,
    red_dragon: 3,
    smarmy_vizir: 2,
  },
  blackDragonLightReduction: 2,
  rabbitDarkDangerBonus: 2,
};

export function getPlayerCount(state) {
  return Array.isArray(state?.players) && state.players.length > 0 ? state.players.length : 4;
}

export function getClockwiseIndices(state, startIdx = state?.leaderIndex || 0) {
  const n = getPlayerCount(state);
  const out = [];
  for (let off = 0; off < n; off++) out.push((startIdx + off) % n);
  return out;
}

export function getClockwiseGroupOrder(state, startIdx = state?.leaderIndex || 0) {
  const order = getClockwiseIndices(state, startIdx);
  const humans = (state?.players || []).filter(p => !p.isBot);
  if (humans.length === 1) {
    const hIdx = humans[0].index;
    const pos = order.indexOf(hIdx);
    if (pos > 0) {
      order.splice(pos, 1);
      order.unshift(hIdx);
    }
  }
  return order;
}

function poss(name) {
  return name === 'You' ? 'Your' : `${name}'s`;
}

const YOU_VERB_MAP = {
  is: 'are',
  has: 'have',
  was: 'were',
  parleys: 'parley',
  searches: 'search',
  sacrifices: 'sacrifice',
  refreshes: 'refresh',
  passes: 'pass',
  curses: 'curse',
  Curses: 'Curse',
  equips: 'equip',
  recruits: 'recruit',
  draws: 'draw',
  takes: 'take',
  restores: 'restore',
  discards: 'discard',
  attacks: 'attack',
  uses: 'use',
  points: 'point',
  recovers: 'recover',
  places: 'place',
  turns: 'turn',
  leaves: 'leave',
  swaps: 'swap',
  steals: 'steal',
  claims: 'claim',
  rolls: 'roll',
  spends: 'spend',
  Spends: 'Spend',
  receives: 'receive',
  gains: 'gain',
  binds: 'bind',
  flips: 'flip',
  plays: 'play',
  skips: 'skip',
  buys: 'buy',
  chooses: 'choose',
  peeks: 'peek',
  purges: 'purge',
  pays: 'pay',
  gives: 'give',
  trades: 'trade',
  triggers: 'trigger',
  slips: 'slip',
  shines: 'shine',
  activates: 'activate',
  feeds: 'feed',
  overcharges: 'overcharge',
  reveals: 'reveal',
  prepares: 'prepare',
  gets: 'get',
  rescues: 'rescue',
  heals: 'heal',
  blesses: 'bless',
  loses: 'lose',
  Loses: 'Lose',
  keeps: 'keep',
  sets: 'set',
  deals: 'deal',
  survives: 'survive',
  retreats: 'retreat',
};

const YOU_VERB_RE = new RegExp(`\\bYou\\s+(${Object.keys(YOU_VERB_MAP).join('|')})\\b`, 'g');

export function fixYouGrammar(text) {
  if (typeof text !== 'string' || !text.includes('You')) return text;
  let out = text.replace(YOU_VERB_RE, (_, v) => `You ${YOU_VERB_MAP[v] || v}`);
  // Fix compound clauses whose subject is "You" (e.g. "You take 1 damage and draws...", "You Curse themselves and claims...")
  if (/\bYou\b/.test(out)) {
    out = out
      .replace(/\b(You\s+[A-Za-z]+(?:\s+[^.!?:;]+?)?\s+and\s+)(is|has|draws|claims|places|binds|takes|gets|gains|loses|spends)\b/g, (_, pre, v) => `${pre}${YOU_VERB_MAP[v] || v}`)
      .replace(/\b(You\s+[A-Za-z]+\s+)themselves\b/g, '$1yourself')
      .replace(/\bYou Curse Self\b/g, 'You Curse Yourself');
  }
  return out;
}

export function scaleEnemyCardForDuo(card, scaling = DEFAULT_DUO_SCALING) {
  if (!card || card.cardType !== 'enemy') return card;
  const cfg = {
    ...DEFAULT_DUO_SCALING,
    ...(scaling || {}),
    dangerMap: { ...DEFAULT_DUO_SCALING.dangerMap, ...(scaling?.dangerMap || {}) },
    blankThresholds: { ...DEFAULT_DUO_SCALING.blankThresholds, ...(scaling?.blankThresholds || {}) },
  };
  const baseHp = card.hp;
  const baseDanger = card.danger;
  const mult = card.isBoss ? cfg.bossHpScale : cfg.hpScale;
  const scaledHp = Math.max(1, Math.round(baseHp * mult));
  const scaledDanger = cfg.dangerMap[baseDanger] ?? Math.max(1, Math.round(baseDanger * 0.65));
  const scaled = {
    ...card,
    baseHp,
    baseDanger,
    hp: scaledHp,
    danger: scaledDanger,
    duoScaled: true,
  };
  if (card.id === 'black_dragon') {
    const red = cfg.blackDragonLightReduction ?? 2;
    scaled.duoLightHpReduction = red;
    scaled.lightEffect = `Black Dragon starts combat with ${red} fewer hit points.`;
  }
  if (card.id === 'rabbit') {
    const bonus = cfg.rabbitDarkDangerBonus ?? 2;
    scaled.duoDarkDangerBonus = bonus;
    scaled.darkEffect = `+${bonus} Danger. When defeated, gain 1 additional Treasure.`;
  }
  if (cfg.blankThresholds[card.id] != null) {
    const thr = cfg.blankThresholds[card.id];
    scaled.duoBlankThreshold = thr;
    if (card.id === 'eternal_demon') {
      scaled.special = `If ${thr} or more Red Blanks are rolled during a battle round, all players lose 1 Grace.`;
    } else if (card.id === 'unjust_despot') {
      scaled.special = `If ${thr} or more Red Blanks are rolled, each player discards 1 Treasure from their hand.`;
    } else if (card.id === 'red_dragon') {
      scaled.special = `If ${thr} or more Red Blanks are rolled, all players lose 1 hit point.`;
    } else if (card.id === 'smarmy_vizir') {
      scaled.special = `If ${thr} or more Red Blanks are rolled, all players flip their class card.`;
    }
  }
  return scaled;
}

export function createInitialGame({
  humanName = 'You',
  humanBackgroundId = null,
  playerCount = null,
  seatModes = null,
  seatNames = null,
  seatBackgroundIds = null,
  duoScaling = null,
} = {}) {
  const count =
    playerCount === 2 || playerCount === 4
      ? playerCount
      : Array.isArray(seatModes) && seatModes.length === 2
        ? 2
        : 4;
  const resolvedSeatModes =
    Array.isArray(seatModes) && seatModes.length === count
      ? seatModes
      : Array.from({ length: count }, (_, idx) => (idx === 0 ? 'human' : 'bot'));

  const seatIndices = Array.from({ length: count }, (_, idx) => idx);
  const bgs = shuffle(BACKGROUNDS);
  const usedIds = new Set();
  const chosenBgs = seatIndices.map(idx => {
    const requestedId =
      (Array.isArray(seatBackgroundIds) && seatBackgroundIds[idx]) ||
      (idx === 0 ? humanBackgroundId : null);
    if (requestedId) {
      const picked = BACKGROUNDS.find(b => b.id === requestedId);
      if (picked) {
        usedIds.add(picked.id);
        return picked;
      }
    }
    const next = bgs.find(b => !usedIds.has(b.id)) || bgs[idx % bgs.length];
    usedIds.add(next.id);
    return next;
  });

  const players = seatIndices.map(idx => ({
    index: idx,
    name:
      (Array.isArray(seatNames) && seatNames[idx]) ||
      (idx === 0 ? humanName : BOT_NAMES[idx - 1]),
    isBot: resolvedSeatModes[idx] === 'bot',
    portrait:
      resolvedSeatModes[idx] === 'bot'
        ? `assets/players/p${idx + 1}.webp`
        : chosenBgs[idx]?.img || `assets/players/p${idx + 1}.webp`,
    hp: 4,
    maxHp: 4,
    alignment: 2, // Status: 1 = Cursed, 2 = Neutral, 3 = Blessed
    background: { ...chosenBgs[idx], used: false },
    equipment: null,
    companion: null,
    companionLocked: false, // Wedding Ring / Mary Sue
    classId: null, // current face ID in CLASS_BY_ID
    pathHand: [], // max 3
    maidenHand: [], // normal max 1
    treasureHand: [], // normal max 2
    nextAttackBonusDice: {}, // e.g. Lady of the Night (+3 blue)
    knockedOut: false,
    // Fair Bot Knowledge (no cheating!): tracks cards this player has legally seen
    knownPathCards: {}, // key: `${pathKey}:${slotIdx}` -> card snapshot
    peekedTopPath: null,
  }));

  let initialPathDeck = buildPathDeck();
  if (count === 2) {
    initialPathDeck = initialPathDeck.map(c => scaleEnemyCardForDuo(c, duoScaling));
  }

  const state = {
    status: 'playing', // 'playing' | 'won' | 'lost'
    endReason: '',
    playerCount: count,
    duoMode: count === 2,
    turnNumber: 1,
    leaderIndex: 0,
    activePlayerIndex: 0,
    phase: 'placement', // 'placement' (Mapping) | 'voting' (Travel Vote) | 'pathing' (Travel) | 'battle' (Battle)
    leaderPlacedMain1: false,
    leaderPlacedDest: false,
    placedCountThisRound: Array(count).fill(0),
    placedThisRound: Array(count).fill(false),
    pathDeckExhaustedNotified: false,
    maidenDeckExhaustedNotified: false,
    maidenPlayedThisTurn: false,

    // Decks & Discards
    pathDeck: initialPathDeck,
    pathDiscard: [],
    maidenDeck: buildMaidenDeck(),
    maidenDiscard: [],
    treasureDeck: buildTreasureDeck(),
    treasureDiscard: [],

    // Board Areas (2 Double-Sided Playmats = 4 Illustrated 5-Card Layouts)
    playmatId: 'crossroads',
    playmatBag: shuffle(['twin_trails', 'bramble_gauntlet', 'gatehouse']),
    gateRoad: [], // 0 slots normally; 1 shared opener slot on The Gatehouse
    mainRoad: [null, null, null], // 1..3 King's Road slots depending on active playmat
    shortcut: [null], // 1..3 Dreadwood slots depending on active playmat
    destination: null, // FACE UP from Path Deck, shared by both routes
    camp: [], // face-down Maiden cards; triggers reveal at 4 (starts empty; 1st Maiden added after Round 1 Mapping)
    firstMappingCampDone: false,
    storyEvent: null, // latest { seq, sceneId, variantId }
    storyEventQueue: [], // ordered FIFO queue of { seq, sceneId, variantId } for sequential cutscenes
    escapedBosses: [], // 3 = lose

    // Voting & Travel
    votes: Array(count).fill(null), // 'main' | 'shortcut'
    voteReasons: Array(count).fill(''),
    chosenPath: null, // 'main' | 'shortcut'
    activePath: [], // 4 slots for Main Road or 2 slots for Shortcut (Destination always last when dealt)
    pathProgress: 0, // 0..activePath.length-1
    pathSubstep: 'prep', // 'prep' | 'resolving'

    // Battle State
    battle: null,

    // Interactive Prompt (for human choices during Events / Alignment / Rewards)
    pendingPrompt: null,

    // Players
    players,

    // Chronicle Log
    log: [],
    lastCampReveal: null,
    winningBoss: null,
    lastRevealedCard: null,
    rollCounter: 0,
    lastDiceEvent: null,
    lastResolvedAttack: null,
    lastRedDragonBreath: null,
    lastEnemyDangerSpecial: null,
    enemyFxQueue: [],
    eventFxSeq: 0,
    eventFxQueue: [],
    activeEventTracker: null,
  };

  addLog(
    state,
    'system',
    count === 2
      ? 'A new Duo journey begins! 2 Adventurers gather (enemies scaled for 2 heroes, each placing 2 road cards per Mapping phase) with 4 HP, Neutral Status, 3 Path cards, 1 starting Treasure each, and the 3 Bosses lurking in the bottom half of the Path Deck.'
      : 'A new journey begins! 4 Adventurers gather with 4 HP, Neutral Status, 3 Path cards, 1 starting Treasure each, and the 3 Bosses lurking in the bottom half of the Path Deck.'
  );
  for (const p of state.players) {
    const t = drawFromTreasureDeck(state);
    if (t) p.treasureHand.push(t);
  }
  for (let i = 0; i < count; i++) {
    drawPathToHandLimit(state, i);
  }
  revealRoundDestination(state);
  startRoundMappingTurn(state);
  return state;
}

export function addLog(state, kind, text, aiReason = null) {
  state.log.unshift({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind, // 'system' | 'phase' | 'combat' | 'event' | 'bot' | 'win' | 'lose' | 'warn'
    text: fixYouGrammar(text),
    aiReason: aiReason ? fixYouGrammar(aiReason) : aiReason,
    turn: state.turnNumber,
  });
  if (state.log.length > 160) state.log.length = 160;
}

function nextRollId(state) {
  state.rollCounter = (state.rollCounter || 0) + 1;
  return state.rollCounter;
}

function recordEnemyFx(state, payload) {
  if (!Array.isArray(state.enemyFxQueue)) state.enemyFxQueue = [];
  state.enemyFxQueue.push({
    fxId: nextRollId(state),
    ...payload,
  });
  if (state.enemyFxQueue.length > 10) {
    state.enemyFxQueue.splice(0, state.enemyFxQueue.length - 10);
  }
}

function recordDiceEvent(state, title, actorName, dice, resultText) {
  state.lastDiceEvent = {
    rollId: nextRollId(state),
    title,
    actorName,
    dice: dice.map(d => ({ ...d })),
    resultText,
  };
}

function recordRevealedCard(state, source, location, card, kind, byPlayerIndex) {
  if (!card) return;
  state.lastRevealedCard = {
    revealId: nextRollId(state),
    source,
    location,
    card: { ...card },
    kind: kind || card.cardType || 'maiden',
    byPlayerIndex,
  };
}

// ---------- DECK HELPERS ----------

export function drawFromPathDeck(state) {
  if (state.pathDeck.length === 0) {
    if (!state.pathDeckExhaustedNotified) {
      state.pathDeckExhaustedNotified = true;
      addLog(
        state,
        'warn',
        'Path Deck exhausted — no more redraws! Play out your remaining Path cards (Destination is skipped until all cards run dry).'
      );
    }
    return null;
  }
  const card = state.pathDeck.pop() || null;
  if (state.pathDeck.length === 0 && !state.pathDeckExhaustedNotified) {
    state.pathDeckExhaustedNotified = true;
    addLog(
      state,
      'warn',
      'The last card has been drawn from the Path Deck! No more redraws — play out your remaining Path cards.'
    );
  }
  return card;
}

export function drawPathToHandLimit(state, playerIndex) {
  const p = state.players[playerIndex];
  let drawn = 0;
  while (p.pathHand.length < 3) {
    const c = drawFromPathDeck(state);
    if (!c) break;
    p.pathHand.push(c);
    drawn++;
  }
  if (drawn > 0) {
    addLog(state, 'phase', `${p.name} draws ${drawn} Path card${drawn > 1 ? 's' : ''} (${p.pathHand.length} in hand).`);
  }
}

export function drawFromMaidenDeck(state) {
  if (state.maidenDeck.length === 0) {
    if (!state.maidenDeckExhaustedNotified) {
      state.maidenDeckExhaustedNotified = true;
      addLog(
        state,
        'warn',
        'Maiden Deck exhausted — no more Maidens remain to draw (Maiden Deck does not reshuffle).'
      );
    }
    return null;
  }
  const card = state.maidenDeck.pop() || null;
  if (state.maidenDeck.length === 0 && !state.maidenDeckExhaustedNotified) {
    state.maidenDeckExhaustedNotified = true;
    addLog(
      state,
      'warn',
      'The last card has been drawn from the Maiden Deck! No more Maidens remain to draw.'
    );
  }
  return card;
}

export function drawFromTreasureDeck(state) {
  if (state.treasureDeck.length === 0) {
    if (state.treasureDiscard.length === 0) return null;
    state.treasureDeck = shuffle(state.treasureDiscard);
    state.treasureDiscard = [];
    addLog(state, 'system', `Treasure Deck reshuffled (${state.treasureDeck.length} ${state.treasureDeck.length === 1 ? 'card' : 'cards'}).`);
  }
  return state.treasureDeck.pop() || null;
}

export function discardPathCard(state, card, reason = '') {
  if (!card) return;
  if (card.isBoss) {
    state.escapedBosses.push(card);
    addLog(
      state,
      'warn',
      `CONVERGENCE GROWS! ${card.name} joins The Convergence (${state.escapedBosses.length}/3)${reason ? ` — ${reason}` : ''}.`
    );
    if (state.escapedBosses.length >= 3 && state.status === 'playing') {
      state.status = 'lost';
      state.endReason = `The Convergence is complete (${state.escapedBosses.map(b => b.name).join(', ')})! All 3 Bosses have gathered — the Realm falls.`;
      addLog(state, 'lose', state.endReason);
    } else if (state.escapedBosses.length === 2 && state.status === 'playing') {
      enqueueStoryEvent(state, 'convergence_warning', card.id);
    }
  } else {
    state.pathDiscard.push(card);
  }
}

// ---------- ALIGNMENT, HP, CLASS, MAIDEN, TREASURE HELPERS ----------

export function getClassDef(player) {
  return player.classId ? CLASS_BY_ID[player.classId] : null;
}

export function getGrace(playerOrVal) {
  const raw = typeof playerOrVal === 'object' && playerOrVal !== null ? playerOrVal.alignment : playerOrVal;
  return Math.max(0, Math.min(2, (raw ?? 2) - 1));
}

export function statusLabel(val) {
  const g = getGrace(val);
  return `${g} Grace`;
}

export function setPlayerAlignment(state, playerIndex, newVal, reason = '') {
  const p = state.players[playerIndex];
  const clamped = Math.max(1, Math.min(3, newVal));
  if (clamped === p.alignment) return;
  const old = p.alignment;
  p.alignment = clamped;
  addLog(state, 'system', `${poss(p.name)} Grace changes ${statusLabel(old)} → ${statusLabel(clamped)}${reason ? ` (${reason})` : ''}.`);
  checkAlignmentTriggers(state, playerIndex);
}

export function deltaAlignment(state, playerIndex, delta, reason = '') {
  const p = state.players[playerIndex];
  setPlayerAlignment(state, playerIndex, p.alignment + delta, reason);
}

export function checkAlignmentTriggers(state, playerIndex) {
  const p = state.players[playerIndex];
  // Ring of Protection: When at 0 Grace, discard this card and gain 2 Grace
  if (p.alignment === 1 && p.equipment && p.equipment.id === 'ring_of_protection') {
    const ring = p.equipment;
    p.equipment = null;
    state.treasureDiscard.push(ring);
    addLog(state, 'event', `${poss(p.name)} Ring of Protection shatters at 0 Grace — restored to 2 Grace!`);
    p.alignment = 3;
  }

  // Class Grace flip checks
  const cls = getClassDef(p);
  if (!cls) return;
  if (
    (cls.id === 'white_mage' && p.alignment === 1) ||
    (cls.id === 'black_mage' && p.alignment === 3) ||
    (cls.id === 'priest' && p.alignment === 3) ||
    (cls.id === 'knight' && p.alignment === 1) ||
    (cls.id === 'oathbreaker' && p.alignment === 3) ||
    (cls.id === 'mage' && p.alignment === 3) ||
    (cls.id === 'red_mage' && p.alignment === 1) ||
    (cls.id === 'rogue' && p.alignment === 1)
  ) {
    const condReason = `${statusLabel(p.alignment)} condition met`;
    flipPlayerClass(state, playerIndex, condReason, false);
  }
}

export function flipPlayerClass(state, playerIndex, reason = '', checkTriggers = true) {
  const p = state.players[playerIndex];
  const cls = getClassDef(p);
  if (!cls || !cls.flipTo) return false;
  const next = CLASS_BY_ID[cls.flipTo];
  if (!next) return false;
  p.classId = next.id;
  addLog(state, 'event', `${poss(p.name)} Class flips: ${cls.name} → ${next.name}${reason ? ` (${reason})` : ''}!`);
  if (checkTriggers) {
    checkAlignmentTriggers(state, playerIndex);
  }
  return true;
}

export function grantPlayerClass(state, playerIndex, targetClassId, force = false) {
  const p = state.players[playerIndex];
  const target = CLASS_BY_ID[targetClassId];
  if (!target) return false;

  // Rulebook: Class cards are unique. If another player holds either side of this card, move it!
  const targetPair = CLASS_PAIR_BY_FACE[targetClassId];
  for (const other of state.players) {
    if (other.index !== playerIndex && other.classId && CLASS_PAIR_BY_FACE[other.classId] === targetPair) {
      const stolenName = CLASS_BY_ID[other.classId].name;
      other.classId = null;
      addLog(state, 'event', `${p.name} claims ${target.name}, taking the unique card from ${other.name} (${stolenName})!`);
    }
  }
  p.classId = targetClassId;
  addLog(state, 'event', `${p.name} equips Class: ${target.name}.`);
  checkAlignmentTriggers(state, playerIndex);
  return true;
}

export function healPlayer(state, playerIndex, amount, reason = '') {
  const p = state.players[playerIndex];
  const before = p.hp;
  p.hp = Math.min(p.maxHp, p.hp + amount);
  if (p.hp > 0) p.knockedOut = false;
  const gained = p.hp - before;
  if (gained > 0) {
    addLog(state, 'system', `${p.name} restores ${gained} HP (${p.hp}/${p.maxHp})${reason ? ` — ${reason}` : ''}.`);
  }
  return gained;
}

export function damagePlayer(state, playerIndex, amount, reason = '') {
  if (amount <= 0) return 0;
  const p = state.players[playerIndex];
  if (p.knockedOut) return 0;
  const before = p.hp;
  p.hp = Math.max(0, p.hp - amount);
  const lost = before - p.hp;
  addLog(state, 'combat', `${p.name} takes ${lost} damage (${p.hp}/${p.maxHp} HP)${reason ? ` — ${reason}` : ''}.`);

  // Berserker flips to Bloodrager when taking damage
  if (lost > 0 && p.classId === 'berserker') {
    flipPlayerClass(state, playerIndex, 'Took damage');
  }

  // Enemy HP-loss alignment triggers during battle
  if (lost > 0 && state.phase === 'battle' && state.battle) {
    const enemy = state.battle.enemy;
    const mode = state.battle.alignmentMode;
    const favorBefore = p.alignment;
    if (enemy.id === 'black_dragon' && mode === 'dark') {
      deltaAlignment(state, playerIndex, -1, 'Black Dragon Dark effect');
      recordEnemyFx(state, {
        kind: 'hp_favor_shift',
        enemyId: enemy.id,
        enemyName: enemy.name,
        playerIndex,
        delta: -1,
        favorBefore,
        favorAfter: p.alignment,
        theme: 'necrotic',
        label: '☾ -1 Grace!',
      });
    }
    if (enemy.id === 'spore_spewer') {
      if (mode === 'light') {
        deltaAlignment(state, playerIndex, -1, 'Spore Spewer Light effect');
        recordEnemyFx(state, {
          kind: 'hp_favor_shift',
          enemyId: enemy.id,
          enemyName: enemy.name,
          playerIndex,
          delta: -1,
          favorBefore,
          favorAfter: p.alignment,
          theme: 'spore_dark',
          label: '🍄 -1 Grace!',
        });
      }
      if (mode === 'dark') {
        deltaAlignment(state, playerIndex, 1, 'Spore Spewer Dark effect');
        recordEnemyFx(state, {
          kind: 'hp_favor_shift',
          enemyId: enemy.id,
          enemyName: enemy.name,
          playerIndex,
          delta: 1,
          favorBefore,
          favorAfter: p.alignment,
          theme: 'spore_light',
          label: '🍄 +1 Grace!',
        });
      }
    }
  }

  if (p.hp <= 0) {
    handleKnockOut(state, playerIndex);
  }
  return lost;
}

export function handleKnockOut(state, playerIndex) {
  const p = state.players[playerIndex];
  addLog(state, 'warn', `${p.name} is KNOCKED OUT! Discards hand and companion.`);

  // Discard companion (unless permanent like Mary Sue / Wedding Ring)
  if (p.companion && !p.companion.permanentCompanion && !p.companionLocked) {
    const comp = p.companion;
    p.companion = null;
    discardCompanionCard(state, playerIndex, comp, false);
    if (comp.id === 'warrior_princess_comp') {
      enqueueStoryEvent(state, 'warrior_princess', 'ko_leave');
    } else if (comp.id) {
      enqueueStoryEvent(state, 'companion_ko', comp.id);
    }
  }

  // Discard entire hand
  while (p.pathHand.length > 0) {
    discardPathCard(state, p.pathHand.pop(), `${p.name} K.O.`);
  }
  while (p.maidenHand.length > 0) {
    const m = p.maidenHand.pop();
    discardMaidenCard(state, playerIndex, m, true);
  }
  while (p.treasureHand.length > 0) {
    discardTreasureCard(state, p.treasureHand.pop());
  }

  if (state.phase === 'battle') {
    p.knockedOut = true;
  } else {
    // Rulebook: When a Character has 0 hit points while not in a Battle phase, after penalizing, immediately set health to 2.
    p.hp = Math.min(2, p.maxHp);
    p.knockedOut = false;
    addLog(state, 'system', `${p.name} recovers to ${p.hp}/${p.maxHp} HP outside of battle.`);
  }
}

function discardTreasureCard(state, card) {
  if (!card) return;
  if (card.id === 'living_weapon_equip') {
    if (card.sourceEnemyCard) state.pathDiscard.push(card.sourceEnemyCard);
    return;
  }
  state.treasureDiscard.push(card);
}

function discardCompanionCard(state, playerIndex, comp, ignorePenalty = false) {
  if (!comp) return;
  if (comp.id === 'warrior_princess_comp') {
    if (comp.sourceEnemyCard) state.pathDiscard.push(comp.sourceEnemyCard);
    return;
  }
  discardMaidenCard(state, playerIndex, comp, ignorePenalty);
}

export function discardMaidenCard(state, playerIndex, maiden, ignorePenalty = false) {
  if (!maiden) return;
  state.maidenDiscard.push(maiden);
  if (ignorePenalty) return;
  const p = state.players[playerIndex];
  if (maiden.id === 'wicked_witch') {
    addLog(state, 'warn', `Wicked Witch discard penalty! ${p.name} loses 1 HP.`);
    damagePlayer(state, playerIndex, 1, 'Wicked Witch discarded');
  } else if (maiden.id === 'old_witch') {
    addLog(state, 'warn', `Old Witch discard penalty! All players lose 1 HP.`);
    for (let i = 0; i < getPlayerCount(state); i++) damagePlayer(state, i, 1, 'Old Witch discarded');
  } else if (maiden.id === 'swamp_witch') {
    addLog(state, 'warn', `Swamp Witch discard penalty! ${p.name} loses all Grace.`);
    deltaAlignment(state, playerIndex, -2, 'Swamp Witch discarded');
  } else if (maiden.id === 'young_witch' || maiden.id === 'unfair_maiden') {
    flipPlayerClass(state, playerIndex, `${maiden.name} discarded`);
  }
}

export function addMaidenToCamp(state, maiden, sourceText = '') {
  if (!maiden) return;
  maiden.faceUpInCamp = false;
  state.camp.push(maiden);
  addLog(state, 'phase', `A Maiden is placed face-down in Camp (${state.camp.length}/4)${sourceText ? ` — ${sourceText}` : ''}.`);
  if (state.camp.length >= 4) {
    revealCamp(state);
  }
}

export function revealCamp(state) {
  const revealed = [...state.camp];
  for (const m of revealed) m.faceUpInCamp = true;
  const witches = revealed.filter(m => m.isWitch);
  const names = revealed.map(m => `${m.name}${m.isWitch ? ' [WITCH!]' : ''}`).join(', ');
  const endedGame = witches.length === 0 || witches.length >= 2;
  state.lastCampReveal = {
    revealId: nextRollId(state),
    cards: revealed.map(m => ({ ...m })),
    witchCount: witches.length,
    endedGame,
    outcome: witches.length === 0 ? 'won' : witches.length >= 2 ? 'lost' : 'wiped',
  };

  if (witches.length === 0) {
    state.status = 'won';
    state.endReason = `Camp Revealed (4/4): ${names} — 0 Witches! You rescued 4 Maidens and WON the game!`;
    addLog(state, 'win', state.endReason);
    enqueueStoryEvent(state, 'camp_climax', 'camp_victory');
  } else if (witches.length >= 2) {
    state.status = 'lost';
    state.endReason = `Camp Revealed (4/4): ${names} — ${witches.length} Witches infiltrated the Camp! You LOSE!`;
    addLog(state, 'lose', state.endReason);
    enqueueStoryEvent(state, 'camp_climax', 'witch_defeat');
  } else {
    addLog(state, 'warn', `Camp Revealed (4/4): ${names} — 1 Witch found! All 4 Camp cards are discarded.`);
    const exposedWitch = witches[0];
    enqueueStoryEvent(state, 'camp_climax', exposedWitch?.id || 'wicked_witch');
    for (const m of revealed) state.maidenDiscard.push(m);
    state.camp = [];
  }
}

// ---------- PAYABLE TREASURE HELPERS ----------

function isTreasurePayableBy(player, treasure) {
  if (treasure.cannotPay || treasure.cannotSpend) return false;
  return true;
}

export function getPayableTreasures(player) {
  return player.treasureHand.filter(t => isTreasurePayableBy(player, t));
}

export function spendOneTreasure(state, playerIndex, treasureUid = null) {
  const p = state.players[playerIndex];
  const idx = treasureUid
    ? p.treasureHand.findIndex(t => t.uid === treasureUid && isTreasurePayableBy(p, t))
    : p.treasureHand.findIndex(t => isTreasurePayableBy(p, t));
  if (idx < 0) return null;
  const [spent] = p.treasureHand.splice(idx, 1);
  discardTreasureCard(state, spent);
  return spent;
}

// ---------- PHASE 1: MAPPING (2 DOUBLE-SIDED PLAYMATS · 4 LAYOUTS) ----------

export function getPlaymatLayout(stateOrId) {
  const id = typeof stateOrId === 'string' ? stateOrId : stateOrId?.playmatId;
  return PLAYMAT_BY_ID[id] || PLAYMAT_LAYOUTS[0];
}

function applyPlaymatToState(state, playmatId) {
  const layout = getPlaymatLayout(playmatId);
  state.playmatId = layout.id;
  state.gateRoad = Array(layout.gateSlots).fill(null);
  state.mainRoad = Array(layout.mainSlots).fill(null);
  state.shortcut = Array(layout.shortcutSlots).fill(null);
  return layout;
}

function pickNextRoundPlaymat(state) {
  if (!Array.isArray(state.playmatBag) || state.playmatBag.length === 0) {
    const prevId = state.playmatId;
    const bag = shuffle(PLAYMAT_LAYOUTS.map(m => m.id));
    if (bag.length > 1 && bag[bag.length - 1] === prevId) {
      [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    }
    state.playmatBag = bag;
  }
  const nextId = state.playmatBag.pop();
  return applyPlaymatToState(state, nextId);
}

export function switchRoundPlaymat(state, playmatId) {
  if (!state || state.status !== 'playing' || state.phase !== 'placement') return false;
  const anyPlaced =
    (state.gateRoad || []).some(Boolean) ||
    (state.mainRoad || []).some(Boolean) ||
    (state.shortcut || []).some(Boolean);
  if (anyPlaced) return false;
  const layout = applyPlaymatToState(state, playmatId);
  state.playmatBag = (state.playmatBag || []).filter(id => id !== layout.id);
  addLog(state, 'phase', `Playmat switched to ${layout.matLabel}: ${layout.name} (${layout.subtitle}).`);
  return true;
}

export function getRouteLabel(routeKey) {
  if (routeKey === 'main') return "King's Road";
  if (routeKey === 'shortcut') return 'Dreadwood';
  if (routeKey === 'gate') return 'Gatehouse';
  if (routeKey === 'dest') return 'Destination';
  return String(routeKey || '');
}

export function getActivePathSlotLabel(state, slotIndex) {
  const sl = state.activePath?.[slotIndex];
  if (sl?.isDestination) return 'Destination';
  if (sl?.origin === 'gate') return 'Gatehouse';
  if (sl?.origin === 'shortcut' || (!sl?.origin && state.chosenPath === 'shortcut')) {
    const shortLen = (state.shortcut || []).length;
    const rIdx = sl?.roadSlotIndex ?? 0;
    return shortLen > 1 ? `Dreadwood Slot ${rIdx + 1}` : 'Dreadwood';
  }
  const mainLen = (state.mainRoad || []).length;
  const roadIdx = sl?.roadSlotIndex ?? slotIndex;
  return mainLen > 1 ? `King's Road Slot ${roadIdx + 1}` : "King's Road";
}

export function revealRoundDestination(state) {
  const card = drawFromPathDeck(state);
  if (!card) {
    state.destination = null;
    state.leaderPlacedDest = false;
    addLog(
      state,
      'warn',
      `Path Deck is empty — no Destination dealt for Round ${state.turnNumber}. Play out your remaining Path cards!`
    );
    return null;
  }
  state.destination = {
    card,
    faceUp: true,
    placedBy: null,
    resolved: false,
    isDestination: true,
    origin: 'dest',
  };
  state.leaderPlacedDest = true;
  for (const pl of state.players) {
    pl.knownPathCards['dest:0'] = card;
  }
  addLog(
    state,
    'phase',
    `Destination revealed from Path Deck: ${card.name} (${card.isBoss ? 'BOSS' : card.cardType.toUpperCase()})!`
  );
  return state.destination;
}

function enterForkVotingPhase(state, actorIndex, fromGatehouse = false) {
  const actor = state.players[actorIndex] || state.players[state.leaderIndex];
  const sirenOnMain = (state.mainRoad || []).find(s => s?.card?.id === 'sirens_song') || null;
  const sirenOnShortcut = (state.shortcut || []).find(s => s?.card?.id === 'sirens_song') || null;
  if (sirenOnMain || sirenOnShortcut) {
    const luredRoute = sirenOnShortcut ? 'shortcut' : 'main';
    const sirenSlot = sirenOnShortcut || sirenOnMain;
    const luredLabel = luredRoute === 'shortcut' ? 'Dreadwood' : "King's Road";
    const loserLabel = luredRoute === 'main' ? 'Dreadwood' : "King's Road";
    const bossesBefore = state.escapedBosses.length;
    commitChosenPath(
      state,
      luredRoute,
      `Siren's Song lures the party onto ${luredLabel}! Skipping Travel Vote and discarding ${loserLabel}${state.destination ? ' — Destination remains ahead' : ''}.`
    );
    const bossDelta = state.escapedBosses.length - bossesBefore;
    pushEventFx(state, {
      kind: 'event_resolved',
      card: sirenSlot.card,
      actorIndex: sirenSlot.placedBy ?? actorIndex,
      actorName: state.players[sirenSlot.placedBy ?? actorIndex]?.name || actor?.name || 'Torchbearer',
      actorIsBot: Boolean(state.players[sirenSlot.placedBy ?? actorIndex]?.isBot),
      slotLabel: luredLabel,
      slotIndex: 0,
      mode: luredRoute === 'shortcut' ? 'dark' : 'light',
      summaryLines: [
        `Siren's Song lures the party onto ${luredLabel}!`,
        `Travel Vote skipped — ${loserLabel} discarded.`,
      ],
      deltas: [],
      campDelta: 0,
      bossDelta,
      tone: bossDelta > 0 ? 'danger' : 'dark',
    });
    return;
  }

  const mainBranch = (state.mainRoad || []).filter(Boolean).length;
  const shortBranch = (state.shortcut || []).filter(Boolean).length;
  const mainEncounters = mainBranch + (state.destination ? 1 : 0);
  const shortEncounters = shortBranch + (state.destination ? 1 : 0);
  if (mainEncounters > 0 && shortEncounters === 0) {
    commitChosenPath(
      state,
      'main',
      "Only King's Road has encounters remaining — proceeding straight onto King's Road!"
    );
    return;
  }
  if (shortEncounters > 0 && mainEncounters === 0) {
    commitChosenPath(
      state,
      'shortcut',
      'Only Dreadwood has encounters remaining — proceeding straight into the Dreadwood!'
    );
    return;
  }
  if (mainEncounters === 0 && shortEncounters === 0) {
    // Edge case in Final Stretch: only Gatehouse had a card and deck/hands are empty
    commitChosenPath(state, 'main', 'No remaining encounters beyond the fork — concluding the round.');
    return;
  }

  state.phase = 'voting';
  const n = getPlayerCount(state);
  state.votes = Array(n).fill(null);
  state.voteReasons = Array(n).fill('');
  addLog(
    state,
    'phase',
    fromGatehouse
      ? `Gatehouse cleared! You reach the fork — point to King's Road or Dreadwood (Torchbearer ${state.players[state.leaderIndex].name} breaks ties).`
      : `The Map is complete! Entering Travel Vote — point to King's Road or Dreadwood (Torchbearer ${state.players[state.leaderIndex].name} breaks ties).`
  );
}

const WITCH_STORY_VARIANTS = ['wicked_witch', 'young_witch', 'old_witch', 'swamp_witch'];
const WITCH_BAG_STORAGE_KEY = 'pathmaker_witch_story_bag_v1';
let _memoryWitchBag = [];
let _memoryLastWitch = null;

export function pickNextWitchStoryVariant() {
  let bag = [];
  let last = _memoryLastWitch;
  const hasStorage = typeof globalThis !== 'undefined' && typeof globalThis.localStorage !== 'undefined';

  if (hasStorage) {
    try {
      const raw = globalThis.localStorage.getItem(WITCH_BAG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.bag)) {
          bag = parsed.bag.filter(v => WITCH_STORY_VARIANTS.includes(v));
        }
        if (typeof parsed?.last === 'string' && WITCH_STORY_VARIANTS.includes(parsed.last)) {
          last = parsed.last;
        }
      }
    } catch {
      bag = [];
    }
  } else {
    bag = [..._memoryWitchBag];
  }

  if (bag.length === 0) {
    bag = shuffle([...WITCH_STORY_VARIANTS]);
    // Avoid repeating the previous game's witch immediately across a bag refill
    if (last && bag.length > 1 && bag[bag.length - 1] === last) {
      [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    }
  }

  const next = bag.pop();
  _memoryWitchBag = [...bag];
  _memoryLastWitch = next;

  if (hasStorage) {
    try {
      globalThis.localStorage.setItem(WITCH_BAG_STORAGE_KEY, JSON.stringify({ bag, last: next }));
    } catch {
      // Ignore storage quota/private-mode errors
    }
  }
  return next;
}

export function enqueueStoryEvent(state, sceneId, variantId = null, { beforeSceneId = null, vars = null } = {}) {
  if (!state) return null;
  if (!Array.isArray(state.storyEventQueue)) state.storyEventQueue = [];
  if (sceneId === 'companion_mapping_r1' && variantId) {
    const compPrefix = `${String(variantId).split('_')[0]}_`;
    if (
      state.storyEventQueue.some(
        e => e && e.sceneId === 'companion_mapping_r1' && String(e.variantId || '').startsWith(compPrefix)
      )
    ) {
      return null;
    }
  }
  const ev = {
    seq: nextRollId(state),
    sceneId,
    variantId,
    ...(vars ? { vars } : {}),
  };
  if (beforeSceneId && state.storyEventQueue.length > 0) {
    const idx = state.storyEventQueue.findIndex(e => e && e.sceneId === beforeSceneId);
    if (idx >= 0) {
      state.storyEventQueue.splice(idx, 0, ev);
      // Re-stamp strictly increasing seq values from idx onward so FIFO playback order matches
      const baseSeq = state.storyEventQueue[idx + 1]?.seq || ev.seq;
      ev.seq = baseSeq;
      for (let i = idx + 1; i < state.storyEventQueue.length; i++) {
        state.storyEventQueue[i].seq = nextRollId(state);
      }
      state.storyEvent = state.storyEventQueue[state.storyEventQueue.length - 1];
      return ev;
    }
  }
  state.storyEvent = ev;
  state.storyEventQueue.push(ev);
  if (state.storyEventQueue.length > 20) {
    state.storyEventQueue.splice(0, state.storyEventQueue.length - 20);
  }
  return ev;
}

function finalizeMappingPhase(state, actorIndex) {
  if (!state.firstMappingCampDone) {
    state.firstMappingCampDone = true;
    const firstMaiden = drawFromMaidenDeck(state);
    if (firstMaiden) {
      addMaidenToCamp(state, firstMaiden, 'The Witches');
    }
    const variantId = pickNextWitchStoryVariant();
    enqueueStoryEvent(state, 'witches_abduction', variantId);
  }

  const unresolvedGate = (state.gateRoad || []).filter(sl => sl && !sl.resolved);
  if (unresolvedGate.length > 0) {
    state.chosenPath = 'gate';
    state.activePath = unresolvedGate.map(s => ({ ...s }));
    state.pathProgress = 0;
    state.activePlayerIndex = state.leaderIndex;
    state.phase = 'pathing';
    state.pathSubstep = 'prep';
    state.maidenPlayedThisTurn = false;
    addLog(
      state,
      'phase',
      `The Map is complete! Approaching the Gatehouse before reaching the fork (Torchbearer ${state.players[state.leaderIndex].name} reveals Gatehouse first).`
    );
    return;
  }

  enterForkVotingPhase(state, actorIndex, false);
}

export function startRoundMappingTurn(state) {
  if (state.status !== 'playing') return;
  const n = getPlayerCount(state);
  state.placedCountThisRound = Array(n).fill(0);
  state.placedThisRound = Array(n).fill(false);
  state.activePlayerIndex = state.leaderIndex;

  // Top up any player below 3 Path cards while Path Deck still has cards
  for (const idx of getClockwiseIndices(state, state.leaderIndex)) {
    if (state.pathDeck.length > 0 && state.players[idx].pathHand.length < 3) {
      drawPathToHandLimit(state, idx);
    }
  }

  const anyPlayerHasPath = state.players.some(pl => pl.pathHand.length > 0);
  if (!anyPlayerHasPath) {
    if (!state.destination) {
      state.status = 'lost';
      state.endReason =
        'The road has run dry! The Path Deck and all players\' hands are exhausted without defeating a Boss or securing 4 safe Maidens.';
      addLog(state, 'lose', state.endReason);
      return;
    }
    // Edge case: 1 final card dealt to Destination while all hands are empty
    commitChosenPath(
      state,
      'main',
      'All Path hands are empty — proceeding directly to the final Destination!'
    );
    return;
  }

  // Advance clockwise past any player who has 0 Path cards left in hand
  const placementsPerPlayer = n === 2 ? 2 : 1;
  for (const idx of getClockwiseIndices(state, state.leaderIndex)) {
    if (state.players[idx].pathHand.length > 0) {
      state.activePlayerIndex = idx;
      break;
    }
    state.placedCountThisRound[idx] = placementsPerPlayer;
    state.placedThisRound[idx] = true;
    addLog(state, 'phase', `${state.players[idx].name} has no Path cards left and skips Mapping.`);
  }
}

export function placePathCard(state, playerIndex, cardUid, pathKey, slotIndex = 0) {
  if (state.status !== 'playing' || state.phase !== 'placement') return false;
  if (playerIndex !== state.activePlayerIndex) return false;

  const p = state.players[playerIndex];
  const cardIdx = p.pathHand.findIndex(c => c.uid === cardUid);
  if (cardIdx < 0) return false;

  const n = getPlayerCount(state);
  const placementsPerPlayer = n === 2 ? 2 : 1;
  if (!Array.isArray(state.placedCountThisRound) || state.placedCountThisRound.length !== n) {
    state.placedCountThisRound = Array(n).fill(0);
  }
  const isLeader = playerIndex === state.leaderIndex;
  let faceUp = isLeader && state.placedCountThisRound[playerIndex] === 0;
  let knowledgeKey = '';
  let slotLabel = '';

  // Torchbearer places 1 FACE-UP card on ANY open road slot (Gatehouse, King's Road, or Dreadwood);
  // Players 2, 3, 4 each place 1 FACE-DOWN card on any remaining open road slot.
  if (pathKey === 'gate' && slotIndex >= 0 && slotIndex < (state.gateRoad || []).length) {
    if (state.gateRoad[slotIndex] !== null) return false;
    knowledgeKey = `gate:${slotIndex}`;
    slotLabel = 'Gatehouse';
  } else if (pathKey === 'main' && slotIndex >= 0 && slotIndex < (state.mainRoad || []).length) {
    if (state.mainRoad[slotIndex] !== null) return false;
    knowledgeKey = `main:${slotIndex}`;
    slotLabel = state.mainRoad.length > 1 ? `King's Road Slot ${slotIndex + 1}` : "King's Road";
  } else if (pathKey === 'shortcut' && slotIndex >= 0 && slotIndex < (state.shortcut || []).length) {
    if (state.shortcut[slotIndex] !== null) return false;
    knowledgeKey = `shortcut:${slotIndex}`;
    slotLabel = state.shortcut.length > 1 ? `Dreadwood Slot ${slotIndex + 1}` : 'Dreadwood';
  } else {
    return false;
  }

  const [card] = p.pathHand.splice(cardIdx, 1);
  const forcedFaceUp = card.id === 'sirens_song';
  if (forcedFaceUp) {
    faceUp = true;
  }
  const slotObj = {
    card,
    faceUp,
    placedBy: playerIndex,
    resolved: false,
    origin: pathKey,
    roadSlotIndex: slotIndex,
    isDestination: false,
  };

  if (pathKey === 'gate') {
    state.gateRoad[slotIndex] = slotObj;
  } else if (pathKey === 'main') {
    state.mainRoad[slotIndex] = slotObj;
  } else if (pathKey === 'shortcut') {
    state.shortcut[slotIndex] = slotObj;
  }
  if (isLeader) state.leaderPlacedMain1 = true;
  if (!Array.isArray(state.placedThisRound) || state.placedThisRound.length !== n) {
    state.placedThisRound = Array(n).fill(false);
  }
  state.placedCountThisRound[playerIndex] = (state.placedCountThisRound[playerIndex] || 0) + 1;
  state.placedThisRound[playerIndex] = state.placedCountThisRound[playerIndex] >= placementsPerPlayer;

  // Record fair bot knowledge
  p.knownPathCards[knowledgeKey] = card;
  if (faceUp) {
    for (const pl of state.players) {
      pl.knownPathCards[knowledgeKey] = card;
    }
  }

  addLog(
    state,
    'phase',
    `${p.name} placed ${faceUp ? card.name + (forcedFaceUp && !isLeader ? ' (ALWAYS FACE-UP)' : ' (FACE-UP)') : 'a face-down card'} on ${slotLabel}.`
  );

  // Path cards are NOT redrawn immediately on placement; all players refill back up to 3 at the start of the next Mapping phase.
  const allRoadSlotsFilled =
    (state.gateRoad || []).every(s => s !== null) &&
    (state.mainRoad || []).every(s => s !== null) &&
    (state.shortcut || []).every(s => s !== null);

  let nextPlacer = -1;
  if (!allRoadSlotsFilled) {
    for (let off = 1; off <= n; off++) {
      const cand = (playerIndex + off) % n;
      if ((state.placedCountThisRound[cand] || 0) >= placementsPerPlayer) continue;
      if (state.players[cand].pathHand.length > 0) {
        nextPlacer = cand;
        break;
      }
      state.placedCountThisRound[cand] = placementsPerPlayer;
      state.placedThisRound[cand] = true;
      addLog(state, 'phase', `${state.players[cand].name} has no Path cards left and skips Mapping.`);
    }
  }

  if (allRoadSlotsFilled || nextPlacer < 0) {
    finalizeMappingPhase(state, playerIndex);
  } else {
    state.activePlayerIndex = nextPlacer;
  }
  return true;
}

// ---------- PHASE 2: TRAVEL VOTE & TRAVEL ----------

export function castPathVote(state, playerIndex, choice, aiReason = null) {
  if (state.status !== 'playing' || state.phase !== 'voting') return false;
  if (choice !== 'main' && choice !== 'shortcut') return false;
  state.votes[playerIndex] = choice;
  state.voteReasons[playerIndex] = aiReason || '';
  const p = state.players[playerIndex];
  addLog(state, 'phase', `${p.name} points to ${getRouteLabel(choice)}.`, aiReason);

  if (state.votes.every(v => v !== null)) {
    resolvePathVote(state);
  }
  return true;
}

function commitChosenPath(state, winner, logText) {
  state.chosenPath = winner;
  const loserLabel = winner === 'main' ? 'Dreadwood' : "King's Road";
  const discardedArr = winner === 'main' ? [...(state.shortcut || [])] : [...(state.mainRoad || [])];
  const unresolvedGate = (state.gateRoad || []).filter(sl => sl && !sl.resolved);
  const chosenArr =
    winner === 'main'
      ? [...unresolvedGate, ...(state.mainRoad || []), state.destination]
      : [...unresolvedGate, ...(state.shortcut || []), state.destination];

  addLog(state, 'phase', logText);

  for (const slot of discardedArr) {
    if (slot && slot.card) {
      discardPathCard(state, slot.card, `Discarded on unchosen ${loserLabel}`);
    }
  }
  if (state.status !== 'playing') return;

  state.activePath = chosenArr.filter(Boolean).map(s => ({ ...s }));
  state.pathProgress = 0;
  state.activePlayerIndex = state.leaderIndex;
  state.phase = 'pathing';
  state.pathSubstep = 'prep';
  state.maidenPlayedThisTurn = false;
  if (state.activePath.length === 0) {
    finishCurrentPathCard(state);
  }
}

function resolvePathVote(state) {
  const countMain = state.votes.filter(v => v === 'main').length;
  const countShort = state.votes.filter(v => v === 'shortcut').length;
  let winner = 'main';
  let tieBreak = '';
  if (countMain > countShort) winner = 'main';
  else if (countShort > countMain) winner = 'shortcut';
  else {
    const humans = state.players.filter(p => !p.isBot);
    if (humans.length === 1 && state.votes[humans[0].index]) {
      winner = state.votes[humans[0].index];
      tieBreak = ` (Tie broken by ${humans[0].name})`;
    } else {
      winner = state.votes[state.leaderIndex];
      tieBreak = ` (Tie broken by Torchbearer ${state.players[state.leaderIndex].name})`;
    }
  }

  const loserLabel = winner === 'main' ? 'Dreadwood' : "King's Road";
  commitChosenPath(
    state,
    winner,
    `Party takes ${getRouteLabel(winner)} (${countMain}–${countShort})${tieBreak}! Discarding ${loserLabel} — Destination remains ahead.`
  );
}

// ---------- START-OF-TURN & PLAYER ACTIONS ----------

export function equipTreasureFromHand(state, playerIndex, treasureUid, aiReason = '') {
  if (state.status !== 'playing' || state.phase === 'battle') return false;
  const p = state.players[playerIndex];
  const idx = p.treasureHand.findIndex(t => t.uid === treasureUid && t.type === 'Equipment');
  if (idx < 0) return false;
  const [eq] = p.treasureHand.splice(idx, 1);
  const logKind = p.isBot ? 'bot' : 'event';
  if (p.equipment) {
    const old = p.equipment;
    discardTreasureCard(state, old);
    addLog(state, logKind, `${p.name} replaces ${old.name} with ${eq.name}.`, aiReason);
  } else {
    addLog(state, logKind, `${p.name} equips ${eq.name}.`, aiReason);
  }
  p.equipment = eq;
  checkAlignmentTriggers(state, playerIndex);
  return true;
}

export function setMaidenAsCompanion(state, playerIndex, maidenUid) {
  if (state.status !== 'playing' || state.phase === 'battle') return false;
  const p = state.players[playerIndex];
  if (p.companion) {
    addLog(state, 'warn', `${p.name} already has a Companion (${p.companion.name}).`);
    return false;
  }
  const idx = p.maidenHand.findIndex(m => m.uid === maidenUid);
  if (idx < 0) return false;
  const maiden = p.maidenHand[idx];
  if (!maiden.canCompanion) {
    addLog(state, 'warn', `${maiden.name} cannot be set as a Companion!`);
    return false;
  }
  p.maidenHand.splice(idx, 1);
  p.companion = maiden;
  if (maiden.permanentCompanion) p.companionLocked = true;
  addLog(state, 'event', `${p.name} sets ${maiden.name} as their Companion!`);
  if (maiden.id === 'young_witch') {
    flipPlayerClass(state, playerIndex, 'Young Witch set as Companion');
  }
  return true;
}

export function rescueMaidenToCamp(state, playerIndex, maidenUid) {
  if (state.status !== 'playing' || state.phase === 'battle') return false;
  const p = state.players[playerIndex];
  const idx = p.maidenHand.findIndex(m => m.uid === maidenUid);
  if (idx < 0) return false;
  const [maiden] = p.maidenHand.splice(idx, 1);
  maiden.placedBy = playerIndex;
  addMaidenToCamp(state, maiden, `rescued by ${p.name}`);
  return true;
}

export function playMaidenInstant(state, playerIndex, maidenUid, fromCompanion = false) {
  if (state.status !== 'playing') return false;
  const p = state.players[playerIndex];
  let maiden = null;
  if (fromCompanion) {
    maiden = p.companion;
    if (!maiden) return false;
  } else {
    const idx = p.maidenHand.findIndex(m => m.uid === maidenUid);
    if (idx < 0) return false;
    maiden = p.maidenHand[idx];
    if (!maiden.canPlay) {
      addLog(state, 'warn', `${maiden.name} cannot be played!`);
      return false;
    }
    p.maidenHand.splice(idx, 1);
  }

  addLog(state, 'event', `${p.name} activates ${maiden.name}${fromCompanion ? ' (Companion)' : ''}: ${maiden.playEffect}`);

  switch (maiden.id) {
    case 'lady_of_the_night':
      p.nextAttackBonusDice.blue = (p.nextAttackBonusDice.blue || 0) + 3;
      deltaAlignment(state, playerIndex, -1, 'Lady of the Night');
      break;
    case 'young_witch':
      flipPlayerClass(state, playerIndex, 'Young Witch played');
      break;
    case 'selfless_heroine':
      if (state.phase === 'battle' && state.battle) {
        addLog(state, 'event', `Selfless Heroine ends the combat against ${state.battle.enemy.name} without rewards!`);
        const enemy = state.battle.enemy;
        state.battle = null;
        discardPathCard(state, enemy, 'Combat ended by Selfless Heroine');
        if (state.status === 'playing') finishCurrentPathCard(state);
      }
      break;
    case 'mary_sue':
      healPlayer(state, playerIndex, 4, 'Mary Sue');
      deltaAlignment(state, playerIndex, 2, 'Mary Sue');
      if (!fromCompanion) {
        if (p.companion && !p.companionLocked) state.maidenDiscard.push(p.companion);
        p.companion = maiden;
        p.companionLocked = true;
        return true; // stays as companion!
      }
      break;
    case 'barmaid':
      if (state.phase === 'battle' && state.battle && state.battle.lastRoll) {
        // Flip up to 2 non-hit attack dice to hit
        let flipped = 0;
        for (const d of state.battle.lastRoll.dice) {
          if (d.color !== 'red' && d.face !== 'hit' && flipped < 2) {
            d.face = 'hit';
            d.modified = true;
            flipped++;
          }
        }
        addLog(state, 'combat', `Barmaid flips ${flipped} rolled ${flipped === 1 ? 'die' : 'dice'} to HIT!`);
      } else {
        p.nextAttackBonusDice.autoHits = (p.nextAttackBonusDice.autoHits || 0) + 2;
        addLog(state, 'event', `Barmaid readies +2 auto-hits on ${poss(p.name)} next attack!`);
      }
      break;
    case 'fair_maiden':
      healPlayer(state, playerIndex, 2, 'Fair Maiden');
      deltaAlignment(state, playerIndex, 2, 'Fair Maiden');
      break;
    case 'noblewoman':
      healPlayer(state, playerIndex, 1, 'Noblewoman');
      p.background.used = false;
      deltaAlignment(state, playerIndex, 1, 'Noblewoman');
      addLog(state, 'event', `${poss(p.name)} Background (${p.background.name}) is refreshed!`);
      break;
    case 'pretty_boy':
      healPlayer(state, playerIndex, 3, 'Pretty Boy');
      deltaAlignment(state, playerIndex, 1, 'Pretty Boy');
      break;
    case 'bard': {
      let kept = 0;
      let overflow = 0;
      for (let k = 0; k < 2; k++) {
        const t = drawFromTreasureDeck(state);
        if (!t) break;
        if (p.treasureHand.length < 2) {
          p.treasureHand.push(t);
          kept++;
        } else {
          state.treasureDiscard.push(t);
          overflow++;
        }
      }
      addLog(
        state,
        'event',
        `Bard: ${p.name} draws ${kept} Treasure${kept === 1 ? '' : 's'}${overflow > 0 ? ` (${overflow} discarded at 2-Treasure hand limit)` : ''}!`
      );
      break;
    }
    case 'runaway_sorceress':
      p.nextAttackBonusDice.purple = (p.nextAttackBonusDice.purple || 0) + 2;
      addLog(state, 'event', `Runaway Sorceress grants ${p.name} +2 Purple dice on their next attack roll!`);
      break;
    case 'fortuneteller':
      if (fromCompanion) {
        // Triggered from Companion effect: auto-reveal 1 face-down Camp/Path card safely
        let flipped = 0;
        for (let i = 0; i < state.camp.length && flipped < 1; i++) {
          const m = state.camp[i];
          if (!m.faceUpInCamp) {
            m.faceUpInCamp = true;
            flipped++;
            recordRevealedCard(state, 'Fortuneteller', `Camp Slot ${i + 1}`, m, 'maiden', playerIndex);
            addLog(state, m.isWitch ? 'warn' : 'event', `Fortuneteller reveals Camp Slot ${i + 1} → ${m.name}${m.isWitch ? ' [WITCH!]' : ' (Safe)'}!`);
          }
        }
        const startSlot = state.pathSubstep === 'prep' ? state.pathProgress : state.pathProgress + 1;
        for (let i = startSlot; i < state.activePath.length && flipped < 1; i++) {
          const sl = state.activePath[i];
          if (sl && !sl.faceUp) {
            sl.faceUp = true;
            const key = `${state.chosenPath}:${i}`;
            for (const pl of state.players) pl.knownPathCards[key] = sl.card;
            flipped++;
            addLog(state, 'event', `Fortuneteller reveals Path ${state.chosenPath} Slot ${i + 1} → ${sl.card.name}!`);
          }
        }
        if (flipped === 0) addLog(state, 'event', 'Fortuneteller: No face-down cards in Camp or on the current Path to reveal.');
      } else {
        openFortunetellerPrompt(state, playerIndex, maiden, 1);
      }
      break;
  }

  if (!fromCompanion) {
    state.maidenDiscard.push(maiden);
  }
  return true;
}

function getFortunetellerTargets(state) {
  const options = [];
  for (let i = 0; i < state.camp.length; i++) {
    if (!state.camp[i].faceUpInCamp) {
      options.push({
        id: `camp_${i}`,
        label: `Turn Camp Slot ${i + 1} Face Up`,
        desc: 'Reveal whether this Camp card is a safe Maiden or a Witch.',
      });
    }
  }
  if (state.activePath.length > 0) {
    const startSlot = state.pathSubstep === 'prep' ? state.pathProgress : state.pathProgress + 1;
    for (let i = startSlot; i < state.activePath.length; i++) {
      const sl = state.activePath[i];
      if (sl && !sl.faceUp) {
        const slotLbl = getActivePathSlotLabel(state, i);
        options.push({
          id: `path_${i}`,
          label: `Turn ${slotLbl} Face Up`,
          desc: `Placed by ${state.players[sl.placedBy]?.name || 'Path Deck'}.`,
        });
      }
    }
  }
  if (state.activePath.length === 0 || state.chosenPath === 'gate') {
    if (state.activePath.length === 0) {
      for (let i = 0; i < (state.gateRoad || []).length; i++) {
        const sl = state.gateRoad[i];
        if (sl && !sl.faceUp) {
          options.push({
            id: `gate_${i}`,
            label: 'Turn Gatehouse Face Up',
            desc: `Placed by ${state.players[sl.placedBy]?.name || 'Path Deck'}.`,
          });
        }
      }
    }
    for (let i = 0; i < (state.mainRoad || []).length; i++) {
      const sl = state.mainRoad[i];
      if (sl && !sl.faceUp) {
        options.push({
          id: `main_${i}`,
          label: state.mainRoad.length > 1 ? `Turn King's Road Slot ${i + 1} Face Up` : "Turn King's Road Face Up",
          desc: `Placed by ${state.players[sl.placedBy]?.name || 'Path Deck'}.`,
        });
      }
    }
    for (let i = 0; i < (state.shortcut || []).length; i++) {
      const sc = state.shortcut[i];
      if (sc && !sc.faceUp) {
        options.push({
          id: `shortcut_${i}`,
          label: state.shortcut.length > 1 ? `Turn Dreadwood Slot ${i + 1} Face Up` : 'Turn Dreadwood Face Up',
          desc: `Placed by ${state.players[sc.placedBy]?.name || 'Path Deck'}.`,
        });
      }
    }
  }
  return options;
}

function openFortunetellerPrompt(state, playerIndex, card, remaining, sourceName = null, resumePrompt = undefined) {
  const label = sourceName || card?.name || 'Fortuneteller';
  const savedResume = resumePrompt !== undefined ? resumePrompt : state.pendingPrompt;
  const targets = getFortunetellerTargets(state);
  if (targets.length === 0 || remaining <= 0) {
    if (targets.length === 0) {
      addLog(state, 'event', `${label}: No face-down cards in Camp or on the Path to reveal.`);
    }
    if (savedResume) state.pendingPrompt = savedResume;
    return;
  }
  state.pendingPrompt = {
    type: 'maiden_instant_choice',
    eventId: 'fortuneteller_pick',
    card,
    playerIndex,
    extra: { remaining, sourceName: label, resumePrompt: savedResume || null },
    title: remaining > 1 ? `${label}: Peek a Card (${remaining} left)` : `${label}: Peek a Card`,
    subtitle: 'Choose a face-down card in Camp or on the Path to Peek (turn face up).',
    options: [
      ...targets,
      { id: 'done', label: 'Stop Peeking', desc: 'Keep remaining cards face down.' },
    ],
  };
}

export function playConsumableTreasure(state, playerIndex, treasureUid, targetArg = null) {
  const p = state.players[playerIndex];
  const idx = p.treasureHand.findIndex(t => t.uid === treasureUid && t.type === 'Consumable');
  if (idx < 0) return false;
  const item = p.treasureHand[idx];
  if (item.unplayable) return false;

  if (item.id === 'smoke_bomb') {
    if (state.phase !== 'battle' || !state.battle) return false;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    state.lastConsumableFx = { seq: nextRollId(state), id: item.id, playerIndex };
    const enemy = state.battle.enemy;
    state.battle = null;
    addLog(state, 'event', `${p.name} throws a Smoke Bomb! Encounter with ${enemy.name} ends.`);
    discardPathCard(state, enemy, 'Smoke Bomb');
    if (state.status !== 'playing') return true;
    const rewardType =
      targetArg ||
      (state.maidenDeck.length > 0 && state.players.some(pl => pl.maidenHand.length < 1) ? 'maiden' : 'treasure');
    const leaderIdx = state.leaderIndex;
    if (rewardType === 'maiden') {
      const m = drawFromMaidenDeck(state);
      if (m) {
        const eligible = getClockwiseIndices(state, leaderIdx)
          .map(i => state.players[i])
          .filter(pl => pl.maidenHand.length < 1)
          .sort((a, b) => a.maidenHand.length - b.maidenHand.length);
        if (eligible.length > 0) {
          const recipient = eligible[0];
          recipient.maidenHand.push(m);
          addLog(state, 'event', `Smoke Bomb Reward: ${recipient.name} receives 1 Maiden.`);
        } else {
          addMaidenToCamp(state, m, 'Smoke Bomb overflow (all Maiden hands full)');
        }
      } else {
        addLog(state, 'event', 'Smoke Bomb Reward: Maiden Deck is empty.');
      }
    } else {
      const t = drawFromTreasureDeck(state);
      if (t) {
        const eligible = getClockwiseIndices(state, leaderIdx)
          .map(i => state.players[i])
          .filter(pl => pl.treasureHand.length < 2)
          .sort((a, b) => a.treasureHand.length - b.treasureHand.length);
        if (eligible.length > 0) {
          const recipient = eligible[0];
          recipient.treasureHand.push(t);
          addLog(state, 'event', `Smoke Bomb Reward: ${recipient.name} receives 1 Treasure.`);
        } else {
          state.treasureDiscard.push(t);
          addLog(state, 'system', `Smoke Bomb overflow Treasure (${t.name}) discarded (all hands full).`);
        }
      }
    }
    if (state.status === 'playing') finishCurrentPathCard(state);
    return true;
  }

  if (item.id === 'potion') {
    const targetIdx = typeof targetArg === 'number' ? targetArg : playerIndex;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    state.lastConsumableFx = { seq: nextRollId(state), id: item.id, playerIndex };
    healPlayer(state, targetIdx, 4, `${poss(p.name)} Potion`);
    return true;
  }

  if (item.id === 'bottled_favor') {
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    state.lastConsumableFx = { seq: nextRollId(state), id: item.id, playerIndex };
    deltaAlignment(state, playerIndex, 2, 'Bottled Favor');
    return true;
  }

  if (item.id === 'rage_potion') {
    if (state.phase !== 'battle' || !state.battle) return false;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    state.lastConsumableFx = { seq: nextRollId(state), id: item.id, playerIndex };
    state.battle.rageStacks[playerIndex] = (state.battle.rageStacks[playerIndex] || 0) + 1;
    addLog(state, 'combat', `${p.name} drinks a Rage Potion! +1 Black die for the rest of this battle.`);
    return true;
  }

  if (item.id === 'trick_room') {
    if (state.phase !== 'battle' || !state.battle) return false;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    state.lastConsumableFx = { seq: nextRollId(state), id: item.id, playerIndex };
    const n = getPlayerCount(state);
    state.battle.pendingInjuries = Array(n).fill(0);
    state.battle.pendingDice = Array.from({ length: n }, () => []);
    if (state.battle.substep === 'post_roll' && state.battle.lastRoll) {
      state.battle.lastRoll.ignoredRedInjuries = getRawRollRedInjuries(state.battle, state.battle.lastRoll.playerIndex);
    }
    addLog(state, 'combat', `${p.name} triggers Trick Room! All Pending Injuries are removed!`);
    return true;
  }

  if (item.id === 'wedding_ring') {
    if (!p.companion) return false;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    p.companionLocked = true;
    state.lastConsumableFx = { seq: nextRollId(state), id: item.id, playerIndex };
    addLog(state, 'event', `${p.name} slips on the Wedding Ring! ${p.companion.name} can never be removed or replaced.`);
    return true;
  }

  if (item.id === 'seekers_lantern') {
    if (state.phase === 'battle') return false;
    const hiddenIndices = [];
    state.camp.forEach((c, ci) => {
      if (c && !c.faceUpInCamp) hiddenIndices.push(ci);
    });
    if (hiddenIndices.length === 0) return false;
    const chosenCampIdx =
      typeof targetArg === 'number' && hiddenIndices.includes(targetArg) ? targetArg : hiddenIndices[0];
    const targetCard = state.camp[chosenCampIdx];
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    targetCard.faceUpInCamp = true;
    state.lastConsumableFx = { seq: nextRollId(state), id: item.id, playerIndex };
    recordRevealedCard(state, "Seeker's Lantern", `Camp Slot #${chosenCampIdx + 1}`, targetCard, 'maiden', playerIndex);
    addLog(
      state,
      targetCard.isWitch ? 'warn' : 'event',
      `${p.name} shines Seeker's Lantern on Camp Slot #${chosenCampIdx + 1}! Revealed ${targetCard.name}${targetCard.isWitch ? ' [WITCH!]' : ''}.`
    );
    return true;
  }

  if (item.id === 'loaded_die') {
    if (state.phase !== 'battle' || !state.battle || !state.battle.lastRoll) return false;
    const { dieIndex, newFace } = targetArg || {};
    const die = state.battle.lastRoll.dice[dieIndex];
    const validFaces = die ? DICE_DEFS[die.color]?.faces || [] : [];
    if (!die || !newFace || !validFaces.includes(newFace)) return false;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    const oldFace = die.face;
    die.face = newFace;
    die.modified = true;
    die.modSeq = nextRollId(state);
    addLog(state, 'combat', `${p.name} uses Loaded Die: ${die.color} die changed from ${oldFace} → ${newFace}!`);
    return true;
  }

  return false;
}

export function useBackgroundAbility(state, playerIndex, targetArg = null) {
  const p = state.players[playerIndex];
  if (p.background.used) return false;
  const id = p.background.id;

  if (id === 'heroic') {
    if (p.alignment >= 3) return false;
    p.background.used = true;
    deltaAlignment(state, playerIndex, 2, 'Heroic Background');
    return true;
  }
  if (id === 'wizard') {
    const targetIdx = typeof targetArg === 'number' ? targetArg : playerIndex;
    p.background.used = true;
    healPlayer(state, targetIdx, 4, `${poss(p.name)} Wizard Background`);
    return true;
  }
  if (id === 'antihero') {
    if (state.phase !== 'battle') return false;
    p.background.used = true;
    p.nextAttackBonusDice.purple = (p.nextAttackBonusDice.purple || 0) + 3;
    addLog(state, 'combat', `${p.name} activates Antihero Background! +3 Purple dice on this attack!`);
    return true;
  }
  if (id === 'firebrand') {
    if (state.phase !== 'battle') return false;
    p.background.used = true;
    p.nextAttackBonusDice.amber = (p.nextAttackBonusDice.amber || 0) + 3;
    addLog(state, 'combat', `${p.name} activates Firebrand Background! +3 Amber dice on this attack!`);
    return true;
  }
  if (id === 'evasive') {
    p.background.used = true;
    let cleared = 0;
    if (state.phase === 'battle' && state.battle) {
      const enemyInj = state.battle.pendingInjuries[playerIndex] || 0;
      const rollRedInj = getActiveRollRedInjuries(state.battle, playerIndex);
      cleared = enemyInj + rollRedInj;
      if (enemyInj > 0) {
        state.battle.pendingInjuries[playerIndex] = 0;
        if (state.battle.pendingDice) state.battle.pendingDice[playerIndex] = [];
      }
      if (rollRedInj > 0 && state.battle.lastRoll) {
        state.battle.lastRoll.ignoredRedInjuries = getRawRollRedInjuries(state.battle, playerIndex);
      }
    }
    let discardedNames = [];
    if (targetArg === 'all') {
      while (p.pathHand.length > 0) {
        const c = p.pathHand.pop();
        discardedNames.push(c.name);
        discardPathCard(state, c, 'Evasive Background');
      }
      while (p.maidenHand.length > 0) {
        const m = p.maidenHand.pop();
        discardedNames.push(m.name);
        discardMaidenCard(state, playerIndex, m, false);
      }
      while (p.treasureHand.length > 0) {
        const t = p.treasureHand.pop();
        discardedNames.push(t.name);
        discardTreasureCard(state, t);
      }
    } else if (Array.isArray(targetArg?.discardList)) {
      for (const item of targetArg.discardList) {
        if (item.handType === 'maiden') {
          const idx = p.maidenHand.findIndex(c => c.uid === item.uid);
          if (idx >= 0) {
            const [m] = p.maidenHand.splice(idx, 1);
            discardedNames.push(m.name);
            discardMaidenCard(state, playerIndex, m, false);
          }
        } else if (item.handType === 'treasure') {
          const idx = p.treasureHand.findIndex(c => c.uid === item.uid);
          if (idx >= 0) {
            const [t] = p.treasureHand.splice(idx, 1);
            discardedNames.push(t.name);
            discardTreasureCard(state, t);
          }
        } else if (item.handType === 'path') {
          const idx = p.pathHand.findIndex(c => c.uid === item.uid);
          if (idx >= 0) {
            const [c] = p.pathHand.splice(idx, 1);
            discardedNames.push(c.name);
            discardPathCard(state, c, 'Evasive Background');
          }
        }
      }
    }
    const parts = [];
    if (cleared > 0) parts.push(`ignores ${cleared} Pending Injur${cleared === 1 ? 'y' : 'ies'}`);
    if (discardedNames.length > 0) parts.push(`discards ${discardedNames.join(', ')}`);
    addLog(
      state,
      cleared > 0 ? 'combat' : 'event',
      `${p.name} activates Evasive Background${parts.length ? `: ${parts.join(' and ')}` : ''}!`
    );
    return true;
  }
  if (id === 'astrologist') {
    const { handType, uid } = targetArg || {};
    let discardedLabel = null;
    if (handType === 'maiden') {
      const idx = p.maidenHand.findIndex(c => c.uid === uid);
      if (idx < 0) return false;
      const [m] = p.maidenHand.splice(idx, 1);
      discardMaidenCard(state, playerIndex, m, true); // Ignoring penalties!
      discardedLabel = `${m.name} (no penalty)`;
    } else if (handType === 'treasure') {
      const idx = p.treasureHand.findIndex(c => c.uid === uid);
      if (idx < 0) return false;
      const [t] = p.treasureHand.splice(idx, 1);
      discardTreasureCard(state, t);
      discardedLabel = t.name;
    } else if (handType === 'path') {
      const idx = p.pathHand.findIndex(c => c.uid === uid);
      if (idx < 0) return false;
      const [c] = p.pathHand.splice(idx, 1);
      if (c.isBoss) {
        // Ignoring penalties: put back into pathDiscard without escaping? Or safely ignore boss escape penalty!
        state.pathDiscard.push(c);
        discardedLabel = `${c.name} (penalty ignored)`;
      } else {
        discardPathCard(state, c, 'Astrologist');
        discardedLabel = c.name;
      }
    } else if (handType !== 'none') {
      return false;
    }
    p.background.used = true;
    addLog(
      state,
      'event',
      `${p.name} activates Astrologist Background${discardedLabel ? `, discarding ${discardedLabel}` : ''}!`
    );
    openFortunetellerPrompt(state, playerIndex, { ...p.background, cardType: 'background' }, 1, 'Astrologist');
    return true;
  }
  return false;
}

// Active Class & Equipment activated abilities (Lighteater, Mahagin's Staff, Rogue, Invisibility Cloak, Graceweaver, Dark Acolyte)
export function useLighteater(state, playerIndex) {
  const p = state.players[playerIndex];
  if (state.phase !== 'battle' || !p.equipment || p.equipment.id !== 'lighteater') return false;
  if (p.alignment <= 1 || p.nextAttackBonusDice.lighteaterUsed) return false;
  deltaAlignment(state, playerIndex, -1, 'Lighteater');
  p.nextAttackBonusDice.purple = (p.nextAttackBonusDice.purple || 0) + 3;
  p.nextAttackBonusDice.lighteaterUsed = true;
  addLog(state, 'combat', `${p.name} feeds Lighteater (1 Grace) → +3 Purple dice!`);
  return true;
}

export function useMahaginsStaff(state, playerIndex) {
  const p = state.players[playerIndex];
  if (state.phase !== 'battle' || !state.battle || !p.equipment || p.equipment.id !== 'mahagins_staff') return false;
  if (p.alignment <= 1 || p.nextAttackBonusDice.mahaginsStaffUsed) return false;
  deltaAlignment(state, playerIndex, -1, "Mahagin's Staff");
  p.nextAttackBonusDice.blue = (p.nextAttackBonusDice.blue || 0) + 2;
  p.nextAttackBonusDice.mahaginsStaffUsed = true;
  addLog(state, 'combat', `${p.name} overcharges Mahagin's Staff (1 Grace) → +2 Blue dice!`);
  return true;
}

function getRawRollRedInjuries(battle, playerIndex) {
  if (!battle || battle.substep !== 'post_roll' || !battle.lastRoll || battle.lastRoll.playerIndex !== playerIndex) {
    return 0;
  }
  let total = 0;
  for (const d of battle.lastRoll.dice || []) {
    if (d.color === 'red' && (d.face === 'injury' || d.face === 'injury2')) {
      total += d.face === 'injury2' ? 2 : 1;
    }
  }
  return total;
}

function getActiveRollRedInjuries(battle, playerIndex) {
  const raw = getRawRollRedInjuries(battle, playerIndex);
  if (raw <= 0) return 0;
  const ignored = Math.min(raw, battle.lastRoll.ignoredRedInjuries || 0);
  return Math.max(0, raw - ignored);
}

export function getPlayerPendingInjuries(state, playerIndex) {
  if (state?.phase !== 'battle' || !state.battle) return 0;
  const b = state.battle;
  return (b.pendingInjuries[playerIndex] || 0) + getActiveRollRedInjuries(b, playerIndex);
}

export function useIgnoreInjuryAbility(state, playerIndex) {
  const p = state.players[playerIndex];
  if (state.phase !== 'battle' || !state.battle) return false;
  const b = state.battle;
  const isRogue = p.classId === 'rogue';
  const hasCloak = Boolean(p.equipment && p.equipment.id === 'invisibility_cloak');
  const enemyPending = b.pendingInjuries[playerIndex] || 0;
  const rollRedPending = getActiveRollRedInjuries(b, playerIndex);
  const totalPending = enemyPending + rollRedPending;
  if ((!isRogue && !hasCloak) || p.alignment <= 1 || totalPending <= 0) return false;

  let removed = 0;
  let src = '';
  if (isRogue) {
    removed = totalPending;
    b.pendingInjuries[playerIndex] = 0;
    if (b.pendingDice) b.pendingDice[playerIndex] = [];
    if (rollRedPending > 0 && b.lastRoll) {
      b.lastRoll.ignoredRedInjuries = getRawRollRedInjuries(b, playerIndex);
    }
    src = 'Rogue';
  } else {
    let budget = Math.min(2, totalPending);
    removed = budget;
    const dropEnemy = Math.min(enemyPending, budget);
    if (dropEnemy > 0) {
      b.pendingInjuries[playerIndex] = Math.max(0, enemyPending - dropEnemy);
      if (b.pendingDice?.[playerIndex]?.length) {
        let toDrop = dropEnemy;
        const list = b.pendingDice[playerIndex];
        list.sort((a, c) => c - a);
        while (toDrop > 0 && list.length > 0) {
          if (list[0] <= toDrop) {
            toDrop -= list.shift();
          } else {
            list[0] -= toDrop;
            toDrop = 0;
          }
        }
      }
      budget -= dropEnemy;
    }
    if (budget > 0 && rollRedPending > 0 && b.lastRoll) {
      const dropRed = Math.min(rollRedPending, budget);
      b.lastRoll.ignoredRedInjuries = (b.lastRoll.ignoredRedInjuries || 0) + dropRed;
    }
    src = 'Invisibility Cloak';
  }
  addLog(state, 'combat', `${p.name} uses ${src} (1 Grace) to ignore ${removed} Pending Injur${removed === 1 ? 'y' : 'ies'}!`);
  deltaAlignment(state, playerIndex, -1, src);
  return true;
}

export function useRedMageHeal(state, playerIndex, targetIdx) {
  const p = state.players[playerIndex];
  if (p.classId !== 'red_mage' || p.alignment <= 1) return false;
  const target = state.players[targetIdx];
  if (!target || target.hp >= target.maxHp) return false;
  deltaAlignment(state, playerIndex, -1, 'Graceweaver Heal');
  healPlayer(state, targetIdx, 2, `${poss(p.name)} Graceweaver`);
  return true;
}

export function useDarkAcolyteAscend(state, playerIndex, maidenUid) {
  const p = state.players[playerIndex];
  if (p.classId !== 'dark_acolyte') return false;
  const idx = p.maidenHand.findIndex(m => m.uid === maidenUid);
  if (idx < 0) return false;
  const [m] = p.maidenHand.splice(idx, 1);
  addLog(state, 'event', `${p.name} sacrifices ${m.name} as Dark Acolyte!`);
  discardMaidenCard(state, playerIndex, m, false);
  deltaAlignment(state, playerIndex, -2, 'Dark Acolyte sacrifice');
  flipPlayerClass(state, playerIndex, 'Dark Acolyte sacrificed a Maiden');
  return true;
}

// ---------- REVEAL PATH CARD & EVENT RESOLUTION ----------

function captureEventSnapshot(state) {
  return {
    players: state.players.map(p => ({
      index: p.index,
      name: p.name,
      hp: p.hp,
      alignment: p.alignment,
      classId: p.classId,
      eqId: p.equipment?.uid || p.equipment?.id || null,
      compId: p.companion?.uid || p.companion?.id || null,
      compName: p.companion?.name || null,
      trCount: p.treasureHand.length,
      mCount: p.maidenHand.length,
      pCount: p.pathHand.length,
    })),
    campCount: state.camp.length,
    bossCount: state.escapedBosses.length,
  };
}

function computeEventDeltas(state, snap) {
  if (!snap) return { deltas: [], campDelta: 0, bossDelta: 0 };
  const deltas = [];
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    const prev = snap.players[i];
    if (!p || !prev) continue;
    const hpDelta = p.hp - prev.hp;
    const favorDelta = p.alignment - prev.alignment;
    const newClassName = p.classId && p.classId !== prev.classId ? CLASS_BY_ID[p.classId]?.name || p.classId : null;
    const curEqId = p.equipment?.uid || p.equipment?.id || null;
    const newEqName = curEqId && curEqId !== prev.eqId ? p.equipment?.name || null : null;
    const curCompId = p.companion?.uid || p.companion?.id || null;
    const newCompName = curCompId && curCompId !== prev.compId ? p.companion?.name || null : null;
    const lostCompName = !curCompId && prev.compId ? prev.compName || 'Companion' : null;
    const trDelta = p.treasureHand.length - prev.trCount;
    const mDelta = p.maidenHand.length - prev.mCount;
    const pDelta = p.pathHand.length - prev.pCount;

    if (
      hpDelta ||
      favorDelta ||
      newClassName ||
      newEqName ||
      newCompName ||
      lostCompName ||
      trDelta ||
      mDelta ||
      pDelta
    ) {
      deltas.push({
        playerIndex: p.index,
        playerName: p.name,
        hpDelta,
        favorDelta,
        newClassName,
        newEqName,
        newCompName,
        lostCompName,
        trDelta,
        mDelta,
        pDelta,
      });
    }
  }
  return {
    deltas,
    campDelta: state.camp.length - snap.campCount,
    bossDelta: state.escapedBosses.length - snap.bossCount,
  };
}

function getLogsSince(state, anchorId) {
  const logs = state.log || [];
  if (!anchorId) return [...logs].reverse();
  const idx = logs.findIndex(e => e && e.id === anchorId);
  const fresh = idx === -1 ? logs.slice(0, 8) : logs.slice(0, idx);
  return [...fresh].reverse();
}

function pushEventFx(state, payload) {
  if (!Array.isArray(state.eventFxQueue)) state.eventFxQueue = [];
  state.eventFxSeq = (state.eventFxSeq || 0) + 1;
  state.eventFxQueue.push({ seq: state.eventFxSeq, ...payload });
  if (state.eventFxQueue.length > 10) {
    state.eventFxQueue.splice(0, state.eventFxQueue.length - 10);
  }
}

export function revealNextPathCard(state) {
  if (state.status !== 'playing' || state.phase !== 'pathing' || state.pathSubstep !== 'prep') return false;
  const slot = state.activePath[state.pathProgress];
  if (!slot) return false;

  slot.faceUp = true;
  state.pathSubstep = 'resolving';
  const card = slot.card;
  const revealer = state.players[state.activePlayerIndex];

  const slotLbl = getActivePathSlotLabel(state, state.pathProgress);
  addLog(
    state,
    'phase',
    `${revealer.name} reveals ${slotLbl}: ${card.name} (${card.cardType.toUpperCase()})!`
  );

  const hasAlignmentBranch = Boolean(card.lightEffect || card.darkEffect);
  if (card.cardType === 'event') {
    state.activeEventTracker = {
      card: { ...card },
      actorIndex: revealer.index,
      actorName: revealer.name,
      actorIsBot: Boolean(revealer.isBot),
      slotLabel: slotLbl,
      slotIndex: state.pathProgress,
      mode: null,
      hasAlignmentBranch,
      logAnchorId: state.log[0]?.id || null,
      snapshot: captureEventSnapshot(state),
    };
  } else {
    state.activeEventTracker = null;
  }

  const roadMode = getActiveRoadMode(state);
  resolveRevealedCardWithAlignment(state, card, roadMode);
  return true;
}

export function getActiveRoadMode(state) {
  return state?.chosenPath === 'shortcut' ? 'dark' : 'light';
}

export function resolveRevealedCardWithAlignment(state, card, alignmentMode) {
  state.pendingPrompt = null;
  if (card.cardType === 'enemy') {
    state.activeEventTracker = null;
    startEnemyEncounter(state, card, alignmentMode);
  } else {
    if (state.activeEventTracker && state.activeEventTracker.card.id === card.id) {
      state.activeEventTracker.mode = state.activeEventTracker.hasAlignmentBranch ? alignmentMode : null;
    }
    resolveEventCard(state, card, alignmentMode);
  }
}

export function finishCurrentPathCard(state) {
  if (state.status !== 'playing') return;

  // Emit Event Spotlight & delta telemetry before advancing or resetting the board
  if (state.activeEventTracker) {
    const tr = state.activeEventTracker;
    state.activeEventTracker = null;
    const { deltas, campDelta, bossDelta } = computeEventDeltas(state, tr.snapshot);
    const rawLogs = getLogsSince(state, tr.logAnchorId)
      .filter(e => e && (e.kind === 'event' || e.kind === 'combat' || e.kind === 'warn'))
      .map(e => String(e.text || '').trim())
      .filter(Boolean);
    const humanNames = state.players.filter(pl => !pl.isBot).map(pl => pl.name);
    const summaryLines = rawLogs.slice(-4);
    const humanSkipLine = rawLogs.find(line =>
      humanNames.some(hn => line.includes(`${hn} cannot `) || line.includes(`${hn} need`) || line.includes(`${hn} are already`) || line.includes(`${hn} have no`))
    );
    if (humanSkipLine && !summaryLines.includes(humanSkipLine)) {
      summaryLines.unshift(humanSkipLine);
      if (summaryLines.length > 4) summaryLines.pop();
    }
    if (summaryLines.length === 0) {
      summaryLines.push(
        tr.mode === 'light' && tr.card.lightEffect
          ? tr.card.lightEffect
          : tr.mode === 'dark' && tr.card.darkEffect
          ? tr.card.darkEffect
          : tr.card.effect || `${tr.card.name} resolved.`
      );
    }
    let tone = 'neutral';
    if (bossDelta > 0 || deltas.some(d => d.hpDelta < 0 || d.lostCompName)) tone = 'danger';
    else if (tr.mode === 'dark') tone = 'dark';
    else if (tr.mode === 'light') tone = 'light';
    else if (deltas.some(d => d.hpDelta > 0 || d.favorDelta > 0 || d.trDelta > 0 || d.mDelta > 0 || d.newClassName || d.newCompName)) {
      tone = 'reward';
    }
    pushEventFx(state, {
      kind: 'event_resolved',
      card: tr.card,
      actorIndex: tr.actorIndex,
      actorName: tr.actorName,
      actorIsBot: tr.actorIsBot,
      slotLabel: tr.slotLabel,
      slotIndex: tr.slotIndex,
      mode: tr.mode,
      summaryLines,
      deltas,
      campDelta,
      bossDelta,
      tone,
    });
  }

  // Rulebook: Out of battle, any character at 0 HP recovers to 2
  for (const p of state.players) {
    if (p.hp <= 0 || p.knockedOut) {
      p.hp = Math.min(2, p.maxHp);
      p.knockedOut = false;
    }
  }

  const slot = state.activePath[state.pathProgress];
  if (slot) slot.resolved = true;
  state.pathProgress++;
  state.pendingPrompt = null;
  state.battle = null;

  if (state.pathProgress >= state.activePath.length) {
    if (state.chosenPath === 'gate') {
      (state.gateRoad || []).forEach(gSl => {
        if (gSl) {
          gSl.faceUp = true;
          gSl.resolved = true;
        }
      });
      state.activePath = [];
      state.chosenPath = null;
      state.pathProgress = 0;
      state.pathSubstep = 'prep';
      state.maidenPlayedThisTurn = false;
      enterForkVotingPhase(state, state.leaderIndex, true);
      return;
    }

    // Rulebook: When the Destination has been resolved, pass leadership clockwise and begin Mapping again!
    const n = getPlayerCount(state);
    state.leaderIndex = (state.leaderIndex + 1) % n;
    state.activePlayerIndex = state.leaderIndex;
    const nextMat = pickNextRoundPlaymat(state);
    state.destination = null;
    state.leaderPlacedMain1 = false;
    state.leaderPlacedDest = false;
    state.placedCountThisRound = Array(n).fill(0);
    state.placedThisRound = Array(n).fill(false);
    state.activePath = [];
    state.chosenPath = null;
    state.votes = Array(n).fill(null);
    state.maidenPlayedThisTurn = false;
    state.turnNumber++;
    for (const p of state.players) p.knownPathCards = {};
    state.phase = 'placement';
    addLog(
      state,
      'phase',
      `Round complete! The Torch passes clockwise to ${state.players[state.leaderIndex].name} for Round ${state.turnNumber} on ${nextMat.name} (${nextMat.subtitle}).`
    );
    revealRoundDestination(state);
    startRoundMappingTurn(state);
  } else {
    state.activePlayerIndex = state.leaderIndex;
    state.phase = 'pathing';
    state.pathSubstep = 'prep';
    state.maidenPlayedThisTurn = false;
    const nextLbl = getActivePathSlotLabel(state, state.pathProgress);
    addLog(
      state,
      'phase',
      `Torchbearer ${state.players[state.leaderIndex].name} prepares to reveal ${nextLbl}.`
    );
  }
}

// ---------- EVENT EXECUTION ----------

function resolveEventCard(state, card, mode) {
  const leader = state.players[state.activePlayerIndex];
  const id = card.id;

  const done = () => {
    state.pathDiscard.push(card);
    if (state.status === 'playing') finishCurrentPathCard(state);
  };

  if (id === 'romantic_vista') {
    const maiden = drawFromMaidenDeck(state);
    if (maiden) {
      let given = false;
      for (const idx of getClockwiseIndices(state, leader.index)) {
        const pl = state.players[idx];
        if (pl.maidenHand.length < 1) {
          pl.maidenHand.push(maiden);
          addLog(state, 'event', `Romantic Vista: ${pl.name} receives 1 Maiden card!`);
          given = true;
          break;
        }
      }
      if (!given) {
        addMaidenToCamp(state, maiden, 'Overflow from Romantic Vista (all hands full)');
      }
    } else {
      addLog(state, 'event', 'Romantic Vista: Maiden Deck is empty.');
    }
    return done();
  }

  if (id === 'brief_respite') {
    for (let i = 0; i < getPlayerCount(state); i++) healPlayer(state, i, 1, 'Brief Respite');
    addLog(state, 'event', 'Brief Respite: Each player restores 1 hit point.');
    return done();
  }

  if (id === 'sirens_song') {
    const wasCursed = leader.alignment === 1;
    deltaAlignment(state, leader.index, -1, "Siren's Song");
    if (wasCursed) {
      addLog(state, 'warn', `Siren's Song: ${leader.name} is already at 0 Grace.`);
    }
    return done();
  }

  if (id === 'premonition') {
    const hiddenCamp = state.camp
      .map((m, idx) => ({ m, idx }))
      .filter(({ m }) => !m.faceUpInCamp);
    if (hiddenCamp.length === 0) {
      addLog(state, 'event', 'Premonition: No face-down cards in Camp to Peek.');
      return done();
    }
    state.pendingPrompt = {
      type: 'event_choice',
      eventId: 'premonition_dark',
      card,
      playerIndex: leader.index,
      title: 'Premonition: Peek a Camp Card',
      subtitle: 'Choose a face-down Maiden in Camp to Peek (turn face up).',
      options: hiddenCamp.map(({ idx }) => ({
        id: `camp_${idx}`,
        label: `Peek Camp Slot ${idx + 1}`,
        desc: 'Reveal whether this Camp card is a safe Maiden or a Witch.',
      })),
    };
    return;
  }

  if (id === 'quiet_graveyard') {
    if (mode === 'light') {
      state.pendingPrompt = {
        type: 'event_choice',
        eventId: 'quiet_graveyard_light',
        card,
        playerIndex: leader.index,
        title: "Quiet Graveyard (King's Road): Choose a Player",
        subtitle: 'One player restores 1 hit point and gains 1 Grace.',
        options: state.players.map(pl => ({
          id: `pick_${pl.index}`,
          label: `${pl.name} (${pl.hp}/${pl.maxHp} HP · ${statusLabel(pl.alignment)})`,
          desc: `Restore to ${Math.min(pl.maxHp, pl.hp + 1)}/${pl.maxHp} HP and gain 1 Grace (${statusLabel(pl.alignment)} → ${statusLabel(Math.min(3, pl.alignment + 1))}).`,
        })),
      };
      return;
    }
    if (state.treasureDiscard.length === 0) {
      addLog(state, 'event', 'Quiet Graveyard (Dreadwood): Treasure Discard pile is empty.');
      return done();
    }
    const topCard = state.treasureDiscard[state.treasureDiscard.length - 1];
    const eligible = state.players.filter(pl => pl.treasureHand.length < 2);
    if (eligible.length === 0) {
      addLog(state, 'event', `Quiet Graveyard (Dreadwood): All players are already at their 2-Treasure hand limit to claim ${topCard.name}.`);
      return done();
    }
    state.pendingPrompt = {
      type: 'event_choice',
      eventId: 'quiet_graveyard_dark',
      card,
      playerIndex: leader.index,
      title: `Quiet Graveyard (Dreadwood): Claim ${topCard.name}?`,
      subtitle: `One player may lose 1 Grace to take ${topCard.name} (${topCard.effect}) from the top of the Treasure Discard pile.`,
      options: [
        ...eligible.map(pl => ({
          id: `pick_${pl.index}`,
          label: fixYouGrammar(`${pl.name} Loses 1 Grace → Take ${topCard.name}`),
          desc: `${pl.name} (${pl.alignment > 1 ? `${statusLabel(pl.alignment)} → ${statusLabel(pl.alignment - 1)}` : 'already 0 Grace'}, ${pl.treasureHand.length}/2 Treasures).`,
        })),
        { id: 'skip', label: 'Skip', desc: `Leave ${topCard.name} in the Treasure Discard pile.` },
      ],
    };
    return;
  }

  if (id === 'conscription') {
    if (mode === 'light') {
      state.pendingPrompt = {
        type: 'event_choice',
        eventId: 'conscription_light',
        card,
        playerIndex: leader.index,
        title: "Conscription (King's Road): Choose a Player",
        subtitle: 'One player becomes a Soldier (+1 Amber die, Tanks 1 Double Claw die; flips to Veteran after Danger 4+).',
        options: state.players.map(pl => ({
          id: `pick_${pl.index}`,
          label: `${pl.name} (${pl.classId ? CLASS_BY_ID[pl.classId]?.name : 'No Class'}${pl.classId === 'soldier' ? ' · Current Class' : ''})`,
          desc:
            pl.classId === 'soldier'
              ? 'Already equipped as Soldier (no change).'
              : pl.classId
                ? `Replaces ${CLASS_BY_ID[pl.classId]?.name} with Soldier.`
                : 'Equips Soldier class!',
        })),
      };
      return;
    }
    deltaAlignment(state, leader.index, -1, 'Conscription (Dreadwood)');
    return done();
  }

  if (id === 'separation') {
    if (leader.companion && !leader.companion.permanentCompanion && !leader.companionLocked) {
      const comp = leader.companion;
      leader.companion = null;
      discardCompanionCard(state, leader.index, comp, false);
      enqueueStoryEvent(state, 'companion_divorce', comp.id);
      addLog(state, 'warn', `Separation: ${leader.name} discards Companion ${comp.name}.`);
    } else if (leader.companion) {
      addLog(state, 'event', `Separation: ${leader.companion.name} cannot be removed!`);
    } else {
      addLog(state, 'event', `Separation: ${leader.name} has no Companion.`);
    }
    return done();
  }

  if (id === 'betrothal') {
    if (state.maidenDeck.length === 0) {
      addLog(state, 'event', 'Betrothal: Maiden Deck is empty — no change.');
      return done();
    }
    const eligible = state.players.filter(
      pl => !pl.companion || (!pl.companion.permanentCompanion && !pl.companionLocked)
    );
    if (eligible.length === 0) {
      addLog(state, 'event', 'Betrothal: Every player has a permanent/locked Companion — no change.');
      return done();
    }
    state.pendingPrompt = {
      type: 'event_choice',
      eventId: 'betrothal_pick',
      card,
      playerIndex: leader.index,
      title: 'Betrothal: Choose a Player',
      subtitle: 'One player discards their Companion and draws a new blind Maiden as their Companion.',
      options: eligible.map(pl => ({
        id: `pick_${pl.index}`,
        label: `${pl.name} (${pl.companion ? `Replace ${pl.companion.name}` : 'No Companion'})`,
        desc: pl.companion ? `Discards ${pl.companion.name} and binds a blind Maiden.` : 'Draws and binds a blind Maiden as Companion.',
      })),
    };
    return;
  }

  if (id === 'dark_forest') {
    const m = drawFromMaidenDeck(state);
    if (m) {
      addMaidenToCamp(state, m, 'Dark Forest');
    } else {
      addLog(state, 'event', 'Dark Forest: Maiden Deck is empty.');
    }
    if (state.status === 'playing' && mode === 'dark' && state.camp.length > 0) {
      let flippedCount = 0;
      for (const cm of state.camp) {
        if (cm.faceUpInCamp) flippedCount++;
        cm.faceUpInCamp = false;
      }
      state.camp = shuffle(state.camp);
      addLog(
        state,
        'warn',
        `Dark Forest (Dreadwood): ${
          flippedCount > 0
            ? `Flipped ${flippedCount} revealed Camp card${flippedCount > 1 ? 's' : ''} face down and shuffled`
            : 'Shuffled'
        } all ${state.camp.length} Camp card${state.camp.length > 1 ? 's' : ''} in the dark!`
      );
    }
    return done();
  }

  if (id === 'abandoned_cart') {
    if (mode === 'light') {
      const t = drawFromTreasureDeck(state);
      if (t) {
        // Standard Reward rule: fewest Treasures in hand, ties clockwise from Leader, skipping 2/2
        const order = getClockwiseIndices(state, leader.index).map(i => state.players[i]);
        const eligible = order.filter(pl => pl.treasureHand.length < 2);
        if (eligible.length > 0) {
          eligible.sort((a, b) => a.treasureHand.length - b.treasureHand.length);
          const recipient = eligible[0];
          recipient.treasureHand.push(t);
          addLog(state, 'event', `Abandoned Cart (King's Road): Rewarded ${t.name} to ${recipient.name}!`);
        } else {
          state.treasureDiscard.push(t);
          addLog(state, 'event', `Abandoned Cart (King's Road): All players at 2/2 Treasures — ${t.name} discarded.`);
        }
      } else {
        addLog(state, 'event', "Abandoned Cart (King's Road): Treasure Deck is empty.");
      }
    } else {
      damagePlayer(state, leader.index, 1, 'Abandoned Cart (Dreadwood)');
    }
    return done();
  }

  if (id === 'trailblaze') {
    const destIdx = state.activePath.findIndex(sl => sl && sl.isDestination);
    const isAtDest = destIdx >= 0 && destIdx === state.pathProgress;
    const activeDestSlot = destIdx > state.pathProgress ? state.activePath[destIdx] : null;
    // On Gatehouse Approach, Gatehouse resolves before Fork Voting so state.activePath only
    // contains the Gatehouse slot while the map's Destination lives in state.destination.
    const destSlot = isAtDest
      ? state.activePath[destIdx]
      : activeDestSlot && activeDestSlot.card
        ? activeDestSlot
        : state.destination && state.destination.card
          ? state.destination
          : null;

    if (!destSlot || !destSlot.card) {
      addLog(state, 'event', 'Trailblaze: No Destination on the map (Path Deck is empty).');
      return done();
    }

    if (isAtDest) {
      state.pathDiscard.push(card);
      const newDest = drawFromPathDeck(state);
      if (!newDest || newDest.id === 'trailblaze') {
        addLog(state, 'event', 'Trailblaze at Destination: No replacement Path card available.');
        if (state.status === 'playing') finishCurrentPathCard(state);
        return;
      }
      destSlot.card = newDest;
      destSlot.faceUp = true;
      destSlot.resolved = false;
      if (state.destination) {
        state.destination.card = newDest;
        state.destination.faceUp = true;
      }
      for (const pl of state.players) {
        pl.knownPathCards['dest:0'] = newDest;
      }
      recordRevealedCard(state, 'Trailblaze', 'New Destination', newDest, newDest.cardType, leader.index);
      addLog(
        state,
        'event',
        `Trailblaze at Destination! Revealing ${newDest.name} (${newDest.cardType.toUpperCase()}) in its place!`
      );
      if (newDest.cardType === 'event') {
        state.activeEventTracker = {
          card: { ...newDest },
          actorIndex: leader.index,
          actorName: leader.name,
          actorIsBot: Boolean(leader.isBot),
          slotLabel: 'Destination',
          slotIndex: destIdx,
          mode: null,
          hasAlignmentBranch: Boolean(newDest.lightEffect || newDest.darkEffect),
          logAnchorId: state.log[0]?.id || null,
          snapshot: captureEventSnapshot(state),
        };
      } else {
        state.activeEventTracker = null;
      }
      resolveRevealedCardWithAlignment(state, newDest, mode);
      return;
    }

    const oldDest = destSlot.card;
    // Preserve the setup rule that Bosses remain in the second half of the Path Deck until reached:
    // drawFromPathDeck() pops from the end of pathDeck, so indices > highestBossIdx are the remaining top half.
    let highestBossIdx = -1;
    for (let i = state.pathDeck.length - 1; i >= 0; i--) {
      if (state.pathDeck[i]?.isBoss) {
        highestBossIdx = i;
        break;
      }
    }
    if (!oldDest.isBoss && highestBossIdx >= 0 && highestBossIdx < state.pathDeck.length - 1) {
      const protectedBottom = state.pathDeck.slice(0, highestBossIdx + 1);
      const topNonBosses = shuffle([...state.pathDeck.slice(highestBossIdx + 1), oldDest]);
      state.pathDeck = [...protectedBottom, ...topNonBosses];
    } else {
      state.pathDeck.push(oldDest);
      state.pathDeck = shuffle(state.pathDeck);
    }
    const newDest = drawFromPathDeck(state);
    if (newDest) {
      destSlot.card = newDest;
      destSlot.faceUp = true;
      if (activeDestSlot && activeDestSlot !== destSlot) {
        activeDestSlot.card = newDest;
        activeDestSlot.faceUp = true;
      }
      if (state.destination && state.destination !== destSlot) {
        state.destination.card = newDest;
        state.destination.faceUp = true;
      }
      for (const pl of state.players) {
        pl.knownPathCards['dest:0'] = newDest;
      }
      recordRevealedCard(state, 'Trailblaze', 'New Destination', newDest, newDest.cardType, leader.index);
      addLog(
        state,
        'event',
        `Trailblaze: Shuffled ${oldDest.name} back into the Path Deck and revealed ${newDest.name} as the new Destination!`
      );
    } else {
      addLog(state, 'event', 'Trailblaze: Path Deck is empty.');
    }
    return done();
  }

  if (id === 'inquisition') {
    if (state.camp.length === 0) {
      addLog(state, 'event', 'Inquisition: Camp is empty.');
      return done();
    }
    state.pendingPrompt = {
      type: 'event_choice',
      eventId: 'inquisition_purge',
      card,
      playerIndex: leader.index,
      title: 'Inquisition: Purge 1 Maiden from Camp',
      subtitle: "Choose a Camp card to purge. If it's a Witch, Torchbearer gains 1 Grace. Otherwise, Torchbearer loses 1 Grace.",
      options: state.camp.map((m, idx) => {
        const isUp = Boolean(m.faceUpInCamp);
        const labelName = isUp ? `${m.name}${m.isWitch ? ' [WITCH!]' : ''}` : 'Face-Down';
        return {
          id: `camp_${idx}`,
          label: `Purge Camp Slot ${idx + 1} (${labelName})`,
          desc: isUp
            ? m.isWitch
              ? 'Known Witch — purging grants Torchbearer +1 Grace!'
              : 'Known innocent Maiden — purging costs Torchbearer -1 Grace.'
            : 'Face-down Camp card — purge & reveal (Witch: +1 Grace, Innocent: -1 Grace).',
        };
      }),
    };
    return;
  }

  if (id === 'wingman') {
    if (state.maidenDeck.length === 0) {
      addLog(state, 'event', 'Wingman: Maiden Deck is empty.');
      return done();
    }
    const eligible = state.players.filter(pl => pl.index !== leader.index && pl.maidenHand.length < 1);
    if (eligible.length === 0) {
      addLog(state, 'event', 'Wingman: All other players already hold a Maiden (hand limit 1).');
      return done();
    }
    state.pendingPrompt = {
      type: 'event_choice',
      eventId: id,
      card,
      playerIndex: leader.index,
      title: 'Wingman: Deal a New Maiden',
      subtitle: "Draw 1 Maiden from the deck and place it directly into another player's hand without looking.",
      options: eligible.map(o => ({
        id: `give_${o.index}`,
        label: `Deal 1 Maiden to ${o.name}`,
        desc: `${o.name} currently holds ${o.maidenHand.length}/1 Maiden${o.companion ? ` · Companion: ${o.companion.name}` : ' · No Companion'}.`,
      })),
    };
    return;
  }

  if (id === 'gift') {
    if (mode === 'dark') {
      const eligible = state.players.filter(pl => pl.treasureHand.length < 2);
      if (eligible.length === 0) {
        addLog(state, 'event', 'Gift (Dreadwood): All players are already at their 2-Treasure hand limit.');
        return done();
      }
      state.pendingPrompt = {
        type: 'event_choice',
        eventId: 'choose_player_curse_treasure',
        card,
        playerIndex: leader.index,
        extra: { loseGrace: true },
        title: 'Gift (Dreadwood): Lose 1 Grace for 1 Treasure?',
        subtitle: 'One player may lose 1 Grace to draw 1 Treasure.',
        options: [
          ...eligible.map(pl => ({
            id: `pick_${pl.index}`,
            label: fixYouGrammar(`${pl.name} Loses 1 Grace → Draw 1 Treasure`),
            desc: `${pl.name} (${pl.alignment > 1 ? `${statusLabel(pl.alignment)} → ${statusLabel(pl.alignment - 1)}` : 'already 0 Grace'}, ${pl.treasureHand.length}/2 Treasures).`,
          })),
          { id: 'skip', label: 'Skip', desc: 'Nobody takes the Gift.' },
        ],
      };
      return;
    }
    const items = [];
    if (leader.equipment) {
      items.push({
        key: 'equip',
        name: leader.equipment.name,
        kind: 'Equipped',
        isEquip: true,
        desc: leader.equipment.effect || 'Equipped Treasure',
      });
    }
    for (const t of leader.treasureHand) {
      items.push({
        key: `hand_${t.uid}`,
        name: t.name,
        kind: t.type === 'Equipment' ? 'Hand Equipment' : 'Hand',
        isEquip: t.type === 'Equipment',
        desc: t.effect || 'Held Treasure',
      });
    }
    if (items.length === 0) {
      addLog(state, 'event', `Gift: ${leader.name} has no Equipment or Treasure to give.`);
      return done();
    }
    const eligible = state.players.filter(pl => pl.index !== leader.index && pl.treasureHand.length < 2);
    if (eligible.length === 0) {
      addLog(state, 'event', `Gift: All other players are already at their 2-Treasure hand limit.`);
      return done();
    }

    if (items.length === 1) {
      const it = items[0];
      state.pendingPrompt = {
        type: 'event_choice',
        eventId: 'gift_pick_target',
        card,
        playerIndex: leader.index,
        extra: { itemKey: it.key, itemName: it.name, isEquip: it.isEquip },
        title: 'Gift — Choose Recipient',
        subtitle: `Choose another player to place ${it.name} into their hand.`,
        options: eligible.map(o => ({
          id: `target_${o.index}`,
          label: `Give to ${o.name} (${o.treasureHand.length}/2 Treasures)`,
          desc: o.equipment ? `Equipped: ${o.equipment.name}` : 'No Equipment',
        })),
      };
      return;
    }

    if (eligible.length === 1) {
      const rec = eligible[0];
      state.pendingPrompt = {
        type: 'event_choice',
        eventId: 'gift_direct',
        card,
        playerIndex: leader.index,
        extra: { targetIdx: rec.index },
        title: `Gift — Give to ${rec.name}`,
        subtitle: `Choose your Equipment or 1 held Treasure to place in ${poss(rec.name)} hand.`,
        options: items.map(it => ({
          id: it.key,
          label: `Give ${it.name} (${it.kind}) → ${rec.name}`,
          desc: it.desc,
        })),
      };
      return;
    }

    state.pendingPrompt = {
      type: 'event_choice',
      eventId: 'gift_pick_item',
      card,
      playerIndex: leader.index,
      title: 'Gift — Choose Treasure to Give',
      subtitle: "Choose your Equipment or 1 held Treasure to place in another player's hand.",
      options: items.map(it => ({
        id: it.key,
        label: `Give ${it.name} (${it.kind})`,
        desc: it.desc,
      })),
    };
    return;
  }

  if (id === 'traveling_merchant') {
    if (mode === 'dark') {
      const eligible = state.players.filter(pl => pl.alignment > 1 && pl.treasureHand.length < 2);
      if (eligible.length === 0) {
        addLog(state, 'event', 'Traveling Merchant (Dreadwood): No eligible player (≥1 Grace with <2 Treasures).');
        return done();
      }
      state.pendingPrompt = {
        type: 'event_choice',
        eventId: 'choose_player_curse_treasure',
        card,
        playerIndex: leader.index,
        title: 'Traveling Merchant (Dreadwood): Spend 1 Grace for 1 Treasure?',
        subtitle: 'One player may spend 1 Grace to draw 1 Treasure.',
        options: [
          ...eligible.map(pl => ({
            id: `pick_${pl.index}`,
            label: fixYouGrammar(`${pl.name} Spends 1 Grace → Draw 1 Treasure`),
            desc: `${pl.name} (${statusLabel(pl.alignment)} → ${statusLabel(Math.max(1, pl.alignment - 1))}, ${pl.treasureHand.length}/2 Treasures).`,
          })),
          { id: 'skip', label: 'Skip', desc: 'Nobody spends Grace.' },
        ],
      };
      return;
    }
    const peeked = [];
    for (let i = 0; i < 4; i++) {
      const t = drawFromTreasureDeck(state);
      if (t) peeked.push(t);
    }
    if (peeked.length === 0) {
      addLog(state, 'event', 'Traveling Merchant (King\'s Road): Treasure deck is empty.');
      return done();
    }
    addLog(
      state,
      'event',
      `Traveling Merchant (King's Road): Reveals ${peeked.length} wares — ${peeked.map(t => t.name).join(', ')}.`
    );
    const queue = getClockwiseGroupOrder(state, leader.index);
    if (!promptNextTravelingMerchantShopper(state, card, peeked, queue)) {
      for (const t of peeked) state.treasureDiscard.push(t);
      addLog(state, 'event', `Traveling Merchant (King's Road): No players have a Treasure to trade — wares discarded.`);
      return done();
    }
    return;
  }

  if (id === 'council') {
    const refreshed = [];
    for (const pl of state.players) {
      if (pl.background?.used) {
        pl.background.used = false;
        refreshed.push(pl.name);
      }
    }
    if (refreshed.length > 0) {
      addLog(state, 'event', `Council: Refreshed Background abilities for ${refreshed.join(', ')}!`);
    } else {
      addLog(state, 'event', "Council: Every player's Background ability is ready!");
    }
    return done();
  }

  // Group ("Each player may...") Events: Inn, Training Grounds, Shrine, Chapel, Magic Tower, Back Alley
  if (['inn', 'barracks', 'dark_shrine', 'chapel', 'magic_tower', 'back_alley'].includes(id)) {
    if (id === 'barracks') {
      for (let i = 0; i < getPlayerCount(state); i++) healPlayer(state, i, 1, 'Training Grounds');
      if (mode === 'dark') {
        const t = drawFromTreasureDeck(state);
        if (t) {
          const order = getClockwiseIndices(state, leader.index).map(i => state.players[i]);
          const eligible = order.filter(pl => pl.treasureHand.length < 2);
          if (eligible.length > 0) {
            eligible.sort((a, b) => a.treasureHand.length - b.treasureHand.length);
            const recipient = eligible[0];
            recipient.treasureHand.push(t);
            addLog(state, 'event', `Training Grounds (Dreadwood): Restored 1 HP to all and rewarded ${t.name} to ${recipient.name}!`);
          } else {
            state.treasureDiscard.push(t);
            addLog(state, 'event', `Training Grounds (Dreadwood): Restored 1 HP to all — all Treasure hands full (2/2); ${t.name} discarded.`);
          }
        } else {
          addLog(state, 'event', 'Training Grounds (Dreadwood): Restored 1 HP to all — Treasure Deck is empty.');
        }
        return done();
      }
    }
    const queue = getClockwiseGroupOrder(state, leader.index);
    const groupMeta = { mode, revealerIndex: leader.index, anyAccepted: false };
    promptNextGroupEventPlayer(state, card, queue, groupMeta);
    return;
  }

  return done();
}

function promptNextTravelingMerchantShopper(state, card, peeked, queue) {
  if (!peeked || peeked.length === 0) return false;
  const remaining = [...queue];
  while (remaining.length > 0) {
    const idx = remaining.shift();
    const pl = state.players[idx];
    if (!pl || getPayableTreasures(pl).length === 0) continue;
    const moreTeammates = remaining.some(rIdx => getPayableTreasures(state.players[rIdx]).length > 0);
    state.pendingPrompt = {
      type: 'event_choice',
      eventId: 'traveling_merchant_light',
      card,
      playerIndex: idx,
      extra: { peeked, queue: remaining },
      title: `Traveling Merchant (King's Road) — ${poss(pl.name)} Turn to Shop`,
      subtitle: `${peeked.length === 1 ? 'Discard 1 Treasure from hand to obtain this revealed ware.' : `Discard 1 Treasure from hand to obtain one of these ${peeked.length} revealed wares.`}${moreTeammates ? ' Remaining wares pass clockwise to teammates.' : ''}`,
      options: [
        ...peeked.map((t, tIdx) => ({
          id: `buy_${tIdx}`,
          label: `Buy ${t.name} (${t.type})`,
          desc: t.effect,
          requiresTreasurePay: true,
        })),
        {
          id: 'skip',
          label: moreTeammates ? 'Buy Nothing (Pass Clockwise)' : 'Buy Nothing',
          desc: moreTeammates ? 'Pass remaining wares to the next teammate.' : 'Discard all remaining wares.',
        },
      ],
    };
    return true;
  }
  return false;
}

function promptNextGroupEventPlayer(state, card, queue, groupMeta = {}) {
  const meta = {
    mode: groupMeta.mode || getActiveRoadMode(state),
    revealerIndex: groupMeta.revealerIndex ?? state.leaderIndex,
    anyAccepted: Boolean(groupMeta.anyAccepted),
    alleySpecialUsed: Boolean(groupMeta.alleySpecialUsed),
  };

  if (queue.length === 0) {
    state.pendingPrompt = null;
    if (card.id === 'dark_shrine' && meta.mode === 'dark' && !meta.anyAccepted) {
      addLog(state, 'warn', `Shrine (Dreadwood) demands an offering — nobody sacrificed a Maiden! Torchbearer ${state.players[state.leaderIndex]?.name || 'Torchbearer'} loses 1 hit point.`);
      damagePlayer(state, state.leaderIndex, 1, 'Shrine (no offering made)');
    }
    state.pathDiscard.push(card);
    if (state.status === 'playing') finishCurrentPathCard(state);
    return;
  }

  const nextIdx = queue[0];
  const rest = queue.slice(1);
  const p = state.players[nextIdx];
  const payable = getPayableTreasures(p);
  const options = [];
  const roadMode = meta.mode;

  if (card.id === 'inn') {
    if (roadMode === 'light') {
      if (p.hp < p.maxHp && payable.length > 0) {
        options.push({
          id: 'heal',
          label: 'Pay → Full HP',
          desc: `Restore ${p.name} from ${p.hp} to 4 HP.`,
          requiresTreasurePay: true,
        });
      }
    } else {
      if (p.treasureHand.length < 2) {
        options.push({
          id: 'brawl_loot',
          label: 'Lose 1 HP → Draw 1 Treasure',
          desc: p.hp <= 1 ? '⚠️ WARNING: You are at 1 HP — losing 1 HP will Knock you Out!' : `Take 1 damage (${p.hp} → ${p.hp - 1} HP) to draw 1 Treasure.`,
        });
      }
      const c = CLASS_BY_ID.berserker;
      options.push({ id: 'class_berserker', label: `Become ${c.name} (Free)`, desc: `${c.effect1} ${c.effect2}` });
    }
    options.push({ id: 'skip', label: 'Skip', desc: 'Leave the Inn.' });
  } else if (card.id === 'barracks') {
    const classIds = ['archer'];
    for (const cid of classIds) {
      const c = CLASS_BY_ID[cid];
      options.push({ id: `class_${cid}`, label: `Become ${c.name}`, desc: `${c.effect1} ${c.effect2}` });
    }
    options.push({ id: 'skip', label: 'Keep Current Class', desc: p.classId ? `Keep ${CLASS_BY_ID[p.classId].name}` : 'Stay classless' });
  } else if (card.id === 'chapel') {
    if (payable.length > 0) {
      if (roadMode === 'light') {
        options.push({
          id: 'align',
          label: 'Pay → Gain 1 Grace',
          desc: `Grace ${statusLabel(p.alignment)} → ${statusLabel(Math.min(3, p.alignment + 1))}`,
          requiresTreasurePay: true,
        });
        for (const cid of ['white_mage', 'priest']) {
          const c = CLASS_BY_ID[cid];
          options.push({
            id: `class_${cid}`,
            label: `Pay → ${c.name}`,
            desc: `${c.effect1} ${c.effect2}`,
            requiresTreasurePay: true,
          });
        }
      } else {
        if (p.maidenHand.length > 0) {
          options.push({
            id: 'purge_maiden',
            label: `Pay → Purge ${p.maidenHand[0].name} (Hand)`,
            desc: 'Purge held Maiden (discard ignoring any Witch/discard penalty).',
            requiresTreasurePay: true,
          });
        }
        state.camp.forEach((m, idx) => {
          const labelName = m.faceUpInCamp ? `${m.name}${m.isWitch ? ' [WITCH!]' : ''}` : 'Face-Down';
          options.push({
            id: `purge_camp_${idx}`,
            label: `Pay → Purge Camp Slot ${idx + 1} (${labelName})`,
            desc: 'Purge this Maiden from Camp (discard ignoring any penalty).',
            requiresTreasurePay: true,
          });
        });
      }
    }
    options.push({ id: 'skip', label: 'Leave Chapel', desc: 'Pay nothing.' });
  } else if (card.id === 'dark_shrine') {
    if (roadMode === 'light') {
      if (p.alignment >= 3) {
        const c = CLASS_BY_ID.knight;
        options.push({ id: 'class_knight', label: `Become ${c.name} (2 Grace)`, desc: `${c.effect1} ${c.effect2}` });
      }
      options.push({
        id: 'skip',
        label: 'Leave Shrine',
        desc: p.alignment >= 3 ? (p.classId ? `Keep ${CLASS_BY_ID[p.classId].name}` : 'Stay classless') : 'Requires 2 Grace to become a Knight.',
      });
    } else {
      const sources = [];
      if (p.maidenHand.length > 0) sources.push({ key: 'hand', label: `Hand Maiden (${p.maidenHand[0].name})` });
      if (p.companion && !p.companion.permanentCompanion && !p.companionLocked) {
        sources.push({ key: 'comp', label: `Companion (${p.companion.name})` });
      }
      for (const src of sources) {
        options.push({ id: `heal__${src.key}`, label: `Sacrifice ${src.label} & Lose All Grace → Full HP`, desc: 'Restore to 4/4 HP (drops to 0 Grace).' });
        const c = CLASS_BY_ID.dark_acolyte;
        options.push({ id: `class_dark_acolyte__${src.key}`, label: `Sacrifice ${src.label} & Lose All Grace → ${c.name}`, desc: `${c.effect1} ${c.effect2}` });
      }
      options.push({
        id: 'skip',
        label: 'Decline Shrine',
        desc: meta.anyAccepted ? 'Keep your Maiden and Grace.' : 'If nobody sacrifices a Maiden, the Torchbearer loses 1 hit point.',
      });
    }
  } else if (card.id === 'magic_tower') {
    if (payable.length > 0) {
      if (roadMode === 'light') {
        const c = CLASS_BY_ID.mage;
        options.push({
          id: 'class_mage',
          label: `Pay → ${c.name}`,
          desc: `${c.effect1} ${c.effect2}`,
          requiresTreasurePay: true,
        });
      } else {
        const c = CLASS_BY_ID.blue_mage;
        options.push({
          id: 'class_blue_mage',
          label: `Pay → ${c.name}`,
          desc: `${c.effect1} ${c.effect2}`,
          requiresTreasurePay: true,
        });
        state.camp.forEach((m, idx) => {
          if (!m.faceUpInCamp) {
            options.push({
              id: `peek_camp_${idx}`,
              label: `Pay → Peek Camp Slot ${idx + 1}`,
              desc: 'Reveal whether this face-down Camp card is a safe Maiden or a Witch.',
              requiresTreasurePay: true,
            });
          }
        });
      }
    }
    options.push({ id: 'skip', label: 'Leave Magic Tower', desc: 'Pay nothing.' });
  } else if (card.id === 'back_alley') {
    if (roadMode === 'light') {
      const c = CLASS_BY_ID.rogue;
      options.push({ id: 'class_rogue', label: `Become ${c.name} (Free)`, desc: `${c.effect1} ${c.effect2}` });
      if (!meta.alleySpecialUsed && payable.length >= 1) {
        state.camp.forEach((m, idx) => {
          if (!m.faceUpInCamp) {
            options.push({
              id: `peek_camp_${idx}`,
              label: `Pay → Peek Camp Slot ${idx + 1}`,
              desc: 'One player may Pay 1 Treasure to Peek a face-down Camp card.',
              requiresTreasurePay: true,
            });
          }
        });
      }
    } else {
      const c = CLASS_BY_ID.gambler;
      options.push({ id: 'class_gambler', label: `Become ${c.name} (Free)`, desc: `${c.effect1} ${c.condition}` });
      if (!meta.alleySpecialUsed && payable.length >= 1 && state.maidenDeck.length > 0) {
        options.push({
          id: 'buy_maiden',
          label: 'Pay → Draw 1 Maiden',
          desc: 'One player may Pay 1 Treasure to draw 1 Maiden card.',
          requiresTreasurePay: true,
        });
      }
    }
    options.push({ id: 'skip', label: 'Walk Away', desc: 'Do nothing.' });
  }

  // If the only option is 'skip', auto-advance cleanly with a clear explanation
  if (options.length === 1 && options[0].id === 'skip') {
    let skipReason = `${p.name} has no eligible action.`;
    if (card.id === 'magic_tower' || card.id === 'chapel') {
      skipReason =
        p.treasureHand.length > 0 && payable.length === 0
          ? `${p.name} cannot pay (held Treasure cannot be spent).`
          : `${p.name} cannot pay (no Treasure in hand).`;
    } else if (card.id === 'inn' && roadMode === 'light') {
      skipReason =
        p.hp >= p.maxHp
          ? `${p.name} is already at full HP.`
          : `${p.name} cannot pay (no Treasure in hand).`;
    } else if (card.id === 'dark_shrine') {
      skipReason =
        roadMode === 'light'
          ? `${p.name === 'You' ? 'You need' : `${p.name} needs`} 2 Grace to become a Knight.`
          : `${p.name} has no Maiden to offer.`;
    }
    addLog(state, 'event', `${card.name}: ${skipReason}`);
    promptNextGroupEventPlayer(state, card, rest, meta);
    return;
  }

  const activeSubtitle =
    roadMode === 'light' && card.lightEffect
      ? card.lightEffect
      : roadMode === 'dark' && card.darkEffect
      ? card.darkEffect
      : card.effect;

  state.pendingPrompt = {
    type: 'group_event_choice',
    eventId: card.id,
    card,
    playerIndex: nextIdx,
    queue: rest,
    groupMeta: meta,
    title: `${card.name} — ${p.name === 'You' ? 'Your' : `${p.name}'s`} Choice`,
    subtitle: activeSubtitle,
    options,
  };
}

function openTrailblazeFavorPrompt(state, card, playerIndex) {
  const p = state.players[playerIndex];
  drawPathToHandLimit(state, playerIndex);
  state.pendingPrompt = {
    type: 'event_choice',
    eventId: 'trailblaze_favor',
    card,
    playerIndex,
    title: 'Trailblaze: Gain or Lose 1 Grace',
    subtitle: 'Adjust your Grace by 1 step.',
    options: [
      { id: 'up', label: '☀ Gain 1 Grace', desc: `Grace ${statusLabel(p.alignment)} → ${statusLabel(Math.min(3, p.alignment + 1))}` },
      { id: 'down', label: '💀 Lose 1 Grace', desc: `Grace ${statusLabel(p.alignment)} → ${statusLabel(Math.max(1, p.alignment - 1))}` },
    ],
  };
}

function openTrailblazeDiscardPrompt(state, card, playerIndex, discardedCount = 0) {
  const p = state.players[playerIndex];
  const options = [];
  for (const pc of p.pathHand) {
    options.push({
      id: `tb_path_${pc.uid}`,
      label: `Discard ${pc.name} (Path)`,
      desc: pc.isBoss
        ? '⚠️ WARNING: Discarding a Boss adds it to The Convergence!'
        : pc.cardType === 'enemy'
          ? `Enemy · Danger ${pc.danger} / ${pc.hp} HP`
          : 'Event Path card',
    });
  }
  for (const m of p.maidenHand) {
    options.push({
      id: `tb_maiden_${m.uid}`,
      label: `Discard ${m.name} (Maiden)`,
      desc: m.isWitch ? '⚠️ WARNING: Discarding a Witch triggers its penalty!' : 'Maiden card in hand.',
    });
  }
  for (const t of p.treasureHand) {
    options.push({
      id: `tb_treasure_${t.uid}`,
      label: `Discard ${t.name} (Treasure)`,
      desc: `${t.type}: ${t.effect}`,
    });
  }
  if (options.length === 0) {
    openTrailblazeFavorPrompt(state, card, playerIndex);
    return;
  }
  options.push({
    id: 'tb_done',
    label:
      discardedCount > 0
        ? `Done Discarding (${discardedCount} discarded) → Refill & Bless/Curse`
        : 'Keep Hand → Bless or Curse',
    desc: 'Draw back up to 3 Path cards, then Bless or Curse yourself.',
  });
  state.pendingPrompt = {
    type: 'event_choice',
    eventId: 'trailblaze_discard',
    card,
    playerIndex,
    extra: { discardedCount },
    title:
      discardedCount > 0
        ? `Trailblaze: Discard More Cards? (${discardedCount} discarded)`
        : 'Trailblaze: Discard Any Number of Cards',
    subtitle: 'Pick any card from your hand to discard, or finish to refill Path cards up to 3 and Bless or Curse yourself.',
    options,
  };
}

function openBackAlleyCyclePrompt(state, card, queue, playerIndex, discardedCount = 0) {
  const p = state.players[playerIndex];
  const remainingPicks = 2 - discardedCount;
  const options = p.pathHand.map(pc => ({
    id: `ba_path_${pc.uid}`,
    label: `Discard ${pc.name} (Path)`,
    desc: pc.isBoss
      ? '⚠️ WARNING: Discarding a Boss adds it to The Convergence!'
      : pc.cardType === 'enemy'
        ? `Enemy · Danger ${pc.danger} / ${pc.hp} HP`
        : 'Event Path card',
  }));
  options.push({
    id: 'ba_done',
    label:
      discardedCount > 0
        ? `Done → Draw ${discardedCount} Path Card${discardedCount > 1 ? 's' : ''}`
        : 'Cancel (Discard None)',
    desc: discardedCount > 0 ? `Draw ${discardedCount} replacement Path card${discardedCount > 1 ? 's' : ''}.` : 'Keep your current Path hand.',
  });
  state.pendingPrompt = {
    type: 'event_choice',
    eventId: 'back_alley_cycle_path',
    card,
    playerIndex,
    extra: { queue, discardedCount },
    title: `Back Alley — Discard Path Cards (${remainingPicks} pick${remainingPicks > 1 ? 's' : ''} left)`,
    subtitle: 'Choose up to 2 Path cards to discard, then draw replacements.',
    options,
  };
}

export function resolvePendingPrompt(state, optionId, aiReason = null, paymentUid = null) {
  const prompt = state.pendingPrompt;
  if (!prompt) return false;
  const p = state.players[prompt.playerIndex];

  if (aiReason) {
    addLog(state, 'bot', `${p.name} chooses "${prompt.options.find(o => o.id === optionId)?.label || optionId}".`, aiReason);
  }

  if (prompt.type === 'alignment_choice') {
    resolveRevealedCardWithAlignment(state, prompt.card, optionId);
    return true;
  }

  if (prompt.type === 'warrior_princess_skip') {
    state.pendingPrompt = null;
    if (optionId === 'skip') {
      const favorBefore = p.alignment;
      deltaAlignment(state, p.index, 1, 'Warrior Princess (King\'s Road)');
      addLog(state, 'event', `${p.name} parleys with Warrior Princess and skips combat (+1 Grace → ${statusLabel(p.alignment)})!`);
      recordEnemyFx(state, {
        kind: 'light_blessing',
        enemyId: 'warrior_princess',
        enemyName: 'Warrior Princess',
        playerIndex: p.index,
        favorBefore,
        favorAfter: p.alignment,
        label: '☀ PARLEY · +1 GRACE!',
      });
      enqueueStoryEvent(state, 'warrior_princess', 'bless');
      state.pathDiscard.push(prompt.card);
      finishCurrentPathCard(state);
    } else {
      beginBattleState(state, prompt.card, 'light');
    }
    return true;
  }

  if (prompt.type === 'combat_trigger_choice') {
    const { triggerKind, remainingTriggers, ctx } = prompt;
    state.pendingPrompt = null;
    if (triggerKind === 'priest_align' && optionId.startsWith('target_')) {
      const tIdx = Number(optionId.split('_')[1]);
      deltaAlignment(state, tIdx, 1, `${poss(p.name)} Priest Amber Blank`);
    }
    continueAttackTriggers(state, remainingTriggers, ctx);
    return true;
  }

  if (prompt.type === 'battle_reward_choice') {
    state.pendingPrompt = null;
    if (prompt.rewardKind === 'living_weapon') {
      if (optionId.startsWith('equip_')) {
        const idx = Number(optionId.split('_')[1]);
        const target = state.players[idx];
        if (target.equipment) {
          discardTreasureCard(state, target.equipment);
        }
        target.equipment = {
          ...SPECIAL_LIVING_WEAPON_EQUIP,
          uid: `lw_${Date.now()}`,
          sourceEnemyCard: prompt.card,
        };
        addLog(state, 'event', `${target.name} equips Living Weapon (+1 Black, +1 Blue)!`);
        recordEnemyFx(state, {
          kind: 'enemy_recruit',
          enemyId: 'living_weapon',
          enemyName: 'Living Weapon',
          slot: 'equipment',
          playerIndex: idx,
          label: '⚔ LIVING WEAPON EQUIPPED!',
        });
      } else {
        if (prompt.card) state.pathDiscard.push(prompt.card);
        addLog(state, 'event', 'Living Weapon is left behind and discarded.');
      }
    } else if (prompt.rewardKind === 'warrior_princess') {
      if (optionId.startsWith('comp_')) {
        const idx = Number(optionId.split('_')[1]);
        const target = state.players[idx];
        if (target && !target.companion) {
          target.companion = {
            ...SPECIAL_WARRIOR_PRINCESS_COMP,
            uid: `wp_${Date.now()}`,
            sourceEnemyCard: prompt.card,
          };
          addLog(state, 'event', `Warrior Princess joins ${target.name} as Companion (+1 Black, +1 Blue)!`);
          recordEnemyFx(state, {
            kind: 'enemy_recruit',
            enemyId: 'warrior_princess',
            enemyName: 'Warrior Princess',
            slot: 'companion',
            playerIndex: idx,
            label: `♥ WARRIOR PRINCESS JOINS ${target.name.toUpperCase()}!`,
          });
          enqueueStoryEvent(state, 'warrior_princess', 'join', {
            vars: { target: target.name === 'You' ? 'you' : target.name },
          });
        } else if (prompt.card) {
          state.pathDiscard.push(prompt.card);
        }
      } else {
        if (prompt.card) state.pathDiscard.push(prompt.card);
        addLog(state, 'event', 'Warrior Princess is left behind and discarded.');
      }
    } else if (prompt.rewardKind === 'orc_equipment' && optionId.startsWith('pick_')) {
      const uid = optionId.replace('pick_', '');
      const eqIdx = state.treasureDeck.findIndex(t => t.uid === uid);
      if (eqIdx >= 0) {
        const [foundEq] = state.treasureDeck.splice(eqIdx, 1);
        state.treasureDeck = shuffle(state.treasureDeck);
        if (p.treasureHand.length < 2) {
          p.treasureHand.push(foundEq);
          addLog(state, 'event', `Orc (Dreadwood): ${p.name} searches the Treasure Deck and takes ${foundEq.name}!`);
        } else {
          state.treasureDiscard.push(foundEq);
          addLog(state, 'event', `Orc (Dreadwood): ${p.name} found ${foundEq.name} (discarded — Treasure hand full).`);
        }
      }
    }
    finishCurrentPathCard(state);
    return true;
  }

  if (prompt.type === 'group_event_choice') {
    const { card, queue } = prompt;
    const groupMeta = { ...(prompt.groupMeta || {}) };
    let nextQueue = queue;
    const preSnap = captureEventSnapshot(state);
    const preLogAnchorId = state.log[0]?.id || null;
    const chosenOpt = prompt.options?.find(o => o.id === optionId) || null;
    state.pendingPrompt = null;

    if (card.id === 'inn' && optionId === 'heal') {
      const spent = spendOneTreasure(state, p.index, paymentUid);
      healPlayer(state, p.index, 4, spent ? `Inn (paid ${spent.name})` : 'Inn');
    } else if (card.id === 'inn' && optionId === 'brawl_loot') {
      damagePlayer(state, p.index, 1, 'Inn (Dreadwood)');
      if (state.status === 'playing' && !p.knockedOut) {
        const t = drawFromTreasureDeck(state);
        if (t) {
          if (p.treasureHand.length < 2) {
            p.treasureHand.push(t);
            addLog(state, 'event', `Inn (Dreadwood): ${p.name} takes 1 damage and draws ${t.name}!`);
          } else {
            state.treasureDiscard.push(t);
            addLog(state, 'event', `Inn (Dreadwood): ${poss(p.name)} Treasure hand is full — ${t.name} discarded.`);
          }
        } else {
          addLog(state, 'event', 'Inn (Dreadwood): Treasure Deck is empty.');
        }
      }
    } else if (card.id === 'inn' && optionId === 'class_berserker') {
      grantPlayerClass(state, p.index, 'berserker');
    } else if (card.id === 'barracks' && optionId.startsWith('class_')) {
      grantPlayerClass(state, p.index, optionId.replace('class_', ''));
    } else if (card.id === 'chapel' && optionId !== 'skip') {
      const spent = spendOneTreasure(state, p.index, paymentUid);
      const spentLabel = spent ? spent.name : '1 Treasure';
      if (optionId === 'align') deltaAlignment(state, p.index, 1, `Chapel (paid ${spentLabel})`);
      else if (optionId.startsWith('class_')) grantPlayerClass(state, p.index, optionId.replace('class_', ''));
      else if (optionId === 'purge_maiden' && p.maidenHand.length > 0) {
        const purged = p.maidenHand.pop();
        discardMaidenCard(state, p.index, purged, true);
        addLog(state, 'event', `Chapel: ${p.name} spent ${spentLabel} to Purge ${purged.name} from hand!`);
      } else if (optionId.startsWith('purge_camp_')) {
        const campIdx = Number(optionId.replace('purge_camp_', ''));
        if (campIdx >= 0 && campIdx < state.camp.length) {
          const [purged] = state.camp.splice(campIdx, 1);
          discardMaidenCard(state, p.index, purged, true);
          addLog(
            state,
            'event',
            `Chapel: ${p.name} spent ${spentLabel} and Purged ${purged.name}${purged.isWitch ? ' [WITCH!]' : ''} from Camp!`
          );
        }
      }
    } else if (card.id === 'dark_shrine' && optionId !== 'skip') {
      if (groupMeta.mode === 'light' && optionId === 'class_knight') {
        groupMeta.anyAccepted = true;
        grantPlayerClass(state, p.index, 'knight');
      } else {
        groupMeta.anyAccepted = true;
        const [effectPart, srcKey] = optionId.split('__');
        if (srcKey === 'hand' && p.maidenHand.length > 0) {
          discardMaidenCard(state, p.index, p.maidenHand.pop(), false);
        } else if (srcKey === 'comp' && p.companion && !p.companion.permanentCompanion && !p.companionLocked) {
          const comp = p.companion;
          p.companion = null;
          discardCompanionCard(state, p.index, comp, false);
        }
        deltaAlignment(state, p.index, -2, 'Shrine (Dreadwood)');
        if (effectPart === 'heal') healPlayer(state, p.index, 4, 'Shrine (Dreadwood)');
        else if (effectPart.startsWith('class_')) grantPlayerClass(state, p.index, effectPart.replace('class_', ''));
      }
    } else if (card.id === 'magic_tower' && optionId !== 'skip') {
      const spent = spendOneTreasure(state, p.index, paymentUid);
      const spentLabel = spent ? spent.name : '1 Treasure';
      if (optionId.startsWith('class_')) {
        const cid = optionId.replace('class_', '');
        grantPlayerClass(state, p.index, cid);
        if (groupMeta.mode === 'light' && cid === 'mage') {
          addLog(state, 'event', `Magic Tower (King's Road): ${p.name} paid ${spentLabel} and claimed the Mage spot!`);
          nextQueue = []; // King's Road: "One player may spend 1 Treasure to become a Mage."
        }
      } else if (optionId.startsWith('peek_camp_')) {
        const campIdx = Number(optionId.replace('peek_camp_', ''));
        const m = state.camp[campIdx];
        if (m && !m.faceUpInCamp) {
          m.faceUpInCamp = true;
          recordRevealedCard(state, 'Magic Tower (Dreadwood)', `Camp Slot ${campIdx + 1}`, m, 'maiden', p.index);
          addLog(
            state,
            m.isWitch ? 'warn' : 'event',
            `Magic Tower (Dreadwood): ${p.name} spent ${spentLabel} to Peek Camp Slot ${campIdx + 1} → ${m.name}${m.isWitch ? ' [WITCH!]' : ' (Safe Maiden)'}!`
          );
        }
      }
    } else if (card.id === 'back_alley' && optionId !== 'skip') {
      if (optionId === 'class_rogue') {
        grantPlayerClass(state, p.index, 'rogue');
      } else if (optionId === 'class_gambler') {
        grantPlayerClass(state, p.index, 'gambler');
      } else if (optionId.startsWith('peek_camp_')) {
        groupMeta.alleySpecialUsed = true;
        const spent = spendOneTreasure(state, p.index, paymentUid);
        const spentLabel = spent ? spent.name : '1 Treasure';
        const campIdx = Number(optionId.replace('peek_camp_', ''));
        const m = state.camp[campIdx];
        if (m && !m.faceUpInCamp) {
          m.faceUpInCamp = true;
          recordRevealedCard(state, "Back Alley (King's Road)", `Camp Slot ${campIdx + 1}`, m, 'maiden', p.index);
          addLog(
            state,
            m.isWitch ? 'warn' : 'event',
            `Back Alley (King's Road): ${p.name} spent ${spentLabel} to Peek Camp Slot ${campIdx + 1} → ${m.name}${m.isWitch ? ' [WITCH!]' : ' (Safe Maiden)'}!`
          );
        }
      } else if (optionId === 'buy_maiden') {
        if (state.maidenDeck.length === 0) {
          addLog(state, 'event', 'Back Alley (Dreadwood): Maiden Deck is empty — no Treasure spent.');
        } else {
          groupMeta.alleySpecialUsed = true;
          const spent = spendOneTreasure(state, p.index, paymentUid);
          const spentLabel = spent ? spent.name : '1 Treasure';
          const drawn = drawFromMaidenDeck(state);
          if (drawn) {
            if (p.maidenHand.length < 1) {
              p.maidenHand.push(drawn);
              addLog(state, 'event', `Back Alley (Dreadwood): ${p.name} spent ${spentLabel} and drew a Maiden card!`);
            } else {
              addMaidenToCamp(state, drawn, 'Back Alley overflow (hand full)');
              addLog(state, 'event', `Back Alley (Dreadwood): ${p.name} spent ${spentLabel} — Maiden hand full, sent face down to Camp.`);
            }
          } else {
            addLog(state, 'event', 'Back Alley (Dreadwood): Maiden Deck is empty.');
          }
        }
      }
    }

    const stepDelta = computeEventDeltas(state, preSnap);
    const stepLogs = getLogsSince(state, preLogAnchorId)
      .filter(e => e && (e.kind === 'event' || e.kind === 'combat' || e.kind === 'warn'))
      .map(e => String(e.text || '').trim())
      .filter(Boolean);
    const skipped = optionId === 'skip';
    const rawLabel = skipped ? 'Passed' : chosenOpt?.label || card.name;
    pushEventFx(state, {
      kind: 'seat_action',
      cardName: card.name,
      actorIndex: p.index,
      actorName: p.name,
      isBot: Boolean(p.isBot),
      skipped,
      actionLabel: rawLabel,
      logLine: stepLogs[stepLogs.length - 1] || '',
      deltas: stepDelta.deltas,
      campDelta: stepDelta.campDelta,
      bossDelta: stepDelta.bossDelta,
    });

    if (state.status !== 'playing') return true;
    promptNextGroupEventPlayer(state, card, nextQueue, groupMeta);
    return true;
  }

  if (prompt.type === 'event_choice') {
    const { eventId, card, extra } = prompt;
    state.pendingPrompt = null;

    if (eventId === 'back_alley_cycle_path') {
      const queue = extra?.queue || [];
      let discardedCount = extra?.discardedCount || 0;
      if (optionId.startsWith('ba_path_')) {
        const uid = optionId.replace('ba_path_', '');
        const idx = p.pathHand.findIndex(c => c.uid === uid);
        if (idx >= 0) {
          const [discarded] = p.pathHand.splice(idx, 1);
          discardPathCard(state, discarded, 'Back Alley');
          if (state.status !== 'playing') return true;
          discardedCount++;
          addLog(state, 'event', `Back Alley: ${p.name} discards ${discarded.name}.`);
          if (discardedCount < 2 && p.pathHand.length > 0) {
            openBackAlleyCyclePrompt(state, card, queue, p.index, discardedCount);
            return true;
          }
        }
      }
      if (discardedCount > 0) {
        let drawn = 0;
        for (let k = 0; k < discardedCount; k++) {
          const nc = drawFromPathDeck(state);
          if (nc) {
            p.pathHand.push(nc);
            drawn++;
          }
        }
        if (drawn > 0) {
          addLog(state, 'event', `Back Alley: ${p.name} draws ${drawn} replacement Path card${drawn > 1 ? 's' : ''}.`);
        }
      }
      promptNextGroupEventPlayer(state, card, queue);
      return true;
    }

    if (eventId === 'trailblaze_discard') {
      let discardedCount = extra?.discardedCount || 0;
      if (optionId === 'tb_done') {
        openTrailblazeFavorPrompt(state, card, p.index);
        return true;
      }
      if (optionId.startsWith('tb_path_')) {
        const uid = optionId.replace('tb_path_', '');
        const idx = p.pathHand.findIndex(c => c.uid === uid);
        if (idx >= 0) {
          const [c] = p.pathHand.splice(idx, 1);
          discardPathCard(state, c, 'Trailblaze');
          discardedCount++;
          addLog(state, 'event', `Trailblaze: ${p.name} discards ${c.name} (Path).`);
        }
      } else if (optionId.startsWith('tb_maiden_')) {
        const uid = optionId.replace('tb_maiden_', '');
        const idx = p.maidenHand.findIndex(c => c.uid === uid);
        if (idx >= 0) {
          const [m] = p.maidenHand.splice(idx, 1);
          discardMaidenCard(state, p.index, m, false);
          discardedCount++;
          addLog(state, 'event', `Trailblaze: ${p.name} discards ${m.name} (Maiden).`);
        }
      } else if (optionId.startsWith('tb_treasure_')) {
        const uid = optionId.replace('tb_treasure_', '');
        const idx = p.treasureHand.findIndex(c => c.uid === uid);
        if (idx >= 0) {
          const [t] = p.treasureHand.splice(idx, 1);
          discardTreasureCard(state, t);
          discardedCount++;
          addLog(state, 'event', `Trailblaze: ${p.name} discards ${t.name} (Treasure).`);
        }
      }
      if (state.status !== 'playing') return true;
      openTrailblazeDiscardPrompt(state, card, p.index, discardedCount);
      return true;
    }

    if (eventId === 'brief_respite' && optionId.startsWith('steal_')) {
      const vIdx = Number(optionId.split('_')[1]);
      const victim = state.players[vIdx];
      if (victim.treasureHand.length > 0 && p.treasureHand.length < 2) {
        const stolen = victim.treasureHand.pop();
        p.treasureHand.push(stolen);
        addLog(state, 'event', `Brief Respite (Dreadwood): ${p.name} steals a Treasure from ${victim.name}.`);
      }
    } else if (eventId === 'abandoned_cart' && optionId === 'roll') {
      const r = rollDie('purple');
      if (r.face === 'hit') {
        for (let k = 0; k < 2; k++) {
          const t = drawFromTreasureDeck(state);
          if (t && p.treasureHand.length < 2) p.treasureHand.push(t);
          else if (t) state.treasureDiscard.push(t);
        }
        addLog(state, 'event', `Abandoned Cart: Purple HIT! ${p.name} gains up to 2 Treasures!`);
        recordDiceEvent(state, 'Abandoned Cart', p.name, [r], 'Purple HIT → +2 Treasures!');
      } else {
        addLog(state, 'warn', `Abandoned Cart: Purple BLANK! ${p.name} loses 1 Grace.`);
        deltaAlignment(state, p.index, -1, 'Abandoned Cart');
        recordDiceEvent(state, 'Abandoned Cart', p.name, [r], 'Purple BLANK → -1 Grace!');
      }
    } else if (eventId === 'trailblaze' || eventId === 'trailblaze_favor') {
      deltaAlignment(state, p.index, optionId === 'up' ? 1 : -1, 'Trailblaze');
    } else if (eventId === 'wingman' && optionId.startsWith('give_')) {
      const tIdx = Number(optionId.split('_')[1]);
      const recipient = state.players[tIdx];
      if (recipient && recipient.maidenHand.length < 1) {
        const drawn = drawFromMaidenDeck(state);
        if (drawn) {
          recipient.maidenHand.push(drawn);
          addLog(state, 'event', `Wingman: ${p.name} draws a Maiden blind and places it directly into ${poss(recipient.name)} hand!`);
        } else {
          addLog(state, 'event', 'Wingman: Maiden Deck is empty.');
        }
      }
    } else if (eventId === 'gift_pick_item') {
      const eligible = state.players.filter(pl => pl.index !== p.index && pl.treasureHand.length < 2);
      const chosenEquip = optionId === 'equip' ? p.equipment : null;
      const chosenHand = optionId.startsWith('hand_')
        ? p.treasureHand.find(t => t.uid === optionId.replace('hand_', ''))
        : null;
      const itemObj = chosenEquip || chosenHand;
      if (itemObj && eligible.length > 0) {
        state.pendingPrompt = {
          type: 'event_choice',
          eventId: 'gift_pick_target',
          card,
          playerIndex: p.index,
          extra: {
            itemKey: optionId,
            itemName: itemObj.name,
            isEquip: Boolean(chosenEquip || itemObj.type === 'Equipment'),
          },
          title: 'Gift — Choose Recipient',
          subtitle: `Choose another player to place ${itemObj.name} into their hand.`,
          options: eligible.map(o => ({
            id: `target_${o.index}`,
            label: `Give to ${o.name} (${o.treasureHand.length}/2 Treasures)`,
            desc: o.equipment ? `Equipped: ${o.equipment.name}` : 'No Equipment',
          })),
        };
        return true;
      }
    } else if (eventId === 'gift_pick_target' && optionId.startsWith('target_')) {
      const targetIdx = Number(optionId.split('_')[1]);
      const recipient = state.players[targetIdx];
      const itemKey = extra?.itemKey || '';
      if (recipient && recipient.index !== p.index && recipient.treasureHand.length < 2) {
        if (itemKey === 'equip' && p.equipment) {
          const eq = p.equipment;
          p.equipment = null;
          recipient.treasureHand.push(eq);
          addLog(state, 'event', `Gift: ${p.name} places ${eq.name} into ${poss(recipient.name)} hand!`);
        } else if (itemKey.startsWith('hand_')) {
          const uid = itemKey.replace('hand_', '');
          const idx = p.treasureHand.findIndex(t => t.uid === uid);
          if (idx >= 0) {
            const [t] = p.treasureHand.splice(idx, 1);
            recipient.treasureHand.push(t);
            addLog(state, 'event', `Gift: ${p.name} places a Treasure into ${poss(recipient.name)} hand!`);
          }
        }
      }
    } else if (eventId === 'gift_direct') {
      const targetIdx = extra?.targetIdx;
      const recipient = typeof targetIdx === 'number' ? state.players[targetIdx] : null;
      if (recipient && recipient.index !== p.index && recipient.treasureHand.length < 2) {
        if (optionId === 'equip' && p.equipment) {
          const eq = p.equipment;
          p.equipment = null;
          recipient.treasureHand.push(eq);
          addLog(state, 'event', `Gift: ${p.name} places ${eq.name} into ${poss(recipient.name)} hand!`);
        } else if (optionId.startsWith('hand_')) {
          const uid = optionId.replace('hand_', '');
          const idx = p.treasureHand.findIndex(t => t.uid === uid);
          if (idx >= 0) {
            const [t] = p.treasureHand.splice(idx, 1);
            recipient.treasureHand.push(t);
            addLog(state, 'event', `Gift: ${p.name} places a Treasure into ${poss(recipient.name)} hand!`);
          }
        }
      }
    } else if (eventId === 'traveling_merchant_light') {
      const peeked = extra.peeked || [];
      const queue = extra.queue || [];
      if (optionId.startsWith('buy_')) {
        const buyIdx = Number(optionId.split('_')[1]);
        if (buyIdx >= 0 && buyIdx < peeked.length && getPayableTreasures(p).length > 0) {
          const spent = spendOneTreasure(state, p.index, paymentUid);
          const [bought] = peeked.splice(buyIdx, 1);
          p.treasureHand.push(bought);
          addLog(
            state,
            'event',
            `Traveling Merchant (King's Road): ${p.name} trades ${spent ? spent.name : '1 Treasure'} for ${bought.name}!`
          );
        }
      }
      // Advance clockwise to the next eligible shopper (max 1 trade per player)
      if (promptNextTravelingMerchantShopper(state, card, peeked, queue)) {
        return true;
      }
      for (const rem of peeked) state.treasureDiscard.push(rem);
    } else if (eventId === 'quiet_graveyard_light' && optionId.startsWith('pick_')) {
      const tIdx = Number(optionId.split('_')[1]);
      const target = state.players[tIdx];
      if (target) {
        healPlayer(state, tIdx, 1, "Quiet Graveyard (King's Road)");
        deltaAlignment(state, tIdx, 1, "Quiet Graveyard (King's Road)");
        addLog(state, 'event', `Quiet Graveyard (King's Road): ${target.name} restores 1 HP and gains 1 Grace.`);
      }
    } else if (eventId === 'quiet_graveyard_dark' && optionId.startsWith('pick_')) {
      const tIdx = Number(optionId.split('_')[1]);
      const target = state.players[tIdx];
      if (target && state.treasureDiscard.length > 0 && target.treasureHand.length < 2) {
        const topCard = state.treasureDiscard.pop();
        deltaAlignment(state, tIdx, -1, 'Quiet Graveyard (Dreadwood)');
        target.treasureHand.push(topCard);
        addLog(state, 'event', `Quiet Graveyard (Dreadwood): ${target.name} loses 1 Grace and claims ${topCard.name} from Treasure Discard!`);
      }
    } else if (eventId === 'conscription_light' && optionId.startsWith('pick_')) {
      const tIdx = Number(optionId.split('_')[1]);
      if (state.players[tIdx]) {
        grantPlayerClass(state, tIdx, 'soldier');
      }
    } else if (eventId === 'betrothal_pick' && optionId.startsWith('pick_')) {
      const tIdx = Number(optionId.split('_')[1]);
      const target = state.players[tIdx];
      if (target && (!target.companion || (!target.companion.permanentCompanion && !target.companionLocked))) {
        if (target.companion) {
          const old = target.companion;
          target.companion = null;
          discardCompanionCard(state, tIdx, old, false);
        }
        const nm = drawFromMaidenDeck(state);
        if (nm) {
          target.companion = nm;
          if (nm.permanentCompanion) target.companionLocked = true;
          if (nm.canCompanion) {
            addLog(state, 'event', `Betrothal: ${target.name} draws and binds ${nm.name} as Companion!`);
            if (nm.id === 'young_witch') flipPlayerClass(state, tIdx, 'Betrothal Young Witch');
          } else {
            addLog(state, 'warn', `Betrothal: ${target.name} draws and is force-bound to ${nm.name} as Companion (0 bonus dice)!`);
          }
          enqueueStoryEvent(state, 'companion_betrothal', nm.id);
        }
      }
    } else if (eventId === 'choose_player_curse_treasure' && optionId.startsWith('pick_')) {
      const tIdx = Number(optionId.split('_')[1]);
      const target = state.players[tIdx];
      const isLoseGrace = Boolean(extra?.loseGrace);
      if (target && (isLoseGrace || target.alignment > 1)) {
        deltaAlignment(state, tIdx, -1, `${card.name} (Dreadwood)`);
        const t = drawFromTreasureDeck(state);
        if (t) {
          if (target.treasureHand.length < 2) {
            target.treasureHand.push(t);
            const verb = isLoseGrace ? 'loses' : 'spends';
            addLog(state, 'event', `${card.name} (Dreadwood): ${target.name} ${verb} 1 Grace and draws ${t.name}!`);
          } else {
            state.treasureDiscard.push(t);
            addLog(state, 'event', `${card.name} (Dreadwood): ${poss(target.name)} Treasure hand is full — ${t.name} discarded.`);
          }
        }
      }
    } else if (eventId === 'premonition_light' && optionId.startsWith('slot_')) {
      const slotIdx = Number(optionId.split('_')[1]);
      const sl = state.activePath[slotIdx];
      if (sl) {
        sl.faceUp = true;
        const slotLbl = getActivePathSlotLabel(state, slotIdx);
        const key = `${state.chosenPath}:${slotIdx}`;
        for (const pl of state.players) pl.knownPathCards[key] = sl.card;
        recordRevealedCard(state, 'Premonition (King\'s Road)', slotLbl, sl.card, sl.card.cardType, p.index);
        addLog(
          state,
          'event',
          `Premonition (King's Road): ${slotLbl} turned face up → ${sl.card.name}!`
        );
        if (p.pathHand.length > 0) {
          state.pendingPrompt = {
            type: 'event_choice',
            eventId: 'premonition_light_swap',
            card,
            playerIndex: p.index,
            extra: { slotIdx, slotLbl },
            title: `Premonition (King's Road): Swap ${sl.card.name}?`,
            subtitle: `${slotLbl} revealed ${sl.card.name}. You may swap it with a Path card from your hand.`,
            options: [
              ...p.pathHand.map(c => ({
                id: `swap_${c.uid}`,
                label: `Swap with ${c.name}${c.isBoss ? ' (BOSS)' : ''}`,
                desc: `Place ${c.name} onto ${slotLbl} (face up) and take ${sl.card.name} into your hand.`,
              })),
              {
                id: 'keep',
                label: `Keep ${sl.card.name} on Path`,
                desc: 'Leave the revealed card on the Path.',
              },
            ],
          };
          return true;
        }
      }
    } else if (eventId === 'premonition_light_swap') {
      const slotIdx = extra?.slotIdx;
      const slotLbl = extra?.slotLbl || getActivePathSlotLabel(state, slotIdx);
      const sl = state.activePath[slotIdx];
      if (optionId.startsWith('swap_') && sl) {
        const swapUid = optionId.slice(5);
        const handIdx = p.pathHand.findIndex(c => c.uid === swapUid);
        if (handIdx >= 0) {
          const [replacement] = p.pathHand.splice(handIdx, 1);
          const oldCard = sl.card;
          p.pathHand.push(oldCard);
          sl.card = replacement;
          sl.faceUp = true;
          sl.placedBy = p.index;
          const key = `${state.chosenPath}:${slotIdx}`;
          for (const pl of state.players) pl.knownPathCards[key] = replacement;
          recordRevealedCard(state, 'Premonition (Swap)', slotLbl, replacement, replacement.cardType, p.index);
          addLog(
            state,
            'event',
            `Premonition (King's Road): ${p.name} swaps ${oldCard.name} on ${slotLbl} with ${replacement.name} from hand!`
          );
        }
      } else if (sl) {
        addLog(state, 'event', `Premonition (King's Road): ${p.name} leaves ${sl.card.name} on ${slotLbl}.`);
      }
    } else if (eventId === 'premonition_dark' && optionId.startsWith('camp_')) {
      const campIdx = Number(optionId.split('_')[1]);
      const m = state.camp[campIdx];
      if (m) {
        m.faceUpInCamp = true;
        recordRevealedCard(state, 'Premonition', `Camp Slot ${campIdx + 1}`, m, 'maiden', p.index);
        addLog(
          state,
          m.isWitch ? 'warn' : 'event',
          `Premonition: Camp Slot ${campIdx + 1} turned face up → ${m.name}${m.isWitch ? ' [WITCH!]' : ' (Safe Maiden)'}!`
        );
      }
    } else if (eventId === 'inquisition_purge' && optionId.startsWith('camp_')) {
      const campIdx = Number(optionId.split('_')[1]);
      if (campIdx >= 0 && campIdx < state.camp.length) {
        const [removed] = state.camp.splice(campIdx, 1);
        state.maidenDiscard.push(removed);
        if (removed.isWitch) {
          deltaAlignment(state, p.index, 1, 'Inquisition purged Witch');
          recordRevealedCard(
            state,
            'Inquisition',
            `Camp Slot ${campIdx + 1} · WITCH Purged! (${p.name} +1 Grace)`,
            removed,
            'maiden',
            p.index
          );
          addLog(state, 'event', `Inquisition purged ${removed.name} (WITCH!) from Camp Slot ${campIdx + 1}! ${p.name} gains 1 Grace!`);
        } else {
          deltaAlignment(state, p.index, -1, 'Inquisition wrong target');
          recordRevealedCard(
            state,
            'Inquisition',
            `Camp Slot ${campIdx + 1} · Innocent Purged! (${p.name} -1 Grace)`,
            removed,
            'maiden',
            p.index
          );
          addLog(state, 'warn', `Inquisition removed ${removed.name} (innocent!) from Camp Slot ${campIdx + 1}! ${p.name} loses 1 Grace.`);
        }
      }
    }

    state.pathDiscard.push(card);
    if (state.status === 'playing') finishCurrentPathCard(state);
    return true;
  }

  if (prompt.type === 'maiden_instant_choice') {
    const { eventId, card, extra } = prompt;
    const sourceLabel = extra?.sourceName || card?.name || 'Fortuneteller';
    const resumePrompt = extra?.resumePrompt || null;
    state.pendingPrompt = null;
    if (eventId === 'fortuneteller_pick') {
      if (optionId === 'done') {
        addLog(state, 'event', `${sourceLabel}: Finished revealing cards.`);
        if (resumePrompt) state.pendingPrompt = resumePrompt;
        return true;
      }
      if (optionId.startsWith('camp_')) {
        const campIdx = Number(optionId.split('_')[1]);
        const m = state.camp[campIdx];
        if (m) {
          m.faceUpInCamp = true;
          recordRevealedCard(state, sourceLabel, `Camp Slot ${campIdx + 1}`, m, 'maiden', p.index);
          addLog(
            state,
            m.isWitch ? 'warn' : 'event',
            `${sourceLabel} turns Camp Slot ${campIdx + 1} face up → ${m.name}${m.isWitch ? ' [WITCH!]' : ' (Safe Maiden)'}!`
          );
        }
      } else if (optionId.startsWith('path_')) {
        const slotIdx = Number(optionId.split('_')[1]);
        const sl = state.activePath[slotIdx];
        if (sl) {
          sl.faceUp = true;
          const slotLbl = getActivePathSlotLabel(state, slotIdx);
          const key = `${state.chosenPath}:${slotIdx}`;
          for (const pl of state.players) pl.knownPathCards[key] = sl.card;
          recordRevealedCard(state, sourceLabel, slotLbl, sl.card, sl.card.cardType, p.index);
          addLog(
            state,
            'event',
            `${sourceLabel} turns ${slotLbl} face up → ${sl.card.name}!`
          );
        }
      } else if (optionId.startsWith('gate_')) {
        const slotIdx = Number(optionId.split('_')[1]);
        const sl = state.gateRoad?.[slotIdx];
        if (sl) {
          sl.faceUp = true;
          const key = `gate:${slotIdx}`;
          for (const pl of state.players) pl.knownPathCards[key] = sl.card;
          recordRevealedCard(state, sourceLabel, 'Gatehouse', sl.card, sl.card.cardType, p.index);
          addLog(state, 'event', `${sourceLabel} turns Gatehouse face up → ${sl.card.name}!`);
        }
      } else if (optionId.startsWith('main_')) {
        const slotIdx = Number(optionId.split('_')[1]);
        const sl = state.mainRoad?.[slotIdx];
        if (sl) {
          sl.faceUp = true;
          const key = `main:${slotIdx}`;
          for (const pl of state.players) pl.knownPathCards[key] = sl.card;
          const lbl = state.mainRoad.length > 1 ? `King's Road Slot ${slotIdx + 1}` : "King's Road";
          recordRevealedCard(state, sourceLabel, lbl, sl.card, sl.card.cardType, p.index);
          addLog(
            state,
            'event',
            `${sourceLabel} turns ${lbl} face up → ${sl.card.name}!`
          );
        }
      } else if (optionId.startsWith('shortcut_')) {
        const slotIdx = Number(optionId.split('_')[1]);
        const sl = state.shortcut?.[slotIdx];
        if (sl) {
          sl.faceUp = true;
          const key = `shortcut:${slotIdx}`;
          for (const pl of state.players) pl.knownPathCards[key] = sl.card;
          const lbl = state.shortcut.length > 1 ? `Dreadwood Slot ${slotIdx + 1}` : 'Dreadwood';
          recordRevealedCard(state, sourceLabel, lbl, sl.card, sl.card.cardType, p.index);
          addLog(
            state,
            'event',
            `${sourceLabel} turns ${lbl} face up → ${sl.card.name}!`
          );
        }
      }
      const nextRem = (extra?.remaining || 1) - 1;
      if (nextRem > 0) {
        openFortunetellerPrompt(state, p.index, card, nextRem, sourceLabel, resumePrompt);
      } else if (resumePrompt) {
        state.pendingPrompt = resumePrompt;
      }
      return true;
    }
  }

  return false;
}

// ---------- PHASE 3: BATTLE PHASE ----------

function startEnemyEncounter(state, enemy, alignmentMode) {
  const revealer = state.players[state.activePlayerIndex];

  // Angel Light effect: auto-skip & Bless all players
  if (enemy.id === 'angel' && alignmentMode === 'light') {
    const favorBefore = revealer.alignment;
    for (let i = 0; i < getPlayerCount(state); i++) {
      deltaAlignment(state, i, 1, 'Angel (King\'s Road)');
    }
    addLog(state, 'event', `Angel (King's Road): ${revealer.name} skips the battle and all players gain 1 Grace!`);
    recordEnemyFx(state, {
      kind: 'light_blessing',
      enemyId: 'angel',
      enemyName: 'Angel',
      playerIndex: revealer.index,
      favorBefore,
      favorAfter: revealer.alignment,
      label: '☀ ANGEL · ALL +1 GRACE!',
    });
    state.pathDiscard.push(enemy);
    finishCurrentPathCard(state);
    return;
  }

  // Warrior Princess King's Road effect: mandatory skip & Bless revealing player
  if (enemy.id === 'warrior_princess' && alignmentMode === 'light') {
    const favorBefore = revealer.alignment;
    deltaAlignment(state, revealer.index, 1, "Warrior Princess (King's Road)");
    addLog(
      state,
      'event',
      `Warrior Princess (King's Road): ${revealer.name} skips the encounter and gains 1 Grace (${statusLabel(favorBefore)} → ${statusLabel(revealer.alignment)})!`
    );
    recordEnemyFx(state, {
      kind: 'light_blessing',
      enemyId: 'warrior_princess',
      enemyName: 'Warrior Princess',
      playerIndex: revealer.index,
      favorBefore,
      favorAfter: revealer.alignment,
      label: '☀ WARRIOR PRINCESS · +1 GRACE!',
    });
    enqueueStoryEvent(state, 'warrior_princess', 'bless');
    state.pathDiscard.push(enemy);
    finishCurrentPathCard(state);
    return;
  }

  beginBattleState(state, enemy, alignmentMode);
}

function getEffectiveEnemyDanger(state, enemy, alignmentMode = state.battle?.alignmentMode) {
  const rabbitBonus = enemy?.id === 'rabbit' && alignmentMode === 'dark' ? (enemy.duoDarkDangerBonus ?? 4) : 0;
  const base = Math.max(1, (enemy?.danger || 1) + rabbitBonus);
  const hasLullaby = (state.players || []).some(
    pl => !pl.knockedOut && pl.hp > 0 && pl.equipment?.id === 'dracips_flute'
  );
  return hasLullaby ? Math.max(1, base - 1) : base;
}

function beginBattleState(state, enemy, alignmentMode) {
  const rabbitBonus = enemy.id === 'rabbit' && alignmentMode === 'dark' ? (enemy.duoDarkDangerBonus ?? 4) : 0;
  const effectiveDanger = getEffectiveEnemyDanger(state, enemy, alignmentMode);
  const dangerNotes = [];
  if (rabbitBonus > 0) dangerNotes.push(`Dreadwood: +${rabbitBonus} Danger`);
  if (effectiveDanger < (enemy.danger || 1) + rabbitBonus) dangerNotes.push("Dracip's Flute: -1 Danger");
  const dangerModNote = dangerNotes.length > 0 ? ` (${dangerNotes.join(', ')})` : '';
  let startHp = enemy.hp;
  let hpModNote = '';
  if (enemy.id === 'black_dragon' && alignmentMode === 'light') {
    const hpCut = enemy.duoLightHpReduction ?? 4;
    startHp = Math.max(1, enemy.hp - hpCut);
    hpModNote = ` (King's Road: -${hpCut} HP)`;
  }
  const n = getPlayerCount(state);
  state.phase = 'battle';
  state.battle = {
    enemy,
    alignmentMode,
    revealerIndex: state.activePlayerIndex,
    enemyHp: startHp,
    enemyMaxHp: enemy.hp,
    danger: effectiveDanger,
    round: 1,
    substep: 'roll_danger', // 'roll_danger' | 'attacker_prep' | 'post_roll'
    redDice: [],
    dangerRollId: null,
    injuryAssignments: [],
    injuryChunkSize: 1,
    injuryTwinTheme: null,
    pendingInjuries: Array(n).fill(0),
    pendingDice: Array.from({ length: n }, () => []),
    attackerOrder: [],
    attackerPos: 0,
    rageStacks: Array(n).fill(0),
    lastRoll: null,
  };

  if (enemy.isBoss) {
    enqueueStoryEvent(state, 'boss_intro', enemy.id);
  }

  addLog(
    state,
    'combat',
    `BATTLE BEGINS vs ${enemy.name}${enemy.isBoss ? ' [BOSS]' : ''} (${startHp}/${enemy.hp} HP${hpModNote}, Danger ${effectiveDanger}${dangerModNote})!`
  );
}

export function rollEnemyDangerDice(state) {
  if (state.phase !== 'battle' || !state.battle || state.battle.substep !== 'roll_danger') return false;
  const b = state.battle;
  const enemy = b.enemy;
  b.danger = getEffectiveEnemyDanger(state, enemy, b.alignmentMode);

  let rolls = [];
  for (let i = 0; i < b.danger; i++) rolls.push(rollDie('red'));

  // Infinite Purity: Red Blank dice are rerolled once!
  let purityInitialRolls = null;
  let purityRerolledIndices = [];
  if (enemy.id === 'infinite_purity') {
    purityInitialRolls = rolls.map(d => ({ ...d }));
    rolls = rolls.map((d, idx) => {
      if (d.face === 'blank') {
        purityRerolledIndices.push(idx);
        return { ...rollDie('red'), rerolled: true };
      }
      return d;
    });
    if (purityRerolledIndices.length > 0) {
      addLog(
        state,
        'combat',
        `Infinite Purity rerolls ${purityRerolledIndices.length} Red ${purityRerolledIndices.length === 1 ? 'Blank' : 'Blanks'}!`
      );
    }
  }

  b.redDice = rolls;
  b.dangerRollId = nextRollId(state);
  const doubles = rolls.filter(d => d.face === 'injury2').length;
  const singles = rolls.filter(d => d.face === 'injury').length;
  const injuries = doubles * 2 + singles;
  const blanks = rolls.filter(d => d.face === 'blank').length;
  const clawWord = injuries === 1 ? 'Claw' : 'Claws';
  const blankWord = blanks === 1 ? 'Blank' : 'Blanks';
  const clawDetail = doubles > 0 ? `${injuries} ${clawWord} (${doubles}× Double, ${singles}× Single)` : `${injuries} ${clawWord}`;
  addLog(
    state,
    'combat',
    `Round ${b.round}: ${enemy.name} rolls ${b.danger} Red ${b.danger === 1 ? 'die' : 'dice'} → ${clawDetail}, ${blanks} ${blankWord}.`
  );

  if (enemy.id === 'infinite_purity' && purityRerolledIndices.length > 0) {
    state.lastEnemyDangerSpecial = {
      specialId: nextRollId(state),
      rollId: b.dangerRollId,
      kind: 'infinite_purity',
      rerolledIndices: purityRerolledIndices,
      initialRedDice: purityInitialRolls,
      finalRedDice: rolls.map(d => ({ ...d })),
    };
  }

  // Enemy Red-Blank Triggers
  const n = getPlayerCount(state);
  const fiendThr = enemy.duoBlankThreshold ?? 3;
  if (enemy.id === 'eternal_demon' && blanks >= fiendThr) {
    const favorBefore = state.players.map(pl => pl.alignment);
    const targets = getClockwiseIndices(state, state.leaderIndex);
    addLog(state, 'warn', `Abyssal Fiend rolled ${blanks} Red ${blankWord}! All players lose 1 Grace!`);
    for (let i = 0; i < n; i++) deltaAlignment(state, i, -1, 'Abyssal Fiend');
    state.lastEnemyDangerSpecial = {
      specialId: nextRollId(state),
      rollId: b.dangerRollId,
      kind: 'eternal_demon',
      blanks,
      delta: -1,
      favorBefore,
      favorAfter: state.players.map(pl => pl.alignment),
      targets,
    };
  }
  const tyrantThr = enemy.duoBlankThreshold ?? 3;
  if (enemy.id === 'unjust_despot' && blanks >= tyrantThr) {
    const order = getClockwiseIndices(state, state.leaderIndex);
    const stolen = order
      .map(i => ({ playerIndex: i, count: Math.min(1, state.players[i].treasureHand.length) }))
      .filter(s => s.count > 0);
    const takenLog = [];
    for (const i of order) {
      const pl = state.players[i];
      if (pl.treasureHand.length > 0) {
        const lost = pl.treasureHand.pop();
        discardTreasureCard(state, lost);
        takenLog.push(`${pl.name} (${lost.name})`);
      }
    }
    addLog(
      state,
      'warn',
      takenLog.length > 0
        ? `Gilded Tyrant rolled ${blanks} Red ${blankWord}! Each player discards 1 held Treasure: ${takenLog.join(', ')}.`
        : `Gilded Tyrant rolled ${blanks} Red ${blankWord}! No held Treasures to seize.`
    );
    state.lastEnemyDangerSpecial = {
      specialId: nextRollId(state),
      rollId: b.dangerRollId,
      kind: 'unjust_despot',
      blanks,
      stolen,
    };
  }
  const redDragonThr = enemy.duoBlankThreshold ?? 4;
  if (enemy.id === 'red_dragon' && blanks >= redDragonThr) {
    const hpBefore = state.players.map(pl => pl.hp);
    const targets = getClockwiseIndices(state, state.leaderIndex)
      .filter(i => !state.players[i].knockedOut && state.players[i].hp > 0);
    addLog(state, 'warn', `Red Dragon rolled ${blanks} Red ${blankWord}! Fire breath hits everyone for 1 HP!`);
    for (let i = 0; i < n; i++) damagePlayer(state, i, 1, 'Red Dragon breath');
    state.lastRedDragonBreath = {
      breathId: nextRollId(state),
      rollId: b.dangerRollId,
      blanks,
      hpBefore,
      hpAfter: state.players.map(pl => pl.hp),
      targets,
    };
  }
  const vizirThr = enemy.duoBlankThreshold ?? 2;
  if (enemy.id === 'smarmy_vizir' && blanks >= vizirThr) {
    const beforeClasses = state.players.map(pl => ({
      id: pl.classId,
      name: getClassDef(pl)?.name || null,
    }));
    addLog(state, 'warn', `Smarmy Vizir rolled ${blanks} Red ${blankWord}! All players flip their Class cards!`);
    for (let i = 0; i < n; i++) flipPlayerClass(state, i, 'Smarmy Vizir');
    const order = getClockwiseIndices(state, state.leaderIndex);
    const flips = order
      .filter(i => Boolean(beforeClasses[i].id))
      .map(i => {
        const afterCls = getClassDef(state.players[i]);
        return {
          playerIndex: i,
          fromId: beforeClasses[i].id,
          fromName: beforeClasses[i].name,
          toId: state.players[i].classId,
          toName: afterCls?.name || beforeClasses[i].name,
          bouncedBack: beforeClasses[i].id === state.players[i].classId,
        };
      });
    state.lastEnemyDangerSpecial = {
      specialId: nextRollId(state),
      rollId: b.dangerRollId,
      kind: 'smarmy_vizir',
      blanks,
      flips,
    };
  }

  if (checkAllKnockedOut(state)) return true;

  // Assign rolled Red Claw DICE clockwise starting from Leader (Double Claws first, then Single Claws)
  b.pendingInjuries = Array(n).fill(0);
  b.pendingDice = Array.from({ length: n }, () => []);
  const doubleDice = [];
  const singleDice = [];
  rolls.forEach((d, i) => {
    if (d.face === 'injury2') doubleDice.push({ dieIdx: i, val: 2 });
    else if (d.face === 'injury') singleDice.push({ dieIdx: i, val: 1 });
  });

  const injuryAssignments = [];
  const aliveOrder = getClockwiseIndices(state, state.leaderIndex)
    .filter(idx => !state.players[idx].knockedOut);

  const stepSize =
    (enemy.id === 'voracious_wolves' || enemy.id === 'blue_dragon') && b.alignmentMode === 'dark' ? 2 : 1;
  b.injuryChunkSize = stepSize;
  b.injuryTwinTheme =
    stepSize === 2 ? (enemy.id === 'blue_dragon' ? 'lightning' : 'pack') : null;

  let pairGroupId = 0;
  const assignDie = (dieObj, playerIdx, forcedPairGroup = null, forcedPairSlot = 0) => {
    b.pendingDice[playerIdx].push(dieObj.val);
    b.pendingInjuries[playerIdx] += dieObj.val;
    if (dieObj.val === 2) {
      const grp = forcedPairGroup !== null ? forcedPairGroup : pairGroupId++;
      injuryAssignments.push({
        dieIdx: dieObj.dieIdx,
        playerIndex: playerIdx,
        pairGroup: grp,
        pairSlot: 0,
        isDouble: true,
      });
      injuryAssignments.push({
        dieIdx: dieObj.dieIdx,
        playerIndex: playerIdx,
        pairGroup: grp,
        pairSlot: 1,
        isDouble: true,
      });
    } else {
      injuryAssignments.push({
        dieIdx: dieObj.dieIdx,
        playerIndex: playerIdx,
        pairGroup: forcedPairGroup,
        pairSlot: forcedPairSlot,
        isDouble: false,
      });
    }
  };

  const isTank = idx => {
    const pl = state.players[idx];
    const cls = getClassDef(pl);
    return Boolean((cls && cls.injuryMod > 0) || (pl.equipment && pl.equipment.injuryMod > 0));
  };
  const isEvasive = idx => {
    const pl = state.players[idx];
    const cls = getClassDef(pl);
    return Boolean(cls && cls.injuryMod < 0);
  };

  const dealtInPass1 = new Set();

  // Step 1: Tanks (Soldier, Knight, Paladin, Shield — clockwise from Leader, non-stacking, max 1 Double Claw each, no double-dip in Pass 1!)
  const tankSoakers = [];
  for (const idx of aliveOrder) {
    if (doubleDice.length === 0) break;
    if (isTank(idx)) {
      assignDie(doubleDice.shift(), idx);
      dealtInPass1.add(idx);
      tankSoakers.push(state.players[idx].name);
    }
  }
  if (tankSoakers.length > 0) {
    addLog(state, 'combat', `Frontline soak: ${tankSoakers.join(', ')} claimed Double Claw dice first!`);
  }

  // Remaining queue: Double Claws first, then Single Claws.
  // Double Claws are always assigned 1 at a time (already 2 claws);
  // Voracious Wolves / Blue Dragon (Dreadwood) pair only Single Claw dice 2 at a time.
  const queue = [...doubleDice, ...singleDice];
  const takeChunkFromQueue = () => {
    if (queue.length === 0) return [];
    if (queue[0].val === 2) return [queue.shift()];
    if (stepSize === 2 && queue.length >= 2 && queue[0].val === 1 && queue[1].val === 1) {
      return [queue.shift(), queue.shift()];
    }
    return [queue.shift()];
  };

  // Step 2: Pass 1 clockwise from Leader for players not yet dealt a die (Archer/Sniper skips their first assignment if possible)
  const evasiveSkipped = new Set();
  for (const idx of aliveOrder) {
    if (queue.length === 0) break;
    if (dealtInPass1.has(idx)) continue;
    if (isEvasive(idx) && !evasiveSkipped.has(idx)) {
      evasiveSkipped.add(idx);
      continue;
    }
    const chunk = takeChunkFromQueue();
    const twinGrp = chunk.length === 2 && chunk[0].val === 1 && chunk[1].val === 1 ? pairGroupId++ : null;
    for (let k = 0; k < chunk.length; k++) {
      assignDie(chunk[k], idx, twinGrp, k);
    }
    dealtInPass1.add(idx);
  }

  // Step 3: Wrap-around Pass 2+ clockwise from Leader until all remaining Claw dice are assigned
  let cursor = 0;
  let safety = 0;
  while (queue.length > 0 && aliveOrder.length > 0 && safety < 50) {
    safety++;
    const idx = aliveOrder[cursor % aliveOrder.length];
    const chunk = takeChunkFromQueue();
    const twinGrp = chunk.length === 2 && chunk[0].val === 1 && chunk[1].val === 1 ? pairGroupId++ : null;
    for (let k = 0; k < chunk.length; k++) {
      assignDie(chunk[k], idx, twinGrp, k);
    }
    cursor++;
  }

  b.injuryAssignments = injuryAssignments;

  const assignSummary = aliveOrder
    .filter(i => b.pendingInjuries[i] > 0)
    .map(i => `${state.players[i].name}: ${b.pendingInjuries[i]}✕`)
    .join(', ');
  addLog(state, 'combat', `Pending Injuries assigned → ${assignSummary || 'None!'}`);

  b.initialInjuries = [...b.pendingInjuries];
  b.resolvedThisRound = Array(n).fill(false);
  b.attackerOrder = aliveOrder;
  b.attackerPos = 0;
  b.lastRoll = null;
  b.substep = 'attacker_prep';
  return true;
}

export function getPlayerAttackDicePool(state, playerIndex) {
  const p = state.players[playerIndex];
  const pool = { black: 1, blue: 0, amber: 0, purple: 0, red: 0 }; // Base 1 Black from Background

  // Blessed -> +1 Amber; Cursed -> +1 Red
  if (p.alignment === 3) pool.amber += 1;
  if (p.alignment === 1) pool.red += 1;

  // Class dice
  const cls = getClassDef(p);
  if (cls && cls.dice) {
    for (const [col, n] of Object.entries(cls.dice)) pool[col] = (pool[col] || 0) + n;
  }
  const pending = state.battle ? state.battle.pendingInjuries[playerIndex] : 0;
  if (cls && cls.id === 'berserker' && pending > 0) {
    pool.purple += 1;
  }

  // Equipment dice
  if (p.equipment && p.equipment.dice) {
    for (const [col, n] of Object.entries(p.equipment.dice)) pool[col] = (pool[col] || 0) + n;
  }

  // Companion dice
  if (p.companion && p.companion.companionDice) {
    for (const [col, n] of Object.entries(p.companion.companionDice)) pool[col] = (pool[col] || 0) + n;
  }

  // Rage Potion stacks
  if (state.battle && state.battle.rageStacks[playerIndex]) {
    pool.black += state.battle.rageStacks[playerIndex];
  }

  // Temporary next-attack bonus dice (Lighteater, Mahagin's Staff, Lady of the Night, Antihero, Firebrand)
  for (const [col, n] of Object.entries(p.nextAttackBonusDice || {})) {
    if (['black', 'blue', 'amber', 'purple', 'red'].includes(col) && typeof n === 'number' && n > 0) {
      pool[col] = (pool[col] || 0) + n;
    }
  }

  return pool;
}

export function rollActiveAttackerDice(state) {
  if (state.phase !== 'battle' || !state.battle || state.battle.substep !== 'attacker_prep') return false;
  const b = state.battle;
  const attackerIdx = b.attackerOrder[b.attackerPos];
  const p = state.players[attackerIdx];
  if (!p || p.knockedOut) {
    advanceBattleAttacker(state);
    return true;
  }

  const pool = getPlayerAttackDicePool(state, attackerIdx);
  const autoHits = p.nextAttackBonusDice.autoHits || 0;
  p.nextAttackBonusDice = {};

  let dice = [];
  for (const color of ['black', 'blue', 'amber', 'purple', 'red']) {
    for (let i = 0; i < (pool[color] || 0); i++) {
      dice.push(rollDie(color));
    }
  }

  b.lastRoll = {
    rollId: nextRollId(state),
    playerIndex: attackerIdx,
    dice,
    autoHits,
  };
  b.substep = 'post_roll';
  return true;
}

export function previewRollOutcome(state) {
  const b = state.battle;
  if (!b || !b.lastRoll) return null;
  const { playerIndex, dice, autoHits } = b.lastRoll;
  const p = state.players[playerIndex];
  const cls = getClassDef(p);
  const eq = p.equipment;

  const counts = {
    hitsByColor: { black: 0, blue: 0, amber: 0, purple: 0 },
    blanksByColor: { black: 0, blue: 0, amber: 0, purple: 0, red: 0 },
    totalHits: 0,
    totalBlocks: 0,
    redInjuries: 0,
  };

  for (const d of dice) {
    if (d.face === 'hit') {
      counts.hitsByColor[d.color]++;
      counts.totalHits++;
    } else if (d.face === 'block') {
      counts.totalBlocks++;
    } else if (d.face === 'blank') {
      counts.blanksByColor[d.color] = (counts.blanksByColor[d.color] || 0) + 1;
    } else if ((d.face === 'injury' || d.face === 'injury2') && d.color === 'red') {
      counts.redInjuries += d.face === 'injury2' ? 2 : 1;
    }
  }

  // Base hit damage + Equipment hit multipliers
  let hitDamage = autoHits || 0;
  for (const [col, n] of Object.entries(counts.hitsByColor)) {
    if (n === 0) continue;
    let perHit = 1;
    if (col === 'black' && eq && eq.id === 'gun') perHit = 2;
    if (col === 'blue' && eq && eq.id === 'rapier') perHit = 2;
    if (col === 'purple' && eq && eq.id === 'phantom_kings_crooked_steel') perHit = 3;
    hitDamage += n * perHit;
    if (eq && eq.id === 'twin_blades') hitDamage += 1; // First hit of each color +1
  }

  // Class Special Damage & Effects
  let classBonusDamage = 0;
  const triggers = [];
  const bb = counts.blanksByColor;

  if (cls) {
    if (cls.id === 'white_mage' && bb.amber >= 1 && bb.blue >= 1) {
      triggers.push({ kind: 'heal_all', amount: 1, text: 'Dawnmender: Amber+Blue blank → Party heals 1 HP!' });
    }
    if (cls.id === 'black_mage' && bb.purple >= 1 && bb.red >= 1) {
      classBonusDamage += 8;
      triggers.push({ kind: 'dmg', text: 'Duskweaver: Purple+Red blank → +8 damage!' });
    }
    if (cls.id === 'priest' && bb.amber >= 1) {
      triggers.push({ kind: 'priest_align', text: 'Priest: Amber blank → Another player gains 1 Grace!' });
    }
    if (cls.id === 'veteran' && counts.totalHits >= 1 && counts.totalBlocks >= 1) {
      classBonusDamage += 1;
      triggers.push({ kind: 'dmg', text: 'Veteran: Sword+Shield → +1 damage!' });
    }
    if (cls.id === 'oathbreaker' && bb.amber >= 1 && bb.red >= 1) {
      classBonusDamage += 4;
      triggers.push({ kind: 'oathbreaker_align', amount: 1, text: 'Oathbreaker: Amber+Red blank → +4 damage & gain 1 Grace!' });
    }
    if (cls.id === 'mage' && bb.blue >= 2) {
      triggers.push({ kind: 'mage_align', amount: 1, text: 'Mage: 2+ Blue blanks → Gain 1 Grace!' });
    }
    if (cls.id === 'blue_mage' && (bb.blue >= 2 || b.lastRoll?.blueMageBonusRolled)) {
      classBonusDamage += 3;
      triggers.push({
        kind: 'dmg',
        text: b.lastRoll?.blueMageBonusRolled
          ? 'Mystic: 2+ Blue blanks → +3 damage (bonus Blue die rolled)!'
          : 'Mystic: 2+ Blue blanks → +3 damage & roll an additional Blue die!',
      });
    }
    if (cls.id === 'soulflayer' && bb.blue >= 3) {
      classBonusDamage += 7;
      triggers.push({ kind: 'dmg', text: 'Soulflayer: 3+ Blue blanks → +7 damage!' });
    }
    if (cls.id === 'assassin' && bb.purple >= 1 && bb.black >= 1) {
      classBonusDamage += 3;
      triggers.push({ kind: 'dmg', text: 'Assassin: Purple+Black blank → +3 damage!' });
    }
    if (cls.id === 'dark_knight' && bb.red >= 1 && counts.totalHits > 0) {
      classBonusDamage += counts.totalHits;
      triggers.push({
        kind: 'dmg',
        text: `Dark Knight: Red blank → +${counts.totalHits} damage (+1 per hit)!`,
      });
    }
  }

  // Shield blocking (all statuses can block; Red attack-die ✕ adds Pending Injury to self unless ignored by Rogue/Cloak/Trick Room/Evasive)
  const effectiveBlocks = counts.totalBlocks;
  const ignoredRedInjuries = Math.min(counts.redInjuries, b.lastRoll.ignoredRedInjuries || 0);
  const effectiveRedInjuries = Math.max(0, counts.redInjuries - ignoredRedInjuries);
  const pendingInj = (b.pendingInjuries[playerIndex] || 0) + effectiveRedInjuries;
  const selfDamage = Math.max(0, pendingInj - effectiveBlocks);

  return {
    totalDamage: hitDamage + classBonusDamage,
    hitDamage,
    classBonusDamage,
    effectiveBlocks,
    pendingInj,
    redInjuries: effectiveRedInjuries,
    ignoredRedInjuries,
    selfDamage,
    triggers,
    blanksByColor: bb,
  };
}

export function getForcedExtraRollInfo(state) {
  if (state.phase !== 'battle' || !state.battle || state.battle.substep !== 'post_roll' || !state.battle.lastRoll) {
    return null;
  }
  const b = state.battle;
  const { playerIndex, dice } = b.lastRoll;
  const p = state.players[playerIndex];
  const cls = getClassDef(p);

  // Mystic: When you roll 2 blue blanks, deal 3 damage and roll an additional blue die
  if (cls && cls.id === 'blue_mage' && !b.lastRoll.blueMageBonusRolled) {
    const blueBlanks = dice.filter(d => d.color === 'blue' && d.face === 'blank').length;
    if (blueBlanks >= 2) {
      return {
        kind: 'blue_mage_bonus_blue',
        source: 'Mystic',
        dieColor: 'blue',
        buttonLabel: '✦ Mystic: Roll Additional Blue Die',
        buttonClass: 'btn-arcane',
        buttonTitle: '2+ Blue Blanks triggered! Roll 1 additional Blue die before resolving (+3 bonus damage).',
        bannerText: 'Mystic triggered (2+ Blue Blanks)! Roll your additional Blue die before resolving.',
      };
    }
  }

  return null;
}

export function resolveActiveAttackRoll(state) {
  if (state.phase !== 'battle' || !state.battle || state.battle.substep !== 'post_roll') return false;
  const b = state.battle;
  const { playerIndex, dice } = b.lastRoll;
  const p = state.players[playerIndex];

  // If a forced additional roll is pending (e.g. Mystic 2+ Blue Blanks), perform it right into the tray and stay in post_roll!
  const forcedExtra = getForcedExtraRollInfo(state);
  if (forcedExtra) {
    if (forcedExtra.kind === 'blue_mage_bonus_blue') {
      const startIdx = dice.length;
      const bonusBlue = { ...rollDie('blue'), bonusFromBlueMage: true };
      dice.push(bonusBlue);
      b.lastRoll.blueMageBonusRolled = true;
      b.lastRoll.extraRollId = nextRollId(state);
      b.lastRoll.extraRollStartIdx = startIdx;
      const totalBlueBlanks = dice.filter(d => d.color === 'blue' && d.face === 'blank').length;
      const outcomeHint =
        bonusBlue.face === 'hit'
          ? ' (+1 damage!)'
          : totalBlueBlanks >= 3
          ? ` (${totalBlueBlanks} Blue ${totalBlueBlanks === 1 ? 'Blank' : 'Blanks'} → will flip to Soulflayer on resolve!)`
          : '';
      addLog(
        state,
        'combat',
        `Mystic (2+ Blue Blanks): ${p.name} rolls an additional Blue die → ${bonusBlue.face.toUpperCase()}!${outcomeHint}`
      );
      return true;
    }
  }

  const out = previewRollOutcome(state);

  const rollDesc = dice.map(d => `${d.color[0].toUpperCase()}:${d.face}`).join(' ');
  addLog(
    state,
    'combat',
    `${p.name} attacks [${rollDesc}] → ${out.totalDamage} dmg, ${out.effectiveBlocks} ${out.effectiveBlocks === 1 ? 'block' : 'blocks'} vs ${out.pendingInj}✕.`
  );

  continueAttackTriggers(state, [...out.triggers], { playerIndex, out, rolledClassId: p.classId });
  return true;
}

function continueAttackTriggers(state, triggers, ctx) {
  const b = state.battle;
  if (!b) return;
  const { playerIndex } = ctx;
  const p = state.players[playerIndex];

  while (triggers.length > 0) {
    const tr = triggers.shift();
    if (tr.text) addLog(state, 'event', tr.text);

    if (tr.kind === 'heal_all') {
      for (let i = 0; i < getPlayerCount(state); i++) healPlayer(state, i, tr.amount, 'Dawnmender');
    } else if (tr.kind === 'priest_align') {
      const others = state.players.filter(pl => pl.index !== playerIndex);
      state.pendingPrompt = {
        type: 'combat_trigger_choice',
        triggerKind: 'priest_align',
        playerIndex,
        card: getClassDef(p),
        remainingTriggers: triggers,
        ctx,
        title: 'Priest (Amber Blank): Grant 1 Grace',
        subtitle: 'Choose another player to gain 1 Grace.',
        options: others.map(pl => ({
          id: `target_${pl.index}`,
          label: `${pl.name} (${statusLabel(pl.alignment)} → ${statusLabel(Math.min(3, pl.alignment + 1))})`,
          desc: `Current Grace: ${statusLabel(pl.alignment)}`,
        })),
      };
      return;
    } else if (tr.kind === 'mage_align') {
      deltaAlignment(state, playerIndex, tr.amount, 'Mage 2+ Blue Blanks');
    } else if (tr.kind === 'oathbreaker_align') {
      deltaAlignment(state, playerIndex, tr.amount, 'Oathbreaker Amber+Red Blank');
    }
  }

  finalizeAttackRoll(state, ctx);
}

function finalizeAttackRoll(state, ctx) {
  const b = state.battle;
  if (!b) return;
  const { playerIndex, out } = ctx;
  const p = state.players[playerIndex];
  const cls = getClassDef(p);

  // Record public attack resolution snapshot for Hit -> Enemy HP, Class Special -> Enemy Card, Block -> Pending Injury, and Unblocked Injury -> Player HP animations
  const enemyHpBefore = b.enemyHp;
  const enemyHpAfter = Math.max(0, b.enemyHp - out.totalDamage);
  const redInjuries = out.redInjuries || 0;
  const pendingBefore = (b.pendingInjuries[playerIndex] || 0) + redInjuries;
  const playerHpBefore = p.hp;
  const unblockedInjuries = enemyHpAfter > 0 && !p.knockedOut ? Math.max(0, pendingBefore - out.effectiveBlocks) : 0;
  const playerHpAfter = Math.max(0, playerHpBefore - unblockedInjuries);

  // Class post-roll flip triggers
  const bb = out.blanksByColor;
  if (cls) {
    if (cls.id === 'archer' && bb.amber >= 1 && bb.black >= 1) flipPlayerClass(state, playerIndex, 'Amber+Black blank');
    else if (cls.id === 'sniper') flipPlayerClass(state, playerIndex, 'After Sniper attack');
    else if (cls.id === 'bloodrager' && unblockedInjuries === 0) flipPlayerClass(state, playerIndex, 'Took no damage on Rampager attack');
    else if (cls.id === 'blue_mage' && bb.blue >= 3) flipPlayerClass(state, playerIndex, '3 Blue blanks');
    else if (cls.id === 'gambler' && bb.black >= 2) flipPlayerClass(state, playerIndex, '2 Black blanks');
    else if (cls.id === 'snake_eyes' && bb.black >= 1) flipPlayerClass(state, playerIndex, 'Black blank');
  }
  const eq = p.equipment || null;
  const twinColorsUsed = new Set();
  const rolledDiceSnap = (b.lastRoll?.dice || []).map((d, idx) => {
    let hitDmg = 0;
    let equipBonus = 0;
    let equipId = null;
    let equipName = null;
    if (d.face === 'hit') {
      hitDmg = 1;
      if (eq) {
        if (d.color === 'black' && eq.id === 'gun') {
          hitDmg = 2;
          equipBonus = 1;
          equipId = eq.id;
          equipName = eq.name;
        } else if (d.color === 'blue' && eq.id === 'rapier') {
          hitDmg = 2;
          equipBonus = 1;
          equipId = eq.id;
          equipName = eq.name;
        } else if (d.color === 'purple' && eq.id === 'phantom_kings_crooked_steel') {
          hitDmg = 3;
          equipBonus = 2;
          equipId = eq.id;
          equipName = eq.name;
        } else if (eq.id === 'twin_blades' && !twinColorsUsed.has(d.color)) {
          twinColorsUsed.add(d.color);
          hitDmg = 2;
          equipBonus = 1;
          equipId = eq.id;
          equipName = eq.name;
        }
      }
    }
    return {
      idx,
      color: d.color,
      face: d.face,
      hitDmg,
      equipBonus,
      equipId,
      equipName,
    };
  });

  let classSpecial = null;
  const fxCls = (ctx.rolledClassId && CLASS_BY_ID[ctx.rolledClassId]) || cls;
  if (out.classBonusDamage > 0 && fxCls) {
    const pickIndices = (predicate, limit) =>
      rolledDiceSnap.filter(predicate).slice(0, limit).map(d => d.idx);
    let diceIndices = [];
    if (fxCls.id === 'assassin') {
      diceIndices = [
        ...pickIndices(d => d.face === 'blank' && d.color === 'purple', 1),
        ...pickIndices(d => d.face === 'blank' && d.color === 'black', 1),
      ];
    } else if (fxCls.id === 'black_mage') {
      diceIndices = [
        ...pickIndices(d => d.face === 'blank' && d.color === 'purple', 1),
        ...pickIndices(d => d.face === 'blank' && d.color === 'red', 1),
      ];
    } else if (fxCls.id === 'oathbreaker') {
      diceIndices = [
        ...pickIndices(d => d.face === 'blank' && d.color === 'amber', 1),
        ...pickIndices(d => d.face === 'blank' && d.color === 'red', 1),
      ];
    } else if (fxCls.id === 'blue_mage') {
      diceIndices = pickIndices(d => d.face === 'blank' && d.color === 'blue', 2);
    } else if (fxCls.id === 'soulflayer') {
      diceIndices = pickIndices(d => d.face === 'blank' && d.color === 'blue', 3);
    } else if (fxCls.id === 'veteran') {
      diceIndices = [
        ...pickIndices(d => d.face === 'hit', 1),
        ...pickIndices(d => d.face === 'block', 1),
      ];
    }
    classSpecial = {
      classId: fxCls.id,
      className: fxCls.name,
      damage: out.classBonusDamage,
      doubled: false,
      label: out.triggers.find(t => t.kind === 'dmg' || t.kind === 'oathbreaker_align')?.text || `${fxCls.name} Special`,
      diceIndices,
    };
  }

  state.lastResolvedAttack = {
    resolveId: nextRollId(state),
    battleEnemyUid: b.enemy?.uid || b.enemy?.id || null,
    playerIndex,
    enemyHpBefore,
    enemyHpAfter,
    enemyMaxHp: b.enemyMaxHp,
    totalDamage: out.totalDamage,
    hitDamage: out.hitDamage,
    classBonusDamage: out.classBonusDamage,
    classSpecial,
    effectiveBlocks: out.effectiveBlocks,
    pendingBefore,
    redInjuries,
    canBlock: true,
    unblockedInjuries,
    playerHpBefore,
    playerHpAfter,
    dice: rolledDiceSnap,
  };

  // Apply damage to Enemy FIRST (Rulebook: if Enemy HP reaches 0, combat is over immediately!)
  b.enemyHp = enemyHpAfter;
  if (b.enemyHp <= 0) {
    if (p.companion?.id === 'warrior_princess_comp' || p.companion?.id === 'warrior_princess') {
      state.lastWarriorPrincessFinish = {
        id: nextRollId(state),
        attackerIndex: playerIndex,
        attackerName: p.name,
        enemy: { ...b.enemy },
        enemyMaxHp: b.enemyMaxHp,
      };
    }
    handleEnemyDefeated(state);
    return;
  }

  // Recompute self damage in case Dracip's Flute cancelled one of our own pending injuries!
  const remainingPending = (b.pendingInjuries[playerIndex] || 0) + redInjuries;
  const selfDmg = Math.max(0, remainingPending - out.effectiveBlocks);
  b.pendingInjuries[playerIndex] = 0;
  if (b.pendingDice) b.pendingDice[playerIndex] = [];
  if (b.resolvedThisRound) b.resolvedThisRound[playerIndex] = true;

  if (selfDmg > 0) {
    damagePlayer(state, playerIndex, selfDmg, `${b.enemy.name} attack`);
  } else if (remainingPending > 0) {
    addLog(
      state,
      'combat',
      remainingPending === 1
        ? `${p.name} blocked the Pending Injury!`
        : `${p.name} blocked all ${remainingPending} Pending Injuries!`
    );
  }

  if (checkAllKnockedOut(state)) return;

  advanceBattleAttacker(state);
}

function advanceBattleAttacker(state) {
  const b = state.battle;
  if (!b) return;
  b.lastRoll = null;
  b.attackerPos++;
  while (b.attackerPos < b.attackerOrder.length && state.players[b.attackerOrder[b.attackerPos]].knockedOut) {
    b.attackerPos++;
  }
  if (b.attackerPos >= b.attackerOrder.length) {
    b.round++;
    b.danger = getEffectiveEnemyDanger(state, b.enemy, b.alignmentMode);
    b.substep = 'roll_danger';
    b.redDice = [];
    b.dangerRollId = null;
    b.injuryAssignments = [];
    const n = getPlayerCount(state);
    b.resolvedThisRound = Array(n).fill(false);
    b.initialInjuries = Array(n).fill(0);
    addLog(state, 'combat', `--- Combat Round ${b.round} vs ${b.enemy.name} (${b.enemyHp}/${b.enemyMaxHp} HP) ---`);
  } else {
    b.substep = 'attacker_prep';
  }
}

function checkAllKnockedOut(state) {
  if (state.players.every(p => p.knockedOut)) {
    const enemy = state.battle.enemy;
    addLog(state, 'warn', `ALL ADVENTURERS KNOCKED OUT! ${enemy.name} escapes without rewards.`);
    state.battle = null;
    discardPathCard(state, enemy, 'Party Knocked Out');
    if (state.status === 'playing') {
      finishCurrentPathCard(state);
    }
    return true;
  }
  return false;
}

function handleEnemyDefeated(state) {
  const b = state.battle;
  const enemy = b.enemy;
  const mode = b.alignmentMode;
  const leaderIdx = state.leaderIndex;
  const revealerIdx = b.revealerIndex ?? state.activePlayerIndex;

  addLog(state, 'win', `VICTORY! ${enemy.name} is defeated!`);

  if (enemy.isBoss) {
    state.battle = null;
    state.winningBoss = { ...enemy };
    state.status = 'won';
    state.endReason = `You defeated the Boss ${enemy.name}, shattering The Convergence — YOU WIN!`;
    addLog(state, 'win', state.endReason);
    enqueueStoryEvent(state, 'boss_victory', enemy.id);
    return;
  }

  // Soldier -> Veteran upgrade on Dangerous enemy (base Danger >= 4, or Dreadwood Rabbit at 5 Danger)
  if ((enemy.baseDanger ?? enemy.danger) >= 4 || (enemy.id === 'rabbit' && mode === 'dark')) {
    for (const pl of state.players) {
      if (pl.classId === 'soldier') {
        flipPlayerClass(state, pl.index, `Defeated dangerous enemy (${enemy.name})`);
      }
    }
  }

  // Calculate rewards
  let maidenRewards = enemy.maidens || 0;
  let treasureRewards = enemy.treasures || 0;
  const isBanditGangLight = enemy.id === 'bandit_gang' && mode === 'light';
  const isOrcDark = enemy.id === 'orc' && mode === 'dark';

  if (enemy.id === 'angel' && mode === 'dark') {
    for (let i = 0; i < getPlayerCount(state); i++) deltaAlignment(state, i, -1, 'Defeated Angel (Dreadwood)');
    treasureRewards += 4;
  }
  if (isBanditGangLight) {
    const rev = state.players[revealerIdx];
    const favorBefore = rev.alignment;
    deltaAlignment(state, revealerIdx, 1, 'Bandit Gang (King\'s Road)');
    recordEnemyFx(state, {
      kind: 'light_blessing',
      enemyId: 'bandit_gang',
      enemyName: 'Bandit Gang',
      playerIndex: revealerIdx,
      favorBefore,
      favorAfter: rev.alignment,
      label: `☀ ${rev.name.toUpperCase()} +1 GRACE!`,
    });
  }
  if (['bandit', 'bandit_gang', 'rabbit'].includes(enemy.id) && mode === 'dark') {
    const extraT = enemy.id === 'bandit_gang' ? 2 : 1;
    treasureRewards += extraT;
    addLog(state, 'event', `${enemy.name} (Dreadwood): +${extraT} bonus ${extraT === 1 ? 'Treasure' : 'Treasures'}!`);
  }
  if (enemy.id === 'rabbit') {
    const hpBefore = state.players.map(pl => pl.hp);
    const targets = [];
    for (let i = 0; i < getPlayerCount(state); i++) {
      const gained = healPlayer(state, i, 1, 'Rabbit defeated');
      if (gained > 0) targets.push(i);
    }
    recordEnemyFx(state, {
      kind: 'rabbit_heal',
      enemyId: 'rabbit',
      enemyName: 'Rabbit',
      targets,
      hpBefore,
      hpAfter: state.players.map(pl => pl.hp),
    });
  }

  // Reward Maidens: fewest Maidens in hand first (ties clockwise from Leader), skipping hand limit (1); overflow → Camp!
  for (let m = 0; m < maidenRewards; m++) {
    const card = drawFromMaidenDeck(state);
    if (!card) break;
    const eligible = getClockwiseIndices(state, leaderIdx)
      .map(i => state.players[i])
      .filter(pl => pl.maidenHand.length < 1)
      .sort((a, b) => a.maidenHand.length - b.maidenHand.length);
    if (eligible.length > 0) {
      const pl = eligible[0];
      pl.maidenHand.push(card);
      addLog(state, 'event', `Reward: ${pl.name} receives a Maiden card.`);
    } else {
      addMaidenToCamp(state, card, `Overflow reward from ${enemy.name}`);
      if (state.status !== 'playing') return;
    }
  }

  // Reward Treasures: fewest Treasures in hand first (ties clockwise from Leader), skipping hand limit (2); overflow discarded!
  for (let t = 0; t < treasureRewards; t++) {
    const card = drawFromTreasureDeck(state);
    if (!card) break;
    const eligible = getClockwiseIndices(state, leaderIdx)
      .map(i => state.players[i])
      .filter(pl => pl.treasureHand.length < 2)
      .sort((a, b) => a.treasureHand.length - b.treasureHand.length);
    if (eligible.length > 0) {
      const pl = eligible[0];
      pl.treasureHand.push(card);
      addLog(state, 'event', `Reward: ${pl.name} receives a Treasure card.`);
    } else {
      state.treasureDiscard.push(card);
      addLog(state, 'system', `Overflow Treasure (${card.name}) discarded (all hands full).`);
    }
  }

  state.battle = null;

  // Special Enemy-as-Reward Prompts: keep physical enemy card out of pathDiscard while recruitment is offered!
  if (enemy.id === 'living_weapon') {
    state.pendingPrompt = {
      type: 'battle_reward_choice',
      rewardKind: 'living_weapon',
      playerIndex: leaderIdx,
      card: enemy,
      title: 'Living Weapon Defeated!',
      subtitle: 'Anyone may immediately equip Living Weapon (+1 Black, +1 Blue).',
      options: [
        ...state.players.map(pl => ({
          id: `equip_${pl.index}`,
          label: fixYouGrammar(`${pl.name} equips Living Weapon`),
          desc: pl.equipment ? `Replaces ${pl.equipment.name}` : 'Empty Equipment slot',
        })),
        { id: 'skip', label: 'No One', desc: 'Leave Living Weapon behind.' },
      ],
    };
    return;
  }

  if (enemy.id === 'warrior_princess') {
    const eligible = state.players.filter(pl => !pl.companion);
    if (eligible.length > 0) {
      state.pendingPrompt = {
        type: 'battle_reward_choice',
        rewardKind: 'warrior_princess',
        playerIndex: leaderIdx,
        card: enemy,
        title: 'Warrior Princess Defeated!',
        subtitle: 'Any player without a Companion may recruit Warrior Princess (+1 Black, +1 Blue).',
        options: [
          ...eligible.map(pl => ({
            id: `comp_${pl.index}`,
            label: fixYouGrammar(`${pl.name} recruits Warrior Princess`),
            desc: '+1 Black die and +1 Blue die to attack rolls.',
          })),
          { id: 'skip', label: 'No One', desc: 'Leave her behind.' },
        ],
      };
      return;
    }
  }

  state.pathDiscard.push(enemy);

  // Orc (Dreadwood): Leader searches Treasure Deck for an Equipment of their choice
  if (isOrcDark) {
    const equips = state.treasureDeck.filter(t => t.type === 'Equipment');
    if (equips.length > 0) {
      state.pendingPrompt = {
        type: 'battle_reward_choice',
        rewardKind: 'orc_equipment',
        playerIndex: leaderIdx,
        card: enemy,
        title: 'Orc (Dreadwood): Search Treasure Deck for an Equipment',
        subtitle: 'Choose an Equipment card from the Treasure Deck (deck will shuffle afterwards).',
        options: [
          ...equips.map(eq => ({
            id: `pick_${eq.uid}`,
            label: eq.name,
            desc: eq.effect,
          })),
          { id: 'skip', label: 'Take None', desc: 'Leave Treasure Deck unchanged.' },
        ],
      };
      return;
    }
  }

  finishCurrentPathCard(state);
}

/**
 * Creates a ready-to-roll battle gamestate where Seat 0 ("You") has the Warrior Princess
 * as Companion and faces a 1-HP enemy so a single attack roll triggers the finishing-blow screen.
 */
export function createWarriorPrincessTestGame({ enemyId = 'red_dragon', road = 'light' } = {}) {
  const state = createInitialGame({ humanBackgroundId: 'heroic' });
  const enemyDef = ENEMY_DEFS.find(e => e.id === enemyId) || ENEMY_DEFS.find(e => e.id === 'red_dragon') || ENEMY_DEFS[0];
  const nextDef = ENEMY_DEFS.find(e => e.id === 'orc') || ENEMY_DEFS[0];
  const twinBlades = TREASURE_DEFS.find(t => t.id === 'twin_blades');
  const loadedDie = TREASURE_DEFS.find(t => t.id === 'loaded_die');

  const p0 = state.players[0];
  p0.classId = 'knight';
  p0.alignment = 3; // 2 Grace (+1 Amber die)
  p0.companion = { ...SPECIAL_WARRIOR_PRINCESS_COMP, uid: 'wp_test_comp' };
  p0.companionLocked = false;
  if (twinBlades) p0.equipment = { ...twinBlades, uid: 'wp_test_equip' };
  if (loadedDie) p0.treasureHand = [{ ...loadedDie, uid: 'wp_test_loaded' }];

  const enemyCard = { ...enemyDef, uid: 'wp_test_enemy' };
  const nextCard = { ...nextDef, uid: 'wp_test_next' };

  state.turnNumber = 2;
  state.leaderIndex = 0;
  state.activePlayerIndex = 0;
  state.chosenPath = road === 'dark' ? 'dark' : 'light';
  state.activePath = [
    { card: enemyCard, faceUp: true, resolved: false },
    { card: nextCard, faceUp: true, resolved: false },
  ];
  state.pathProgress = 0;

  beginBattleState(state, enemyCard, state.chosenPath);
  state.storyQueue = [];
  state.battle.enemyHp = 1;
  state.battle.substep = 'attacker_prep';
  state.battle.attackerOrder = state.players.map(pl => pl.index);
  state.battle.attackerPos = 0;
  state.battle.pendingInjuries = state.players.map(() => 0);
  state.battle.initialInjuries = state.players.map(() => 0);
  state.battle.resolvedThisRound = state.players.map(() => false);
  state.battle.lastRoll = null;

  addLog(
    state,
    'combat',
    `Test Scenario: Warrior Princess Finishing Blow — ${enemyCard.name} has 1/${enemyCard.hp} HP left. Roll Attack to trigger the kill screen!`
  );
  return state;
}

