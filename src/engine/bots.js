// Pathmaker Cooperative Bot AI
// Bots ONLY use legally known information (their own hand + face-up cards + cards they personally placed).
// Every action emits an explicit AI reasoning trace visible when Godmode is enabled.

import { CLASS_PAIR_BY_FACE } from '../data/cards.js';
import {
  addLog,
  castPathVote,
  equipTreasureFromHand,
  getClassDef,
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
  for (const p of state.players) {
    hpTotal += p.hp;
    const pool = getPlayerAttackDicePool(state, p.index);
    diceTotal += Object.values(pool).reduce((a, b) => a + b, 0);
  }
  return { diceTotal, hpTotal };
}

function isPartyBossReady(state) {
  const { diceTotal, hpTotal } = partyPowerScore(state);
  const eqCount = state.players.filter(p => p.equipment).length;
  const compCount = state.players.filter(p => p.companion && Object.keys(p.companion.companionDice || {}).length > 0).length;
  return diceTotal >= 15 && eqCount + compCount >= 5 && hpTotal >= 12;
}

// Heuristic value of walking onto a card for this party right now
function evaluateCardForParty(state, card) {
  if (!card) return 0;
  const { diceTotal, hpTotal } = partyPowerScore(state);

  if (card.cardType === 'event') {
    const goodEvents = {
      barracks: 4.5,
      chapel: 4.0,
      brief_respite: 3.5,
      inn: hpTotal < 13 ? 4.0 : 1.5,
      magic_tower: 3.5,
      traveling_merchant: 3.0,
      premonition: 3.0,
      back_alley: 2.5,
      shore: 2.5,
      mountains: 2.5,
      tropical_paradise: 3.5,
      romantic_vista: 2.0,
      abandoned_cart: 2.0,
      conscription: 2.0,
      dark_shrine: 1.5,
      inquisition: state.camp.length > 0 ? 1.5 : 0.2,
      council: 1.0,
      wingman: 3.0,
      betrothal: 0.5,
      gift: 1.5,
      sirens_song: 0.5,
      spooky_graveyard: 0.5,
      dark_forest: 0.5,
      shady_dealer: 0.5,
      separation: -2.0,
      trailblaze: -2.5,
    };
    return goodEvents[card.id] ?? 1.0;
  }

  // Enemy evaluation
  if (card.isBoss) {
    // Require real party upgrades (Equipment + Companions) before rushing a Boss!
    if (isPartyBossReady(state)) return 7.0; // Geared up — go kill the Boss!
    if (state.escapedBosses.length >= 2) return 2.5; // MUST NOT let 3rd Boss escape!
    return -5.5; // Not geared enough yet to fight Boss safely
  }

  if (card.hp <= 4 && card.danger <= 4) return 4.0; // Easy loot (Rabbit, Golden Mushroom, Necrolyte)
  if (card.hp <= 8 && card.danger <= 5) {
    return diceTotal >= 6 && hpTotal >= 10 ? 2.6 : 0.6; // Early fights (Goblin, Bandit Gang, Inescapable Tower)
  }
  if (card.hp <= 10 && card.danger <= 6) {
    return diceTotal >= 8 && hpTotal >= 12 ? 2.4 + (card.maidens || 0) * 0.6 : -1.8; // Orc, Berserking Experiment, Spore Spewer
  }
  if (card.hp <= 12 && card.danger <= 6) {
    // Voracious Wolves, Living Weapon, Warrior Princess, Blue Dragon, Angel
    return diceTotal >= 10 && hpTotal >= 13 ? 2.6 + (card.maidens || 0) * 0.7 : -3.2;
  }
  // Red Dragon is especially punishing (burning damage); Black Dragon / Smarmy Vizir need strong mid-late gear
  if (card.id === 'red_dragon') {
    return diceTotal >= 14 && hpTotal >= 14 ? 3.0 + (card.maidens || 0) * 0.7 : -4.8;
  }
  if (diceTotal >= 12 && hpTotal >= 13) return 3.0 + (card.maidens || 0) * 0.8;
  return -4.5;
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

// ---------- BOT PLACEMENT ----------

function handleBotPlacement(state, botIdx) {
  const bot = state.players[botIdx];
  const needA = !state.placedAThisTurn;
  const targetPath = needA ? 'A' : 'B';
  const arr = targetPath === 'A' ? state.pathA : state.pathB;
  const openSlots = arr.map((v, i) => (v === null ? i : -1)).filter(i => i >= 0);

  if (openSlots.length === 0 || bot.pathHand.length === 0) return false;

  // Score cards in hand
  const scored = bot.pathHand
    .map(c => ({ card: c, score: evaluateCardForParty(state, c) }))
    .sort((a, b) => b.score - a.score);

  const nonBossScored = scored.filter(s => !s.card.isBoss);
  const bossScored = scored.filter(s => s.card.isBoss);
  const faceUpSlot = targetPath === 'A' ? 0 : 3;
  const canShowFaceUp = openSlots.includes(faceUpSlot);

  // Score currently known Path A vs Path B so bot groups good cards onto the better path and bad cards onto the worse path
  const knownA = scorePathForBot(state, bot, 'A').score;
  const knownB = scorePathForBot(state, bot, 'B').score;
  const isStrongerPath = targetPath === 'A' ? knownA >= knownB : knownB > knownA;

  const readyToFightBoss = isPartyBossReady(state);

  let chosen;
  let chosenSlot = openSlots[0];
  let slotNote = '';

  if (bossScored.length > 0 && readyToFightBoss && canShowFaceUp) {
    // Party is strong and face-up slot is open: reveal Boss face-up so the whole team can rally to defeat it!
    chosen = bossScored[0];
    chosenSlot = faceUpSlot;
    slotNote = 'party is strong — showing Boss face-up to rally for victory';
  } else if (nonBossScored.length > 0) {
    // Keep Bosses safely in hand instead of dumping them onto a decoy path or hiding them face-down!
    chosen = isStrongerPath ? nonBossScored[0] : nonBossScored[nonBossScored.length - 1];
    const holdingNote = bossScored.length > 0 ? '; holding Boss safely in hand' : '';
    if (canShowFaceUp) {
      if (chosen.score >= 1.5) {
        chosenSlot = faceUpSlot;
        slotNote = `showing strong card face-up to signal party${holdingNote}`;
      } else if (openSlots.length > 1) {
        chosenSlot = openSlots.find(s => s !== faceUpSlot);
        slotNote = `hiding weaker card face-down${holdingNote}`;
      } else {
        chosenSlot = faceUpSlot;
        slotNote = `only face-up slot left${holdingNote}`;
      }
    } else {
      slotNote = `${isStrongerPath ? 'reinforcing preferred path' : 'tucking weaker card on alternate path'}${holdingNote}`;
    }
  } else {
    // Forced to place a Boss (holding only Bosses)
    chosen = bossScored[0];
    if (canShowFaceUp) {
      chosenSlot = faceUpSlot;
      slotNote = 'forced Boss placement — showing face-up to warn party';
    } else {
      slotNote = 'forced Boss placement (no face-up slot open)';
    }
  }

  const reason = `Hand [${scored.map(s => `${s.card.name}(${s.score.toFixed(1)})`).join(', ')}]; placed ${chosen.card.name} on Path ${targetPath} Slot ${chosenSlot + 1} (${slotNote}).`;
  addLog(state, 'bot', `${bot.name} decides Placement on Path ${targetPath}.`, reason);
  return placePathCard(state, botIdx, chosen.card.uid, targetPath, chosenSlot);
}

// ---------- BOT VOTING (FAIR KNOWLEDGE ONLY!) ----------

function scorePathForBot(state, bot, pathKey) {
  const arr = pathKey === 'A' ? state.pathA : state.pathB;
  let score = 0;
  const knownNames = [];
  let knownBosses = 0;

  for (let i = 0; i < 4; i++) {
    const slot = arr[i];
    if (!slot) continue;
    const key = `${pathKey}:${i}`;
    // Bot ONLY sees card if faceUp OR bot itself placed it!
    const visibleCard = slot.faceUp ? slot.card : slot.placedBy === bot.index ? bot.knownPathCards[key] : null;
    if (visibleCard) {
      const val = evaluateCardForParty(state, visibleCard);
      score += val;
      knownNames.push(`${visibleCard.name}${slot.faceUp ? '' : ' (self-placed)'}`);
      if (visibleCard.isBoss) knownBosses++;
    } else {
      score += 0.4; // neutral slight optimism for unknown slot
    }
  }

  return { score, knownNames, knownBosses };
}

function handleBotVote(state, botIdx) {
  const bot = state.players[botIdx];

  // Outside of Battle: equip any upgrades or empty-slot Companions before evaluating paths & voting
  for (const t of [...bot.treasureHand]) {
    if (t.type === 'Equipment' && (!t.requiresDark || bot.alignment <= 2)) {
      if (!bot.equipment || scoreEquipment(t) > scoreEquipment(bot.equipment)) {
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

  const evalA = scorePathForBot(state, bot, 'A');
  const evalB = scorePathForBot(state, bot, 'B');

  // NEVER discard a path if escapedBosses + knownBosses on that path would reach 3 (instant loss)!
  let adjA = evalA.score;
  let adjB = evalB.score;
  let bossUrgency = '';
  const fatalIfDiscardA = state.escapedBosses.length + evalA.knownBosses >= 3;
  const fatalIfDiscardB = state.escapedBosses.length + evalB.knownBosses >= 3;
  if (fatalIfDiscardA && !fatalIfDiscardB) {
    adjA += 20;
    bossUrgency = ' [Urgent: discarding Path A would reach 3 Escaped Bosses!]';
  } else if (fatalIfDiscardB && !fatalIfDiscardA) {
    adjB += 20;
    bossUrgency = ' [Urgent: discarding Path B would reach 3 Escaped Bosses!]';
  }

  const choice = adjA >= adjB ? 'A' : 'B';
  const reason = `Fair knowledge — Path A (${adjA.toFixed(1)}): [${evalA.knownNames.join(', ') || 'all hidden'}] vs Path B (${adjB.toFixed(1)}): [${evalB.knownNames.join(', ') || 'all hidden'}]${bossUrgency}`;
  return castPathVote(state, botIdx, choice, reason);
}

// ---------- BOT START-OF-TURN PREP & REVEAL ----------

function handleBotPathPrepAndReveal(state, botIdx) {
  const bot = state.players[botIdx];

  // 1. Equip any Equipment from hand if slot is empty (or stronger)
  for (const t of [...bot.treasureHand]) {
    if (t.type === 'Equipment' && (!t.requiresDark || bot.alignment <= 2)) {
      if (!bot.equipment || scoreEquipment(t) > scoreEquipment(bot.equipment)) {
        addLog(state, 'bot', `${bot.name} equips ${t.name} before revealing.`, `Upgrade over ${bot.equipment ? bot.equipment.name : 'empty slot'}.`);
        equipTreasureFromHand(state, botIdx, t.uid);
      }
    }
  }

  // 2. Use Potion / Forgiving Tablet / Bottled Favor / Wedding Ring if useful
  for (const t of [...bot.treasureHand]) {
    if (t.id === 'potion') {
      const injured = state.players.find(pl => pl.hp <= 2 && pl.classId !== 'undead');
      if (injured) {
        addLog(state, 'bot', `${bot.name} uses Potion on ${injured.name}.`, `${injured.name} was low at ${injured.hp}/4 HP.`);
        playConsumableTreasure(state, botIdx, t.uid, injured.index);
      }
    } else if (t.id === 'bottled_favor' && bot.alignment <= 3) {
      addLog(state, 'bot', `${bot.name} drinks Bottled Favor.`, `Boosts Favor ${bot.alignment} → ${Math.min(5, bot.alignment + 2)} toward +1 Yellow die.`);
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
        addLog(state, 'bot', `${bot.name} plays Mary Sue!`, 'Full heal + Favor 5 + permanent +1 Black die Companion.');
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

function scoreEquipment(eq) {
  const table = {
    living_weapon_equip: 9,
    lighteater: 8.5,
    rapier: 8,
    gun: 7.5,
    shield: 7,
    twin_blades: 7,
    cursed_twinaxes: 7,
    dracips_flute: 7,
    invisibility_cloak: 6.5,
    great_axe: 6.5,
    ring_of_protection: 6,
    mahagins_staff: 6,
    phantom_kings_crooked_steel: 5.5,
  };
  return table[eq.id] ?? 5;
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
    const endangered = state.players.find(pl => !pl.knockedOut && pl.hp <= 2 && pl.classId !== 'undead');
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

  // Rogue / Invisibility Cloak: spend 1 Favor to dodge lethal or heavy pending injury
  if ((bot.classId === 'rogue' || (bot.equipment && bot.equipment.id === 'invisibility_cloak')) && bot.alignment > 1) {
    while ((b.pendingInjuries[botIdx] || 0) >= bot.hp && bot.alignment > 1) {
      useIgnoreInjuryAbility(state, botIdx);
    }
  }

  // Red Mage heal injured teammate if alignment >= 3
  if (bot.classId === 'red_mage' && bot.alignment >= 3) {
    const hurt = state.players.find(pl => !pl.knockedOut && pl.hp <= 2 && pl.classId !== 'undead');
    if (hurt) useRedMageHeal(state, botIdx, hurt.index);
  }

  // Lighteater: spend Favor down to 2 against tough enemies (HP >= 8)
  if (bot.equipment && bot.equipment.id === 'lighteater' && b.enemyHp >= 8) {
    while (bot.alignment >= 3 && (b.enemyHp >= 12 || bot.alignment >= 4)) {
      useLighteater(state, botIdx);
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
    const crit = state.players.find(pl => !pl.knockedOut && pl.hp === 1 && pl.classId !== 'undead');
    if (crit) useBackgroundAbility(state, botIdx, crit.index);
  }

  return rollActiveAttackerDice(state);
}

function handleBotBattlePostRoll(state, botIdx) {
  const bot = state.players[botIdx];
  const b = state.battle;
  const out = previewRollOutcome(state);

  // Use Loaded Die if it finishes the enemy OR saves bot from KO!
  const loaded = bot.treasureHand.find(t => t.id === 'loaded_die');
  if (loaded && b.lastRoll) {
    const blankIdx = b.lastRoll.dice.findIndex(d => d.face === 'blank');
    if (blankIdx >= 0) {
      if (out.totalDamage < b.enemyHp && out.totalDamage + 1 >= b.enemyHp) {
        addLog(state, 'bot', `${bot.name} uses Loaded Die for lethal blow!`, `Turns Blank → Hit to finish ${b.enemy.name}.`);
        playConsumableTreasure(state, botIdx, loaded.uid, { dieIndex: blankIdx, newFace: 'hit' });
      } else if (out.selfDamage >= bot.hp && bot.alignment > 1) {
        addLog(state, 'bot', `${bot.name} uses Loaded Die to survive!`, 'Turns Blank → Block to prevent K.O.');
        playConsumableTreasure(state, botIdx, loaded.uid, { dieIndex: blankIdx, newFace: 'block' });
      }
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
    const pathOpt = opts.find(o => o.id.startsWith('path'));
    if (pathOpt) return resolvePendingPrompt(state, pathOpt.id, 'Fortuneteller: Scouting face-down card on current Path.');
    return resolvePendingPrompt(state, 'done', 'Fortuneteller: Done revealing.');
  }

  if (prompt.type === 'alignment_choice') {
    const card = prompt.card;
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
          : 'Conscription (Dark): Already has a Class — taking -1 Favor instead of replacing it.'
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
          'Traveling Merchant (Dark): Nobody holds Treasures to trade — taking +1 Treasure for -1 Favor.'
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
          ? 'Traveling Merchant (Dark): Everyone has Equipment — drawing a free Treasure for -1 Favor.'
          : 'Traveling Merchant (Light): Hand is full — letting party browse top 4 wares.'
      );
    }
    // Smart Light vs Dark choice
    const preferDark = new Set(['sirens_song', 'shady_dealer', 'spooky_graveyard', 'orc']);
    const preferLight = new Set(['angel', 'warrior_princess', 'black_dragon', 'brief_respite', 'conscription', 'goblin', 'bandit', 'bandit_gang', 'traveling_merchant']);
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
    const reason = pick === 'fight' ? 'Party is strong enough to win Warrior Princess (+1 Black, +1 Blue Companion).' : 'Skipping for safe +1 Favor.';
    return resolvePendingPrompt(state, pick, reason);
  }

  if (prompt.type === 'combat_trigger_choice') {
    if (prompt.triggerKind === 'priest_align') {
      const target = bot.alignment < 5 ? bot : state.players.reduce((a, c) => (c.alignment < a.alignment ? c : a));
      return resolvePendingPrompt(
        state,
        `target_${target.index}`,
        target.index === bot.index
          ? `Raising own Favor (${bot.alignment} → ${bot.alignment + 1}) toward Paladin.`
          : `Helping ${target.name} with lowest Favor (${target.alignment}).`
      );
    }
    if (prompt.triggerKind === 'staff') {
      const wantsDark = bot.classId === 'dark_knight' || bot.classId === 'black_mage' || bot.classId === 'oathbreaker';
      const dir = wantsDark ? (bot.alignment > 2 ? 'down' : 'up') : bot.alignment < 5 ? 'up' : 'down';
      return resolvePendingPrompt(state, dir, wantsDark ? 'Dark class prefers lower Favor.' : 'Pushing Favor toward 5 (+1 Yellow die).');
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
        const cantBlock = pl && pl.alignment === 1 ? 12 : 0;
        const marginScore = pl ? (5 - (pl.hp - threat)) * 6 : 0;
        return { opt, pl, pending, threat, score: lethal + cantBlock + marginScore + pending * 2 };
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

  if (prompt.type === 'bandit_light_choice') {
    if (prompt.step === 'align') {
      const wantsDark = bot.classId === 'dark_knight' || (bot.classId === 'black_mage' && bot.alignment === 4) || (bot.classId === 'oathbreaker' && bot.alignment === 4);
      const pick = wantsDark ? 'skip_align' : 'gain_align';
      const reason = wantsDark
        ? `Declining +1 Favor so ${getClassDef(bot)?.name} keeps dark bonuses / avoids unwanted flip.`
        : `Accepting +1 Favor (${bot.alignment} → ${bot.alignment + 1}).`;
      return resolvePendingPrompt(state, pick, reason);
    }
    if (prompt.step === 'discard') {
      // Discard a bad non-Boss card (score < 0), NEVER discard a Boss!
      const worst = bot.pathHand
        .filter(c => !c.isBoss)
        .map(c => ({ c, score: evaluateCardForParty(state, c) }))
        .sort((a, b) => a.score - b.score)[0];
      if (worst && worst.score < 0) {
        return resolvePendingPrompt(
          state,
          `discard_${worst.c.uid}`,
          `Discarding weak/risky Path card ${worst.c.name} (score ${worst.score.toFixed(1)}).`
        );
      }
      return resolvePendingPrompt(state, 'keep_all', 'All held Path cards are useful (or Bosses we must not discard).');
    }
  }

  if (prompt.type === 'battle_reward_choice') {
    if (prompt.rewardKind === 'living_weapon') {
      const target = state.players.find(pl => !pl.equipment) || state.players[botIdx];
      return resolvePendingPrompt(state, `equip_${target.index}`, `Giving Living Weapon (+1 Black, +1 Blue) to ${target.name}.`);
    }
    if (prompt.rewardKind === 'warrior_princess') {
      const opt = opts.find(o => o.id.startsWith('comp_')) || opts[opts.length - 1];
      return resolvePendingPrompt(state, opt.id, `Recruiting Warrior Princess for ${opt.label}.`);
    }
    if (prompt.rewardKind === 'orc_equipment') {
      const equips = state.treasureDeck.filter(t => t.type === 'Equipment');
      if (equips.length > 0 && bot.treasureHand.length < 2) {
        const best = equips.sort((a, b) => scoreEquipment(b) - scoreEquipment(a))[0];
        return resolvePendingPrompt(state, `pick_${best.uid}`, `Searching Treasure Deck for top Equipment (${best.name}).`);
      }
      return resolvePendingPrompt(state, 'skip', 'Treasure hand full or no Equipment available.');
    }
  }

  if (prompt.type === 'group_event_choice') {
    const id = prompt.eventId;
    if (id === 'tropical_paradise') {
      const comp = bot.companion;
      const shouldActivate =
        comp &&
        comp.canPlay &&
        !['young_witch', 'selfless_heroine'].includes(comp.id) &&
        !(comp.id === 'lady_of_the_night' && bot.alignment <= 2);
      if (shouldActivate && opts.some(o => o.id === 'activate_comp')) {
        return resolvePendingPrompt(state, 'activate_comp', `Activating helpful Companion (${comp.name}).`);
      }
      return resolvePendingPrompt(state, 'skip', 'Declining Tropical Paradise to avoid unwanted Companion side effect.');
    }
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

      // 2. Otherwise prefer passing a non-Boss Path card (keeps hands flexible) or a spare Treasure
      const safePath = opts.find(o => {
        if (!o.id.startsWith('pass_path_')) return false;
        const parts = o.id.split('_');
        const uid = parts.slice(2, -1).join('_');
        const card = bot.pathHand.find(c => c.uid === uid);
        return card && !card.isBoss;
      });
      if (safePath) return resolvePendingPrompt(state, safePath.id, `Sharing a non-Boss Path card via Council (${safePath.label}).`);

      const safeTreasure = opts.find(o => o.id.startsWith('pass_treasure_'));
      if (safeTreasure) return resolvePendingPrompt(state, safeTreasure.id, `Sharing a Treasure via Council (${safeTreasure.label}).`);

      return resolvePendingPrompt(state, opts[0].id, `Passing card via Council (${opts[0].label}).`);
    }
    if (id === 'inn') {
      const canHeal = opts.find(o => o.id === 'heal');
      const free = bot.companion && bot.companion.id === 'barmaid';
      if (canHeal && (free || bot.hp <= 2)) {
        return resolvePendingPrompt(state, 'heal', free ? 'Free heal via Barmaid.' : `Healing from ${bot.hp}/4 HP.`);
      }
      return resolvePendingPrompt(state, 'skip', `HP (${bot.hp}/4) is healthy; saving Treasure.`);
    }
    if (id === 'barracks') {
      if (!bot.classId) {
        const pick = ['knight', 'soldier', 'archer'].find(cid => !isClassPairTaken(state, cid, botIdx));
        if (pick) {
          return resolvePendingPrompt(state, `class_${pick}`, `No current class — claiming unclaimed Shield class (${pick}).`);
        }
        return resolvePendingPrompt(state, 'skip', 'All Shield classes are already held by teammates — refusing to steal.');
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
        const star = ['white_mage', 'priest'].find(cid => !isClassPairTaken(state, cid, botIdx));
        const opt = star ? opts.find(o => o.id === `class_${star}`) : null;
        if (opt) return resolvePendingPrompt(state, opt.id, `No class yet — upgrading to unclaimed ${star}.`);
      }
      if (bot.alignment <= 2 && opts.some(o => o.id === 'align')) {
        return resolvePendingPrompt(state, 'align', `Low Favor (${bot.alignment}) — raising Favor.`);
      }
      return resolvePendingPrompt(state, 'skip', 'Saving Treasure (or all Star classes already taken).');
    }
    if (id === 'dark_shrine') {
      // If holding a Witch in hand (or force-bound to a 0-die Witch companion), sacrifice it for an unclaimed Crescent class or heal!
      const witchSrc = bot.maidenHand.some(m => m.isWitch)
        ? 'hand'
        : bot.companion && !bot.companion.canCompanion && bot.companion.id !== 'old_witch'
        ? 'comp'
        : null;
      if (witchSrc) {
        const freeCrescent = !bot.classId
          ? ['dark_acolyte', 'black_mage']
              .filter(cid => !isClassPairTaken(state, cid, botIdx))
              .map(cid => opts.find(o => o.id === `class_${cid}__${witchSrc}`))
              .find(Boolean)
          : null;
        const pick = freeCrescent || opts.find(o => o.id === `heal__${witchSrc}`);
        const witchName = witchSrc === 'hand' ? bot.maidenHand[0].name : bot.companion.name;
        if (pick) return resolvePendingPrompt(state, pick.id, `Sacrificing ${witchSrc === 'hand' ? 'held' : 'force-bound'} Witch (${witchName}) without stealing teammate Class!`);
      }
      return resolvePendingPrompt(state, 'skip', 'Preserving non-Witch Maiden & Favor.');
    }
    if (id === 'magic_tower') {
      if (!bot.classId) {
        const wandId = ['blue_mage', 'mage'].find(cid => !isClassPairTaken(state, cid, botIdx));
        const wand = wandId ? opts.find(o => o.id === `class_${wandId}`) : null;
        if (wand) return resolvePendingPrompt(state, wand.id, `No class yet — claiming unclaimed Wand class (${wandId}).`);
      }
      return resolvePendingPrompt(state, 'skip', 'Saving Treasure (or all Wand classes already taken).');
    }
    if (id === 'back_alley') {
      if (!bot.classId && !isClassPairTaken(state, 'rogue', botIdx) && opts.some(o => o.id === 'class_rogue')) {
        return resolvePendingPrompt(state, 'class_rogue', 'Free unclaimed Rogue class for classless character.');
      }
      return resolvePendingPrompt(state, 'skip', 'Keeping current class and Treasures (not stealing Rogue).');
    }
  }

  if (prompt.type === 'event_choice') {
    const id = prompt.eventId;
    if (id === 'wingman') {
      const others = state.players.filter(pl => pl.index !== botIdx);
      const target =
        others.find(pl => pl.maidenHand.length === 0 && !pl.companion) ||
        others.find(pl => pl.maidenHand.length === 0) ||
        others[0];
      return resolvePendingPrompt(
        state,
        `give_${target.index}`,
        `Dealing a new Maiden blind to ${target.name} (${target.companion ? 'has Companion' : 'needs Companion'}).`
      );
    }
    if (id === 'dark_forest_injury') {
      const handIsWitch = bot.maidenHand[0]?.isWitch;
      const pick = handIsWitch ? 'hand' : 'comp';
      return resolvePendingPrompt(state, pick, handIsWitch ? 'Discarding held Witch rather than Companion.' : 'Keeping hand Maiden.');
    }
    if (id === 'dark_forest_search') {
      const bestOpt = opts.find(o => ['Barracks', 'Chapel', 'Brief Respite', 'Inn'].includes(o.label)) || opts[0];
      return resolvePendingPrompt(state, bestOpt.id, `Searching Path Deck for helpful Event (${bestOpt.label}).`);
    }
    if (id === 'abandoned_cart') {
      return resolvePendingPrompt(state, 'roll', '4/6 chance for +2 Treasures is strong value.');
    }
    if (id === 'trailblaze') {
      return resolvePendingPrompt(state, bot.alignment < 5 ? 'up' : 'down', 'Pushing Favor higher.');
    }
    if (id === 'shore') {
      const needy = !isClassPairTaken(state, 'corsair') ? state.players.find(pl => !pl.classId) : null;
      return resolvePendingPrompt(
        state,
        needy ? `pick_${needy.index}` : 'skip',
        needy ? `${needy.name} claims unclaimed Corsair.` : 'Everyone already has Classes (or Corsair already taken).'
      );
    }
    if (id === 'mountains') {
      const needy = !isClassPairTaken(state, 'berserker') ? state.players.find(pl => !pl.classId) : null;
      return resolvePendingPrompt(
        state,
        needy ? `berserker_${needy.index}` : 'skip',
        needy ? `${needy.name} claims unclaimed Berserker.` : 'Everyone already has Classes (or Berserker/Monk already taken).'
      );
    }
    if (id === 'traveling_merchant_light') {
      const peeked = prompt.extra?.peeked || [];
      const scoreWare = t => {
        if (!t) return -10;
        if (t.requiresDark && bot.alignment > 2) return -5;
        if (t.type === 'Equipment') {
          if (!bot.equipment) {
            if (['rapier', 'gun', 'shield', 'dracips_flute', 'invisibility_cloak', 'twin_blades', 'ring_of_protection'].includes(t.id)) return 10;
            return 8;
          }
          // Upgrade check if already holding Equipment
          const curWeak = bot.equipment && ['great_axe', 'cursed_twinaxes', 'mahagins_staff', 'lighteater'].includes(bot.equipment.id);
          if (curWeak && ['rapier', 'gun', 'shield', 'dracips_flute', 'invisibility_cloak', 'twin_blades'].includes(t.id)) {
            return 6.5;
          }
          return 2.5;
        }
        // Consumable tiers
        if (t.id === 'loaded_die' || t.id === 'potion') return 6;
        if (t.id === 'smoke_bomb' || t.id === 'trick_room' || t.id === 'rage_potion') return 5;
        if (t.id === 'wedding_ring') return bot.companion && !bot.companionLocked ? 4 : 1;
        if (t.id === 'bottled_favor') return bot.alignment < 5 ? 3.5 : 1;
        if (t.id === 'forgiving_tablet') return bot.alignment <= 2 ? 3 : 1;
        return 2;
      };
      const payable = getPayableTreasures(bot);
      const worstHeldScore = payable.length > 0 ? Math.min(...payable.map(scoreWare)) : 99;
      let bestIdx = -1;
      let bestScore = -99;
      peeked.forEach((t, idx) => {
        const sc = scoreWare(t);
        if (sc > bestScore) {
          bestScore = sc;
          bestIdx = idx;
        }
      });
      if (bestIdx >= 0 && bestScore >= worstHeldScore + 2) {
        return resolvePendingPrompt(
          state,
          `buy_${bestIdx}`,
          `Trading weaker Treasure (score ${worstHeldScore}) for ${peeked[bestIdx].name} (score ${bestScore}).`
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
  }

  // Safe fallback: pick first non-destructive option
  const fallback = opts[0];
  return resolvePendingPrompt(state, fallback.id, `Choosing ${fallback.label}.`);
}
