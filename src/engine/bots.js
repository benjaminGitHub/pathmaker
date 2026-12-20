// Pathmaker Cooperative Bot AI
// Bots ONLY use legally known information (their own hand + face-up cards + cards they personally placed).
// Every action emits an explicit AI reasoning trace visible when Godmode is enabled.

import { CLASS_PAIR_BY_FACE } from '../data/cards.js';
import {
  addLog,
  castPathVote,
  enqueueStoryEvent,
  equipTreasureFromHand,
  getClassDef,
  getForcedExtraRollInfo,
  getPayableTreasures,
  getPlayerAttackDicePool,
  placePathCard,
  playConsumableTreasure,
  playMaidenInstant,
  previewRollOutcome,
  rescueMaidenToCamp,
  resolveActiveAttackRoll,
  resolvePendingPrompt,
  revealNextPathCard,
  rollActiveAttackerDice,
  rollEnemyDangerDice,
  setMaidenAsCompanion,
  useBackgroundAbility,
  useDarkAcolyteAscend,
  useIgnoreInjuryAbility,
  useLighteater,
  useMahaginsStaff,
  useRedMageHeal,
} from './gameEngine.js';

function isClassPairTaken(state, classId, excludePlayerIndex = -1) {
  const pairId = CLASS_PAIR_BY_FACE[classId];
  if (!pairId) return false;
  return state.players.some(
    pl => pl.index !== excludePlayerIndex && pl.classId && CLASS_PAIR_BY_FACE[pl.classId] === pairId
  );
}

function partyPowerScore(state) {
  let diceTotal = 0;
  let hpTotal = 0;
  let minHp = 4;
  for (const p of state.players) {
    hpTotal += p.hp;
    if (p.hp < minHp) minHp = p.hp;
    const pool = getPlayerAttackDicePool(state, p.index);
    diceTotal += Object.values(pool).reduce((a, b) => a + b, 0);
  }
  return { diceTotal, hpTotal, minHp };
}

function countPublicHeldBosses(state) {
  // Boss cards have distinct crimson card backs — visible public info to all players
  let count = 0;
  for (const p of state.players) {
    for (const c of p.pathHand || []) {
      if (c?.isBoss) count++;
    }
  }
  return count;
}

function assessBossReadiness(state) {
  const { diceTotal, hpTotal, minHp } = partyPowerScore(state);
  let estDpr = 0;
  let estBlocks = 0;
  let eqCount = 0;
  let compCount = 0;
  let classCount = 0;
  let sustainCount = 0;
  let lowHpBossHolders = 0;

  for (const p of state.players) {
    const pool = getPlayerAttackDicePool(state, p.index);
    const blk = pool.black || 0;
    const blu = pool.blue || 0;
    const amb = pool.amber || 0;
    const pur = pool.purple || 0;

    // Expected hits & blocks per round from raw dice
    estDpr += blk * 0.5 + amb * 0.33 + blu * 0.33 + pur * 0.67;
    estBlocks += blk * 0.17 + amb * 0.33 + blu * 0.33;

    if (p.classId) classCount++;
    if (p.equipment) eqCount++;
    if (p.companion && Object.keys(p.companion.companionDice || {}).length > 0) compCount++;

    // Equipment damage & sustain multipliers
    const eqId = p.equipment?.id;
    if (eqId === 'gun') estDpr += blk * 0.5;
    else if (eqId === 'rapier') estDpr += blu * 0.33;
    else if (eqId === 'phantom_kings_crooked_steel') estDpr += pur * 1.33;
    else if (eqId === 'twin_blades') {
      const colors = [blk, blu, amb, pur].filter(n => n > 0).length;
      estDpr += colors * 0.35;
    } else if (eqId === 'lighteater' && p.alignment > 1) {
      estDpr += 1.4;
    } else if (eqId === 'invisibility_cloak' || eqId === 'dracips_flute' || eqId === 'shield') {
      sustainCount++;
    }

    // Class burst & sustain
    if (p.classId === 'white_mage' && blu > 0) sustainCount += 1.5;
    else if (p.classId === 'red_mage' && p.alignment > 1) sustainCount += 1.2;
    else if (p.classId === 'dark_knight') sustainCount += 0.8;
    else if (['soulflayer', 'black_mage', 'assassin', 'sniper', 'veteran'].includes(p.classId)) {
      estDpr += 0.9;
    }

    // Battle consumables & unused combat backgrounds
    for (const t of p.treasureHand || []) {
      if (t.id === 'potion' || t.id === 'trick_room') sustainCount += 1.0;
      else if (t.id === 'rage_potion' || t.id === 'loaded_die') estDpr += 0.7;
    }
    if (p.background && !p.background.used) {
      if (p.background.id === 'wizard' || p.background.id === 'evasive') sustainCount += 0.8;
      else if (p.background.id === 'antihero' || p.background.id === 'firebrand') estDpr += 0.8;
    }

    if (p.hp <= 2 && (p.pathHand || []).some(c => c?.isBoss)) {
      lowHpBossHolders++;
    }
  }

  const publicHandBosses = countPublicHeldBosses(state);
  const escaped = state.escapedBosses?.length || 0;
  // Wiping to a Boss discards all K.O.'d players' hands -> held Bosses flood into Convergence!
  const wipeCausesConvergenceLoss = escaped + 1 + publicHandBosses >= 3;
  const knownWitchInCamp = (state.camp || []).some(m => m.faceUpInCamp && m.isWitch);
  const campNearWin = (state.camp?.length || 0) >= 3 && !knownWitchInCamp;

  const upgrades = classCount + eqCount + compCount;
  let ready =
    diceTotal >= 17 &&
    estDpr >= 11.5 &&
    upgrades >= 6 &&
    eqCount + compCount >= 4 &&
    hpTotal >= 13 &&
    minHp >= 2 &&
    (estBlocks >= 3.0 || sustainCount >= 2);

  // If wiping would trigger a Convergence cascade (held Bosses dropped -> 3/3 loss) and skipping is safe,
  // demand much stronger gear & healthy Boss-holders before risking the fight!
  if (ready && wipeCausesConvergenceLoss && escaped < 2) {
    ready =
      diceTotal >= 19 &&
      estDpr >= 13.2 &&
      hpTotal >= 14 &&
      minHp >= 2 &&
      lowHpBossHolders === 0 &&
      (estBlocks >= 3.5 || sustainCount >= 2.5);
  }

  // If 0 Bosses are in Convergence and we are 1 Maiden away from a clean Camp win, don't gamble on a Boss unless overwhelming
  if (ready && escaped === 0 && campNearWin) {
    ready = estDpr >= 14.5 && hpTotal >= 15;
  }

  return {
    ready,
    diceTotal,
    hpTotal,
    minHp,
    estDpr,
    estBlocks,
    sustainCount,
    publicHandBosses,
    lowHpBossHolders,
    wipeCausesConvergenceLoss,
  };
}

export function isPartyBossReady(state) {
  return assessBossReadiness(state).ready;
}

function evaluateBossEncounter(state) {
  const info = assessBossReadiness(state);
  const escaped = state.escapedBosses?.length || 0;
  if (info.ready) return 6.5; // Truly geared up & healthy — hunt the Boss to win!
  if (escaped >= 2) return 2.5; // MUST NOT let 3rd Boss escape!
  // Skipping this Boss is safe (Convergence stays <= 2/3), whereas fighting risks a party wipe!
  if (info.wipeCausesConvergenceLoss) return -16.0; // Wiping drops held Boss cards -> instant 3/3 Convergence loss!
  if (escaped === 0) return -12.5; // 0 in Convergence — let it pass safely while we keep gearing up
  return -11.0; // 1 in Convergence, not strong enough yet
}

// Heuristic value of walking onto a card for this party right now (routeKey: 'main' = King's Road, 'shortcut' = Dreadwood)
function evaluateCardForParty(state, card, routeKey = null) {
  if (!card) return 0;
  const { diceTotal, hpTotal } = partyPowerScore(state);
  const isKing = routeKey === 'main';
  const isDanger = routeKey === 'shortcut';

  if (card.cardType === 'event') {
    if (card.id === 'sirens_song') {
      return -1.4; // Always face-up, lures party onto its road, Curses revealer
    }
    if (card.id === 'conscription') {
      const needsClass = state.players.some(p => !p.classId);
      if (isKing) return needsClass ? 2.8 : -0.4;
      if (isDanger) return -1.2; // Dreadwood: Curse yourself
      return needsClass ? 1.5 : -0.5;
    }
    if (card.id === 'quiet_graveyard') {
      const topDiscard = state.treasureDiscard[state.treasureDiscard.length - 1];
      if (isKing) return hpTotal < 14 ? 3.4 : 2.6; // Heal 1 + Bless
      if (isDanger) return topDiscard?.type === 'Equipment' ? 2.4 : -0.6;
      return 2.6;
    }
    if (card.id === 'traveling_merchant') {
      const anyTr = state.players.some(p => p.treasureHand.length > 0);
      if (isKing) return anyTr ? 3.5 : 1.0;
      if (isDanger) return 2.3; // Draw 1 Treasure + Curse self
      return 2.8;
    }
    if (card.id === 'premonition') {
      const hiddenCamp = state.camp.filter(m => !m.faceUpInCamp).length;
      return hiddenCamp >= 2 ? 3.6 : hiddenCamp >= 1 ? 2.2 : 0.6;
    }
    if (card.id === 'abandoned_cart') {
      if (isKing) return 3.2; // King's Road: Draw 1 Treasure!
      if (isDanger) return hpTotal <= 10 ? -2.8 : -1.8; // Dreadwood: Lose 1 hit point
      return 1.4;
    }
    if (card.id === 'barracks') {
      const classless = state.players.some(p => !p.classId);
      if (isKing) return (hpTotal < 14 ? 3.2 : 2.2) + (classless ? 2.2 : 0.4);
      if (isDanger) return (hpTotal < 14 ? 3.0 : 2.0) + (classless ? 1.8 : 0.2);
      return 4.2;
    }
    if (card.id === 'magic_tower') {
      const hasTr = state.players.some(p => getPayableTreasures(p).length > 0);
      const classless = state.players.some(p => !p.classId);
      const hiddenCamp = state.camp.filter(m => !m.faceUpInCamp).length;
      if (isKing) return hasTr && classless ? 3.4 : 0.8;
      if (isDanger) return hasTr && (classless || hiddenCamp >= 2) ? 3.6 : 1.0;
      return 3.0;
    }
    if (card.id === 'back_alley') {
      const classless = state.players.some(p => !p.classId);
      const hiddenCamp = state.camp.filter(m => !m.faceUpInCamp).length;
      const has2Tr = state.players.some(p => getPayableTreasures(p).length >= 2);
      if (isKing) return (classless ? 3.0 : 1.0) + (hiddenCamp >= 2 ? 1.4 : 0.4);
      if (isDanger) return (classless ? 3.2 : 1.2) + (has2Tr ? 1.6 : 0.3);
      return 3.2;
    }
    if (card.id === 'council') {
      const usedBgs = state.players.filter(p => p.background?.used).length;
      return usedBgs >= 2 ? 4.4 : usedBgs === 1 ? 2.6 : 0.8;
    }
    if (card.id === 'trailblaze') {
      return isDangerousDestination(state) ? 3.8 : 1.0;
    }
    if (card.id === 'chapel') {
      const hasTr = state.players.some(p => getPayableTreasures(p).length > 0);
      const classless = state.players.some(p => !p.classId);
      const knownWitch = state.camp.some(m => m.faceUpInCamp && m.isWitch);
      if (isKing) return hasTr ? (classless ? 4.0 : 2.6) : 0.6;
      if (isDanger) return hasTr && knownWitch ? 5.2 : hasTr && state.camp.length >= 2 ? 2.4 : 0.6;
      return 3.4;
    }
    if (card.id === 'inn') {
      const classless = state.players.some(p => !p.classId);
      if (isKing) return hpTotal < 13 ? 4.0 : 1.4;
      if (isDanger) return (classless ? 2.8 : 0.8) + (hpTotal >= 13 ? 1.6 : -0.4);
      return hpTotal < 13 ? 3.6 : 2.2;
    }
    if (card.id === 'gift') {
      const needsTr = state.players.some(p => p.treasureHand.length < 2);
      if (isKing) return 1.5;
      if (isDanger) return needsTr ? 2.2 : 0.2;
      return 1.8;
    }
    if (card.id === 'dark_forest') {
      const knownWitchInCamp = state.camp.some(m => m.faceUpInCamp && m.isWitch);
      const revealedInCamp = state.camp.filter(m => m.faceUpInCamp).length;
      const baseRisk =
        state.camp.length >= 3 && knownWitchInCamp
          ? -4.2
          : state.camp.length >= 3
          ? -1.8
          : knownWitchInCamp
          ? -1.6
          : -0.6;
      if (isDanger) {
        return baseRisk - (revealedInCamp > 0 ? 1.8 : 0.6);
      }
      return baseRisk;
    }
    const goodEvents = {
      brief_respite: hpTotal < 13 ? 4.2 : 2.8,
      romantic_vista: 3.5,
      dark_shrine: -0.6,
      inquisition: state.camp.length > 0 ? 1.5 : 0.2,
      wingman: 3.0,
      betrothal: 0.5,
      separation: -2.0,
    };
    return goodEvents[card.id] ?? 1.0;
  }

  // Enemy evaluation
  if (card.isBoss) {
    return evaluateBossEncounter(state);
  }

  if (card.id === 'angel') {
    const unblessed = state.players.filter(
      p => p.alignment < 3 && p.classId !== 'dark_knight' && p.classId !== 'black_mage'
    ).length;
    if (isKing) return 3.4 + unblessed * 0.7; // King's Road: Auto-skip & Bless ALL players (zero fight!)
    if (isDanger) return diceTotal >= 11 && hpTotal >= 13 ? 4.2 : -2.8; // Dreadwood: Fight for +4 Treasure & Curse all
    return 3.0 + unblessed * 0.4;
  }

  if (card.id === 'warrior_princess') {
    const unblessed = state.players.filter(
      p => p.alignment < 3 && p.classId !== 'dark_knight' && p.classId !== 'black_mage'
    ).length;
    if (isKing) return unblessed > 0 ? 3.8 : 2.8; // King's Road: Mandatory skip & Bless revealer (zero fight!)
    if (isDanger) {
      // Dreadwood: Fight to recruit her as a +1 Black / +1 Blue Companion!
      const openCompSlot = state.players.some(pl => !pl.companion);
      return diceTotal >= 10 && hpTotal >= 13 ? (openCompSlot ? 4.4 : 2.4) : -3.4;
    }
    return unblessed > 0 ? 3.0 : 2.2;
  }

  let baseScore = 0;
  if (card.hp <= 4 && card.danger <= 2) {
    baseScore = 4.0; // Easy loot (Rabbit, Golden Mushroom)
  } else if (card.hp <= 8 && card.danger <= 4) {
    baseScore = diceTotal >= 6 && hpTotal >= 10 ? 2.6 : 0.6; // Bandit, Bandit Gang, Murder
  } else if (card.hp <= 10 && card.danger <= 4) {
    baseScore = diceTotal >= 8 && hpTotal >= 12 ? 2.4 + (card.maidens || 0) * 0.6 : -1.8; // Orc, Spore Spewer
  } else if (card.id === 'red_dragon') {
    baseScore = diceTotal >= 14 && hpTotal >= 14 ? 3.0 + (card.maidens || 0) * 0.7 : -4.8;
  } else if (card.hp <= 13 && card.danger <= 5) {
    baseScore = diceTotal >= 10 && hpTotal >= 13 ? 2.6 + (card.maidens || 0) * 0.7 : -3.4;
  } else {
    baseScore = diceTotal >= 13 && hpTotal >= 14 ? 3.0 + (card.maidens || 0) * 0.8 : -4.6;
  }

  // Road-specific Enemy modifiers
  if (card.id === 'orc' && isDanger && diceTotal >= 8 && hpTotal >= 11) baseScore += 2.3; // Search Equipment!
  if (card.id === 'bandit_gang') {
    if (isDanger && diceTotal >= 6 && hpTotal >= 10) baseScore += 1.8; // +2 bonus Treasure!
    else if (isKing && diceTotal >= 6) baseScore += 0.6; // Bless revealer
  }
  if (card.id === 'bandit' && isDanger && diceTotal >= 5 && hpTotal >= 9) baseScore += 1.1; // +1 bonus Treasure!
  if (card.id === 'black_dragon') {
    if (isKing) baseScore += 1.8; // King's Road: Starts with 4 fewer HP (12/16)!
    if (isDanger) baseScore -= 1.3; // Dreadwood: HP loss Curses!
  }
  if (card.id === 'blue_dragon' && isDanger) baseScore -= 1.5; // Single Claws 2 at a time!
  if (card.id === 'voracious_wolves' && isDanger) baseScore -= 1.2; // Dreadwood: Single Claws 2 at a time!

  return baseScore;
}

