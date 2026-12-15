// Pathmaker Core Rules Engine
// Implements the Dec 6, 2026 Rulebook + First 7 Tabs of the Master Spreadsheet

import {
  BACKGROUNDS,
  CLASS_BY_ID,
  CLASS_PAIRS,
  CLASS_PAIR_BY_FACE,
  DICE_DEFS,
  SPECIAL_LIVING_WEAPON_EQUIP,
  SPECIAL_WARRIOR_PRINCESS_COMP,
  buildMaidenDeck,
  buildPathDeck,
  buildTreasureDeck,
  rollDie,
  shuffle,
} from '../data/cards.js';

const BOT_NAMES = ['Rowan', 'Elara', 'Thorne'];

export function createInitialGame({
  humanName = 'You',
  humanBackgroundId = null,
  seatModes = ['human', 'bot', 'bot', 'bot'],
  seatNames = null,
  seatBackgroundIds = null,
} = {}) {
  const bgs = shuffle(BACKGROUNDS);
  const usedIds = new Set();
  const chosenBgs = [0, 1, 2, 3].map(idx => {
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

  const players = [0, 1, 2, 3].map(idx => ({
    index: idx,
    name:
      (Array.isArray(seatNames) && seatNames[idx]) ||
      (idx === 0 ? humanName : BOT_NAMES[idx - 1]),
    isBot: seatModes[idx] === 'bot',
    portrait: `assets/players/p${idx + 1}.webp`,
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

  const state = {
    status: 'playing', // 'playing' | 'won' | 'lost'
    endReason: '',
    turnNumber: 1,
    leaderIndex: 0,
    activePlayerIndex: 0,
    phase: 'placement', // 'placement' (Mapping) | 'voting' (Travel Vote) | 'pathing' (Travel) | 'battle' (Battle)
    leaderPlacedMain1: false,
    leaderPlacedDest: false,
    maidenPlayedThisTurn: false,

    // Decks & Discards
    pathDeck: buildPathDeck(),
    pathDiscard: [],
    maidenDeck: buildMaidenDeck(),
    maidenDiscard: [],
    treasureDeck: buildTreasureDeck(),
    treasureDiscard: [],

    // Board Areas (Converging 5-Card Map)
    mainRoad: [null, null, null], // slot 0 is FACE UP (Leader); slots 1 & 2 face-down
    shortcut: [null], // slot 0 is face-down
    destination: null, // FACE UP (Leader), shared by both routes
    camp: [], // face-down Maiden cards; triggers reveal at 4
    escapedBosses: [], // 3 = lose

    // Voting & Travel
    votes: [null, null, null, null], // 'main' | 'shortcut'
    voteReasons: ['', '', '', ''],
    chosenPath: null, // 'main' | 'shortcut'
    activePath: [], // 4 slots for Main Road or 2 slots for Shortcut (Destination always last)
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

  addLog(state, 'system', 'A new journey begins! 4 Adventurers gather with 4 HP, Neutral Status, 3 Path cards, 1 starting Treasure each, and 1 mystery Maiden in Camp.');
  for (const p of state.players) {
    const t = drawFromTreasureDeck(state);
    if (t) p.treasureHand.push(t);
  }
  const setupMaiden = drawFromMaidenDeck(state);
  if (setupMaiden) addMaidenToCamp(state, setupMaiden, 'Setup');
  for (let i = 0; i < 4; i++) {
    drawPathToHandLimit(state, i);
  }
  return state;
}

export function addLog(state, kind, text, aiReason = null) {
  state.log.unshift({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind, // 'system' | 'phase' | 'combat' | 'event' | 'bot' | 'win' | 'lose' | 'warn'
    text,
    aiReason,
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
    // Recycle non-boss discarded path cards so playtest never softlocks
    const recyclable = state.pathDiscard.filter(c => !c.isBoss);
    if (recyclable.length === 0) return null;
    state.pathDeck = shuffle(recyclable);
    state.pathDiscard = state.pathDiscard.filter(c => c.isBoss);
    addLog(state, 'system', `Path Deck depleted — reshuffled ${state.pathDeck.length} discarded Path cards.`);
  }
  return state.pathDeck.pop() || null;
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
    if (state.maidenDiscard.length === 0) return null;
    state.maidenDeck = shuffle(state.maidenDiscard);
    state.maidenDiscard = [];
    addLog(state, 'system', `Maiden Deck reshuffled (${state.maidenDeck.length} cards).`);
  }
  return state.maidenDeck.pop() || null;
}

export function drawFromTreasureDeck(state) {
  if (state.treasureDeck.length === 0) {
    if (state.treasureDiscard.length === 0) return null;
    state.treasureDeck = shuffle(state.treasureDiscard);
    state.treasureDiscard = [];
    addLog(state, 'system', `Treasure Deck reshuffled (${state.treasureDeck.length} cards).`);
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
      `BOSS ESCAPED! ${card.name} enters Escaped Bosses (${state.escapedBosses.length}/3)${reason ? ` — ${reason}` : ''}.`
    );
    if (state.escapedBosses.length >= 3 && state.status === 'playing') {
      state.status = 'lost';
      state.endReason = `3 Bosses escaped (${state.escapedBosses.map(b => b.name).join(', ')}). The Realm sinks into darkness.`;
      addLog(state, 'lose', state.endReason);
    }
  } else {
    state.pathDiscard.push(card);
  }
}

// ---------- ALIGNMENT, HP, CLASS, MAIDEN, TREASURE HELPERS ----------

export function getClassDef(player) {
  return player.classId ? CLASS_BY_ID[player.classId] : null;
}

export function statusLabel(val) {
  return val === 3 ? 'Blessed' : val === 1 ? 'Cursed' : 'Neutral';
}

export function setPlayerAlignment(state, playerIndex, newVal, reason = '') {
  const p = state.players[playerIndex];
  const clamped = Math.max(1, Math.min(3, newVal));
  if (clamped === p.alignment) return;
  const old = p.alignment;
  p.alignment = clamped;
  addLog(state, 'system', `${p.name}'s Status changes ${statusLabel(old)} → ${statusLabel(clamped)}${reason ? ` (${reason})` : ''}.`);
  checkAlignmentTriggers(state, playerIndex);
}

export function deltaAlignment(state, playerIndex, delta, reason = '') {
  const p = state.players[playerIndex];
  setPlayerAlignment(state, playerIndex, p.alignment + delta, reason);
}

export function checkAlignmentTriggers(state, playerIndex) {
  const p = state.players[playerIndex];
  // Ring of Protection: When Cursed, discard this card and Bless yourself twice
  if (p.alignment === 1 && p.equipment && p.equipment.id === 'ring_of_protection') {
    const ring = p.equipment;
    p.equipment = null;
    state.treasureDiscard.push(ring);
    addLog(state, 'event', `${p.name}'s Ring of Protection shatters to break the Curse — Blessed!`);
    p.alignment = 3;
  }

  // Class status / state flip checks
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
    (cls.id === 'rogue' && p.alignment === 1) ||
    (cls.id === 'undead' && (p.alignment >= 2 || p.knockedOut))
  ) {
    const condReason =
      cls.id === 'undead' && p.knockedOut ? 'Knocked Out condition met' : `${statusLabel(p.alignment)} condition met`;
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
  addLog(state, 'event', `${p.name}'s Class flips: ${cls.name} → ${next.name}${reason ? ` (${reason})` : ''}!`);
  if (checkTriggers) {
    checkAlignmentTriggers(state, playerIndex);
  }
  return true;
}

export function grantPlayerClass(state, playerIndex, targetClassId, force = false) {
  const p = state.players[playerIndex];
  const curCls = getClassDef(p);
  if (curCls && curCls.id === 'undead' && !force) {
    addLog(state, 'warn', `${p.name} is Undead and cannot change classes!`);
    return false;
  }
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
  addLog(state, 'event', `${p.name} equips Class: ${target.name} (${target.category}).`);
  checkAlignmentTriggers(state, playerIndex);
  return true;
}

export function healPlayer(state, playerIndex, amount, reason = '') {
  const p = state.players[playerIndex];
  if (p.classId === 'undead') {
    addLog(state, 'warn', `${p.name} is Undead and cannot recover hit points.`);
    return 0;
  }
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
        label: '☾ Cursed!',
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
          label: '🍄 Cursed!',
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
          label: '🍄 Blessed!',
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
  // Dark Acolyte special: If K.O.d, restore all HP, Curse yourself twice, change class to Undead
  if (p.classId === 'dark_acolyte') {
    p.hp = p.maxHp;
    p.knockedOut = false;
    addLog(state, 'event', `${p.name}'s Dark Acolyte triggers on K.O.! Restores full HP, Cursed twice, and becomes Undead!`);
    deltaAlignment(state, playerIndex, -2, 'Dark Acolyte revival');
    grantPlayerClass(state, playerIndex, 'undead', true);
    return;
  }

  addLog(state, 'warn', `${p.name} is KNOCKED OUT! Discards hand and companion.`);

  // Undead flip on KO
  if (p.classId === 'undead') {
    flipPlayerClass(state, playerIndex, 'Knocked Out');
  }

  // Discard companion (unless permanent like Mary Sue / Wedding Ring)
  if (p.companion && !p.companion.permanentCompanion && !p.companionLocked) {
    const comp = p.companion;
    p.companion = null;
    discardCompanionCard(state, playerIndex, comp, false);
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
    for (let i = 0; i < 4; i++) damagePlayer(state, i, 1, 'Old Witch discarded');
  } else if (maiden.id === 'swamp_witch') {
    addLog(state, 'warn', `Swamp Witch discard penalty! ${p.name} is Cursed twice.`);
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
    cards: revealed.map(m => ({ ...m })),
    witchCount: witches.length,
    endedGame,
    outcome: witches.length === 0 ? 'won' : witches.length >= 2 ? 'lost' : 'wiped',
  };

  if (witches.length === 0) {
    state.status = 'won';
    state.endReason = `Camp Revealed (4/4): ${names} — 0 Witches! You rescued 4 Maidens and WON the game!`;
    addLog(state, 'win', state.endReason);
  } else if (witches.length >= 2) {
    state.status = 'lost';
    state.endReason = `Camp Revealed (4/4): ${names} — ${witches.length} Witches infiltrated the Camp! You LOSE!`;
    addLog(state, 'lose', state.endReason);
  } else {
    addLog(state, 'warn', `Camp Revealed (4/4): ${names} — 1 Witch found! All 4 Camp cards are discarded.`);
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

// ---------- PHASE 1: MAPPING (CONVERGING 5-CARD BOARD) ----------

export function getRouteLabel(routeKey) {
  if (routeKey === 'main') return 'Main Road';
  if (routeKey === 'shortcut') return 'Shortcut';
  if (routeKey === 'dest') return 'Destination';
  return String(routeKey || '');
}

export function getActivePathSlotLabel(state, slotIndex) {
  const len = state.activePath?.length || 0;
  if (len > 0 && slotIndex === len - 1) return 'Destination';
  if (state.chosenPath === 'shortcut') return 'Shortcut';
  return `Main Road Slot ${slotIndex + 1}`;
}

export function placePathCard(state, playerIndex, cardUid, pathKey, slotIndex = 0) {
  if (state.status !== 'playing' || state.phase !== 'placement') return false;
  if (playerIndex !== state.activePlayerIndex) return false;

  const p = state.players[playerIndex];
  const cardIdx = p.pathHand.findIndex(c => c.uid === cardUid);
  if (cardIdx < 0) return false;

  const isLeader = playerIndex === state.leaderIndex;
  let faceUp = false;
  let knowledgeKey = '';
  let slotLabel = '';

  if (isLeader) {
    // Leader places 2 FACE-UP cards: Main Road Slot 1 and Destination
    if (pathKey === 'main' && slotIndex === 0) {
      if (state.leaderPlacedMain1 || state.mainRoad[0] !== null) return false;
      faceUp = true;
      knowledgeKey = 'main:0';
      slotLabel = 'Main Road Slot 1';
    } else if (pathKey === 'dest' && slotIndex === 0) {
      if (state.leaderPlacedDest || state.destination !== null) return false;
      faceUp = true;
      knowledgeKey = 'dest:0';
      slotLabel = 'Destination';
    } else {
      return false;
    }
  } else {
    // Players 2, 3, 4 each place 1 FACE-DOWN card into any open hidden space (Main 2, Main 3, or Shortcut)
    if (pathKey === 'main' && (slotIndex === 1 || slotIndex === 2)) {
      if (state.mainRoad[slotIndex] !== null) return false;
      faceUp = false;
      knowledgeKey = `main:${slotIndex}`;
      slotLabel = `Main Road Slot ${slotIndex + 1}`;
    } else if (pathKey === 'shortcut' && slotIndex === 0) {
      if (state.shortcut[0] !== null) return false;
      faceUp = false;
      knowledgeKey = 'shortcut:0';
      slotLabel = 'Shortcut';
    } else {
      return false;
    }
  }

  const [card] = p.pathHand.splice(cardIdx, 1);
  const slotObj = {
    card,
    faceUp,
    placedBy: playerIndex,
    resolved: false,
  };

  if (pathKey === 'main') {
    state.mainRoad[slotIndex] = slotObj;
    if (isLeader && slotIndex === 0) state.leaderPlacedMain1 = true;
  } else if (pathKey === 'shortcut') {
    state.shortcut[0] = slotObj;
  } else if (pathKey === 'dest') {
    state.destination = slotObj;
    if (isLeader) state.leaderPlacedDest = true;
  }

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
    `${p.name} placed ${faceUp ? card.name + ' (FACE-UP)' : 'a face-down card'} on ${slotLabel}.`
  );

  // Determine whether this player's Mapping turn is complete
  const turnFinished = isLeader
    ? (state.leaderPlacedMain1 && state.leaderPlacedDest) || p.pathHand.length === 0
    : true;

  if (turnFinished) {
    // Immediately redraw back up to 3 Path cards so the player can plan ahead
    drawPathToHandLimit(state, playerIndex);

    const mapFull =
      state.mainRoad.every(s => s !== null) &&
      state.shortcut[0] !== null &&
      state.destination !== null;

    if (mapFull) {
      state.phase = 'voting';
      state.votes = [null, null, null, null];
      state.voteReasons = ['', '', '', ''];
      addLog(
        state,
        'phase',
        `The Map is complete! Entering Travel Vote — point to Main Road or Shortcut (Leader ${state.players[state.leaderIndex].name} breaks ties).`
      );
    } else {
      state.activePlayerIndex = (state.activePlayerIndex + 1) % 4;
      // Safety top-up if the next player is below 3 Path cards
      drawPathToHandLimit(state, state.activePlayerIndex);
    }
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

function resolvePathVote(state) {
  const countMain = state.votes.filter(v => v === 'main').length;
  const countShort = state.votes.filter(v => v === 'shortcut').length;
  let winner = 'main';
  let tieBreak = '';
  if (countMain > countShort) winner = 'main';
  else if (countShort > countMain) winner = 'shortcut';
  else {
    winner = state.votes[state.leaderIndex];
    tieBreak = ` (Tie broken by Leader ${state.players[state.leaderIndex].name})`;
  }

  state.chosenPath = winner;
  const loserLabel = winner === 'main' ? 'Shortcut' : 'Main Road';
  const discardedArr = winner === 'main' ? [state.shortcut[0]] : [...state.mainRoad];
  const chosenArr =
    winner === 'main'
      ? [...state.mainRoad, state.destination]
      : [state.shortcut[0], state.destination];

  addLog(
    state,
    'phase',
    `Party takes ${getRouteLabel(winner)} (${countMain}–${countShort})${tieBreak}! Discarding ${loserLabel} — Destination remains ahead.`
  );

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
}

// ---------- START-OF-TURN & PLAYER ACTIONS ----------

export function equipTreasureFromHand(state, playerIndex, treasureUid) {
  if (state.status !== 'playing' || state.phase === 'battle') return false;
  const p = state.players[playerIndex];
  const idx = p.treasureHand.findIndex(t => t.uid === treasureUid && t.type === 'Equipment');
  if (idx < 0) return false;
  const [eq] = p.treasureHand.splice(idx, 1);
  if (p.equipment) {
    const old = p.equipment;
    discardTreasureCard(state, old);
    addLog(state, 'event', `${p.name} replaces ${old.name} with ${eq.name}.`);
  } else {
    addLog(state, 'event', `${p.name} equips ${eq.name}.`);
  }
  p.equipment = eq;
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
        addLog(state, 'combat', `Barmaid flips ${flipped} rolled dice to HIT!`);
      } else {
        p.nextAttackBonusDice.autoHits = (p.nextAttackBonusDice.autoHits || 0) + 2;
        addLog(state, 'event', `Barmaid readies +2 auto-hits on ${p.name}'s next attack!`);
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
      addLog(state, 'event', `${p.name}'s Background (${p.background.name}) is refreshed!`);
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
        // Triggered inside Tropical Paradise group prompt: auto-reveal up to 2 face-down Camp/Path cards safely
        let flipped = 0;
        for (let i = 0; i < state.camp.length && flipped < 2; i++) {
          const m = state.camp[i];
          if (!m.faceUpInCamp) {
            m.faceUpInCamp = true;
            flipped++;
            addLog(state, m.isWitch ? 'warn' : 'event', `Fortuneteller reveals Camp Slot ${i + 1} → ${m.name}${m.isWitch ? ' [WITCH!]' : ' (Safe)'}!`);
          }
        }
        const startSlot = state.pathSubstep === 'prep' ? state.pathProgress : state.pathProgress + 1;
        for (let i = startSlot; i < state.activePath.length && flipped < 2; i++) {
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
        openFortunetellerPrompt(state, playerIndex, maiden, 2);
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
          desc: `Placed by ${state.players[sl.placedBy].name}.`,
        });
      }
    }
  } else {
    for (let i = 0; i < (state.mainRoad || []).length; i++) {
      const sl = state.mainRoad[i];
      if (sl && !sl.faceUp) {
        options.push({
          id: `main_${i}`,
          label: `Turn Main Road Slot ${i + 1} Face Up`,
          desc: `Placed by ${state.players[sl.placedBy].name}.`,
        });
      }
    }
    const sc = state.shortcut?.[0];
    if (sc && !sc.faceUp) {
      options.push({
        id: 'shortcut_0',
        label: 'Turn Shortcut Face Up',
        desc: `Placed by ${state.players[sc.placedBy].name}.`,
      });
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
    const enemy = state.battle.enemy;
    state.battle = null;
    addLog(state, 'event', `${p.name} throws a Smoke Bomb! Encounter with ${enemy.name} ends.`);
    discardPathCard(state, enemy, 'Smoke Bomb');
    if (state.status !== 'playing') return true;
    const rewardType = targetArg || (p.maidenHand.length === 0 ? 'maiden' : 'treasure');
    if (rewardType === 'maiden') {
      const m = drawFromMaidenDeck(state);
      if (m) {
        if (p.maidenHand.length < 1) p.maidenHand.push(m);
        else addMaidenToCamp(state, m, 'Smoke Bomb overflow');
        addLog(state, 'event', `${p.name} receives 1 Maiden from Smoke Bomb.`);
      }
    } else {
      const t = drawFromTreasureDeck(state);
      if (t) {
        if (p.treasureHand.length < 2) p.treasureHand.push(t);
        else state.treasureDiscard.push(t);
        addLog(state, 'event', `${p.name} receives 1 Treasure from Smoke Bomb.`);
      }
    }
    if (state.status === 'playing') finishCurrentPathCard(state);
    return true;
  }

  if (item.id === 'potion') {
    const targetIdx = typeof targetArg === 'number' ? targetArg : playerIndex;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    healPlayer(state, targetIdx, 4, `${p.name}'s Potion`);
    return true;
  }

  if (item.id === 'forgiving_tablet') {
    const targetIdx = typeof targetArg === 'number' ? targetArg : playerIndex;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    deltaAlignment(state, targetIdx, 1, `${p.name}'s Forgiving Tablet`);
    return true;
  }

  if (item.id === 'bottled_favor') {
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    deltaAlignment(state, playerIndex, 2, 'Bottled Favor');
    return true;
  }

  if (item.id === 'rage_potion') {
    if (state.phase !== 'battle' || !state.battle) return false;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    state.battle.rageStacks[playerIndex] = (state.battle.rageStacks[playerIndex] || 0) + 1;
    addLog(state, 'combat', `${p.name} drinks a Rage Potion! +1 Black die for the rest of this battle.`);
    return true;
  }

  if (item.id === 'trick_room') {
    if (state.phase !== 'battle' || !state.battle) return false;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    state.battle.pendingInjuries = [0, 0, 0, 0];
    state.battle.pendingDice = [[], [], [], []];
    addLog(state, 'combat', `${p.name} triggers Trick Room! All Pending Injuries are removed!`);
    return true;
  }

  if (item.id === 'wedding_ring') {
    if (!p.companion) return false;
    p.treasureHand.splice(idx, 1);
    state.treasureDiscard.push(item);
    p.companionLocked = true;
    addLog(state, 'event', `${p.name} slips on the Wedding Ring! ${p.companion.name} can never be removed or replaced.`);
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
    p.background.used = true;
    deltaAlignment(state, playerIndex, 2, 'Heroic Background');
    return true;
  }
  if (id === 'wizard') {
    const targetIdx = typeof targetArg === 'number' ? targetArg : playerIndex;
    p.background.used = true;
    healPlayer(state, targetIdx, 4, `${p.name}'s Wizard Background`);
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
    p.nextAttackBonusDice.yellow = (p.nextAttackBonusDice.yellow || 0) + 3;
    addLog(state, 'combat', `${p.name} activates Firebrand Background! +3 Yellow dice on this attack!`);
    return true;
  }
  if (id === 'evasive') {
    p.background.used = true;
    let cleared = 0;
    if (state.phase === 'battle' && state.battle && (state.battle.pendingInjuries[playerIndex] || 0) > 0) {
      cleared = state.battle.pendingInjuries[playerIndex];
      state.battle.pendingInjuries[playerIndex] = 0;
      if (state.battle.pendingDice) state.battle.pendingDice[playerIndex] = [];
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
  p.nextAttackBonusDice.purple = (p.nextAttackBonusDice.purple || 0) + 2;
  p.nextAttackBonusDice.lighteaterUsed = true;
  addLog(state, 'combat', `${p.name} feeds Lighteater (Curse) → +2 Purple dice!`);
  return true;
}

export function useMahaginsStaff(state, playerIndex) {
  const p = state.players[playerIndex];
  if (state.phase !== 'battle' || !state.battle || !p.equipment || p.equipment.id !== 'mahagins_staff') return false;
  if (p.alignment <= 1 || p.nextAttackBonusDice.mahaginsStaffUsed) return false;
  deltaAlignment(state, playerIndex, -1, "Mahagin's Staff");
  p.nextAttackBonusDice.blue = (p.nextAttackBonusDice.blue || 0) + 2;
  p.nextAttackBonusDice.mahaginsStaffUsed = true;
  addLog(state, 'combat', `${p.name} overcharges Mahagin's Staff (Curse) → +2 Blue dice!`);
  return true;
}

export function useIgnoreInjuryAbility(state, playerIndex) {
  const p = state.players[playerIndex];
  if (state.phase !== 'battle' || !state.battle) return false;
  const isRogue = p.classId === 'rogue';
  const hasCloak = Boolean(p.equipment && p.equipment.id === 'invisibility_cloak');
  if ((!isRogue && !hasCloak) || p.alignment <= 1 || state.battle.pendingInjuries[playerIndex] <= 0) return false;
  const before = state.battle.pendingInjuries[playerIndex];
  let removed = 0;
  let src = '';
  if (isRogue) {
    removed = before;
    state.battle.pendingInjuries[playerIndex] = 0;
    if (state.battle.pendingDice) state.battle.pendingDice[playerIndex] = [];
    src = 'Rogue';
  } else {
    removed = Math.min(2, before);
    state.battle.pendingInjuries[playerIndex] = Math.max(0, before - 2);
    if (state.battle.pendingDice?.[playerIndex]?.length) {
      let toDrop = removed;
      const list = state.battle.pendingDice[playerIndex];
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
    src = 'Invisibility Cloak';
  }
  addLog(state, 'combat', `${p.name} uses ${src} (Curse) to ignore ${removed} Pending Injur${removed === 1 ? 'y' : 'ies'}!`);
  deltaAlignment(state, playerIndex, -1, src);
  return true;
}

export function useRedMageHeal(state, playerIndex, targetIdx) {
  const p = state.players[playerIndex];
  if (p.classId !== 'red_mage' || p.alignment <= 1) return false;
  const target = state.players[targetIdx];
  if (!target || target.hp >= target.maxHp || target.classId === 'undead') return false;
  deltaAlignment(state, playerIndex, -1, 'Graceweaver Heal');
  healPlayer(state, targetIdx, 2, `${p.name}'s Graceweaver`);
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

  if (hasAlignmentBranch) {
    if (revealer.alignment === 3) {
      resolveRevealedCardWithAlignment(state, card, 'light');
    } else if (revealer.alignment === 1) {
      resolveRevealedCardWithAlignment(state, card, 'dark');
    } else {
      // Neutral (2): Revealing player picks Light or Dark
      state.pendingPrompt = {
        type: 'alignment_choice',
        playerIndex: revealer.index,
        title: `${card.name}: Choose Light or Dark`,
        subtitle: `${revealer.name} (revealing player) is Neutral and chooses which effect applies.`,
        card,
        options: [
          {
            id: 'light',
            label: 'Light Effect',
            desc: card.lightEffect || '(No Light effect — safe / neutral)',
          },
          {
            id: 'dark',
            label: 'Dark Effect',
            desc: card.darkEffect || '(No Dark effect — safe / neutral)',
          },
        ],
      };
    }
  } else {
    resolveRevealedCardWithAlignment(state, card, revealer.alignment >= 2 ? 'light' : 'dark');
  }
  return true;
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
    const summaryLines = rawLogs.slice(-3);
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
    // Rulebook: When the Destination has been resolved, pass leadership clockwise and begin Mapping again!
    state.leaderIndex = (state.leaderIndex + 1) % 4;
    state.activePlayerIndex = state.leaderIndex;
    state.mainRoad = [null, null, null];
    state.shortcut = [null];
    state.destination = null;
    state.leaderPlacedMain1 = false;
    state.leaderPlacedDest = false;
    state.activePath = [];
    state.chosenPath = null;
    state.votes = [null, null, null, null];
    state.maidenPlayedThisTurn = false;
    state.turnNumber++;
    for (const p of state.players) p.knownPathCards = {};
    state.phase = 'placement';
    addLog(
      state,
      'phase',
      `Destination resolved! Leadership passes clockwise to ${state.players[state.leaderIndex].name} for Round ${state.turnNumber} Mapping.`
    );
    drawPathToHandLimit(state, state.activePlayerIndex);
  } else {
    state.activePlayerIndex = (state.activePlayerIndex + 1) % 4;
    state.phase = 'pathing';
    state.pathSubstep = 'prep';
    state.maidenPlayedThisTurn = false;
    const nextLbl = getActivePathSlotLabel(state, state.pathProgress);
    addLog(
      state,
      'phase',
      `${state.players[state.activePlayerIndex].name} steps up to reveal ${nextLbl} (Leader remains ${state.players[state.leaderIndex].name}).`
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
      for (let off = 0; off < 4; off++) {
        const pl = state.players[(leader.index + off) % 4];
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
    for (let i = 0; i < 4; i++) healPlayer(state, i, 1, 'Brief Respite');
    if (mode === 'light') {
      deltaAlignment(state, leader.index, 1, 'Brief Respite (Light)');
      return done();
    } else {
      // Dark: steal 1 treasure from another player (respecting 2-Treasure hand limit)
      if (leader.treasureHand.length >= 2) {
        addLog(state, 'event', `Brief Respite (Dark): ${leader.name} is already at the 2-Treasure hand limit.`);
        return done();
      }
      const victims = state.players.filter(pl => pl.index !== leader.index && pl.treasureHand.length > 0);
      if (victims.length === 0) {
        addLog(state, 'event', 'Brief Respite (Dark): No other player holds Treasure to steal.');
        return done();
      }
      state.pendingPrompt = {
        type: 'event_choice',
        eventId: id,
        card,
        playerIndex: leader.index,
        title: 'Brief Respite (Dark): Steal 1 Treasure',
        subtitle: 'Choose a teammate to take a Treasure from (or skip).',
        options: [
          ...victims.map(v => ({
            id: `steal_${v.index}`,
            label: `Steal from ${v.name}`,
            desc: `${v.name} holds ${v.treasureHand.length} Treasure(s).`,
          })),
          { id: 'skip', label: 'Skip', desc: 'Do not steal from teammates.' },
        ],
      };
      return;
    }
  }

  if (id === 'sirens_song') {
    if (mode === 'light') {
      while (leader.pathHand.length > 0) discardPathCard(state, leader.pathHand.pop(), "Siren's Song");
      while (leader.maidenHand.length > 0) discardMaidenCard(state, leader.index, leader.maidenHand.pop(), false);
      while (leader.treasureHand.length > 0) discardTreasureCard(state, leader.treasureHand.pop());
      addLog(state, 'warn', `${leader.name} discarded their entire hand to Siren's Song!`);
    } else {
      const m = drawFromMaidenDeck(state);
      if (m) {
        if (leader.maidenHand.length < 1) {
          leader.maidenHand.push(m);
          addLog(state, 'event', `${leader.name} draws a Maiden card from Siren's Song (Dark)!`);
        } else {
          addMaidenToCamp(state, m, "Siren's Song overflow (hand full)");
          addLog(state, 'event', `${leader.name}'s Maiden hand is full — Maiden from Siren's Song goes face down to Camp.`);
        }
      }
    }
    return done();
  }

  if (id === 'premonition') {
    if (mode === 'light') {
      const hiddenSlots = [];
      for (let i = state.pathProgress + 1; i < state.activePath.length; i++) {
        const sl = state.activePath[i];
        if (sl && !sl.faceUp) hiddenSlots.push(i);
      }
      if (hiddenSlots.length === 0) {
        addLog(state, 'event', 'Premonition (Light): No face-down cards remain in the current Path.');
        return done();
      }
      state.pendingPrompt = {
        type: 'event_choice',
        eventId: 'premonition_light',
        card,
        playerIndex: leader.index,
        title: 'Premonition (Light): Peek a Path Card',
        subtitle: 'Choose a face-down card in the current Path to Peek (turn face up).',
        options: hiddenSlots.map(i => ({
          id: `slot_${i}`,
          label: `Peek ${getActivePathSlotLabel(state, i)}`,
          desc: `Placed by ${state.players[state.activePath[i].placedBy].name}.`,
        })),
      };
      return;
    } else {
      const hiddenCamp = state.camp
        .map((m, idx) => ({ m, idx }))
        .filter(({ m }) => !m.faceUpInCamp);
      if (hiddenCamp.length === 0) {
        addLog(state, 'event', 'Premonition (Dark): No face-down cards in Camp to Peek.');
        return done();
      }
      state.pendingPrompt = {
        type: 'event_choice',
        eventId: 'premonition_dark',
        card,
        playerIndex: leader.index,
        title: 'Premonition (Dark): Peek a Camp Card',
        subtitle: 'Choose a face-down Maiden in Camp to Peek (turn face up).',
        options: hiddenCamp.map(({ idx }) => ({
          id: `camp_${idx}`,
          label: `Peek Camp Slot ${idx + 1}`,
          desc: 'Reveal whether this Camp card is a safe Maiden or a Witch.',
        })),
      };
      return;
    }
  }

  if (id === 'spooky_graveyard') {
    const discardEquips = state.treasureDiscard.filter(t => t.type === 'Equipment');
    const eligible = state.players.filter(pl => pl.classId !== 'undead');
    if (eligible.length === 0) {
      addLog(state, 'event', 'Spooky Graveyard: No eligible player can become Undead.');
      return done();
    }
    const eqSummary =
      discardEquips.length > 0
        ? `${discardEquips.length} Equipment in Discard (${discardEquips.map(e => e.name).join(', ')}).`
        : 'No Equipment currently in Treasure Discard pile.';
    state.pendingPrompt = {
      type: 'event_choice',
      eventId: 'spooky_graveyard',
      card,
      playerIndex: leader.index,
      title: 'Spooky Graveyard: Curse Twice, Become Undead & Reclaim Equipment?',
      subtitle: `Any 1 player may Curse themselves twice, become Undead, and take 1 Equipment from the Treasure Discard pile. ${eqSummary}`,
      options: [
        ...eligible.map(pl => ({
          id: `pick_${pl.index}`,
          label: `${pl.name} becomes Undead (Cursed twice)`,
          desc: `${pl.classId ? `Replaces ${CLASS_BY_ID[pl.classId].name}` : 'No current class'} · Becomes Cursed & Undead (+1 Purple, cannot heal) · ${pl.treasureHand.length}/2 Tr`,
        })),
        { id: 'skip', label: 'No One', desc: 'Leave the graveyard undisturbed.' },
      ],
    };
    return;
  }

  if (id === 'conscription') {
    if (mode === 'light') {
      grantPlayerClass(state, leader.index, 'soldier');
    } else {
      deltaAlignment(state, leader.index, -1, 'Conscription (Dark)');
    }
    return done();
  }

  if (id === 'separation') {
    if (leader.companion && !leader.companion.permanentCompanion && !leader.companionLocked) {
      const comp = leader.companion;
      leader.companion = null;
      discardCompanionCard(state, leader.index, comp, false);
      addLog(state, 'warn', `Separation: ${leader.name} discards Companion ${comp.name}.`);
    } else if (leader.companion) {
      addLog(state, 'event', `Separation: ${leader.companion.name} cannot be removed!`);
    } else {
      addLog(state, 'event', `Separation: ${leader.name} has no Companion.`);
    }
    return done();
  }

  if (id === 'betrothal') {
    if (leader.companion && (leader.companion.permanentCompanion || leader.companionLocked)) {
      addLog(state, 'event', `Betrothal: ${leader.companion.name} cannot be replaced!`);
      return done();
    }
    if (leader.companion) {
      const old = leader.companion;
      leader.companion = null;
      discardCompanionCard(state, leader.index, old, false);
    }
    const nm = drawFromMaidenDeck(state);
    if (nm) {
      leader.companion = nm;
      if (nm.permanentCompanion) leader.companionLocked = true;
      if (nm.canCompanion) {
        addLog(state, 'event', `Betrothal: ${leader.name} draws and binds ${nm.name} as Companion!`);
        if (nm.id === 'young_witch') flipPlayerClass(state, leader.index, 'Betrothal Young Witch');
      } else {
        addLog(
          state,
          'warn',
          `Betrothal: ${leader.name} draws and is force-bound to ${nm.name} as Companion (0 bonus dice)!`
        );
      }
    }
    return done();
  }

  if (id === 'dark_forest') {
    const r = rollDie('red');
    if (r.face === 'injury' || r.face === 'injury2') {
      addLog(state, 'warn', `Dark Forest: ${leader.name} rolled Red INJURY!`);
      recordDiceEvent(state, 'Dark Forest', leader.name, [r], 'Red INJURY → Discard a Maiden!');
      const hasHand = leader.maidenHand.length > 0;
      const hasComp = Boolean(leader.companion && !leader.companion.permanentCompanion && !leader.companionLocked);
      if (hasHand && hasComp) {
        state.pendingPrompt = {
          type: 'event_choice',
          eventId: 'dark_forest_injury',
          card,
          playerIndex: leader.index,
          title: 'Dark Forest (Injury): Choose Maiden to Discard',
          subtitle: 'Discard a Maiden from your hand OR your Companion.',
          options: [
            { id: 'hand', label: `Discard Hand Maiden (${leader.maidenHand[0].name})`, desc: leader.maidenHand[0].playEffect },
            { id: 'comp', label: `Discard Companion (${leader.companion.name})`, desc: leader.companion.companionEffect },
          ],
        };
        return;
      } else if (hasHand) {
        discardMaidenCard(state, leader.index, leader.maidenHand.pop(), false);
      } else if (hasComp) {
        const comp = leader.companion;
        leader.companion = null;
        discardCompanionCard(state, leader.index, comp, false);
      } else {
        addLog(state, 'event', `${leader.name} had no Maiden to lose.`);
      }
      return done();
    } else {
      recordDiceEvent(state, 'Dark Forest', leader.name, [r], 'Red BLANK → Search Path Deck for an Event!');
      // Search Path deck for ANY event of your choice (deduplicated by card id for clean selection)
      const seen = new Set();
      const availableEvents = [];
      for (const c of state.pathDeck) {
        if (c.cardType === 'event' && !seen.has(c.id)) {
          seen.add(c.id);
          availableEvents.push(c);
        }
      }
      if (availableEvents.length > 0) {
        state.pendingPrompt = {
          type: 'event_choice',
          eventId: 'dark_forest_search',
          card,
          playerIndex: leader.index,
          title: 'Dark Forest (Safe!): Search Path Deck for an Event',
          subtitle: 'Choose any Event remaining in the Path Deck to resolve immediately.',
          options: availableEvents.map(ev => ({
            id: ev.uid,
            label: ev.name,
            desc: ev.effect || ev.lightEffect || ev.darkEffect,
          })),
        };
        return;
      }
      return done();
    }
  }

  if (id === 'abandoned_cart') {
    state.pendingPrompt = {
      type: 'event_choice',
      eventId: id,
      card,
      playerIndex: leader.index,
      title: 'Abandoned Cart',
      subtitle: 'Roll 1 Purple die (4/6 Hit → +2 Treasures, 2/6 Blank → Curse yourself)?',
      options: [
        { id: 'roll', label: 'Search Cart (Roll Purple Die)', desc: 'Hit: +2 Treasures. Blank: Curse yourself.' },
        { id: 'skip', label: 'Leave It', desc: 'Do nothing.' },
      ],
    };
    return;
  }

  if (id === 'trailblaze') {
    openTrailblazeDiscardPrompt(state, card, leader.index, 0);
    return;
  }

  if (id === 'inquisition') {
    if (state.camp.length === 0) {
      addLog(state, 'event', 'Inquisition: Camp is empty.');
      return done();
    }
    const removed = state.camp.pop();
    state.maidenDiscard.push(removed);
    if (removed.isWitch) {
      addLog(state, 'event', `Inquisition purged ${removed.name} (WITCH!) from Camp! ${leader.name} is Blessed!`);
      deltaAlignment(state, leader.index, 1, 'Inquisition purged Witch');
    } else {
      addLog(state, 'warn', `Inquisition removed ${removed.name} (innocent!) from Camp! ${leader.name} is Cursed.`);
      deltaAlignment(state, leader.index, -1, 'Inquisition wrong target');
    }
    return done();
  }

  if (id === 'wingman') {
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
        desc: `${o.name} currently holds ${o.maidenHand.length}/1 Maiden${o.companion ? ` · Comp: ${o.companion.name}` : ' · No Companion'}.`,
      })),
    };
    return;
  }

  if (id === 'gift') {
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
        subtitle: `Choose your Equipment or 1 held Treasure to place in ${rec.name}'s hand.`,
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
      const t = drawFromTreasureDeck(state);
      if (t && leader.treasureHand.length < 2) leader.treasureHand.push(t);
      else if (t) state.treasureDiscard.push(t);
      deltaAlignment(state, leader.index, -1, 'Traveling Merchant (Dark)');
      addLog(state, 'event', `Traveling Merchant (Dark): ${leader.name} draws 1 Treasure and is Cursed.`);
      return done();
    }
    const peeked = [];
    for (let i = 0; i < 4; i++) {
      const t = drawFromTreasureDeck(state);
      if (t) peeked.push(t);
    }
    if (peeked.length === 0) {
      addLog(state, 'event', 'Traveling Merchant (Light): Treasure deck is empty.');
      return done();
    }
    addLog(
      state,
      'event',
      `Traveling Merchant (Light): Reveals ${peeked.length} wares — ${peeked.map(t => t.name).join(', ')}.`
    );
    const queue = [0, 1, 2, 3].map(off => (leader.index + off) % 4);
    if (!promptNextTravelingMerchantShopper(state, card, peeked, queue)) {
      for (const t of peeked) state.treasureDiscard.push(t);
      addLog(state, 'event', `Traveling Merchant (Light): No players have a Treasure to trade — wares discarded.`);
      return done();
    }
    return;
  }

  if (id === 'shore') {
    state.pendingPrompt = {
      type: 'event_choice',
      eventId: id,
      card,
      playerIndex: leader.index,
      title: 'Shore: Equip Corsair Class?',
      subtitle: 'Any 1 player may equip the Corsair class (+3 Black dice, flips to Snake Eyes on 2 black blanks).',
      options: [
        ...state.players.map(pl => ({
          id: `pick_${pl.index}`,
          label: `${pl.name} becomes Corsair`,
          desc: pl.classId ? `Replaces ${CLASS_BY_ID[pl.classId].name}` : 'No current class',
        })),
        { id: 'skip', label: 'No One', desc: 'Skip equipping Corsair.' },
      ],
    };
    return;
  }

  if (id === 'mountains') {
    state.pendingPrompt = {
      type: 'event_choice',
      eventId: id,
      card,
      playerIndex: leader.index,
      title: 'Mountains: Equip Berserker or Monk?',
      subtitle: 'Any 1 player may equip Berserker or Monk.',
      options: [
        ...state.players.map(pl => ({
          id: `berserker_${pl.index}`,
          label: `${pl.name} → Berserker`,
          desc: '+1 Black (+1 Purple when injured)',
        })),
        ...state.players.map(pl => ({
          id: `monk_${pl.index}`,
          label: `${pl.name} → Monk`,
          desc: '+1 Black (+1 Blue when uninjured)',
        })),
        { id: 'skip', label: 'No One', desc: 'Skip.' },
      ],
    };
    return;
  }

  if (id === 'council') {
    const queue = [0, 1, 2, 3].map(offset => (leader.index + offset) % 4);
    promptNextGroupEventPlayer(state, card, queue);
    return;
  }

  // Group ("Each player may...") Events: Inn, Barracks, Dark Shrine, Chapel, Magic Tower, Back Alley
  if (['inn', 'barracks', 'dark_shrine', 'chapel', 'magic_tower', 'back_alley'].includes(id)) {
    if (id === 'barracks') {
      for (let i = 0; i < 4; i++) healPlayer(state, i, 1, 'Barracks');
    }
    const queue = [0, 1, 2, 3].map(offset => (leader.index + offset) % 4);
    promptNextGroupEventPlayer(state, card, queue);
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
      title: `Traveling Merchant (Light) — ${pl.name}'s Turn to Shop`,
      subtitle: `Discard 1 Treasure from hand to obtain one of these ${peeked.length} revealed wares.${moreTeammates ? ' Remaining wares pass clockwise to teammates.' : ''}`,
      options: [
        ...peeked.map((t, tIdx) => ({
          id: `buy_${tIdx}`,
          label: `Buy ${t.name} (${t.type})`,
          desc: t.effect,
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

function promptNextGroupEventPlayer(state, card, queue) {
  if (queue.length === 0) {
    state.pendingPrompt = null;
    state.pathDiscard.push(card);
    if (state.status === 'playing') finishCurrentPathCard(state);
    return;
  }

  const nextIdx = queue[0];
  const rest = queue.slice(1);
  const p = state.players[nextIdx];
  const payable = getPayableTreasures(p);
  const options = [];

  if (card.id === 'council') {
    const others = state.players.filter(o => o.index !== p.index);
    for (const o of others) {
      if (p.treasureHand.length > 0 && o.treasureHand.length < 2) {
        for (const t of p.treasureHand) {
          options.push({
            id: `pass_treasure_${t.uid}_${o.index}`,
            label: `Give ${t.name} (Treasure) → ${o.name}`,
            desc: `${o.name} has ${o.treasureHand.length}/2 Treasures.`,
          });
        }
      }
      if (p.maidenHand.length > 0 && o.maidenHand.length < 1) {
        for (const m of p.maidenHand) {
          options.push({
            id: `pass_maiden_${m.uid}_${o.index}`,
            label: `Give ${m.name} (Maiden) → ${o.name}`,
            desc: `${o.name} has ${o.maidenHand.length}/1 Maiden.`,
          });
        }
      }
      if (p.pathHand.length > 0 && o.pathHand.length < 3) {
        for (const pc of p.pathHand) {
          options.push({
            id: `pass_path_${pc.uid}_${o.index}`,
            label: `Give ${pc.name} (Path) → ${o.name}`,
            desc: `${o.name} has ${o.pathHand.length}/3 Path cards.`,
          });
        }
      }
    }
    for (const pc of p.pathHand) {
      options.push({
        id: `cycle_path_${pc.uid}`,
        label: `Discard ${pc.name} (Path) & Draw 1`,
        desc: pc.isBoss
          ? '⚠️ WARNING: Discarding a Boss adds it to Escaped Bosses!'
          : 'Discard this Path card and draw 1 fresh Path card.',
      });
    }
    options.push({ id: 'skip', label: 'Skip', desc: 'Keep your current hand.' });
  } else if (card.id === 'inn') {
    if (p.hp < p.maxHp && payable.length > 0) {
      options.push({
        id: 'heal',
        label: 'Spend 1 Treasure → Full HP',
        desc: `Restore ${p.name} from ${p.hp} to 4 HP.`,
      });
    }
    for (const pc of p.pathHand) {
      options.push({
        id: `cycle_path_${pc.uid}`,
        label: `Discard ${pc.name} (Path) & Draw 1`,
        desc: pc.isBoss
          ? '⚠️ WARNING: Discarding a Boss adds it to Escaped Bosses!'
          : 'Discard this Path card and draw 1 fresh Path card.',
      });
    }
    options.push({ id: 'skip', label: 'Skip', desc: 'Leave the Inn.' });
  } else if (card.id === 'barracks') {
    for (const cid of ['soldier', 'archer', 'knight']) {
      const c = CLASS_BY_ID[cid];
      options.push({ id: `class_${cid}`, label: `Equip ${c.name} (Shield)`, desc: `${c.effect1} ${c.effect2}` });
    }
    options.push({ id: 'skip', label: 'Keep Current Class', desc: p.classId ? `Keep ${CLASS_BY_ID[p.classId].name}` : 'Stay classless' });
  } else if (card.id === 'chapel') {
    if (payable.length > 0) {
      options.push({ id: 'align', label: 'Spend 1 Treasure → Bless Yourself', desc: `Status ${statusLabel(p.alignment)} → ${statusLabel(Math.min(3, p.alignment + 1))}` });
      for (const cid of ['white_mage', 'priest']) {
        const c = CLASS_BY_ID[cid];
        options.push({ id: `class_${cid}`, label: `Spend 1 Treasure → ${c.name} (Star)`, desc: `${c.effect1} ${c.effect2}` });
      }
      if (p.maidenHand.length > 0) {
        options.push({
          id: 'purge_maiden',
          label: `Spend 1 Treasure → Purge ${p.maidenHand[0].name} (Hand)`,
          desc: 'Purge held Maiden (discard ignoring any Witch/discard penalty).',
        });
      }
      state.camp.forEach((m, idx) => {
        const labelName = m.faceUpInCamp ? `${m.name}${m.isWitch ? ' [WITCH!]' : ''}` : 'Face-Down';
        options.push({
          id: `purge_camp_${idx}`,
          label: `Spend 1 Treasure → Purge Camp Slot ${idx + 1} (${labelName})`,
          desc: 'Purge this Maiden from Camp (discard ignoring any penalty).',
        });
      });
    }
    options.push({ id: 'skip', label: 'Leave Chapel', desc: 'Spend nothing.' });
  } else if (card.id === 'dark_shrine') {
    const sources = [];
    if (p.maidenHand.length > 0) sources.push({ key: 'hand', label: `Hand Maiden (${p.maidenHand[0].name})` });
    if (p.companion && !p.companion.permanentCompanion && !p.companionLocked) {
      sources.push({ key: 'comp', label: `Companion (${p.companion.name})` });
    }
    for (const src of sources) {
      options.push({ id: `heal__${src.key}`, label: `Sacrifice ${src.label} & Curse Twice → Full HP`, desc: 'Restore to 4/4 HP (becomes Cursed).' });
      for (const cid of ['black_mage', 'dark_acolyte']) {
        const c = CLASS_BY_ID[cid];
        options.push({ id: `class_${cid}__${src.key}`, label: `Sacrifice ${src.label} & Curse Twice → ${c.name} (Crescent)`, desc: `${c.effect1} ${c.effect2}` });
      }
    }
    options.push({ id: 'skip', label: 'Decline Dark Shrine', desc: 'Keep your Maiden and Status.' });
  } else if (card.id === 'magic_tower') {
    if (payable.length > 0) {
      for (const cid of ['mage', 'blue_mage']) {
        const c = CLASS_BY_ID[cid];
        options.push({ id: `class_${cid}`, label: `Spend 1 Treasure → ${c.name} (Wand)`, desc: `${c.effect1} ${c.effect2}` });
      }
      for (let i = state.pathProgress + 1; i < state.activePath.length; i++) {
        const sl = state.activePath[i];
        if (sl && !sl.faceUp) {
          options.push({
            id: `peek_slot_${i}`,
            label: `Spend 1 Treasure → Peek ${getActivePathSlotLabel(state, i)}`,
            desc: 'Turn this face-down Path card face up for all players to see.',
          });
        }
      }
    }
    options.push({ id: 'skip', label: 'Leave Magic Tower', desc: 'Spend nothing.' });
  } else if (card.id === 'back_alley') {
    if (payable.length > 0) {
      options.push({ id: 'swap_treasure', label: 'Discard 1 Treasure → Draw 1 Treasure', desc: 'Swap a held Treasure for a new one.' });
    }
    if (p.pathHand.length > 0) {
      options.push({
        id: 'cycle_paths_start',
        label: 'Discard up to 2 Path Cards & Redraw',
        desc: 'Choose 1 or 2 Path cards from your hand to discard, then draw replacements.',
      });
    }
    options.push({ id: 'class_rogue', label: 'Become Rogue (Free)', desc: '+1 Black die; Curse yourself to ignore all Pending Injuries this round.' });
    options.push({ id: 'skip', label: 'Walk Away', desc: 'Do nothing.' });
  }

  // If the only option is 'skip', auto-advance cleanly
  if (options.length === 1 && options[0].id === 'skip') {
    addLog(state, 'event', `${card.name}: ${p.name} has no eligible action.`);
    promptNextGroupEventPlayer(state, card, rest);
    return;
  }

  state.pendingPrompt = {
    type: 'group_event_choice',
    eventId: card.id,
    card,
    playerIndex: nextIdx,
    queue: rest,
    title: `${card.name} — ${p.name === 'You' ? 'Your' : `${p.name}'s`} Choice`,
    subtitle: card.effect,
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
    title: 'Trailblaze: Bless or Curse Yourself',
    subtitle: 'Move your Status 1 step toward Blessed or Cursed.',
    options: [
      { id: 'up', label: '☀ Bless Yourself', desc: `Status ${statusLabel(p.alignment)} → ${statusLabel(Math.min(3, p.alignment + 1))}` },
      { id: 'down', label: '💀 Curse Yourself', desc: `Status ${statusLabel(p.alignment)} → ${statusLabel(Math.max(1, p.alignment - 1))}` },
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
        ? '⚠️ WARNING: Discarding a Boss adds it to Escaped Bosses!'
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
      ? '⚠️ WARNING: Discarding a Boss adds it to Escaped Bosses!'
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

export function resolvePendingPrompt(state, optionId, aiReason = null) {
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
      deltaAlignment(state, p.index, 1, 'Warrior Princess (Light)');
      addLog(state, 'event', `${p.name} parleys with Warrior Princess and skips combat (Blessed → ${statusLabel(p.alignment)})!`);
      recordEnemyFx(state, {
        kind: 'light_blessing',
        enemyId: 'warrior_princess',
        enemyName: 'Warrior Princess',
        playerIndex: p.index,
        favorBefore,
        favorAfter: p.alignment,
        label: '☀ PARLEY · BLESSED!',
      });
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
      deltaAlignment(state, tIdx, 1, `${p.name}'s Priest Yellow Blank`);
    } else if (triggerKind === 'flute' && optionId.startsWith('target_')) {
      const b = state.battle;
      const tIdx = Number(optionId.split('_')[1]);
      const target = state.players[tIdx];
      if (b && target && !target.knockedOut && !b.resolvedThisRound?.[tIdx] && (b.pendingInjuries[tIdx] || 0) > 0) {
        if (!b.pendingDice) b.pendingDice = [[], [], [], []];
        const diceList = b.pendingDice[tIdx];
        let oldVal = 1;
        if (diceList.length > 0) {
          diceList.sort((a, c) => c - a); // Reroll a Double Claw die first if present!
          oldVal = diceList.shift();
        }
        const r = rollDie('red');
        const newVal = r.face === 'injury2' ? 2 : r.face === 'injury' ? 1 : 0;
        if (newVal > 0) diceList.push(newVal);
        b.pendingInjuries[tIdx] =
          diceList.length > 0 ? diceList.reduce((a, c) => a + c, 0) : Math.max(0, b.pendingInjuries[tIdx] - oldVal + newVal);
        if (newVal === 0) {
          addLog(state, 'combat', `Dracip's Flute rerolled ${oldVal === 2 ? 'Double Claw' : 'Red'} die on ${target.name} → BLANK (Cancelled ${oldVal}! ${b.pendingInjuries[tIdx]} remaining).`);
          recordDiceEvent(state, "Dracip's Flute", p.name, [r], `Cancelled ${oldVal} Pending ${oldVal === 1 ? 'Injury' : 'Injuries'} on ${target.name}!`);
        } else if (newVal < oldVal) {
          addLog(state, 'combat', `Dracip's Flute rerolled Double Claw on ${target.name} → Single Claw (${b.pendingInjuries[tIdx]} remaining).`);
          recordDiceEvent(state, "Dracip's Flute", p.name, [r], `Reduced Double Claw → 1 Claw on ${target.name}!`);
        } else if (newVal > oldVal) {
          addLog(state, 'warn', `Dracip's Flute rerolled Single Claw on ${target.name} → DOUBLE CLAW! (${b.pendingInjuries[tIdx]} remaining).`);
          recordDiceEvent(state, "Dracip's Flute", p.name, [r], `Rerolled into DOUBLE CLAW on ${target.name}!`);
        } else {
          addLog(state, 'combat', `Dracip's Flute rerolled Red die on ${target.name} → still ${newVal} Claw${newVal > 1 ? 's' : ''} (not reassigned).`);
          recordDiceEvent(state, "Dracip's Flute", p.name, [r], `Rerolled Red die on ${target.name} — stays ${newVal}✕.`);
        }
      }
    }
    continueAttackTriggers(state, remainingTriggers, ctx);
    return true;
  }

  if (prompt.type === 'bandit_light_choice') {
    const { enemy, queue } = prompt;
    state.pendingPrompt = null;
    if (optionId === 'gain_align') {
      deltaAlignment(state, p.index, 1, `${enemy.name} (Light)`);
    } else {
      addLog(state, 'event', `${enemy.name} (Light): ${p.name} declines to Bless themselves.`);
    }
    promptNextBanditLightPlayer(state, enemy, queue);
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
            label: '♥ WARRIOR PRINCESS JOINED!',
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
          addLog(state, 'event', `Orc (Dark): ${p.name} searches the Treasure Deck and takes ${foundEq.name}!`);
        } else {
          state.treasureDiscard.push(foundEq);
          addLog(state, 'event', `Orc (Dark): ${p.name} found ${foundEq.name} (discarded — Treasure hand full).`);
        }
      }
    }
    finishCurrentPathCard(state);
    return true;
  }

  if (prompt.type === 'group_event_choice') {
    const { card, queue } = prompt;
    const preSnap = captureEventSnapshot(state);
    const preLogAnchorId = state.log[0]?.id || null;
    const chosenOpt = prompt.options?.find(o => o.id === optionId) || null;
    state.pendingPrompt = null;

    if (card.id === 'council' && optionId.startsWith('pass_')) {
      const parts = optionId.split('_');
      const kind = parts[1];
      const targetIdx = Number(parts[parts.length - 1]);
      const uid = parts.slice(2, -1).join('_');
      const recipient = state.players[targetIdx];
      if (recipient && recipient.index !== p.index) {
        if (kind === 'treasure' && recipient.treasureHand.length < 2) {
          const i = p.treasureHand.findIndex(c => c.uid === uid);
          if (i >= 0) {
            const [moved] = p.treasureHand.splice(i, 1);
            recipient.treasureHand.push(moved);
            addLog(state, 'event', `Council: ${p.name} passes a Treasure card to ${recipient.name}.`);
          }
        } else if (kind === 'maiden' && recipient.maidenHand.length < 1) {
          const i = p.maidenHand.findIndex(c => c.uid === uid);
          if (i >= 0) {
            const [moved] = p.maidenHand.splice(i, 1);
            recipient.maidenHand.push(moved);
            addLog(state, 'event', `Council: ${p.name} passes a Maiden card to ${recipient.name}.`);
          }
        } else if (kind === 'path' && recipient.pathHand.length < 3) {
          const i = p.pathHand.findIndex(c => c.uid === uid);
          if (i >= 0) {
            const [moved] = p.pathHand.splice(i, 1);
            recipient.pathHand.push(moved);
            addLog(state, 'event', `Council: ${p.name} passes a Path card to ${recipient.name}.`);
          }
        }
      }
    } else if (card.id === 'council' && optionId.startsWith('cycle_path_')) {
      const uid = optionId.replace('cycle_path_', '');
      const i = p.pathHand.findIndex(c => c.uid === uid);
      if (i >= 0) {
        const [discarded] = p.pathHand.splice(i, 1);
        discardPathCard(state, discarded, 'Council');
        if (state.status !== 'playing') return true;
        const drawn = drawFromPathDeck(state);
        if (drawn) p.pathHand.push(drawn);
        addLog(state, 'event', `Council: ${p.name} discards ${discarded.name} and draws 1 Path card.`);
      }
    } else if (card.id === 'inn' && optionId === 'heal') {
      spendOneTreasure(state, p.index);
      healPlayer(state, p.index, 4, 'Inn');
    } else if (card.id === 'inn' && optionId.startsWith('cycle_path_')) {
      const uid = optionId.replace('cycle_path_', '');
      const i = p.pathHand.findIndex(c => c.uid === uid);
      if (i >= 0) {
        const [discarded] = p.pathHand.splice(i, 1);
        discardPathCard(state, discarded, 'Inn');
        if (state.status !== 'playing') return true;
        const drawn = drawFromPathDeck(state);
        if (drawn) p.pathHand.push(drawn);
        addLog(state, 'event', `Inn: ${p.name} discards ${discarded.name} and draws 1 Path card.`);
      }
    } else if (card.id === 'barracks' && optionId.startsWith('class_')) {
      grantPlayerClass(state, p.index, optionId.replace('class_', ''));
    } else if (card.id === 'chapel' && optionId !== 'skip') {
      spendOneTreasure(state, p.index);
      if (optionId === 'align') deltaAlignment(state, p.index, 1, 'Chapel');
      else if (optionId.startsWith('class_')) grantPlayerClass(state, p.index, optionId.replace('class_', ''));
      else if (optionId === 'purge_maiden' && p.maidenHand.length > 0) {
        const purged = p.maidenHand.pop();
        discardMaidenCard(state, p.index, purged, true);
        addLog(state, 'event', `Chapel Purges ${purged.name} from ${p.name}'s hand!`);
      } else if (optionId.startsWith('purge_camp_')) {
        const campIdx = Number(optionId.replace('purge_camp_', ''));
        if (campIdx >= 0 && campIdx < state.camp.length) {
          const [purged] = state.camp.splice(campIdx, 1);
          discardMaidenCard(state, p.index, purged, true);
          addLog(
            state,
            'event',
            `Chapel: ${p.name} spends 1 Treasure and Purges ${purged.name}${purged.isWitch ? ' [WITCH!]' : ''} from Camp!`
          );
        }
      }
    } else if (card.id === 'dark_shrine' && optionId !== 'skip') {
      const [effectPart, srcKey] = optionId.split('__');
      if (srcKey === 'hand' && p.maidenHand.length > 0) {
        discardMaidenCard(state, p.index, p.maidenHand.pop(), false);
      } else if (srcKey === 'comp' && p.companion && !p.companion.permanentCompanion && !p.companionLocked) {
        const comp = p.companion;
        p.companion = null;
        discardCompanionCard(state, p.index, comp, false);
      }
      deltaAlignment(state, p.index, -2, 'Dark Shrine');
      if (effectPart === 'heal') healPlayer(state, p.index, 4, 'Dark Shrine');
      else if (effectPart.startsWith('class_')) grantPlayerClass(state, p.index, effectPart.replace('class_', ''));
    } else if (card.id === 'magic_tower' && optionId !== 'skip') {
      spendOneTreasure(state, p.index);
      if (optionId.startsWith('class_')) grantPlayerClass(state, p.index, optionId.replace('class_', ''));
      else if (optionId.startsWith('peek_slot_')) {
        const slotIdx = Number(optionId.replace('peek_slot_', ''));
        const sl = state.activePath[slotIdx];
        if (sl && !sl.faceUp) {
          sl.faceUp = true;
          const slotLbl = getActivePathSlotLabel(state, slotIdx);
          const key = `${state.chosenPath}:${slotIdx}`;
          for (const pl of state.players) pl.knownPathCards[key] = sl.card;
          recordRevealedCard(state, 'Magic Tower', slotLbl, sl.card, sl.card.cardType, p.index);
          addLog(state, 'event', `Magic Tower: ${p.name} Peeks ${slotLbl} → ${sl.card.name}!`);
        }
      }
    } else if (card.id === 'back_alley' && optionId !== 'skip') {
      if (optionId === 'swap_treasure') {
        spendOneTreasure(state, p.index);
        const nt = drawFromTreasureDeck(state);
        if (nt) p.treasureHand.push(nt);
        addLog(state, 'event', `Back Alley: ${p.name} swaps 1 Treasure for a new draw.`);
      } else if (optionId === 'cycle_paths_start' && p.pathHand.length > 0) {
        openBackAlleyCyclePrompt(state, card, queue, p.index, 0);
        return true;
      } else if (optionId === 'class_rogue') {
        grantPlayerClass(state, p.index, 'rogue');
      }
    }

    const stepDelta = computeEventDeltas(state, preSnap);
    const stepLogs = getLogsSince(state, preLogAnchorId)
      .filter(e => e && (e.kind === 'event' || e.kind === 'combat' || e.kind === 'warn'))
      .map(e => String(e.text || '').trim())
      .filter(Boolean);
    const skipped = optionId === 'skip';
    const isSecretCouncilPass = card.id === 'council' && optionId.startsWith('pass_path_');
    const recipientIdx = isSecretCouncilPass ? Number(optionId.split('_').pop()) : -1;
    const recipientName = recipientIdx >= 0 ? state.players[recipientIdx]?.name || 'ally' : '';
    const rawLabel = skipped
      ? 'Passed'
      : isSecretCouncilPass
      ? `Passed a Path card → ${recipientName}`
      : chosenOpt?.label || card.name;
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
    promptNextGroupEventPlayer(state, card, queue);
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
        addLog(state, 'event', `Brief Respite (Dark): ${p.name} steals a Treasure from ${victim.name}.`);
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
        addLog(state, 'warn', `Abandoned Cart: Purple BLANK! ${p.name} is Cursed.`);
        deltaAlignment(state, p.index, -1, 'Abandoned Cart');
        recordDiceEvent(state, 'Abandoned Cart', p.name, [r], 'Purple BLANK → Cursed!');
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
          addLog(state, 'event', `Wingman: ${p.name} draws a Maiden blind and places it directly into ${recipient.name}'s hand!`);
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
          addLog(state, 'event', `Gift: ${p.name} places ${eq.name} into ${recipient.name}'s hand!`);
        } else if (itemKey.startsWith('hand_')) {
          const uid = itemKey.replace('hand_', '');
          const idx = p.treasureHand.findIndex(t => t.uid === uid);
          if (idx >= 0) {
            const [t] = p.treasureHand.splice(idx, 1);
            recipient.treasureHand.push(t);
            addLog(state, 'event', `Gift: ${p.name} places a Treasure into ${recipient.name}'s hand!`);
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
          addLog(state, 'event', `Gift: ${p.name} places ${eq.name} into ${recipient.name}'s hand!`);
        } else if (optionId.startsWith('hand_')) {
          const uid = optionId.replace('hand_', '');
          const idx = p.treasureHand.findIndex(t => t.uid === uid);
          if (idx >= 0) {
            const [t] = p.treasureHand.splice(idx, 1);
            recipient.treasureHand.push(t);
            addLog(state, 'event', `Gift: ${p.name} places a Treasure into ${recipient.name}'s hand!`);
          }
        }
      }
    } else if (eventId === 'traveling_merchant_light') {
      const peeked = extra.peeked || [];
      const queue = extra.queue || [];
      if (optionId.startsWith('buy_')) {
        const buyIdx = Number(optionId.split('_')[1]);
        if (buyIdx >= 0 && buyIdx < peeked.length && getPayableTreasures(p).length > 0) {
          spendOneTreasure(state, p.index);
          const [bought] = peeked.splice(buyIdx, 1);
          p.treasureHand.push(bought);
          addLog(state, 'event', `Traveling Merchant (Light): ${p.name} trades 1 Treasure for ${bought.name}!`);
        }
      }
      // Advance clockwise to the next eligible shopper (max 1 trade per player)
      if (promptNextTravelingMerchantShopper(state, card, peeked, queue)) {
        return true;
      }
      for (const rem of peeked) state.treasureDiscard.push(rem);
    } else if (eventId === 'premonition_light' && optionId.startsWith('slot_')) {
      const slotIdx = Number(optionId.split('_')[1]);
      const sl = state.activePath[slotIdx];
      if (sl) {
        sl.faceUp = true;
        const slotLbl = getActivePathSlotLabel(state, slotIdx);
        const key = `${state.chosenPath}:${slotIdx}`;
        for (const pl of state.players) pl.knownPathCards[key] = sl.card;
        recordRevealedCard(state, 'Premonition (Light)', slotLbl, sl.card, sl.card.cardType, p.index);
        addLog(
          state,
          'event',
          `Premonition (Light): ${slotLbl} turned face up → ${sl.card.name}!`
        );
      }
    } else if (eventId === 'premonition_dark' && optionId.startsWith('camp_')) {
      const campIdx = Number(optionId.split('_')[1]);
      const m = state.camp[campIdx];
      if (m) {
        m.faceUpInCamp = true;
        recordRevealedCard(state, 'Premonition (Dark)', `Camp Slot ${campIdx + 1}`, m, 'maiden', p.index);
        addLog(
          state,
          m.isWitch ? 'warn' : 'event',
          `Premonition (Dark): Camp Slot ${campIdx + 1} turned face up → ${m.name}${m.isWitch ? ' [WITCH!]' : ' (Safe Maiden)'}!`
        );
      }
    } else if (eventId === 'dark_forest_injury') {
      if (optionId === 'hand' && p.maidenHand.length > 0) {
        discardMaidenCard(state, p.index, p.maidenHand.pop(), false);
      } else if (optionId === 'comp' && p.companion && !p.companion.permanentCompanion && !p.companionLocked) {
        const comp = p.companion;
        p.companion = null;
        discardCompanionCard(state, p.index, comp, false);
      }
    } else if (eventId === 'shore' && optionId.startsWith('pick_')) {
      grantPlayerClass(state, Number(optionId.split('_')[1]), 'corsair');
    } else if (eventId === 'mountains' && optionId !== 'skip') {
      const [cls, idxStr] = optionId.split('_');
      grantPlayerClass(state, Number(idxStr), cls);
    } else if (eventId === 'spooky_graveyard' && optionId.startsWith('pick_')) {
      const targetIdx = Number(optionId.split('_')[1]);
      const target = state.players[targetIdx];
      if (target) {
        deltaAlignment(state, targetIdx, -2, 'Spooky Graveyard');
        grantPlayerClass(state, targetIdx, 'undead');
        const discardEquips = state.treasureDiscard.filter(t => t.type === 'Equipment');
        if (discardEquips.length > 0 && target.treasureHand.length < 2) {
          if (discardEquips.length === 1) {
            const eq = discardEquips[0];
            const dIdx = state.treasureDiscard.findIndex(t => t.uid === eq.uid);
            if (dIdx >= 0) state.treasureDiscard.splice(dIdx, 1);
            target.treasureHand.push(eq);
            addLog(state, 'event', `Spooky Graveyard: ${target.name} reclaims ${eq.name} from the Treasure Discard pile!`);
          } else {
            state.pendingPrompt = {
              type: 'event_choice',
              eventId: 'spooky_graveyard_equip',
              card,
              playerIndex: targetIdx,
              title: `Spooky Graveyard — ${target.name}: Choose 1 Discarded Equipment`,
              subtitle: 'Take 1 Equipment from the Treasure Discard pile into your hand.',
              options: discardEquips.map(eq => ({
                id: `equip_${eq.uid}`,
                label: `Take ${eq.name}`,
                desc: eq.effect,
              })),
            };
            return true;
          }
        } else if (discardEquips.length > 0 && target.treasureHand.length >= 2) {
          addLog(state, 'event', `Spooky Graveyard: ${target.name}'s Treasure hand is full (2/2) — no Equipment reclaimed.`);
        }
      }
    } else if (eventId === 'spooky_graveyard_equip' && optionId.startsWith('equip_')) {
      const uid = optionId.slice('equip_'.length);
      const dIdx = state.treasureDiscard.findIndex(t => t.uid === uid && t.type === 'Equipment');
      if (dIdx >= 0 && p.treasureHand.length < 2) {
        const [eq] = state.treasureDiscard.splice(dIdx, 1);
        p.treasureHand.push(eq);
        addLog(state, 'event', `Spooky Graveyard: ${p.name} reclaims ${eq.name} from the Treasure Discard pile!`);
      }
    } else if (eventId === 'dark_forest_search') {
      const idx = state.pathDeck.findIndex(c => c.uid === optionId);
      if (idx >= 0) {
        const [chosenEv] = state.pathDeck.splice(idx, 1);
        state.pathDeck = shuffle(state.pathDeck);
        state.pathDiscard.push(card);
        addLog(state, 'event', `Dark Forest reveals ${chosenEv.name} from the Path Deck!`);
        if ((chosenEv.lightEffect || chosenEv.darkEffect) && p.alignment === 2) {
          state.pendingPrompt = {
            type: 'alignment_choice',
            playerIndex: p.index,
            card: chosenEv,
            title: `${chosenEv.name}: Choose Light or Dark Effect`,
            subtitle: `${p.name} is Neutral — choose which path effect resolves!`,
            options: [
              { id: 'light', label: '☀ Light Effect', desc: chosenEv.lightEffect || 'No special Light effect.' },
              { id: 'dark', label: '☾ Dark Effect', desc: chosenEv.darkEffect || 'No special Dark effect.' },
            ],
          };
          return true;
        }
        resolveRevealedCardWithAlignment(state, chosenEv, p.alignment >= 2 ? 'light' : 'dark');
        return true;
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
      } else if (optionId.startsWith('main_')) {
        const slotIdx = Number(optionId.split('_')[1]);
        const sl = state.mainRoad?.[slotIdx];
        if (sl) {
          sl.faceUp = true;
          const key = `main:${slotIdx}`;
          for (const pl of state.players) pl.knownPathCards[key] = sl.card;
          recordRevealedCard(state, sourceLabel, `Main Road Slot ${slotIdx + 1}`, sl.card, sl.card.cardType, p.index);
          addLog(
            state,
            'event',
            `${sourceLabel} turns Main Road Slot ${slotIdx + 1} face up → ${sl.card.name}!`
          );
        }
      } else if (optionId === 'shortcut_0') {
        const sl = state.shortcut?.[0];
        if (sl) {
          sl.faceUp = true;
          for (const pl of state.players) pl.knownPathCards['shortcut:0'] = sl.card;
          recordRevealedCard(state, sourceLabel, 'Shortcut', sl.card, sl.card.cardType, p.index);
          addLog(
            state,
            'event',
            `${sourceLabel} turns Shortcut face up → ${sl.card.name}!`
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

  // Angel Light effect: auto-skip & Bless revealing player twice
  if (enemy.id === 'angel' && alignmentMode === 'light') {
    const favorBefore = revealer.alignment;
    deltaAlignment(state, revealer.index, 2, 'Angel (Light)');
    addLog(state, 'event', `Angel (Light): ${revealer.name} skips the battle and is Blessed twice (→ ${statusLabel(revealer.alignment)})!`);
    recordEnemyFx(state, {
      kind: 'light_blessing',
      enemyId: 'angel',
      enemyName: 'Angel',
      playerIndex: revealer.index,
      favorBefore,
      favorAfter: revealer.alignment,
      label: '☀ ANGEL BLESSING · BLESSED!',
    });
    state.pathDiscard.push(enemy);
    finishCurrentPathCard(state);
    return;
  }

  // Warrior Princess Light effect: optional skip & Bless revealing player
  if (enemy.id === 'warrior_princess' && alignmentMode === 'light') {
    state.pendingPrompt = {
      type: 'warrior_princess_skip',
      playerIndex: revealer.index,
      card: enemy,
      title: 'Warrior Princess (Light): Parley or Fight?',
      subtitle: 'Skip encounter to Bless yourself, or fight to recruit her as a +1 Black / +1 Blue Companion!',
      options: [
        { id: 'skip', label: 'Skip Encounter (☀ Bless Yourself)', desc: `Avoid combat and move Status ${statusLabel(revealer.alignment)} → ${statusLabel(Math.min(3, revealer.alignment + 1))}.` },
        { id: 'fight', label: 'Fight Warrior Princess', desc: '12 HP, Danger 5. Defeat to recruit her as a Companion!' },
      ],
    };
    return;
  }

  beginBattleState(state, enemy, alignmentMode);
}

function beginBattleState(state, enemy, alignmentMode) {
  let effectiveDanger = enemy.danger;
  if (enemy.id === 'black_dragon' && alignmentMode === 'light') {
    effectiveDanger = Math.max(1, effectiveDanger - 1);
  }
  state.phase = 'battle';
  state.battle = {
    enemy,
    alignmentMode,
    enemyHp: enemy.hp,
    enemyMaxHp: enemy.hp,
    danger: effectiveDanger,
    round: 1,
    substep: 'roll_danger', // 'roll_danger' | 'attacker_prep' | 'post_roll'
    redDice: [],
    dangerRollId: null,
    injuryAssignments: [],
    injuryChunkSize: 1,
    injuryTwinTheme: null,
    pendingInjuries: [0, 0, 0, 0],
    pendingDice: [[], [], [], []],
    attackerOrder: [],
    attackerPos: 0,
    rageStacks: [0, 0, 0, 0],
    lastRoll: null,
  };

  addLog(
    state,
    'combat',
    `BATTLE BEGINS vs ${enemy.name}${enemy.isBoss ? ' [BOSS]' : ''} (${enemy.hp} HP, Danger ${effectiveDanger})!`
  );
}

export function rollEnemyDangerDice(state) {
  if (state.phase !== 'battle' || !state.battle || state.battle.substep !== 'roll_danger') return false;
  const b = state.battle;
  const enemy = b.enemy;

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
      addLog(state, 'combat', `Infinite Purity rerolls ${purityRerolledIndices.length} Red Blank(s)!`);
    }
  }

  b.redDice = rolls;
  b.dangerRollId = nextRollId(state);
  const doubles = rolls.filter(d => d.face === 'injury2').length;
  const singles = rolls.filter(d => d.face === 'injury').length;
  const injuries = doubles * 2 + singles;
  const blanks = rolls.filter(d => d.face === 'blank').length;
  const clawDetail = doubles > 0 ? `${injuries} Claws (${doubles}× Double, ${singles}× Single)` : `${injuries} Claws`;
  addLog(state, 'combat', `Round ${b.round}: ${enemy.name} rolls ${b.danger} Red dice → ${clawDetail}, ${blanks} Blanks.`);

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
  if (enemy.id === 'eternal_demon' && blanks >= 2) {
    const favorBefore = state.players.map(pl => pl.alignment);
    const targets = [0, 1, 2, 3].map(off => (state.leaderIndex + off) % 4);
    addLog(state, 'warn', `Eternal Demon rolled ${blanks} Red Blanks! All players are Cursed!`);
    for (let i = 0; i < 4; i++) deltaAlignment(state, i, -1, 'Eternal Demon');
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
  if (enemy.id === 'unjust_despot' && blanks >= 3) {
    const order = [0, 1, 2, 3].map(off => (state.leaderIndex + off) % 4);
    const stolen = order
      .map(i => ({ playerIndex: i, count: state.players[i].treasureHand.length }))
      .filter(s => s.count > 0);
    addLog(state, 'warn', `Unjust Despot rolled ${blanks} Red Blanks! Everyone discards their held Treasure cards!`);
    for (const pl of state.players) {
      while (pl.treasureHand.length > 0) discardTreasureCard(state, pl.treasureHand.pop());
    }
    state.lastEnemyDangerSpecial = {
      specialId: nextRollId(state),
      rollId: b.dangerRollId,
      kind: 'unjust_despot',
      blanks,
      stolen,
    };
  }
  if (enemy.id === 'red_dragon' && blanks >= 3) {
    const hpBefore = state.players.map(pl => pl.hp);
    const targets = [0, 1, 2, 3]
      .map(off => (state.leaderIndex + off) % 4)
      .filter(i => !state.players[i].knockedOut && state.players[i].hp > 0);
    addLog(state, 'warn', `Red Dragon rolled ${blanks} Red Blanks! Fire breath hits everyone for 1 HP!`);
    for (let i = 0; i < 4; i++) damagePlayer(state, i, 1, 'Red Dragon breath');
    state.lastRedDragonBreath = {
      breathId: nextRollId(state),
      rollId: b.dangerRollId,
      blanks,
      hpBefore,
      hpAfter: state.players.map(pl => pl.hp),
      targets,
    };
  }
  if (enemy.id === 'smarmy_vizir' && blanks >= 2) {
    const beforeClasses = state.players.map(pl => ({
      id: pl.classId,
      name: getClassDef(pl)?.name || null,
    }));
    addLog(state, 'warn', `Smarmy Vizir rolled ${blanks} Red Blanks! All players flip their Class cards!`);
    for (let i = 0; i < 4; i++) flipPlayerClass(state, i, 'Smarmy Vizir');
    const order = [0, 1, 2, 3].map(off => (state.leaderIndex + off) % 4);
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
  b.pendingInjuries = [0, 0, 0, 0];
  b.pendingDice = [[], [], [], []];
  const doubleDice = [];
  const singleDice = [];
  rolls.forEach((d, i) => {
    if (d.face === 'injury2') doubleDice.push({ dieIdx: i, val: 2 });
    else if (d.face === 'injury') singleDice.push({ dieIdx: i, val: 1 });
  });

  const injuryAssignments = [];
  const aliveOrder = [0, 1, 2, 3]
    .map(off => (state.leaderIndex + off) % 4)
    .filter(idx => !state.players[idx].knockedOut);

  const stepSize =
    enemy.id === 'voracious_wolves' || (enemy.id === 'blue_dragon' && b.alignmentMode === 'dark') ? 2 : 1;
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
  // Voracious Wolves / Blue Dragon (Dark) pair only Single Claw dice 2 at a time.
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
  b.resolvedThisRound = [false, false, false, false];
  b.attackerOrder = aliveOrder;
  b.attackerPos = 0;
  b.lastRoll = null;
  b.substep = 'attacker_prep';
  return true;
}

export function getPlayerAttackDicePool(state, playerIndex) {
  const p = state.players[playerIndex];
  const pool = { black: 1, blue: 0, yellow: 0, green: 0, purple: 0, red: 0 }; // Base 1 Black from Background

  // Blessed -> +1 Yellow; Cursed -> +1 Red
  if (p.alignment === 3) pool.yellow += 1;
  if (p.alignment === 1) pool.red += 1;

  // Class dice
  const cls = getClassDef(p);
  if (cls && cls.dice) {
    for (const [col, n] of Object.entries(cls.dice)) pool[col] = (pool[col] || 0) + n;
  }
  if (cls && cls.id === 'dark_knight' && p.alignment === 1) {
    pool.purple += 2;
  }
  const pending = state.battle ? state.battle.pendingInjuries[playerIndex] : 0;
  if (cls && cls.id === 'berserker' && pending > 0) {
    pool.purple += 1;
  }
  if (cls && cls.id === 'monk' && pending === 0) {
    pool.blue += 1;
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
    if (['black', 'blue', 'yellow', 'green', 'purple', 'red'].includes(col) && typeof n === 'number' && n > 0) {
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
  for (const color of ['black', 'blue', 'yellow', 'green', 'purple', 'red']) {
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
    hitsByColor: { black: 0, blue: 0, yellow: 0, green: 0, purple: 0 },
    blanksByColor: { black: 0, blue: 0, yellow: 0, green: 0, purple: 0, red: 0 },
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
    if (col === 'purple' && eq && eq.id === 'phantom_kings_crooked_steel') perHit = 2;
    hitDamage += n * perHit;
    if (eq && eq.id === 'twin_blades') hitDamage += 1; // First hit of each color +1
  }

  // Class Special Damage & Effects
  let classBonusDamage = 0;
  const triggers = [];
  const bb = counts.blanksByColor;

  if (cls) {
    if (cls.id === 'white_mage' && bb.yellow >= 1 && bb.blue >= 1) {
      triggers.push({ kind: 'heal_all', amount: 1, text: 'Dawnmender: Yellow+Blue blank → Party heals 1 HP!' });
    }
    if (cls.id === 'black_mage' && bb.purple >= 1 && bb.red >= 1) {
      classBonusDamage += 8;
      triggers.push({ kind: 'dmg', text: 'Duskweaver: Purple+Red blank → +8 damage!' });
    }
    if (cls.id === 'priest' && bb.yellow >= 1) {
      triggers.push({ kind: 'priest_align', text: 'Priest: Yellow blank → Bless another player!' });
    }
    if (cls.id === 'veteran' && counts.totalHits >= 1 && counts.totalBlocks >= 1) {
      classBonusDamage += 1;
      triggers.push({ kind: 'dmg', text: 'Veteran: Sword+Shield → +1 damage!' });
    }
    if (cls.id === 'oathbreaker' && bb.green >= 1 && bb.blue >= 1) {
      classBonusDamage += 3;
      triggers.push({ kind: 'dmg', text: 'Oathbreaker: Green+Blue blank → +3 damage!' });
    }
    if (cls.id === 'mage' && bb.blue >= 2) {
      triggers.push({ kind: 'mage_align', amount: 1, text: 'Mage: 2+ Blue blanks → Bless yourself!' });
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
      classBonusDamage += 5;
      triggers.push({ kind: 'dmg', text: 'Assassin: Purple+Black blank → +5 damage!' });
    }
  }

  // Berserking Experiment takes DOUBLE damage from class special effects!
  if (b.enemy.id === 'berserking_experiment' && classBonusDamage > 0) {
    classBonusDamage *= 2;
    triggers.push({ kind: 'info', text: 'Berserking Experiment takes DOUBLE class effect damage!' });
  }

  // Equipment blank specials
  if (eq && eq.id === 'dracips_flute' && bb.blue >= 1) {
    triggers.push({ kind: 'flute', count: bb.blue, text: `Dracip's Flute: Reroll ${bb.blue} assigned Red ${bb.blue === 1 ? 'die' : 'dice'}!` });
  }

  // Shield blocking (all statuses can block; Red attack-die ✕ adds 1 Pending Injury to self)
  const effectiveBlocks = counts.totalBlocks;
  const pendingInj = (b.pendingInjuries[playerIndex] || 0) + counts.redInjuries;
  const selfDamage = Math.max(0, pendingInj - effectiveBlocks);

  return {
    totalDamage: hitDamage + classBonusDamage,
    hitDamage,
    classBonusDamage,
    effectiveBlocks,
    pendingInj,
    redInjuries: counts.redInjuries,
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
          ? ` (${totalBlueBlanks} Blue Blanks → will flip to Soulflayer on resolve!)`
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
    `${p.name} attacks [${rollDesc}] → ${out.totalDamage} dmg, ${out.effectiveBlocks} block vs ${out.pendingInj}✕.`
  );

  continueAttackTriggers(state, [...out.triggers], { playerIndex, out });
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
      for (let i = 0; i < 4; i++) healPlayer(state, i, tr.amount, 'Dawnmender');
    } else if (tr.kind === 'priest_align') {
      const others = state.players.filter(pl => pl.index !== playerIndex);
      state.pendingPrompt = {
        type: 'combat_trigger_choice',
        triggerKind: 'priest_align',
        playerIndex,
        card: getClassDef(p),
        remainingTriggers: triggers,
        ctx,
        title: 'Priest (Yellow Blank): Bless Another Player',
        subtitle: 'Choose another player to Bless (move 1 step toward Blessed).',
        options: others.map(pl => ({
          id: `target_${pl.index}`,
          label: `${pl.name} (${statusLabel(pl.alignment)} → ${statusLabel(Math.min(3, pl.alignment + 1))})`,
          desc: `Current Status: ${statusLabel(pl.alignment)}`,
        })),
      };
      return;
    } else if (tr.kind === 'mage_align') {
      deltaAlignment(state, playerIndex, tr.amount, 'Mage 2+ Blue Blanks');
    } else if (tr.kind === 'flute') {
      // If this attack already defeats the Enemy, combat ends immediately before injuries apply
      if (b.enemyHp - (ctx.out?.totalDamage || 0) <= 0) continue;

      const blocks = ctx.out?.effectiveBlocks || 0;
      const eligible = state.players.filter(pl => {
        if (pl.knockedOut || b.resolvedThisRound?.[pl.index]) return false;
        const pending = b.pendingInjuries[pl.index] || 0;
        if (pending <= 0) return false;
        if (pl.index === playerIndex && pending + (ctx.out?.redInjuries || 0) <= blocks) return false;
        return true;
      });

      if (eligible.length === 0) {
        addLog(state, 'combat', "Dracip's Flute: No eligible threatened party members remain to reroll.");
        continue;
      }

      const totalCount = tr.totalCount || tr.count || 1;
      const step = tr.step || 1;
      if ((tr.count || 1) > 1) {
        triggers.unshift({
          kind: 'flute',
          count: tr.count - 1,
          totalCount,
          step: step + 1,
          text: '',
        });
      }

      const stepLabel = totalCount > 1 ? ` (${step}/${totalCount})` : '';
      state.pendingPrompt = {
        type: 'combat_trigger_choice',
        triggerKind: 'flute',
        playerIndex,
        card: p.equipment,
        remainingTriggers: triggers,
        ctx,
        title: `Dracip's Flute — Reroll an Assigned Red Die${stepLabel}`,
        subtitle:
          'Choose an eligible party member (not yet resolved this round) to reroll 1 assigned Red die (Double Claw first). Blank cancels it; Claw stays (not reassigned).',
        options: eligible.map(pl => {
          const pending = b.pendingInjuries[pl.index] || 0;
          const isSelf = pl.index === playerIndex;
          const selfTotal = isSelf ? pending + (ctx.out?.redInjuries || 0) : pending;
          const unblocked = isSelf ? Math.max(0, selfTotal - blocks) : pending;
          const lethal = unblocked >= pl.hp;
          const detail = isSelf
            ? `${unblocked} unblocked (${blocks} blocked by your roll)${lethal ? ' · ⚠ Lethal threat!' : ''}`
            : `${lethal ? '⚠ Lethal threat! · ' : ''}Status: ${statusLabel(pl.alignment)} · 50% chance to cancel 1 injury`;
          return {
            id: `target_${pl.index}`,
            label: `${pl.name}${isSelf ? ' (You)' : ''} — ${pending} Pending ${pending === 1 ? 'Injury' : 'Injuries'} · ${pl.hp}/${pl.maxHp} HP`,
            desc: detail,
          };
        }),
      };
      return;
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

  // Class post-roll flip triggers
  const bb = out.blanksByColor;
  if (cls) {
    if (cls.id === 'archer' && bb.green >= 1 && bb.black >= 1) flipPlayerClass(state, playerIndex, 'Green+Black blank');
    else if (cls.id === 'sniper') flipPlayerClass(state, playerIndex, 'After Sniper attack');
    else if (cls.id === 'blue_mage' && bb.blue >= 3) flipPlayerClass(state, playerIndex, '3 Blue blanks');
    else if (cls.id === 'berserker' && bb.purple >= 1) flipPlayerClass(state, playerIndex, 'Purple blank');
    else if (cls.id === 'monk' && bb.blue >= 1) flipPlayerClass(state, playerIndex, 'Blue blank');
    else if (cls.id === 'corsair' && bb.black >= 2) flipPlayerClass(state, playerIndex, '2 Black blanks');
    else if (cls.id === 'snake_eyes' && bb.black >= 1) flipPlayerClass(state, playerIndex, 'Black blank');
  }

  // Record public attack resolution snapshot for Hit -> Enemy HP, Class Special -> Enemy Card, Block -> Pending Injury, and Unblocked Injury -> Player HP animations
  const enemyHpBefore = b.enemyHp;
  const enemyHpAfter = Math.max(0, b.enemyHp - out.totalDamage);
  const redInjuries = out.redInjuries || 0;
  const pendingBefore = (b.pendingInjuries[playerIndex] || 0) + redInjuries;
  const playerHpBefore = p.hp;
  const unblockedInjuries = enemyHpAfter > 0 && !p.knockedOut ? Math.max(0, pendingBefore - out.effectiveBlocks) : 0;
  const playerHpAfter = Math.max(0, playerHpBefore - unblockedInjuries);
  const rolledDiceSnap = (b.lastRoll?.dice || []).map((d, idx) => ({
    idx,
    color: d.color,
    face: d.face,
  }));

  let classSpecial = null;
  if (out.classBonusDamage > 0 && cls) {
    const pickIndices = (predicate, limit) =>
      rolledDiceSnap.filter(predicate).slice(0, limit).map(d => d.idx);
    let diceIndices = [];
    if (cls.id === 'assassin') {
      diceIndices = [
        ...pickIndices(d => d.face === 'blank' && d.color === 'purple', 1),
        ...pickIndices(d => d.face === 'blank' && d.color === 'black', 1),
      ];
    } else if (cls.id === 'black_mage') {
      diceIndices = [
        ...pickIndices(d => d.face === 'blank' && d.color === 'purple', 1),
        ...pickIndices(d => d.face === 'blank' && d.color === 'red', 1),
      ];
    } else if (cls.id === 'oathbreaker') {
      diceIndices = [
        ...pickIndices(d => d.face === 'blank' && d.color === 'green', 1),
        ...pickIndices(d => d.face === 'blank' && d.color === 'blue', 1),
      ];
    } else if (cls.id === 'blue_mage') {
      diceIndices = pickIndices(d => d.face === 'blank' && d.color === 'blue', 2);
    } else if (cls.id === 'soulflayer') {
      diceIndices = pickIndices(d => d.face === 'blank' && d.color === 'blue', 3);
    } else if (cls.id === 'veteran') {
      diceIndices = [
        ...pickIndices(d => d.face === 'hit', 1),
        ...pickIndices(d => d.face === 'block', 1),
      ];
    }
    classSpecial = {
      classId: cls.id,
      className: cls.name,
      damage: out.classBonusDamage,
      doubled: b.enemy.id === 'berserking_experiment',
      label: out.triggers.find(t => t.kind === 'dmg')?.text || `${cls.name} Special`,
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
    addLog(state, 'combat', `${p.name} blocked all ${remainingPending} Pending Injuries!`);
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
    b.substep = 'roll_danger';
    b.redDice = [];
    b.dangerRollId = null;
    b.injuryAssignments = [];
    b.resolvedThisRound = [false, false, false, false];
    b.initialInjuries = [0, 0, 0, 0];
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

function promptNextBanditLightPlayer(state, enemy, queue) {
  if (queue.length === 0) {
    state.pendingPrompt = null;
    if (state.status === 'playing') finishCurrentPathCard(state);
    return;
  }
  const idx = queue[0];
  const rest = queue.slice(1);
  const p = state.players[idx];
  const titleOwner = p.name === 'You' ? 'Your' : `${p.name}'s`;

  if (p.alignment < 3) {
    state.pendingPrompt = {
      type: 'bandit_light_choice',
      step: 'align',
      enemy,
      card: enemy,
      playerIndex: idx,
      queue: rest,
      title: `${enemy.name} (Light) — ${titleOwner} Status Choice`,
      subtitle: 'When defeated, all players may Bless themselves.',
      options: [
        { id: 'gain_align', label: '☀ Bless Yourself', desc: `Status ${statusLabel(p.alignment)} → ${statusLabel(p.alignment + 1)}` },
        { id: 'skip_align', label: 'Decline', desc: `Stay ${statusLabel(p.alignment)}` },
      ],
    };
  } else {
    promptNextBanditLightPlayer(state, enemy, rest);
  }
}

function handleEnemyDefeated(state) {
  const b = state.battle;
  const enemy = b.enemy;
  const mode = b.alignmentMode;
  const leaderIdx = state.leaderIndex;

  addLog(state, 'win', `VICTORY! ${enemy.name} is defeated!`);

  if (enemy.isBoss) {
    state.battle = null;
    state.status = 'won';
    state.endReason = `You defeated the Boss ${enemy.name}! Peace returns to the Realm — YOU WIN!`;
    addLog(state, 'win', state.endReason);
    return;
  }

  // Soldier -> Veteran upgrade on Dangerous enemy (Danger >= 4)
  if (enemy.danger >= 4) {
    for (const pl of state.players) {
      if (pl.classId === 'soldier') {
        flipPlayerClass(state, pl.index, `Defeated dangerous enemy (${enemy.name})`);
      }
    }
  }

  // Calculate rewards
  let maidenRewards = enemy.maidens || 0;
  let treasureRewards = enemy.treasures || 0;
  const isBanditLight = ['bandit', 'bandit_gang'].includes(enemy.id) && mode === 'light';
  const isOrcDark = enemy.id === 'orc' && mode === 'dark';

  if (enemy.id === 'angel' && mode === 'dark') {
    for (let i = 0; i < 4; i++) deltaAlignment(state, i, -1, 'Defeated Angel (Dark)');
    treasureRewards += 4;
  }
  if (['bandit', 'bandit_gang'].includes(enemy.id) && mode === 'dark') {
    const extraT = enemy.id === 'bandit_gang' ? 2 : 1;
    treasureRewards += extraT;
    addLog(state, 'event', `${enemy.name} (Dark): +${extraT} bonus Treasure!`);
  }
  if (enemy.id === 'rabbit') {
    const hpBefore = state.players.map(pl => pl.hp);
    const targets = [];
    for (let i = 0; i < 4; i++) {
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
    const eligible = [0, 1, 2, 3]
      .map(off => state.players[(leaderIdx + off) % 4])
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
    const eligible = [0, 1, 2, 3]
      .map(off => state.players[(leaderIdx + off) % 4])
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
          label: `${pl.name} equips Living Weapon`,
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
            label: `${pl.name} recruits Warrior Princess`,
            desc: '+1 Black die and +1 Blue die to attack rolls.',
          })),
          { id: 'skip', label: 'No One', desc: 'Leave her behind.' },
        ],
      };
      return;
    }
  }

  state.pathDiscard.push(enemy);

  // Goblin / Bandit / Bandit Gang (Light): each player MAY gain 1 alignment
  if (isBanditLight) {
    const queue = [0, 1, 2, 3].map(off => (leaderIdx + off) % 4);
    promptNextBanditLightPlayer(state, enemy, queue);
    return;
  }

  // Orc (Dark): Leader searches Treasure Deck for an Equipment of their choice
  if (isOrcDark) {
    const equips = state.treasureDeck.filter(t => t.type === 'Equipment');
    if (equips.length > 0) {
      state.pendingPrompt = {
        type: 'battle_reward_choice',
        rewardKind: 'orc_equipment',
        playerIndex: leaderIdx,
        card: enemy,
        title: 'Orc (Dark): Search Treasure Deck for an Equipment',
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