export function getNextBotActor(state) {
  if (state.status !== 'playing') return null;

  if (state.pendingPrompt) {
    const p = state.players[state.pendingPrompt.playerIndex];
    return p && p.isBot ? { playerIndex: p.index, kind: 'prompt' } : null;
  }

  if (state.phase === 'placement') {
    const active = state.players[state.activePlayerIndex];
    return active.isBot ? { playerIndex: active.index, kind: 'placement' } : null;
  }

  if (state.phase === 'voting') {
    for (let i = 0; i < 4; i++) {
      if (state.players[i].isBot && state.votes[i] === null) {
        return { playerIndex: i, kind: 'vote' };
      }
    }
    return null;
  }

  if (state.phase === 'pathing' && state.pathSubstep === 'prep') {
    const active = state.players[state.activePlayerIndex];
    return active.isBot ? { playerIndex: active.index, kind: 'path_prep' } : null;
  }

  if (state.phase === 'battle' && state.battle) {
    const b = state.battle;
    if (b.substep === 'roll_danger') {
      const leader = state.players[state.leaderIndex];
      return leader.isBot ? { playerIndex: leader.index, kind: 'battle_danger' } : null;
    }
    if (b.substep === 'attacker_prep') {
      const idx = b.attackerOrder[b.attackerPos];
      const attacker = state.players[idx];
      return attacker && attacker.isBot ? { playerIndex: idx, kind: 'battle_attack' } : null;
    }
    if (b.substep === 'post_roll' && b.lastRoll) {
      const idx = b.lastRoll.playerIndex;
      const attacker = state.players[idx];
      return attacker && attacker.isBot ? { playerIndex: idx, kind: 'battle_resolve' } : null;
    }
  }

  return null;
}

export function stepBotAI(state) {
  const actor = getNextBotActor(state);
  if (!actor) return false;

  switch (actor.kind) {
    case 'prompt':
      return handleBotPrompt(state, actor.playerIndex);
    case 'placement':
      return handleBotPlacement(state, actor.playerIndex);
    case 'vote':
      return handleBotVote(state, actor.playerIndex);
    case 'path_prep':
      return handleBotPathPrepAndReveal(state, actor.playerIndex);
    case 'battle_danger':
      return rollEnemyDangerDice(state);
    case 'battle_attack':
      return handleBotBattlePrepAndRoll(state, actor.playerIndex);
    case 'battle_resolve':
      return handleBotBattlePostRoll(state, actor.playerIndex);
  }
  return false;
}

// ---------- BOT PERSONALITIES (DISTINCT COOPERATIVE TABLE STYLES) ----------

const BOT_PERSONALITIES = [
  {
    id: 'tactician',
    label: 'Tactician',
    unknownMod: -0.05,
    shortcutBias: 0.2,
    woundedShortcutBonus: 0.7,
    baitBadMain1: true,
  },
  {
    id: 'pathfinder',
    label: 'Pathfinder',
    unknownMod: -0.3,
    shortcutBias: 1.2,
    woundedShortcutBonus: 0.95,
    baitBadMain1: true,
  },
  {
    id: 'caretaker',
    label: 'Caretaker',
    unknownMod: -0.18,
    shortcutBias: 0.55,
    woundedShortcutBonus: 1.5,
    baitBadMain1: true,
  },
  {
    id: 'treasure_hunter',
    label: 'Treasure Hunter',
    unknownMod: 0.2,
    shortcutBias: -0.95,
    woundedShortcutBonus: 0.25,
    baitBadMain1: false,
  },
];

function getBotPersonality(botIdx) {
  return BOT_PERSONALITIES[botIdx % BOT_PERSONALITIES.length];
}

let _chatterSeq = 0;

const BOT_CHATTER = {
  tactician: {
    baitMain: ["Don't touch King's Road.", 'Take the Dreadwood—skip Main.'],
    stockShortcut: ['Left a clean play in Dreadwood.', 'Dreadwood is the smart line.'],
    buryMain: ["King's Road just got risky.", "I'd skip Main this round."],
    goodMain: ["King's Road is solid.", 'Good value down Main.'],
    weakShortcut: ['Skip Dreadwood—go Main.', "Nothing worth it in Dreadwood."],
    forcedBoss: ['Watch that crimson back.', 'Had to drop a Boss—careful.'],
    bossReady: ["We're ready. End the Boss!", 'Time to slay this Boss.'],
    voteMain: ["King's Road is optimal.", "Let's take King's Road."],
    voteShortcut: ['Dreadwood trims the risk.', 'Through the Dreadwood—keep it tight.'],
    voteUrgentBoss: ["Can't let that Boss converge!"],
    kill: ['Clean finish.', 'Target down.'],
    bigHit: ['Solid strike.', 'Right on target.'],
    bigBlock: ['Shields held.', 'Blocked clean.'],
    lowHp: ['Need healing soon!', 'Running dangerously low.'],
    campSafe: ['One closer to Camp 4.'],
    campSus: ['Might want to peek Camp soon...'],
    equip: ['Good upgrade.'],
  },
  pathfinder: {
    baitMain: ["Trust me—don't go Main!", 'Avoid King\'s Road this round.'],
    stockShortcut: ['Dreadwood is worth a look.', 'Left a gift in the Dreadwood.'],
    buryMain: ["King's Road just turned ugly.", 'Stay off Main if you can.'],
    goodMain: ["King's Road looks clear.", 'Good trail on Main.'],
    weakShortcut: ['Dreadwood is a trap—go Main.', "Wouldn't bother with Dreadwood."],
    forcedBoss: ['Oof... watch that Boss back!', 'Sorry—had to place a Boss.'],
    bossReady: ["Geared up—let's hunt that Boss!"],
    voteMain: ["King's Road—trust the map.", 'Need the stops on Main.'],
    voteShortcut: ['Short & fast—take Dreadwood.', 'Dreadwood looks cleaner.'],
    voteUrgentBoss: ["Stop! Can't let that Boss flee!"],
    kill: ['Trail cleared!', 'Down it goes!'],
    bigHit: ["That'll leave a mark!", 'Direct hit!'],
    bigBlock: ['Barely grazed me!', 'Dodged the worst!'],
    lowHp: ['Rough trail... need a heal!', 'Hanging by a thread!'],
    campSafe: ['Safe by the campfire.'],
    campSus: ['Uh... check Camp at a Chapel.'],
    equip: ['Handy gear for the road.'],
  },
  caretaker: {
    baitMain: ["Stay off King's Road, please!", "That road's trouble..."],
    stockShortcut: ["Let's keep this round short.", 'Quick path through Dreadwood.'],
    buryMain: ['Main Road got dangerous!', "Let's avoid Main this time."],
    goodMain: ['Put some relief on Main.', "King's Road will patch us up."],
    weakShortcut: ["Stay on King's Road with me.", "Dreadwood isn't safe."],
    forcedBoss: ['Oh no... had to drop a Boss!', 'Careful—Boss on the board!'],
    bossReady: ["We're strong enough. Let's win!"],
    voteMain: ["King's Road has what we need.", 'We need the stops on Main.'],
    voteShortcut: ["Too hurt for the long road!", 'Dreadwood—get us through safe.'],
    voteUrgentBoss: ["Can't let a 3rd Boss complete the Convergence!"],
    kill: ['Everyone still standing?', 'Phew—got it!'],
    bigHit: ['Nice blow!', 'Keep pressing!'],
    bigBlock: ['Not today!', 'Held the line!'],
    lowHp: ['Oof—anyone have a Potion?', "I'm badly hurt!"],
    campSafe: ['Another Maiden safe in Camp!'],
    campSus: ['Let\'s visit Chapel before Camp fills...'],
    equip: ['That will help protect us.'],
  },
  treasure_hunter: {
    baitMain: ['King\'s Road looks nasty.', 'Even I\'d skip Main here.'],
    stockShortcut: ['Fine—Dreadwood has a prize.', 'Quick grab in the Dreadwood.'],
    buryMain: ['Oops—Main just got spicy.', 'Might wanna duck Main.'],
    goodMain: ["King's Road is stacked!", 'Good loot down Main!'],
    weakShortcut: ['Nothing good in Dreadwood.', 'Skip the woods—go Main!'],
    forcedBoss: ['Hope we\'re feeling brave!', 'Big bounty—or big trouble...'],
    bossReady: ['Time to collect that Boss bounty!'],
    voteMain: ['More road, more treasure!', "King's Road—let's get paid."],
    voteShortcut: ['Alright, alright—Dreadwood it is.', 'Fine, let\'s rush Destination.'],
    voteUrgentBoss: ["Don't let that Boss walk!"],
    kill: ["Bounty's ours!", 'Payday!'],
    bigHit: ['Boom! Felt that one!', 'Now THAT is damage!'],
    bigBlock: ['Can\'t touch this!', 'Not a scratch!'],
    lowHp: ['Okay, okay—need a heal!', 'Too close for comfort!'],
    campSafe: ['Camp is filling up nicely!'],
    campSus: ['Heh... maybe peek Camp later.'],
    equip: ['Shiny upgrade!', 'Now we\'re talking!'],
  },
};

function pickChatterLine(personaId, key) {
  const bank = BOT_CHATTER[personaId] || BOT_CHATTER.tactician;
  const arr = bank[key] || BOT_CHATTER.tactician[key];
  if (!arr || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function setBotChatter(state, botIdx, key, { tone = 'neutral', stickyPhase = null, dedupeKey = null } = {}) {
  if (!state.botChatter || typeof state.botChatter !== 'object') {
    state.botChatter = {};
  }
  const prev = state.botChatter[botIdx];
  const now = Date.now();
  if (prev) {
    if (dedupeKey && prev.dedupeKey === dedupeKey) return;
    if (!stickyPhase && prev.key === key && now - (prev.at || 0) < 14000) return;
  }
  const persona = getBotPersonality(botIdx);
  const text = pickChatterLine(persona.id, key);
  if (!text) return;
  state.botChatter[botIdx] = {
    text,
    key,
    tone,
    stickyPhase,
    dedupeKey,
    round: state.turnNumber,
    seq: ++_chatterSeq,
    at: now,
  };
}

// ---------- BOT MAPPING (CONVERGING 5-CARD BOARD) ----------

function handleBotPlacement(state, botIdx) {
  const bot = state.players[botIdx];
  if (bot.pathHand.length === 0) return false;

  const persona = getBotPersonality(botIdx);
  const isLeader = botIdx === state.leaderIndex;
  const scored = bot.pathHand
    .map(c => ({
      card: c,
      score: evaluateCardForParty(state, c),
      mainScore: evaluateCardForParty(state, c, 'main'),
      dangerScore: evaluateCardForParty(state, c, 'shortcut'),
    }))
    .sort((a, b) => b.score - a.score);

  const nonBossScored = scored.filter(s => !s.card.isBoss);
  const nonBossMain = [...nonBossScored].sort((a, b) => b.mainScore - a.mainScore);
  const nonBossShort = [...nonBossScored].sort((a, b) => b.dangerScore - a.dangerScore);
  const bossScored = scored.filter(s => s.card.isBoss);
  const readyToFightBoss = isPartyBossReady(state);

  let targetPath = 'main';
  let chosenSlot = 0;
  let chosen = scored[0];
  let slotNote = '';

  if (isLeader) {
    // Torchbearer places 1 FACE-UP card on ANY open road slot (Gatehouse, King's Road, or Dreadwood)
    const openGate = (state.gateRoad || []).map((s, i) => (s === null ? i : -1)).filter(i => i >= 0);
    const openMain = (state.mainRoad || []).map((s, i) => (s === null ? i : -1)).filter(i => i >= 0);
    const openShort = (state.shortcut || []).map((s, i) => (s === null ? i : -1)).filter(i => i >= 0);
    const shortcutOpen = openShort.length > 0;
    const nextShortSlot = openShort[0] ?? 0;
    if (openGate.length === 0 && openMain.length === 0 && !shortcutOpen) return false;

    const destCard = state.destination?.card || null;
    const destDangerous = isDangerousDestination(state);
    const { hpTotal } = partyPowerScore(state);
    const legalNonDark = nonBossMain.filter(s => s.card.id !== 'dark_shrine');
    const bestMain = legalNonDark[0] || nonBossMain[0] || null;
    const worstMain = legalNonDark.length > 1 ? legalNonDark[legalNonDark.length - 1] : null;
    const bestShort = nonBossShort[0] || null;
    const trailblazeCard = legalNonDark.find(s => s.card.id === 'trailblaze') || null;
    const destVeryScary =
      destCard &&
      ((destCard.isBoss && !readyToFightBoss) ||
        (destDangerous && evaluateCardForParty(state, destCard, 'main') <= -2.0));
    const dangerSpecialist = shortcutOpen
      ? nonBossShort.find(item => item.dangerScore >= 2.6 && item.dangerScore >= item.mainScore + 1.0) || null
      : null;

    if (bossScored.length > 0 && readyToFightBoss && !destCard?.isBoss) {
      chosen = bossScored[0];
      if (openGate.length > 0) {
        targetPath = 'gate';
        chosenSlot = openGate[0];
        slotNote = 'party is Boss-ready — placing Boss face-up on Gatehouse for an immediate kill';
      } else if (shortcutOpen && !destDangerous && openShort.length <= openMain.length) {
        targetPath = 'shortcut';
        chosenSlot = nextShortSlot;
        slotNote = 'party is Boss-ready — placing Boss face-up on Dreadwood for a fast kill';
      } else if (openMain.length > 0) {
        targetPath = 'main';
        chosenSlot = openMain[0];
        slotNote = "party is Boss-ready — placing Boss face-up on King's Road";
      } else {
        targetPath = 'shortcut';
        chosenSlot = nextShortSlot;
        slotNote = 'party is Boss-ready — placing Boss face-up on Dreadwood';
      }
    } else if (trailblazeCard && destVeryScary) {
      chosen = trailblazeCard;
      if (openGate.length > 0) {
        targetPath = 'gate';
        chosenSlot = openGate[0];
        slotNote = `${persona.label}: placing Trailblaze face-up on Gatehouse to reroll scary Destination (${destCard.name})!`;
      } else if (openMain.length > 0) {
        targetPath = 'main';
        chosenSlot = openMain[0];
        slotNote = `${persona.label}: placing Trailblaze face-up on King's Road to reroll scary Destination (${destCard.name})!`;
      } else {
        targetPath = 'shortcut';
        chosenSlot = nextShortSlot;
        slotNote = `${persona.label}: placing Trailblaze face-up on Dreadwood to reroll scary Destination (${destCard.name})!`;
      }
    } else if (openGate.length > 0 && bestMain && bestMain.mainScore >= 1.6) {
      // On The Gatehouse, Torchbearer opens with a helpful shared opener card!
      targetPath = 'gate';
      chosenSlot = openGate[0];
      chosen = bestMain;
      slotNote = `${persona.label}: opening Gatehouse face-up with ${bestMain.card.name} for the whole party`;
    } else if (
      shortcutOpen &&
      !destDangerous &&
      (dangerSpecialist ||
        (bestShort &&
          bestShort.dangerScore >= 1.8 &&
          (persona.id === 'pathfinder' ||
            (hpTotal <= 12 && persona.id !== 'treasure_hunter') ||
            (bestShort.card.id === 'dark_shrine' && bestShort.dangerScore >= 1.8))))
    ) {
      targetPath = 'shortcut';
      chosenSlot = nextShortSlot;
      chosen = dangerSpecialist || bestShort;
      slotNote = dangerSpecialist
        ? `${persona.label}: advertising ${dangerSpecialist.card.name} face-up on Dreadwood for its Dreadwood payoff`
        : `${persona.label}: opening face-up on Dreadwood with ${bestShort.card.name}`;
    } else if (openMain.length > 0) {
      targetPath = 'main';
      chosenSlot = openMain[0];
      const bestIsPrep = bestMain && (isHealingCard(bestMain.card) || isMaidenCard(bestMain.card) || isUpgradeCard(bestMain.card));
      const shouldBaitShortcut =
        persona.baitBadMain1 &&
        !(destDangerous && bestIsPrep) &&
        worstMain &&
        bestMain &&
        worstMain.card.uid !== bestMain.card.uid &&
        worstMain.mainScore <= 0.6 &&
        bestMain.mainScore >= 2.0 &&
        (worstMain.mainScore < 0 || persona.id === 'pathfinder');

      if (shouldBaitShortcut) {
        chosen = worstMain;
        slotNote = `${persona.label}: frontloading ${worstMain.card.name} face-up on King's Road to encourage taking Dreadwood and discarding it`;
      } else {
        chosen = bestMain || bossScored[0];
        slotNote =
          bestMain
            ? destDangerous && bestIsPrep
              ? `${persona.label}: prepping King's Road with ${bestMain.card.name} before dangerous Destination (${destCard.name})`
              : `${persona.label}: setting face-up opener on King's Road${bossScored.length > 0 ? ' (holding Boss in hand)' : ''}`
            : "forced Boss opener on King's Road";
      }
    } else if (openGate.length > 0) {
      targetPath = 'gate';
      chosenSlot = openGate[0];
      chosen = bestMain || bossScored[0];
      slotNote = `${persona.label}: setting Gatehouse opener`;
    } else {
      targetPath = 'shortcut';
      chosenSlot = nextShortSlot;
      chosen = bestShort || bossScored[0];
      slotNote = `${persona.label}: opening face-up on Dreadwood`;
    }
  } else {
    // Players 2, 3, 4 place 1 face-down card on ANY remaining open road slot (Gatehouse, King's Road, or Dreadwood)
    const openGate = (state.gateRoad || []).map((s, i) => (s === null ? i : -1)).filter(i => i >= 0);
    const openMain = (state.mainRoad || []).map((s, i) => (s === null ? i : -1)).filter(i => i >= 0);
    const openShort = (state.shortcut || []).map((s, i) => (s === null ? i : -1)).filter(i => i >= 0);
    const shortcutOpen = openShort.length > 0;
    const nextShortSlot = openShort[0] ?? 0;
    if (openGate.length === 0 && openMain.length === 0 && !shortcutOpen) return false;

    const faceUpMainSlots = (state.mainRoad || []).filter(s => s?.faceUp && s.card);
    const faceUpShortSlots = (state.shortcut || []).filter(s => s?.faceUp && s.card);
    const main1Score =
      faceUpMainSlots.length > 0
        ? faceUpMainSlots.reduce((sum, s) => sum + evaluateCardForParty(state, s.card, 'main'), 0) / faceUpMainSlots.length
        : faceUpShortSlots.length > 0
          ? -(faceUpShortSlots.reduce((sum, s) => sum + evaluateCardForParty(state, s.card, 'shortcut'), 0) / faceUpShortSlots.length) * 0.4
          : 0;
    const { hpTotal } = partyPowerScore(state);
    const sirenOnMain = (state.mainRoad || []).some(s => s?.card?.id === 'sirens_song');
    const sirenOnShortcut = (state.shortcut || []).some(s => s?.card?.id === 'sirens_song');

    if (bossScored.length > 0 && readyToFightBoss && !(sirenOnMain && openMain.length === 0 && openGate.length === 0) && !(sirenOnShortcut && !shortcutOpen && openGate.length === 0)) {
      chosen = bossScored[0];
      if (openGate.length > 0) {
        targetPath = 'gate';
        chosenSlot = openGate[0];
        slotNote = 'party is Boss-ready — placing Boss on Gatehouse for a guaranteed showdown';
      } else if (sirenOnMain && openMain.length > 0) {
        targetPath = 'main';
        chosenSlot = openMain[0];
        slotNote = "party is Boss-ready — placing Boss on Siren-lured King's Road";
      } else if (shortcutOpen && !sirenOnMain && (openShort.length <= openMain.length || openMain.length === 0)) {
        targetPath = 'shortcut';
        chosenSlot = nextShortSlot;
        slotNote = 'party is Boss-ready — placing Boss on Dreadwood for quick kill';
      } else if (openMain.length > 0) {
        targetPath = 'main';
        chosenSlot = openMain[0];
        slotNote = "party is Boss-ready — placing Boss on King's Road";
      } else {
        targetPath = 'shortcut';
        chosenSlot = nextShortSlot;
        slotNote = 'party is Boss-ready — placing Boss on Dreadwood';
      }
    } else if (nonBossScored.length > 0) {
      const legalGate = nonBossMain.filter(s => s.card.id !== 'dark_shrine');
      const bestGate = legalGate[0] || null;
      const bestMain = nonBossMain[0];
      const worstMain = nonBossMain[nonBossMain.length - 1];
      const bestShort = nonBossShort[0];
      const worstShort = nonBossShort[nonBossShort.length - 1];
      const holdingNote = bossScored.length > 0 ? '; holding Boss safely in hand' : '';
      const destDangerous = isDangerousDestination(state);

      // If Gatehouse is open and we have a strong helpful card (or it's the only slot left), put good stuff on Gatehouse
      if (openGate.length > 0 && ((bestGate && bestGate.mainScore >= 1.8 && Math.random() < 0.65) || (openMain.length === 0 && !shortcutOpen))) {
        targetPath = 'gate';
        chosenSlot = openGate[0];
        chosen = bestGate || bestMain;
        slotNote = `${persona.label}: placing ${chosen.card.name} on shared Gatehouse${holdingNote}`;
      } else if (sirenOnMain) {
        if (shortcutOpen && (worstShort.mainScore < 0.8 || openMain.length === 0)) {
          targetPath = 'shortcut';
          chosenSlot = nextShortSlot;
          chosen = worstShort;
          slotNote = `${persona.label}: dumping ${worstShort.card.name} on Dreadwood (Siren's Song forces King's Road)${holdingNote}`;
        } else if (openMain.length > 0) {
          targetPath = 'main';
          chosenSlot = openMain[0];
          chosen = bestMain;
          slotNote = `${persona.label}: stocking Siren-lured King's Road with ${bestMain.card.name}${holdingNote}`;
        } else if (openGate.length > 0) {
          targetPath = 'gate';
          chosenSlot = openGate[0];
          chosen = bestGate || bestMain;
          slotNote = `${persona.label}: filling Gatehouse${holdingNote}`;
        } else {
          targetPath = 'shortcut';
          chosenSlot = nextShortSlot;
          chosen = worstShort;
          slotNote = `${persona.label}: filling Dreadwood (will be discarded by Siren's Song)${holdingNote}`;
        }
      } else if (sirenOnShortcut) {
        if (openMain.length > 0) {
          targetPath = 'main';
          chosenSlot = openMain[0];
          chosen = worstMain;
          slotNote = `${persona.label}: dumping ${worstMain.card.name} on King's Road (Siren's Song forces Dreadwood)${holdingNote}`;
        } else if (shortcutOpen) {
          targetPath = 'shortcut';
          chosenSlot = nextShortSlot;
          chosen = bestShort;
          slotNote = `${persona.label}: stocking Siren-lured Dreadwood with ${bestShort.card.name}${holdingNote}`;
        } else {
          targetPath = 'gate';
          chosenSlot = openGate[0];
          chosen = bestGate || bestMain;
          slotNote = `${persona.label}: filling Gatehouse${holdingNote}`;
        }
      } else {
        const dangerSpecialist = shortcutOpen
          ? nonBossShort
              .filter(item => item.dangerScore >= 2.6 && item.dangerScore >= item.mainScore + 1.0)
              [0] || null
          : null;

        if (shortcutOpen && openMain.length > 0) {
          const goodForShortcut = bestShort && bestShort.dangerScore >= 1.2;
          const wantsToStockShortcut =
            Boolean(dangerSpecialist) ||
            (goodForShortcut &&
              (main1Score <= 0.6 ||
                (hpTotal <= 12 && !destDangerous && persona.id !== 'treasure_hunter') ||
                (persona.id === 'pathfinder' && !destDangerous && bestShort.dangerScore >= 2.2) ||
                (persona.id === 'caretaker' && !destDangerous && (isHealingCard(bestShort.card) || isMaidenCard(bestShort.card)) && hpTotal <= 14)));

          if (wantsToStockShortcut) {
            targetPath = 'shortcut';
            chosenSlot = nextShortSlot;
            chosen = dangerSpecialist || bestShort;
            slotNote = dangerSpecialist
              ? `${persona.label}: stocking Dreadwood for ${dangerSpecialist.card.name}'s Dreadwood bonus${holdingNote}`
              : `${persona.label}: stocking Dreadwood with strong card ${bestShort.card.name}${holdingNote}`;
          } else if (destDangerous && (isHealingCard(bestMain.card) || isMaidenCard(bestMain.card) || isUpgradeCard(bestMain.card))) {
            targetPath = 'main';
            chosenSlot = openMain[0];
            chosen = bestMain;
            slotNote = `${persona.label}: prepping King's Road with ${bestMain.card.name} before dangerous Destination (${state.destination.card.name})${holdingNote}`;
          } else if (worstShort.dangerScore < 0 && worstShort.card.id !== 'sirens_song' && bestMain.mainScore >= 1.0 && persona.id === 'treasure_hunter') {
            targetPath = 'shortcut';
            chosenSlot = nextShortSlot;
            chosen = worstShort;
            slotNote = `${persona.label}: tucking weak card onto Dreadwood so King's Road stays clean${holdingNote}`;
          } else if (worstMain.mainScore < 0 && worstMain.card.id !== 'sirens_song' && persona.baitBadMain1) {
            targetPath = 'main';
            chosenSlot = openMain[0];
            chosen = worstMain;
            slotNote = `${persona.label}: burying risky card on King's Road to keep Dreadwood clean${holdingNote}`;
          } else {
            targetPath = 'main';
            chosenSlot = openMain[0];
            chosen = bestMain;
            slotNote = `${persona.label}: reinforcing King's Road with ${bestMain.card.name}${holdingNote}`;
          }
        } else if (shortcutOpen) {
          targetPath = 'shortcut';
          chosenSlot = nextShortSlot;
          const preferGoodOnShortcut =
            main1Score <= 0.6 ||
            persona.id === 'pathfinder' ||
            (persona.id === 'caretaker' && hpTotal <= 13 && !destDangerous);
          chosen = preferGoodOnShortcut && bestShort.dangerScore >= 0.8
            ? bestShort
            : worstShort.dangerScore < 0 && worstShort.card.id !== 'sirens_song'
            ? worstShort
            : bestShort;
          slotNote =
            chosen === bestShort && chosen.dangerScore >= 0.8
              ? `${persona.label}: placing helpful card on Dreadwood${holdingNote}`
              : `${persona.label}: tucking weaker card on Dreadwood (King's Road looks safer)${holdingNote}`;
        } else if (openMain.length > 0) {
          targetPath = 'main';
          chosenSlot = openMain[0];
          chosen = main1Score >= 0.8 ? bestMain : worstMain.card.id !== 'sirens_song' ? worstMain : bestMain;
          slotNote = `${persona.label}: filling open King's Road hidden slot${holdingNote}`;
        } else {
          targetPath = 'gate';
          chosenSlot = openGate[0];
          chosen = bestGate || bestMain;
          slotNote = `${persona.label}: filling Gatehouse${holdingNote}`;
        }
      }
    } else {
      // Forced Boss placement
      chosen = bossScored[0];
      if (sirenOnMain && shortcutOpen && state.escapedBosses.length < 2) {
        targetPath = 'shortcut';
        chosenSlot = nextShortSlot;
        slotNote = "forced Boss placement on Dreadwood (discarded safely via Siren's Song)";
      } else if (shortcutOpen && main1Score >= 0 && !sirenOnShortcut) {
        targetPath = 'shortcut';
        chosenSlot = nextShortSlot;
        slotNote = "forced Boss placement — hiding on Dreadwood so party can take King's Road";
      } else if (openMain.length > 0) {
        targetPath = 'main';
        chosenSlot = openMain[0];
        slotNote = "forced Boss placement on King's Road";
      } else if (shortcutOpen) {
        targetPath = 'shortcut';
        chosenSlot = nextShortSlot;
        slotNote = 'forced Boss placement on Dreadwood';
      } else {
        targetPath = 'gate';
        chosenSlot = openGate[0];
        slotNote = 'forced Boss placement on Gatehouse (only slot left)';
      }
    }
  }

  // Enforce Dark Shrine's placement rule: only playable on Dreadwood (Shortcut) when holding another card
  if (chosen.card.id === 'dark_shrine' && targetPath !== 'shortcut' && bot.pathHand.length > 1) {
    const openShortNow = (state.shortcut || []).map((s, i) => (s === null ? i : -1)).filter(i => i >= 0);
    if (openShortNow.length > 0) {
      targetPath = 'shortcut';
      chosenSlot = openShortNow[0];
      slotNote = `${persona.label}: Dark Shrine must be placed on Dreadwood`;
    } else {
      const legalAlt = nonBossMain.find(s => s.card.id !== 'dark_shrine') || scored.find(s => s.card.id !== 'dark_shrine');
      if (legalAlt) {
        chosen = legalAlt;
        slotNote = `${persona.label}: holding Dark Shrine (cannot be placed off Dreadwood); placing ${legalAlt.card.name} instead`;
      }
    }
  }

  const placedRoadScore =
    targetPath === 'shortcut' ? chosen.dangerScore : targetPath === 'main' ? chosen.mainScore : chosen.score;
  const slotLabel =
    targetPath === 'dest'
      ? 'Destination'
      : targetPath === 'gate'
        ? 'Gatehouse'
        : targetPath === 'shortcut'
          ? (state.shortcut || []).length > 1 ? `Dreadwood Slot ${chosenSlot + 1}` : 'Dreadwood'
          : (state.mainRoad || []).length > 1 ? `King's Road Slot ${chosenSlot + 1}` : "King's Road";
  const reason = `[${persona.label}] Hand [${scored.map(s => `${s.card.name}(M:${s.mainScore.toFixed(1)}/D:${s.dangerScore.toFixed(1)})`).join(', ')}]; placed ${chosen.card.name} on ${slotLabel} (${slotNote}).`;

  addLog(state, 'bot', `${bot.name} maps ${slotLabel}.`, reason);
  const placed = placePathCard(state, botIdx, chosen.card.uid, targetPath, chosenSlot);
  if (!placed) return false;

  // In-character fair-knowledge table-talk nudge during Mapping
  if (chosen.card.isBoss) {
    setBotChatter(state, botIdx, readyToFightBoss ? 'bossReady' : 'forcedBoss', {
      tone: readyToFightBoss ? 'boss' : 'warn',
      stickyPhase: 'map_vote',
    });
  } else if (slotNote.includes('frontloading')) {
    setBotChatter(state, botIdx, 'baitMain', { tone: 'danger', stickyPhase: 'map_vote' });
  } else if (targetPath === 'shortcut' && placedRoadScore >= 1.2) {
    setBotChatter(state, botIdx, 'stockShortcut', { tone: 'danger', stickyPhase: 'map_vote' });
  } else if (targetPath === 'shortcut' && placedRoadScore < 0.2) {
    setBotChatter(state, botIdx, 'weakShortcut', { tone: 'main', stickyPhase: 'map_vote' });
  } else if (targetPath === 'main' && placedRoadScore < 0) {
    setBotChatter(state, botIdx, 'buryMain', { tone: 'warn', stickyPhase: 'map_vote' });
  } else if (targetPath === 'main' && placedRoadScore >= 1.8) {
    setBotChatter(state, botIdx, 'goodMain', { tone: 'main', stickyPhase: 'map_vote' });
  }

  // Round 1 Mapping narrative monologue for Rowan (1), Elara (2), and Thorne (3) — strictly once per bot
  if (!state.r1MonologueSpoken || typeof state.r1MonologueSpoken !== 'object') {
    state.r1MonologueSpoken = {};
  }
  if (
    state.turnNumber === 1 &&
    bot.isBot &&
    botIdx >= 1 &&
    botIdx <= 3 &&
    !state.r1MonologueSpoken[botIdx] &&
    (targetPath === 'main' || targetPath === 'shortcut')
  ) {
    state.r1MonologueSpoken[botIdx] = true;
    const companionKey = botIdx === 1 ? 'rowan' : botIdx === 2 ? 'elara' : 'thorne';
    const roadKey = targetPath === 'main' ? 'king' : 'danger';
    let wantsRoad;
    if (chosen.card.isBoss) {
      wantsRoad = readyToFightBoss;
    } else if (targetPath === 'main') {
      wantsRoad =
        placedRoadScore >= 0.5 &&
        !slotNote.includes('frontloading') &&
        !slotNote.includes('burying') &&
        !slotNote.includes('dumping');
    } else {
      wantsRoad =
        placedRoadScore >= 0.8 &&
        !slotNote.includes('tucking') &&
        !slotNote.includes('dumping') &&
        !slotNote.includes('discarded');
    }
    enqueueStoryEvent(
      state,
      'companion_mapping_r1',
      `${companionKey}_${roadKey}_${wantsRoad ? 'want' : 'avoid'}`,
      { beforeSceneId: 'witches_abduction' }
    );
  }

  return true;
}

// ---------- BOT VOTING (FAIR KNOWLEDGE ONLY!) ----------

function isHealingCard(card) {
  return Boolean(card && ['inn', 'barracks', 'brief_respite', 'rabbit'].includes(card.id));
}

function isMaidenCard(card) {
  if (!card) return false;
  if (['romantic_vista', 'wingman'].includes(card.id)) return true;
  return card.cardType === 'enemy' && (card.maidens || 0) > 0 && (card.danger || 0) <= 4;
}

function isUpgradeCard(card) {
  return Boolean(
    card &&
      [
        'barracks',
        'chapel',
        'magic_tower',
        'traveling_merchant',
        'back_alley',
        'abandoned_cart',
        'conscription',
        'golden_mushroom',
      ].includes(card.id)
  );
}

function isDangerousDestination(state) {
  const dest = state.destination?.card;
  if (!dest || dest.cardType !== 'enemy') return false;
  // Angel & Warrior Princess auto-skip on King's Road, so Destination is safe if taking Main Road
  if (dest.id === 'angel' || dest.id === 'warrior_princess') return false;
  return evaluateCardForParty(state, dest, 'main') < -1.0;
}

function prepBonusForCard(state, card, destDangerous) {
  if (!card) return 0;
  const { hpTotal } = partyPowerScore(state);
  const missingHp = Math.max(0, 16 - hpTotal);
  let bonus = 0;

  if (destDangerous) {
    // Healing before a dangerous Destination is critical
    if (isHealingCard(card) && missingHp > 0) {
      bonus += Math.min(3.6, 0.8 + missingHp * 0.4);
    }
    // Maidens can clinch a Camp victory before Destination OR add Companions / Selfless Heroine
    if (isMaidenCard(card)) {
      bonus += state.camp.length >= 2 ? 3.4 : 1.8;
    }
    // Classes / Equipment / Treasure dig for Smoke Bomb, Potion, Trick Room, and attack dice
    if (isUpgradeCard(card)) {
      bonus += 1.2;
    }
  } else if (state.camp.length >= 2 && isMaidenCard(card)) {
    bonus += 1.4;
  }

  return bonus;
}

function evaluateHiddenBossBack(state) {
  return evaluateBossEncounter(state);
}

function scoreRouteForBot(state, bot, routeKey) {
  const persona = getBotPersonality(bot.index);
  const { hpTotal } = partyPowerScore(state);
  const destCard = state.destination?.card || null;
  const destDangerous = isDangerousDestination(state);
  // Each personality views blind unknown encounters differently (Treasure Hunter = optimistic, Pathfinder/Caretaker = cautious)
  const baseUnknown = destDangerous ? 0.35 : hpTotal <= 11 ? -0.35 : 0.35;
  const unknownVal = baseUnknown + persona.unknownMod;
  let score = 0;
  const knownNames = [];
  let knownBosses = 0;

  const mainSlots = state.mainRoad || [];
  const shortSlots = state.shortcut || [];
  const branchSlots = routeKey === 'main' ? mainSlots : shortSlots;
  const branchPrefix = routeKey === 'main' ? 'main' : 'shortcut';
  const isShorterRoute =
    routeKey === 'main' ? mainSlots.length < shortSlots.length : shortSlots.length < mainSlots.length;
  const isLongerRoute =
    routeKey === 'main' ? mainSlots.length > shortSlots.length : shortSlots.length > mainSlots.length;

  for (let i = 0; i < branchSlots.length; i++) {
    const slot = branchSlots[i];
    if (!slot) continue;
    const key = `${branchPrefix}:${i}`;
    const visibleCard = slot.faceUp ? slot.card : slot.placedBy === bot.index ? bot.knownPathCards[key] : null;
    if (visibleCard) {
      score += evaluateCardForParty(state, visibleCard, routeKey) + prepBonusForCard(state, visibleCard, destDangerous);
      knownNames.push(`${visibleCard.name}${slot.faceUp ? '' : ' (self-placed)'}`);
      if (visibleCard.isBoss) knownBosses++;
    } else if (slot.card?.isBoss) {
      // Distinct Boss card back is publicly visible to every player!
      score += evaluateHiddenBossBack(state);
      knownNames.push('Boss (card back)');
      knownBosses++;
    } else {
      score += unknownVal;
    }
  }

  // Unresolved Gatehouse card (if any) would inherit the voted road's King's Road vs Dreadwood effect
  for (let i = 0; i < (state.gateRoad || []).length; i++) {
    const gSlot = state.gateRoad[i];
    if (!gSlot || gSlot.resolved) continue;
    const gKey = `gate:${i}`;
    const gCard = gSlot.faceUp ? gSlot.card : gSlot.placedBy === bot.index ? bot.knownPathCards[gKey] : null;
    if (gCard && (gCard.lightEffect || gCard.darkEffect)) {
      score += evaluateCardForParty(state, gCard, routeKey);
    }
  }

  // Pace & prep valuation adapts dynamically to which branch is actually shorter or longer on this playmat!
  const visibleBranchScores = branchSlots
    .filter(s => s && (s.faceUp || s.placedBy === bot.index) && s.card)
    .map(s => evaluateCardForParty(state, s.card, routeKey));
  const minVisibleBranch = visibleBranchScores.length > 0 ? Math.min(...visibleBranchScores) : 0.6;
  if (isLongerRoute && destDangerous && minVisibleBranch >= 0.5) {
    score += destCard?.isBoss ? 2.2 : 1.3;
  }

  if (routeKey === 'shortcut') {
    score += persona.shortcutBias;
  }
  if (isShorterRoute) {
    if (hpTotal <= 12 && !destDangerous) {
      score += persona.woundedShortcutBonus;
    }
    if (destCard?.isBoss && isPartyBossReady(state)) {
      score += 2.8;
    } else if (destDangerous) {
      if (hpTotal <= 11) score -= 0.9;
    } else {
      score += hpTotal <= 10 ? 1.8 : 0.75;
    }
  }

  // Destination inherits the voted road's King's Road vs Dreadwood effect!
  if (destCard && (destCard.lightEffect || destCard.darkEffect)) {
    score += evaluateCardForParty(state, destCard, routeKey);
  }

  return { score, knownNames, knownBosses };
}

function handleBotVote(state, botIdx) {
  const bot = state.players[botIdx];
  const persona = getBotPersonality(botIdx);

  // Outside of Battle: equip any upgrades or empty-slot Companions before evaluating routes & voting
  for (const t of [...bot.treasureHand]) {
    if (t.type === 'Equipment') {
      if (!bot.equipment || scoreEquipment(t, bot) > scoreEquipment(bot.equipment, bot)) {
        addLog(state, 'bot', `${bot.name} equips ${t.name} before voting.`, `Upgrade over ${bot.equipment ? bot.equipment.name : 'empty slot'}.`);
        equipTreasureFromHand(state, botIdx, t.uid);
      }
    }
  }
  if (bot.maidenHand.length > 0 && !bot.companion) {
    const m = bot.maidenHand[0];
    const campHasKnownWitch = state.camp.some(c => c.faceUpInCamp && c.isWitch);
    if (!m.isWitch && m.canCompanion && Object.keys(m.companionDice || {}).length > 0 && (state.camp.length < 3 || campHasKnownWitch)) {
      addLog(state, 'bot', `${bot.name} sets ${m.name} as Companion before voting.`, 'Empty Companion slot — adding permanent attack die.');
      setMaidenAsCompanion(state, botIdx, m.uid);
    }
  }

  const evalMain = scoreRouteForBot(state, bot, 'main');
  const evalShort = scoreRouteForBot(state, bot, 'shortcut');

  // NEVER discard a route if Convergence + knownBosses on that route would reach 3 (instant loss)!
  let adjMain = evalMain.score;
  let adjShort = evalShort.score;
  let bossUrgency = '';
  let bossAvoidNote = '';
  const fatalIfDiscardMain = state.escapedBosses.length + evalMain.knownBosses >= 3;
  const fatalIfDiscardShort = state.escapedBosses.length + evalShort.knownBosses >= 3;
  if (fatalIfDiscardMain && !fatalIfDiscardShort) {
    adjMain += 45;
    bossUrgency = ' [Urgent: discarding Main Road would complete The Convergence (3/3)!]';
  } else if (fatalIfDiscardShort && !fatalIfDiscardMain) {
    adjShort += 45;
    bossUrgency = ' [Urgent: discarding Shortcut would complete The Convergence (3/3)!]';
  } else if ((evalMain.knownBosses > 0 || evalShort.knownBosses > 0) && !isPartyBossReady(state)) {
    const info = assessBossReadiness(state);
    if (info.wipeCausesConvergenceLoss) {
      bossAvoidNote = ` [Avoiding Boss wipe risk — ${info.publicHandBosses} Boss card(s) held in hand would flood Convergence]`;
    }
  }

  const destNote = isDangerousDestination(state)
    ? ` · Prepping before dangerous Destination (${state.destination.card.name})`
    : '';
  const choice = adjMain >= adjShort ? 'main' : 'shortcut';
  const reason = `[${persona.label}] Main Road (${adjMain.toFixed(1)}): [${evalMain.knownNames.join(', ') || 'all hidden'}] vs Shortcut (${adjShort.toFixed(1)}): [${evalShort.knownNames.join(', ') || 'hidden'}]${destNote}${bossUrgency}${bossAvoidNote}`;

  if (bossUrgency) {
    setBotChatter(state, botIdx, 'voteUrgentBoss', { tone: 'boss', stickyPhase: 'voting' });
  } else if (choice === 'main') {
    setBotChatter(state, botIdx, 'voteMain', { tone: 'main', stickyPhase: 'voting' });
  } else {
    setBotChatter(state, botIdx, 'voteShortcut', { tone: 'danger', stickyPhase: 'voting' });
  }

  return castPathVote(state, botIdx, choice, reason);
}

// ---------- BOT START-OF-TURN PREP & REVEAL ----------

function handleBotPathPrepAndReveal(state, botIdx) {
  const bot = state.players[botIdx];

  // 1. Equip any Equipment from hand if slot is empty (or stronger)
  for (const t of [...bot.treasureHand]) {
    if (t.type === 'Equipment') {
      if (!bot.equipment || scoreEquipment(t, bot) > scoreEquipment(bot.equipment, bot)) {
        addLog(state, 'bot', `${bot.name} equips ${t.name} before revealing.`, `Upgrade over ${bot.equipment ? bot.equipment.name : 'empty slot'}.`);
        equipTreasureFromHand(state, botIdx, t.uid);
      }
    }
  }

  // 2. Use Potion / Bottled Favor / Wedding Ring if useful
  for (const t of [...bot.treasureHand]) {
    if (t.id === 'potion') {
      const injured = state.players.find(pl => pl.hp <= 2);
      if (injured) {
        addLog(state, 'bot', `${bot.name} uses Potion on ${injured.name}.`, `${injured.name} was low at ${injured.hp}/4 HP.`);
        playConsumableTreasure(state, botIdx, t.uid, injured.index);
      }
    } else if (t.id === 'bottled_favor' && bot.alignment < 3 && bot.classId !== 'dark_knight' && bot.classId !== 'black_mage') {
      addLog(state, 'bot', `${bot.name} drinks Bottled Favor.`, 'Blesses self twice → Blessed (+1 Amber die).');
      playConsumableTreasure(state, botIdx, t.uid);
    } else if (t.id === 'wedding_ring' && bot.companion && !bot.companionLocked && !bot.companion.isWitch) {
      playConsumableTreasure(state, botIdx, t.uid);
    }
  }

  // 2b. Astrologist Background: purge Mimic or trapped Witch penalty-free AND reveal 1 face-down Camp/Path card!
  if (!bot.background.used && bot.background.id === 'astrologist') {
    const mimic = bot.treasureHand.find(t => t.id === 'mimic');
    const trappedWitch = bot.maidenHand.find(m => m.isWitch && state.camp.length >= 2);
    const hasHiddenCamp = state.camp.some(m => !m.faceUpInCamp);
    if (trappedWitch) {
      useBackgroundAbility(state, botIdx, { handType: 'maiden', uid: trappedWitch.uid });
      if (state.pendingPrompt) return true;
    } else if (mimic && hasHiddenCamp) {
      useBackgroundAbility(state, botIdx, { handType: 'treasure', uid: mimic.uid });
      if (state.pendingPrompt) return true;
    }
  }

  // 3. Maiden decision: willingly dump Witches into early Camp (0-1 cards) to free hand for new Maidens!
  if (bot.maidenHand.length > 0) {
    const maiden = bot.maidenHand[0];
    if (maiden.isWitch) {
      if (bot.classId === 'dark_acolyte') {
        addLog(state, 'bot', `${bot.name} sacrifices ${maiden.name} to ascend Dark Acolyte → Dark Knight!`, 'Disposes of Witch safely while upgrading class.');
        useDarkAcolyteAscend(state, botIdx, maiden.uid);
      } else if (maiden.id === 'young_witch' && !bot.companion && !bot.classId) {
        addLog(state, 'bot', `${bot.name} sets Young Witch as Companion.`, 'Empty Companion slot and no Class to flip — free +1 Purple die!');
        setMaidenAsCompanion(state, botIdx, maiden.uid);
      } else if (state.camp.length <= 1) {
        addLog(
          state,
          'bot',
          `${bot.name} rescues a Maiden into Camp.`,
          `Secretly slipping ${maiden.name} (WITCH) into early Camp (${state.camp.length}/4) to clear hand for new Maidens.`
        );
        setBotChatter(state, botIdx, 'campSus', { tone: 'warn' });
        rescueMaidenToCamp(state, botIdx, maiden.uid);
      } else {
        addLog(state, 'bot', `${bot.name} holds onto their Maiden card.`, `Secretly holding ${maiden.name} (WITCH) — Camp already has ${state.camp.length}/4 cards, too risky to dump.`);
      }
    } else {
      // Non-Witch Maiden!
      const hasHiddenCamp = state.camp.some(m => !m.faceUpInCamp);
      const hasKnownCampWitch = state.camp.some(m => m.faceUpInCamp && m.isWitch);
      const hasHiddenPath = state.activePath.slice(state.pathProgress + 1).some(sl => sl && !sl.faceUp);
      if (maiden.id === 'fortuneteller' && hasHiddenCamp && state.camp.length >= 2) {
        addLog(state, 'bot', `${bot.name} plays Fortuneteller!`, `Camp has ${state.camp.length}/4 cards with face-down Maidens — scouting for Witches.`);
        playMaidenInstant(state, botIdx, maiden.uid);
        if (state.pendingPrompt) return true;
      } else if (maiden.id === 'mary_sue' && !bot.companion) {
        addLog(state, 'bot', `${bot.name} plays Mary Sue!`, 'Full heal + Blessed + permanent +1 Black die Companion.');
        playMaidenInstant(state, botIdx, maiden.uid);
      } else if (
        !bot.companion &&
        maiden.canCompanion &&
        Object.keys(maiden.companionDice || {}).length > 0 &&
        (state.camp.length < 3 || hasKnownCampWitch)
      ) {
        addLog(state, 'bot', `${bot.name} sets ${maiden.name} as Companion.`, 'Empty Companion slot — adds permanent attack die.');
        setMaidenAsCompanion(state, botIdx, maiden.uid);
      } else if (state.camp.length >= 2 && !hasKnownCampWitch) {
        addLog(state, 'bot', `${bot.name} rescues a Maiden into Camp.`, `${maiden.name} is safe (non-Witch) and Camp is at ${state.camp.length}/4.`);
        setBotChatter(state, botIdx, 'campSafe', { tone: 'good' });
        rescueMaidenToCamp(state, botIdx, maiden.uid);
      } else if (maiden.id === 'bard' && bot.treasureHand.length === 0) {
        addLog(state, 'bot', `${bot.name} plays Bard for Treasures!`, 'Treasure hand empty — drawing 2 Treasures.');
        playMaidenInstant(state, botIdx, maiden.uid);
      } else if (maiden.id === 'fortuneteller' && (hasHiddenCamp || hasHiddenPath) && bot.companion) {
        addLog(state, 'bot', `${bot.name} plays Fortuneteller!`, 'Revealing hidden Camp/Path cards.');
        playMaidenInstant(state, botIdx, maiden.uid);
        if (state.pendingPrompt) return true;
      } else if (maiden.canPlay && bot.hp <= 2 && ['fair_maiden', 'pretty_boy', 'noblewoman'].includes(maiden.id)) {
        addLog(state, 'bot', `${bot.name} plays ${maiden.name} for healing.`, `Low HP (${bot.hp}/4).`);
        playMaidenInstant(state, botIdx, maiden.uid);
      } else {
        addLog(state, 'bot', `${bot.name} rescues a Maiden into Camp.`, `${maiden.name} is safe (non-Witch) — building toward 4-Maiden win.`);
        rescueMaidenToCamp(state, botIdx, maiden.uid);
      }
    }
  }

  if (state.status !== 'playing') return true;
  if (state.pendingPrompt) return true;
  return revealNextPathCard(state);
}

function getBotBasePoolWithoutEquip(bot) {
  const pool = { black: 1, blue: 0, amber: 0, purple: 0 };
  if (!bot) return pool;
  const cls = getClassDef(bot);
  if (cls?.dice) {
    for (const [color, n] of Object.entries(cls.dice)) {
      pool[color] = (pool[color] || 0) + n;
    }
  }
  const compDice = bot.companion?.companionDice;
  if (compDice) {
    for (const [color, n] of Object.entries(compDice)) {
      pool[color] = (pool[color] || 0) + n;
    }
  }
  if (bot.alignment === 3) pool.amber += 1;
  else if (bot.alignment === 1) pool.purple += 1;
  return pool;
}

export function scoreEquipment(eq, bot = null) {
  if (!eq) return 0;
  const table = {
    living_weapon_equip: 9.5,
    mahagins_staff: 8.5,
    lighteater: 8.5,
    rapier: 8.0,
    shield: 7.2,
    dracips_flute: 7.2,
    cursed_twinaxes: 7.0,
    invisibility_cloak: 6.8,
    gun: 6.2,
    twin_blades: 5.2,
    ring_of_protection: 6.2,
    great_axe: 6.0,
    phantom_kings_crooked_steel: 2.0,
    mimic: 1.5,
  };
  let score = table[eq.id] ?? 5;
  if (!bot) return score;

  const base = getBotBasePoolWithoutEquip(bot);
  const eqDice = eq.dice || {};
  const addsBlue = (eqDice.blue || 0) > 0;
  const addsAmber = (eqDice.amber || 0) > 0;
  const addsPurple = (eqDice.purple || 0) > 0;
  const clsId = bot.classId || '';

  // Dawnmender needs Amber + Blue blanks to heal the whole party: never drop the only Blue die!
  if (clsId === 'white_mage') {
    if (addsBlue) score += base.blue === 0 ? 5.0 : 1.5;
    if (addsAmber) score += 1.0;
    if (eq.id === 'lighteater' && bot.alignment <= 2) score -= 2.0;
  }

  // Blue-blank casters (Mage, Mystic, Soulflayer) strongly prize Blue dice
  if (clsId === 'mage' || clsId === 'blue_mage' || clsId === 'soulflayer') {
    if (addsBlue) score += 3.5;
  }

  // Amber-blank classes (Priest, Oathbreaker) prize Amber dice
  if (clsId === 'priest' || clsId === 'oathbreaker') {
    if (addsAmber) score += 1.8;
  }

  // Purple-blank classes (Duskweaver, Assassin) prize Purple dice
  if (clsId === 'black_mage' || clsId === 'assassin') {
    if (addsPurple) score += 2.0;
  }

  // Equipment-specific scaling with the bot's actual dice pool
  if (eq.id === 'twin_blades') {
    const distinctColors = ['black', 'blue', 'amber', 'purple'].filter(c => (base[c] || 0) > 0).length;
    score = distinctColors >= 4 ? 9.5 : distinctColors === 3 ? 7.6 : distinctColors === 2 ? 5.2 : 3.2;
  } else if (eq.id === 'gun') {
    score = base.black >= 3 ? 11.0 : base.black === 2 ? 8.2 : 6.2;
  } else if (eq.id === 'phantom_kings_crooked_steel') {
    score = base.purple >= 2 ? 12.0 : base.purple === 1 ? 8.5 : 1.0;
  } else if (eq.id === 'rapier') {
    score += Math.min(3, base.blue) * 1.8;
  }

  return score;
}

// ---------- BOT BATTLE PREP & ROLL ----------

function handleBotBattlePrepAndRoll(state, botIdx) {
  const bot = state.players[botIdx];
  const b = state.battle;
  const pending = b.pendingInjuries[botIdx] || 0;
  const totalPending = b.pendingInjuries.reduce((x, y) => x + y, 0);

  // Trick Room if total pending injuries >= 3 or lethal to someone
  const trick = bot.treasureHand.find(t => t.id === 'trick_room');
  if (trick && (totalPending >= 3 || pending >= bot.hp)) {
    addLog(state, 'bot', `${bot.name} activates Trick Room!`, `Clears ${totalPending} total Pending Injuries across the party.`);
    playConsumableTreasure(state, botIdx, trick.uid);
  }

  // Potion if someone is at 1-2 HP with pending injuries
  const pot = bot.treasureHand.find(t => t.id === 'potion');
  if (pot) {
    const endangered = state.players.find(pl => !pl.knockedOut && pl.hp <= 2);
    if (endangered) {
      addLog(state, 'bot', `${bot.name} uses Potion on ${endangered.name}.`, `Prevents K.O. during ${b.enemy.name} battle.`);
      playConsumableTreasure(state, botIdx, pot.uid, endangered.index);
    }
  }

  // Runaway Sorceress burst in battle against tough enemies / Bosses
  const sorc = bot.maidenHand.find(m => m.id === 'runaway_sorceress');
  if (sorc && (b.enemy.isBoss || b.enemyHp >= 12)) {
    addLog(state, 'bot', `${bot.name} plays Runaway Sorceress!`, `Adding +2 Purple dice against ${b.enemy.name} (${b.enemyHp} HP).`);
    playMaidenInstant(state, botIdx, sorc.uid);
  }

  // Rage Potion against strong enemies (HP >= 10)
  const rage = bot.treasureHand.find(t => t.id === 'rage_potion');
  if (rage && b.enemyHp >= 10) {
    addLog(state, 'bot', `${bot.name} drinks Rage Potion!`, `${b.enemy.name} has ${b.enemyHp} HP left.`);
    playConsumableTreasure(state, botIdx, rage.uid);
  }

  // Rogue / Invisibility Cloak: Curse self to dodge lethal or heavy pending injury
  if ((bot.classId === 'rogue' || (bot.equipment && bot.equipment.id === 'invisibility_cloak')) && bot.alignment > 1) {
    if ((b.pendingInjuries[botIdx] || 0) >= bot.hp || ((b.pendingInjuries[botIdx] || 0) >= 2 && bot.alignment === 3)) {
      useIgnoreInjuryAbility(state, botIdx);
    }
  }

  // Graceweaver: Curse self to heal injured teammate for 2 HP
  if (bot.classId === 'red_mage' && bot.alignment > 1) {
    const hurt = state.players.find(pl => !pl.knockedOut && pl.hp <= 2);
    if (hurt && (bot.alignment === 3 || hurt.hp <= 1)) {
      useRedMageHeal(state, botIdx, hurt.index);
    }
  }

  // Lighteater (☀ Light, once per attack): Curse self → +3 Purple dice against tough enemies
  if (bot.equipment && bot.equipment.id === 'lighteater' && bot.alignment > 1 && !bot.nextAttackBonusDice?.lighteaterUsed && b.enemyHp >= 8) {
    if (bot.alignment === 3 || b.enemy.isBoss || b.enemyHp >= 12) {
      useLighteater(state, botIdx);
    }
  }

  // Mahagin's Staff (☀ Light): Curse self → +2 Blue dice for Blue-synergy classes or tough enemies when safe
  if (bot.equipment && bot.equipment.id === 'mahagins_staff' && !bot.nextAttackBonusDice?.mahaginsStaffUsed && bot.alignment > 1) {
    const wouldFlipDawnmender = bot.classId === 'white_mage' && bot.alignment === 2;
    const blueSynergy = ['blue_mage', 'soulflayer', 'white_mage', 'mage'].includes(bot.classId);
    const safeToSpend = !wouldFlipDawnmender && (bot.alignment === 3 || (bot.alignment === 2 && (b.pendingInjuries[botIdx] || 0) === 0 && (b.enemy.isBoss || blueSynergy)));
    if (safeToSpend && (blueSynergy || b.enemy.isBoss || b.enemyHp >= 8)) {
      useMahaginsStaff(state, botIdx);
    }
  }

  // Antihero / Firebrand once-per-game burst on Bosses or high-HP Dragons
  if (!bot.background.used && (b.enemy.isBoss || b.enemyHp >= 14)) {
    if (bot.background.id === 'antihero' || bot.background.id === 'firebrand') {
      useBackgroundAbility(state, botIdx);
    }
  }

  // Evasive: dodge lethal or heavy (2+) pending injuries in Battle, and optionally drop any Mimic!
  if (!bot.background.used && bot.background.id === 'evasive') {
    const curPending = b.pendingInjuries[botIdx] || 0;
    if (curPending >= bot.hp || curPending >= 2) {
      const discardList = bot.treasureHand
        .filter(t => t.id === 'mimic')
        .map(t => ({ handType: 'treasure', uid: t.uid }));
      useBackgroundAbility(state, botIdx, { discardList });
    }
  }

  // Wizard heal in battle if someone is at 1 HP
  if (!bot.background.used && bot.background.id === 'wizard') {
    const crit = state.players.find(pl => !pl.knockedOut && pl.hp === 1);
    if (crit) useBackgroundAbility(state, botIdx, crit.index);
  }

  return rollActiveAttackerDice(state);
}

function handleBotBattlePostRoll(state, botIdx) {
  const bot = state.players[botIdx];
  const b = state.battle;
  const forcedExtra = getForcedExtraRollInfo(state);
  if (forcedExtra) {
    return resolveActiveAttackRoll(state);
  }
  const out = previewRollOutcome(state);

  // Use Loaded Die if it finishes the enemy OR saves bot from KO!
  const loaded = bot.treasureHand.find(t => t.id === 'loaded_die');
  if (loaded && b.lastRoll) {
    const nonRedBlankIdx = b.lastRoll.dice.findIndex(d => d.face === 'blank' && d.color !== 'red');
    const redInj2Idx = b.lastRoll.dice.findIndex(d => d.color === 'red' && d.face === 'injury2');
    const redInj1Idx = b.lastRoll.dice.findIndex(d => d.color === 'red' && d.face === 'injury');
    const redInjIdx = redInj2Idx >= 0 ? redInj2Idx : redInj1Idx;
    if (nonRedBlankIdx >= 0 && out.totalDamage < b.enemyHp && out.totalDamage + 1 >= b.enemyHp) {
      addLog(state, 'bot', `${bot.name} uses Loaded Die for lethal blow!`, `Turns Blank → Hit to finish ${b.enemy.name}.`);
      playConsumableTreasure(state, botIdx, loaded.uid, { dieIndex: nonRedBlankIdx, newFace: 'hit' });
    } else if (out.selfDamage >= bot.hp) {
      if (redInjIdx >= 0) {
        addLog(state, 'bot', `${bot.name} uses Loaded Die to cancel self-injury!`, `Turns Red ${redInj2Idx >= 0 ? 'Double Claw' : 'Claw'} → Blank to prevent K.O.`);
        playConsumableTreasure(state, botIdx, loaded.uid, { dieIndex: redInjIdx, newFace: 'blank' });
      } else if (nonRedBlankIdx >= 0) {
        addLog(state, 'bot', `${bot.name} uses Loaded Die to survive!`, 'Turns Blank → Block to prevent K.O.');
        playConsumableTreasure(state, botIdx, loaded.uid, { dieIndex: nonRedBlankIdx, newFace: 'block' });
      }
    }
  }

  const finalOut = previewRollOutcome(state);
  const rollDedupe = b.lastRoll?.rollId ? `battle_roll_${b.lastRoll.rollId}` : null;
  if (finalOut) {
    if (finalOut.totalDamage >= b.enemyHp) {
      setBotChatter(state, botIdx, 'kill', { tone: 'good', dedupeKey: rollDedupe });
    } else if (finalOut.selfDamage > 0 && bot.hp - finalOut.selfDamage === 1) {
      setBotChatter(state, botIdx, 'lowHp', { tone: 'warn', dedupeKey: rollDedupe });
    } else if (finalOut.totalDamage >= 3) {
      setBotChatter(state, botIdx, 'bigHit', { tone: 'good', dedupeKey: rollDedupe });
    } else if (finalOut.blocked >= 2 && finalOut.selfDamage === 0) {
      setBotChatter(state, botIdx, 'bigBlock', { tone: 'main', dedupeKey: rollDedupe });
    }
  }

  return resolveActiveAttackRoll(state);
}

// ---------- BOT PROMPT RESOLUTION ----------

function handleBotPrompt(state, botIdx) {
  const prompt = state.pendingPrompt;
  const bot = state.players[botIdx];
  const opts = prompt.options;

  if (prompt.type === 'maiden_instant_choice' && prompt.eventId === 'fortuneteller_pick') {
    // Prioritize revealing hidden Camp cards first, then hidden Path cards
    const campOpt = opts.find(o => o.id.startsWith('camp_'));
    if (campOpt) return resolvePendingPrompt(state, campOpt.id, 'Fortuneteller: Scouting face-down Camp card for Witches.');
    const pathOpt = opts.find(o => o.id.startsWith('path') || o.id.startsWith('gate_') || o.id.startsWith('main_') || o.id.startsWith('shortcut_'));
    if (pathOpt) return resolvePendingPrompt(state, pathOpt.id, 'Fortuneteller: Scouting face-down card on the map.');
    return resolvePendingPrompt(state, 'done', 'Fortuneteller: Done revealing.');
  }

  if (prompt.type === 'alignment_choice') {
    const card = prompt.card;
    if (card.id === 'quiet_graveyard') {
      const topDiscard = state.treasureDiscard[state.treasureDiscard.length - 1];
      const wantsEquip = topDiscard && topDiscard.type === 'Equipment' && !bot.equipment && bot.treasureHand.length < 2 && bot.hp >= 3;
      if (wantsEquip && bot.classId !== 'white_mage' && bot.classId !== 'knight') {
        return resolvePendingPrompt(state, 'dark', `Quiet Graveyard (Dark): Reclaiming ${topDiscard.name} from Treasure Discard.`);
      }
      return resolvePendingPrompt(state, 'light', 'Quiet Graveyard (Light): Restoring 1 HP and Blessing self.');
    }
    if (card.id === 'premonition') {
      const hiddenCamp = state.camp.some(m => !m.faceUpInCamp);
      const hiddenPath = state.activePath.slice(state.pathProgress + 1).some(sl => sl && !sl.faceUp);
      if (hiddenCamp && !hiddenPath) {
        return resolvePendingPrompt(state, 'dark', 'Premonition (Dark): Checking face-down Camp card for Witches.');
      }
      if (hiddenCamp && state.camp.length >= 2) {
        return resolvePendingPrompt(state, 'dark', `Premonition (Dark): Camp has ${state.camp.length}/4 cards — scouting for Witches.`);
      }
      return resolvePendingPrompt(state, 'light', 'Premonition (Light): Revealing a face-down card ahead on the current Path.');
    }
    if (card.id === 'conscription') {
      if (!bot.classId && !isClassPairTaken(state, 'soldier', botIdx)) {
        return resolvePendingPrompt(state, 'light', 'Conscription (Light): Claiming unclaimed Soldier class.');
      }
      return resolvePendingPrompt(
        state,
        'dark',
        isClassPairTaken(state, 'soldier', botIdx)
          ? 'Conscription (Dark): Avoiding Light so we do not steal Soldier/Veteran from a teammate.'
          : 'Conscription (Dark): Already has a Class — taking a Curse instead of replacing it.'
      );
    }
    if (card.id === 'traveling_merchant') {
      // Fair public knowledge: everyone sees how many Treasures each player holds
      const someoneCanTrade = state.players.some(pl => pl.treasureHand.length > 0);
      const someoneNeedsEquip = state.players.some(pl => !pl.equipment);
      if (!someoneCanTrade && bot.treasureHand.length < 2) {
        return resolvePendingPrompt(
          state,
          'dark',
          'Traveling Merchant (Dark): Nobody holds Treasures to trade — taking +1 Treasure and a Curse.'
        );
      }
      if (someoneCanTrade && (someoneNeedsEquip || bot.treasureHand.length >= 2)) {
        return resolvePendingPrompt(
          state,
          'light',
          'Traveling Merchant (Light): Revealing top 4 wares so the party can trade for upgrades.'
        );
      }
      return resolvePendingPrompt(
        state,
        bot.treasureHand.length < 2 ? 'dark' : 'light',
        bot.treasureHand.length < 2
          ? 'Traveling Merchant (Dark): Everyone has Equipment — drawing a free Treasure and taking a Curse.'
          : 'Traveling Merchant (Light): Hand is full — letting party browse top 4 wares.'
      );
    }
    if (card.id === 'bandit_gang') {
      const wantsDark = bot.classId === 'dark_knight' || bot.classId === 'black_mage' || bot.classId === 'oathbreaker';
      const needLoot = state.players.filter(pl => pl.treasureHand.length < 2).length >= 2;
      if (wantsDark || (needLoot && bot.hp >= 3 && bot.alignment === 2 && state.round >= 2)) {
        return resolvePendingPrompt(state, 'dark', 'Bandit Gang (Dark): Taking +2 bonus Treasures.');
      }
      return resolvePendingPrompt(state, 'light', 'Bandit Gang (Light): Blessing self on defeat.');
    }
    // Smart Light vs Dark choice
    const preferDark = new Set(['sirens_song', 'orc', 'bandit']);
    const preferLight = new Set(['angel', 'warrior_princess', 'black_dragon', 'brief_respite', 'conscription', 'bandit_gang', 'traveling_merchant']);
    let pick = 'light';
    let reason = 'Defaulting to Light effect.';
    if (preferDark.has(card.id)) {
      pick = 'dark';
      reason = `Dark effect on ${card.name} is more beneficial than Light.`;
    } else if (preferLight.has(card.id)) {
      pick = 'light';
      reason = `Light effect on ${card.name} helps the party.`;
    }
    return resolvePendingPrompt(state, pick, reason);
  }

  if (prompt.type === 'warrior_princess_skip') {
    const { diceTotal } = partyPowerScore(state);
    const pick = diceTotal >= 9 && state.players.some(pl => !pl.companion) ? 'fight' : 'skip';
    const reason = pick === 'fight' ? 'Party is strong enough to win Warrior Princess (+1 Black, +1 Blue Companion).' : 'Skipping for a safe Bless.';
    return resolvePendingPrompt(state, pick, reason);
  }

  if (prompt.type === 'combat_trigger_choice') {
    if (prompt.triggerKind === 'priest_align') {
      const others = state.players.filter(pl => pl.index !== bot.index);
      const target =
        others.find(pl => pl.alignment === 1 && pl.classId !== 'dark_knight' && pl.classId !== 'black_mage') ||
        others.find(pl => pl.alignment < 3 && pl.classId !== 'dark_knight' && pl.classId !== 'black_mage') ||
        others.reduce((a, c) => (c.alignment < a.alignment ? c : a));
      return resolvePendingPrompt(
        state,
        `target_${target.index}`,
        `Blessing ${target.name} (currently ${target.alignment === 1 ? 'Cursed' : target.alignment === 3 ? 'Blessed' : 'Neutral'}).`
      );
    }
    if (prompt.triggerKind === 'flute') {
      const b = state.battle;
      const blocks = prompt.ctx?.out?.effectiveBlocks || 0;
      const scored = prompt.options.map(opt => {
        const tIdx = Number(opt.id.split('_')[1]);
        const pl = state.players[tIdx];
        const pending = b?.pendingInjuries?.[tIdx] || 0;
        const threat = tIdx === bot.index ? Math.max(0, pending - blocks) : pending;
        const lethal = pl && threat >= pl.hp ? 100 : 0;
        const cursedRisk = pl && pl.alignment === 1 ? 6 : 0;
        const marginScore = pl ? (5 - (pl.hp - threat)) * 6 : 0;
        return { opt, pl, pending, threat, score: lethal + cursedRisk + marginScore + pending * 2 };
      });
      scored.sort((a, b2) => b2.score - a.score);
      const best = scored[0];
      return resolvePendingPrompt(
        state,
        best.opt.id,
        `Dracip's Flute targeting ${best.pl?.name || 'teammate'} (${best.pending} Pending Injuries, ${best.pl?.hp}/${best.pl?.maxHp} HP).`
      );
    }
  }

  if (prompt.type === 'battle_reward_choice') {
    if (prompt.rewardKind === 'living_weapon') {
      const lwStub = { id: 'living_weapon_equip', type: 'Equipment', dice: { black: 1, blue: 1 } };
      const ranked = [...state.players].sort((a, b) => {
        const gainA = scoreEquipment(lwStub, a) - scoreEquipment(a.equipment, a) + (a.equipment ? 0 : 2);
        const gainB = scoreEquipment(lwStub, b) - scoreEquipment(b.equipment, b) + (b.equipment ? 0 : 2);
        return gainB - gainA;
      });
      const target = ranked[0] || state.players[botIdx];
      return resolvePendingPrompt(state, `equip_${target.index}`, `Giving Living Weapon (+1 Black, +1 Blue) to ${target.name}.`);
    }
    if (prompt.rewardKind === 'warrior_princess') {
      const opt = opts.find(o => o.id.startsWith('comp_')) || opts[opts.length - 1];
      return resolvePendingPrompt(state, opt.id, `Recruiting Warrior Princess for ${opt.label}.`);
    }
    if (prompt.rewardKind === 'orc_equipment') {
      const equips = state.treasureDeck.filter(t => t.type === 'Equipment');
      if (equips.length > 0 && bot.treasureHand.length < 2) {
        const best = equips.sort((a, b) => scoreEquipment(b, bot) - scoreEquipment(a, bot))[0];
        return resolvePendingPrompt(state, `pick_${best.uid}`, `Searching Treasure Deck for top Equipment (${best.name}).`);
      }
      return resolvePendingPrompt(state, 'skip', 'Treasure hand full or no Equipment available.');
    }
  }

  if (prompt.type === 'group_event_choice') {
    const id = prompt.eventId;
    if (id === 'council') {
      // 1. Prefer passing spare Equipment to an unequipped teammate
      const spareEquip = opts.find(o => {
        if (!o.id.startsWith('pass_treasure_')) return false;
        const parts = o.id.split('_');
        const targetIdx = Number(parts[parts.length - 1]);
        const uid = parts.slice(2, -1).join('_');
        const card = bot.treasureHand.find(t => t.uid === uid);
        const rec = state.players[targetIdx];
        return card?.type === 'Equipment' && bot.equipment && rec && !rec.equipment;
      });
      if (spareEquip) return resolvePendingPrompt(state, spareEquip.id, `Sharing spare Equipment via Council (${spareEquip.label}).`);

      // 2. Discard & replace a bad non-Boss Path card if holding one!
      const badPath = bot.pathHand
        .filter(c => !c.isBoss)
        .map(c => ({ c, sc: evaluateCardForParty(state, c) }))
        .sort((a, b) => a.sc - b.sc)[0];
      if (badPath && badPath.sc < 0.3) {
        const cycleOpt = opts.find(o => o.id === `cycle_path_${badPath.c.uid}`);
        if (cycleOpt) {
          return resolvePendingPrompt(
            state,
            cycleOpt.id,
            `Cycling weak Path card (${badPath.c.name}, score ${badPath.sc.toFixed(1)}) via Council.`
          );
        }
      }

      // 3. Otherwise skip or share a safe card
      if (opts.some(o => o.id === 'skip')) {
        return resolvePendingPrompt(state, 'skip', 'Hand looks good; keeping cards at Council.');
      }
      return resolvePendingPrompt(state, opts[0].id, `Choosing ${opts[0].label} at Council.`);
    }
    if (id === 'inn') {
      const canHeal = opts.find(o => o.id === 'heal');
      if (canHeal && bot.hp <= 2) {
        return resolvePendingPrompt(state, 'heal', `Paying 1 Treasure to heal from ${bot.hp}/4 HP at the Inn.`);
      }
      if (!bot.classId && opts.some(o => o.id === 'class_berserker') && !isClassPairTaken(state, 'berserker', botIdx)) {
        return resolvePendingPrompt(state, 'class_berserker', 'No class yet — recruiting unclaimed Brawler at the rowdy Inn!');
      }
      if (opts.some(o => o.id === 'brawl_loot') && bot.hp >= 3 && bot.treasureHand.length < 2) {
        return resolvePendingPrompt(state, 'brawl_loot', `Healthy (${bot.hp}/4 HP) — taking 1 damage for a free Treasure draw at the Inn!`);
      }
      return resolvePendingPrompt(state, 'skip', `Keeping current HP (${bot.hp}/4), class, and Treasures at the Inn.`);
    }
    if (id === 'barracks') {
      if (!bot.classId) {
        const pick = ['knight', 'berserker', 'archer'].find(
          cid => !isClassPairTaken(state, cid, botIdx) && opts.some(o => o.id === `class_${cid}`)
        );
        if (pick) {
          return resolvePendingPrompt(state, `class_${pick}`, `No current class — becoming unclaimed ${pick} at Barracks.`);
        }
        return resolvePendingPrompt(state, 'skip', 'Available Barracks classes are already held by teammates — refusing to steal.');
      }
      return resolvePendingPrompt(state, 'skip', `Keeping current class (${getClassDef(bot).name}).`);
    }
    if (id === 'chapel') {
      // Top priority #1: purge a revealed face-up Witch from Camp!
      const campWitchIdx = state.camp.findIndex(m => m.faceUpInCamp && m.isWitch);
      if (campWitchIdx >= 0 && opts.some(o => o.id === `purge_camp_${campWitchIdx}`)) {
        return resolvePendingPrompt(
          state,
          `purge_camp_${campWitchIdx}`,
          `Purging face-up Camp Witch (${state.camp[campWitchIdx].name}) safely with zero penalty!`
        );
      }
      // Top priority #2: purge a held Witch safely!
      if (bot.maidenHand.some(m => m.isWitch) && opts.some(o => o.id === 'purge_maiden')) {
        return resolvePendingPrompt(state, 'purge_maiden', `Purging Witch (${bot.maidenHand[0].name}) safely with zero penalty!`);
      }
      if (!bot.classId) {
        const chapelCls = ['white_mage', 'priest'].find(cid => !isClassPairTaken(state, cid, botIdx));
        const opt = chapelCls ? opts.find(o => o.id === `class_${chapelCls}`) : null;
        if (opt) return resolvePendingPrompt(state, opt.id, `No class yet — becoming unclaimed ${chapelCls} at Chapel.`);
      }
      if (bot.alignment === 1 && opts.some(o => o.id === 'align')) {
        return resolvePendingPrompt(state, 'align', 'Cursed — paying 1 Treasure at Chapel to Bless back to Neutral.');
      }
      return resolvePendingPrompt(state, 'skip', 'Saving Treasure at Chapel.');
    }
    if (id === 'dark_shrine') {
      // If holding a Witch in hand (or force-bound to a 0-die Witch companion), sacrifice it for Dark Acolyte or full heal!
      const witchSrc = bot.maidenHand.some(m => m.isWitch)
        ? 'hand'
        : bot.companion && !bot.companion.canCompanion && bot.companion.id !== 'old_witch'
        ? 'comp'
        : null;
      if (witchSrc) {
        const freeAcolyte =
          !bot.classId && !isClassPairTaken(state, 'dark_acolyte', botIdx)
            ? opts.find(o => o.id === `class_dark_acolyte__${witchSrc}`)
            : null;
        const pick = freeAcolyte || opts.find(o => o.id === `heal__${witchSrc}`);
        const witchName = witchSrc === 'hand' ? bot.maidenHand[0].name : bot.companion.name;
        if (pick) return resolvePendingPrompt(state, pick.id, `Sacrificing ${witchSrc === 'hand' ? 'held' : 'force-bound'} Witch (${witchName}) at Dark Shrine!`);
      }
      return resolvePendingPrompt(state, 'skip', 'Preserving non-Witch Maiden & Status.');
    }
    if (id === 'magic_tower') {
      if (!bot.classId) {
        const towerId = ['blue_mage', 'mage'].find(
          cid => !isClassPairTaken(state, cid, botIdx) && opts.some(o => o.id === `class_${cid}`)
        );
        if (towerId) {
          return resolvePendingPrompt(state, `class_${towerId}`, `No class yet — paying 1 Treasure for unclaimed ${towerId}.`);
        }
      }
      const hiddenCamp = state.camp.filter(m => !m.faceUpInCamp).length;
      const peekOpt = opts.find(o => o.id.startsWith('peek_camp_'));
      if (peekOpt && hiddenCamp >= 2 && getPayableTreasures(bot).length >= 1) {
        return resolvePendingPrompt(state, peekOpt.id, `Magic Tower (Dreadwood): Paying 1 Treasure to Peek Camp (${hiddenCamp} hidden).`);
      }
      return resolvePendingPrompt(state, 'skip', 'Saving Treasure at Magic Tower.');
    }
    if (id === 'back_alley') {
      if (!bot.classId) {
        const freeBackAlley = ['gambler', 'rogue'].find(
          cid => !isClassPairTaken(state, cid, botIdx) && opts.some(o => o.id === `class_${cid}`)
        );
        if (freeBackAlley) {
          return resolvePendingPrompt(state, `class_${freeBackAlley}`, `Free unclaimed ${freeBackAlley} class at Back Alley.`);
        }
      }
      const hiddenCamp = state.camp.filter(m => !m.faceUpInCamp).length;
      const peekOpt = opts.find(o => o.id.startsWith('peek_camp_'));
      if (peekOpt && hiddenCamp >= 2 && getPayableTreasures(bot).length >= 1) {
        return resolvePendingPrompt(state, peekOpt.id, `Back Alley (King's Road): Spending 1 Treasure to Peek Camp.`);
      }
      const buyMaidenOpt = opts.find(o => o.id === 'buy_maiden');
      if (buyMaidenOpt && (!bot.companion || state.camp.length >= 2) && getPayableTreasures(bot).length >= 1) {
        return resolvePendingPrompt(state, 'buy_maiden', 'Back Alley (Dreadwood): Paying 1 Treasure for a Maiden.');
      }
      return resolvePendingPrompt(state, 'skip', 'Keeping current class and Treasures at Back Alley.');
    }
  }

  if (prompt.type === 'event_choice') {
    const id = prompt.eventId;
    if (id === 'back_alley_cycle_path') {
      const badPath = bot.pathHand
        .filter(c => !c.isBoss)
        .map(c => ({ c, sc: evaluateCardForParty(state, c) }))
        .sort((a, b) => a.sc - b.sc)[0];
      if (badPath && badPath.sc < 0.3) {
        const pick = opts.find(o => o.id === `ba_path_${badPath.c.uid}`);
        if (pick) {
          return resolvePendingPrompt(state, pick.id, `Back Alley: discarding weak Path card (${badPath.c.name}).`);
        }
      }
      return resolvePendingPrompt(state, 'ba_done', 'Back Alley: done discarding Path cards.');
    }
    if (id === 'trailblaze_discard') {
      const mimic = bot.treasureHand.find(t => t.id === 'mimic');
      if (mimic) {
        const mOpt = opts.find(o => o.id === `tb_treasure_${mimic.uid}`);
        if (mOpt) return resolvePendingPrompt(state, mOpt.id, 'Trailblaze: dumping Mimic from hand.');
      }
      const badPath = bot.pathHand
        .filter(c => !c.isBoss)
        .map(c => ({ c, sc: evaluateCardForParty(state, c) }))
        .sort((a, b) => a.sc - b.sc)[0];
      if (badPath && badPath.sc < 0.3) {
        const pOpt = opts.find(o => o.id === `tb_path_${badPath.c.uid}`);
        if (pOpt) {
          return resolvePendingPrompt(state, pOpt.id, `Trailblaze: dumping weak Path card (${badPath.c.name}).`);
        }
      }
      return resolvePendingPrompt(state, 'tb_done', 'Trailblaze: finished discarding — refilling Path hand up to 3.');
    }
    if (id === 'wingman') {
      const others = state.players.filter(pl => pl.index !== botIdx && pl.maidenHand.length < 1);
      const target =
        others.find(pl => !pl.companion) ||
        others[0];
      return resolvePendingPrompt(
        state,
        `give_${target.index}`,
        `Dealing a new Maiden blind to ${target.name} (${target.companion ? 'has Companion' : 'needs Companion'}).`
      );
    }
    if (id === 'abandoned_cart') {
      return resolvePendingPrompt(state, 'roll', '4/6 chance for +2 Treasures is strong value.');
    }
    if (id === 'trailblaze' || id === 'trailblaze_favor') {
      const wantsDark = bot.classId === 'dark_knight' || bot.classId === 'black_mage' || (bot.classId === 'oathbreaker' && bot.alignment === 2);
      const pick = wantsDark ? 'down' : bot.alignment < 3 ? 'up' : 'down';
      return resolvePendingPrompt(state, pick, wantsDark ? 'Cursing self for Dark class synergy.' : 'Blessing self.');
    }
    if (id === 'traveling_merchant_light') {
      const peeked = prompt.extra?.peeked || [];
      const scoreWare = t => {
        if (!t) return -10;
        if (t.type === 'Equipment') {
          if (t.id === 'mimic') return bot.equipment ? 0.5 : 3.5;
          const candScore = scoreEquipment(t, bot);
          if (!bot.equipment) {
            if (candScore >= 8) return 10;
            if (candScore >= 6) return 8.5;
            if (candScore >= 4) return 6.5;
            return 2.5;
          }
          // Upgrade check if already holding Equipment — compare against current build value
          const curScore = scoreEquipment(bot.equipment, bot);
          if (candScore >= curScore + 1.2) {
            return Math.min(10, 6.5 + (candScore - curScore));
          }
          return 2.0;
        }
        // Consumable tiers
        if (t.id === 'loaded_die' || t.id === 'potion') return 6;
        if (t.id === 'smoke_bomb' || t.id === 'trick_room' || t.id === 'rage_potion') return 5;
        if (t.id === 'wedding_ring') return bot.companion && !bot.companionLocked ? 4 : 1;
        if (t.id === 'bottled_favor') return bot.alignment < 3 ? 3.5 : 1;
        return 2;
      };
      const payable = getPayableTreasures(bot);
      let worstHeld = null;
      let worstHeldScore = 99;
      for (const held of payable) {
        const sc = scoreWare(held);
        if (sc < worstHeldScore) {
          worstHeldScore = sc;
          worstHeld = held;
        }
      }
      let bestIdx = -1;
      let bestScore = -99;
      peeked.forEach((t, idx) => {
        const sc = scoreWare(t);
        if (sc > bestScore) {
          bestScore = sc;
          bestIdx = idx;
        }
      });
      if (bestIdx >= 0 && worstHeld && bestScore >= worstHeldScore + 2) {
        return resolvePendingPrompt(
          state,
          `buy_${bestIdx}`,
          `Trading ${worstHeld.name} (score ${worstHeldScore.toFixed(1)}) for ${peeked[bestIdx].name} (score ${bestScore.toFixed(1)}).`,
          worstHeld.uid
        );
      }
      return resolvePendingPrompt(state, 'skip', 'Done shopping — passing remaining wares clockwise.');
    }
    if (id === 'brief_respite') {
      return resolvePendingPrompt(state, 'skip', 'Cooperative play — not stealing from teammates.');
    }
    if (id === 'gift_pick_item' || id === 'gift_direct') {
      // Prefer gifting a held Treasure (especially spare Equipment) instead of unequipping active gear
      const spareEquipOpt = opts.find(
        o => o.id.startsWith('hand_') && bot.treasureHand.find(t => `hand_${t.uid}` === o.id)?.type === 'Equipment'
      );
      const anyHandOpt = opts.find(o => o.id.startsWith('hand_'));
      const pick = spareEquipOpt || anyHandOpt || opts[0];
      return resolvePendingPrompt(
        state,
        pick.id,
        spareEquipOpt
          ? `Gifting spare Equipment (${pick.label}) to a teammate.`
          : anyHandOpt
          ? `Gifting held Treasure (${pick.label}) while keeping active Equipment.`
          : `Gifting equipped item (${pick.label}).`
      );
    }
    if (id === 'gift_pick_target') {
      const isEquip = Boolean(prompt.extra?.isEquip);
      const candidates = opts
        .map(o => ({ opt: o, pl: state.players[Number(o.id.split('_')[1])] }))
        .filter(x => x.pl);
      candidates.sort((a, b) => {
        if (isEquip && Boolean(a.pl.equipment) !== Boolean(b.pl.equipment)) {
          return a.pl.equipment ? 1 : -1;
        }
        return a.pl.treasureHand.length - b.pl.treasureHand.length;
      });
      const best = candidates[0];
      if (best) {
        return resolvePendingPrompt(
          state,
          best.opt.id,
          `Gifting ${prompt.extra?.itemName || 'Treasure'} to ${best.pl.name} (${best.pl.treasureHand.length}/2 Treasures${best.pl.equipment ? '' : ', needs Equipment'}).`
        );
      }
    }
    if (id === 'premonition_light_swap') {
      const slotIdx = prompt.extra?.slotIdx;
      const peeked = state.activePath?.[slotIdx]?.card;
      if (peeked && bot.pathHand.length > 0) {
        const curScore = evaluateCardForParty(state, peeked);
        const candidates = bot.pathHand
          .map(c => ({ c, sc: evaluateCardForParty(state, c) }))
          .sort((a, b) => b.sc - a.sc);
        const best = candidates[0];
        if (best && best.sc >= curScore + 1.5) {
          const opt = opts.find(o => o.id === `swap_${best.c.uid}`);
          if (opt) {
            return resolvePendingPrompt(
              state,
              opt.id,
              `Premonition (Light): Swapping ${peeked.name} (${curScore.toFixed(1)}) for ${best.c.name} (${best.sc.toFixed(1)}).`
            );
          }
        }
      }
      return resolvePendingPrompt(state, 'keep', `Premonition (Light): Keeping ${peeked?.name || 'card'} on the Path.`);
    }
    if (id === 'quiet_graveyard_light') {
      const scored = opts
        .map(o => {
          const pl = state.players[Number(o.id.split('_')[1])];
          if (!pl) return { o, sc: -99 };
          const missing = pl.maxHp - pl.hp;
          const wantsBless = pl.alignment < 3 && pl.classId !== 'dark_knight' && pl.classId !== 'black_mage' ? 3 - pl.alignment : -1;
          return { o, pl, sc: missing * 3 + wantsBless * 2 };
        })
        .sort((a, b) => b.sc - a.sc);
      const best = scored[0];
      return resolvePendingPrompt(state, best.o.id, `Quiet Graveyard (King's Road): Healing & Blessing ${best.pl?.name || 'teammate'}.`);
    }
    if (id === 'quiet_graveyard_dark') {
      const topCard = state.treasureDiscard[state.treasureDiscard.length - 1];
      const wantsEquip = topCard && topCard.type === 'Equipment';
      const scored = opts
        .filter(o => o.id.startsWith('pick_'))
        .map(o => {
          const pl = state.players[Number(o.id.split('_')[1])];
          if (!pl) return { o, sc: -99 };
          let sc = wantsEquip && !pl.equipment ? 6 : 1.5;
          if (pl.classId === 'dark_knight' || pl.classId === 'black_mage') sc += 4;
          if (pl.classId === 'white_mage' || pl.classId === 'knight') sc -= 4;
          if (pl.alignment === 3) sc += 1.5;
          return { o, pl, sc };
        })
        .sort((a, b) => b.sc - a.sc);
      if (scored[0] && scored[0].sc >= 3) {
        return resolvePendingPrompt(state, scored[0].o.id, `Quiet Graveyard (Dreadwood): ${scored[0].pl.name} claims ${topCard?.name || 'discarded Treasure'}.`);
      }
      return resolvePendingPrompt(state, 'skip', 'Quiet Graveyard (Dreadwood): Skipping Curse for discarded Treasure.');
    }
    if (id === 'conscription_light') {
      const classless = opts.find(o => {
        const pl = state.players[Number(o.id.split('_')[1])];
        return pl && !pl.classId;
      });
      if (classless) {
        const pl = state.players[Number(classless.id.split('_')[1])];
        return resolvePendingPrompt(state, classless.id, `Conscription: Assigning Soldier to classless ${pl.name}.`);
      }
      const soldierHolder = opts.find(o => {
        const pl = state.players[Number(o.id.split('_')[1])];
        return pl && (pl.classId === 'soldier' || pl.classId === 'veteran');
      });
      const pick = soldierHolder || opts[0];
      return resolvePendingPrompt(state, pick.id, `Conscription: Assigning Soldier to ${pick.label}.`);
    }
    if (id === 'betrothal_pick') {
      const scored = opts
        .map(o => {
          const pl = state.players[Number(o.id.split('_')[1])];
          if (!pl) return { o, sc: -99 };
          let sc = 0;
          if (pl.companion && !pl.companion.canCompanion) sc = 10; // Replace a force-bound 0-die Witch!
          else if (!pl.companion) sc = 6; // Empty Companion slot!
          else sc = 1;
          return { o, pl, sc };
        })
        .sort((a, b) => b.sc - a.sc);
      const best = scored[0];
      return resolvePendingPrompt(state, best.o.id, `Betrothal: Picking ${best.pl?.name || 'teammate'} for blind Companion.`);
    }
    if (id === 'choose_player_curse_treasure') {
      const scored = opts
        .filter(o => o.id.startsWith('pick_'))
        .map(o => {
          const pl = state.players[Number(o.id.split('_')[1])];
          if (!pl) return { o, sc: -99 };
          let sc = !pl.equipment ? 4 : 2;
          if (pl.classId === 'dark_knight' || pl.classId === 'black_mage') sc += 4;
          if (pl.classId === 'white_mage' || pl.classId === 'knight') sc -= 3;
          if (pl.alignment === 3) sc += 2;
          return { o, pl, sc };
        })
        .sort((a, b) => b.sc - a.sc);
      if (scored[0] && scored[0].sc >= 2.5) {
        return resolvePendingPrompt(state, scored[0].o.id, `${prompt.card?.name || 'Event'} (Dreadwood): ${scored[0].pl.name} volunteers to Curse self for 1 Treasure.`);
      }
      return resolvePendingPrompt(state, 'skip', 'Skipping Curse-for-Treasure trade.');
    }
  }

  // Safe fallback: pick first non-destructive option
  const fallback = opts[0];
  return resolvePendingPrompt(state, fallback.id, `Choosing ${fallback.label}.`);
}
