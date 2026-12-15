// Pathmaker Cooperative Bot AI
// Bots ONLY use legally known information (their own hand + face-up cards + cards they personally placed).
// Every action emits an explicit AI reasoning trace visible when Godmode is enabled.

import { CLASS_PAIR_BY_FACE } from '../data/cards.js';
import {
  addLog,
  castPathVote,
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
      inn: hpTotal < 13 ? 4.2 : 2.3,
      magic_tower: 3.5,
      traveling_merchant: 3.0,
      premonition: 3.0,
      back_alley: 3.2,
      shore: 2.5,
      mountains: 2.5,
      romantic_vista: 3.5,
      abandoned_cart: 2.0,
      conscription: 2.0,
      dark_shrine: 1.5,
      inquisition: state.camp.length > 0 ? 1.5 : 0.2,
      council: 2.0,
      wingman: 3.0,
      betrothal: 0.5,
      gift: 1.5,
      sirens_song: 0.5,
      spooky_graveyard: 2.2,
      dark_forest: 0.5,
      separation: -2.0,
      trailblaze: 2.2,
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

  if (card.hp <= 4 && card.danger <= 2) return 4.0; // Easy loot (Rabbit, Golden Mushroom)
  if (card.hp <= 8 && card.danger <= 4) {
    return diceTotal >= 6 && hpTotal >= 10 ? 2.6 : 0.6; // Early fights (Bandit, Bandit Gang, Murder)
  }
  if (card.hp <= 10 && card.danger <= 4) {
    return diceTotal >= 8 && hpTotal >= 12 ? 2.4 + (card.maidens || 0) * 0.6 : -1.8; // Orc, Spore Spewer
  }
  if (card.id === 'red_dragon') {
    return diceTotal >= 14 && hpTotal >= 14 ? 3.0 + (card.maidens || 0) * 0.7 : -4.8;
  }
  if (card.hp <= 13 && card.danger <= 5) {
    // Tier 2 Mid-Heavy: Berserking Experiment, Voracious Wolves, Living Weapon, Warrior Princess, Angel, Blue Dragon
    return diceTotal >= 10 && hpTotal >= 13 ? 2.6 + (card.maidens || 0) * 0.7 : -3.4;
  }
  // Tier 3 Late Monsters: Black Dragon (16/6), Smarmy Vizir (18/5)
  if (diceTotal >= 13 && hpTotal >= 14) return 3.0 + (card.maidens || 0) * 0.8;
  return -4.6;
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

// ---------- BOT MAPPING (CONVERGING 5-CARD BOARD) ----------

function handleBotPlacement(state, botIdx) {
  const bot = state.players[botIdx];
  if (bot.pathHand.length === 0) return false;

  const isLeader = botIdx === state.leaderIndex;
  const scored = bot.pathHand
    .map(c => ({ card: c, score: evaluateCardForParty(state, c) }))
    .sort((a, b) => b.score - a.score);

  const nonBossScored = scored.filter(s => !s.card.isBoss);
  const bossScored = scored.filter(s => s.card.isBoss);
  const readyToFightBoss = isPartyBossReady(state);

  let targetPath = 'main';
  let chosenSlot = 0;
  let chosen = scored[0];
  let slotNote = '';

  if (isLeader) {
    // Leader places Main Road Slot 1 (face-up) AND Destination (face-up)
    const needMain1 = !state.leaderPlacedMain1 && state.mainRoad[0] === null;
    const needDest = !state.leaderPlacedDest && state.destination === null;

    if (needDest && bossScored.length > 0 && readyToFightBoss) {
      targetPath = 'dest';
      chosenSlot = 0;
      chosen = bossScored[0];
      slotNote = 'party is Boss-ready — placing Boss face-up at Destination';
    } else if (needMain1) {
      targetPath = 'main';
      chosenSlot = 0;
      chosen = nonBossScored.length > 0 ? nonBossScored[0] : bossScored[0];
      slotNote =
        nonBossScored.length > 0
          ? `setting strong face-up opener on Main Road${bossScored.length > 0 ? ' (holding Boss in hand)' : ''}`
          : 'forced Boss opener on Main Road';
    } else if (needDest) {
      targetPath = 'dest';
      chosenSlot = 0;
      chosen = nonBossScored.length > 0 ? nonBossScored[0] : bossScored[0];
      slotNote =
        nonBossScored.length > 0
          ? `setting face-up Destination${bossScored.length > 0 ? ' (holding Boss in hand)' : ''}`
          : 'forced Boss at Destination';
    } else {
      return false;
    }
  } else {
    // Players 2, 3, 4 place 1 face-down card on Main Road Slot 2, Main Road Slot 3, or Shortcut
    const openMain = [1, 2].filter(i => state.mainRoad[i] === null);
    const shortcutOpen = state.shortcut[0] === null;
    if (openMain.length === 0 && !shortcutOpen) return false;

    const main1Score = state.mainRoad[0]?.card ? evaluateCardForParty(state, state.mainRoad[0].card) : 0;
    const { hpTotal } = partyPowerScore(state);

    if (bossScored.length > 0 && readyToFightBoss) {
      chosen = bossScored[0];
      if (shortcutOpen) {
        targetPath = 'shortcut';
        chosenSlot = 0;
        slotNote = 'party is Boss-ready — placing Boss on Shortcut for quick kill';
      } else {
        targetPath = 'main';
        chosenSlot = openMain[0];
        slotNote = 'party is Boss-ready — placing Boss on Main Road';
      }
    } else if (nonBossScored.length > 0) {
      const best = nonBossScored[0];
      const worst = nonBossScored[nonBossScored.length - 1];
      const holdingNote = bossScored.length > 0 ? '; holding Boss safely in hand' : '';

      if (shortcutOpen && openMain.length > 0) {
        const destDangerous = isDangerousDestination(state);
        if (main1Score < 0 || (hpTotal <= 10 && !destDangerous)) {
          // Main Road opener looks dangerous (or low HP with a safe Destination) — put best safe card on Shortcut!
          targetPath = 'shortcut';
          chosenSlot = 0;
          chosen = best;
          slotNote = `Main Road looks risky — placing strong escape card on Shortcut${holdingNote}`;
        } else if (destDangerous && (isHealingCard(best.card) || isMaidenCard(best.card) || isUpgradeCard(best.card))) {
          // Dangerous foe at Destination and Main 1 is safe — stack prep cards (healing/Maidens/upgrades) on Main Road!
          targetPath = 'main';
          chosenSlot = openMain[0];
          chosen = best;
          slotNote = `prepping Main Road with ${best.card.name} before dangerous Destination (${state.destination.card.name})${holdingNote}`;
        } else if (worst.score < 0 && best.score >= 1.0) {
          // Dump a bad non-Boss card safely on Shortcut while Main Road stays attractive
          targetPath = 'shortcut';
          chosenSlot = 0;
          chosen = worst;
          slotNote = `tucking weak card onto Shortcut so Main Road stays clean${holdingNote}`;
        } else {
          targetPath = 'main';
          chosenSlot = openMain[0];
          chosen = best;
          slotNote = `reinforcing Main Road with strong encounter${holdingNote}`;
        }
      } else if (shortcutOpen) {
        const destDangerous = isDangerousDestination(state);
        targetPath = 'shortcut';
        chosenSlot = 0;
        chosen = main1Score < 0 || (hpTotal <= 10 && !destDangerous) ? best : worst.score < 0 ? worst : best;
        slotNote =
          chosen === best
            ? `placing helpful card on Shortcut${holdingNote}`
            : `tucking weaker card on Shortcut (Main Road looks safer)${holdingNote}`;
      } else {
        targetPath = 'main';
        chosenSlot = openMain[0];
        chosen = main1Score >= -1.0 ? best : worst;
        slotNote = `filling open Main Road hidden slot${holdingNote}`;
      }
    } else {
      // Forced Boss placement
      chosen = bossScored[0];
      if (shortcutOpen && main1Score >= 0) {
        targetPath = 'shortcut';
        chosenSlot = 0;
        slotNote = 'forced Boss placement — hiding on Shortcut so party can take Main Road';
      } else if (openMain.length > 0) {
        targetPath = 'main';
        chosenSlot = openMain[0];
        slotNote = 'forced Boss placement on Main Road';
      } else {
        targetPath = 'shortcut';
        chosenSlot = 0;
        slotNote = 'forced Boss placement on Shortcut (only slot left)';
      }
    }
  }

  const slotLabel =
    targetPath === 'dest'
      ? 'Destination'
      : targetPath === 'shortcut'
        ? 'Shortcut'
        : `Main Road Slot ${chosenSlot + 1}`;
  const reason = `Hand [${scored.map(s => `${s.card.name}(${s.score.toFixed(1)})`).join(', ')}]; placed ${chosen.card.name} on ${slotLabel} (${slotNote}).`;
  addLog(state, 'bot', `${bot.name} maps ${slotLabel}.`, reason);
  return placePathCard(state, botIdx, chosen.card.uid, targetPath, chosenSlot);
}

// ---------- BOT VOTING (FAIR KNOWLEDGE ONLY!) ----------

function isHealingCard(card) {
  return Boolean(card && ['inn', 'barracks', 'brief_respite', 'rabbit'].includes(card.id));
}

function isMaidenCard(card) {
  if (!card) return false;
  if (['romantic_vista', 'wingman', 'sirens_song'].includes(card.id)) return true;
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
        'shore',
        'mountains',
        'conscription',
        'golden_mushroom',
      ].includes(card.id)
  );
}

function isDangerousDestination(state) {
  const dest = state.destination?.card;
  if (!dest || dest.cardType !== 'enemy') return false;
  return evaluateCardForParty(state, dest) < -1.0;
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
  if (isPartyBossReady(state)) return 7.0; // Geared up — hunt the Boss!
  if (state.escapedBosses.length >= 2) return 2.5; // Must not let 3rd Boss escape!
  return -5.5; // Not geared enough yet to fight a Boss safely
}

function scoreRouteForBot(state, bot, routeKey) {
  const { hpTotal } = partyPowerScore(state);
  const destCard = state.destination?.card || null;
  const destDangerous = isDangerousDestination(state);
  // When facing a dangerous Destination, extra unknown encounters are a chance to prep/heal/find Maidens or Smoke Bombs
  const unknownVal = destDangerous ? 0.45 : hpTotal <= 9 ? -0.25 : 0.45;
  let score = 0;
  const knownNames = [];
  let knownBosses = 0;

  if (routeKey === 'main') {
    for (let i = 0; i < 3; i++) {
      const slot = state.mainRoad[i];
      if (!slot) continue;
      const key = `main:${i}`;
      const visibleCard = slot.faceUp ? slot.card : slot.placedBy === bot.index ? bot.knownPathCards[key] : null;
      if (visibleCard) {
        score += evaluateCardForParty(state, visibleCard) + prepBonusForCard(state, visibleCard, destDangerous);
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
    // If Destination is dangerous and Main Road 1 isn't itself a lethal trap, Main Road gives 3 encounters to gear up, heal, or win via Camp first
    const main1Score = state.mainRoad[0]?.card ? evaluateCardForParty(state, state.mainRoad[0].card) : 0;
    if (destDangerous && main1Score >= 0) {
      score += destCard?.isBoss ? 2.4 : 1.6;
    }
  } else {
    const slot = state.shortcut[0];
    if (slot) {
      const visibleCard = slot.faceUp ? slot.card : slot.placedBy === bot.index ? bot.knownPathCards['shortcut:0'] : null;
      if (visibleCard) {
        score += evaluateCardForParty(state, visibleCard) + prepBonusForCard(state, visibleCard, destDangerous);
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
    if (destCard?.isBoss && isPartyBossReady(state)) {
      score += 2.8; // Party is geared up — fast-track directly to the face-up Boss at Destination!
    } else if (destDangerous) {
      // Rushing straight into a dangerous Destination while wounded/under-geared is risky, not safe
      if (hpTotal <= 11) score -= 0.8;
    } else {
      // Destination is safe — Shortcut pace/safety bonus (only 1 encounter before Destination)
      score += hpTotal <= 10 ? 2.0 : 0.7;
    }
  }

  return { score, knownNames, knownBosses };
}

function handleBotVote(state, botIdx) {
  const bot = state.players[botIdx];

  // Outside of Battle: equip any upgrades or empty-slot Companions before evaluating routes & voting
  for (const t of [...bot.treasureHand]) {
    if (t.type === 'Equipment') {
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

  const evalMain = scoreRouteForBot(state, bot, 'main');
  const evalShort = scoreRouteForBot(state, bot, 'shortcut');

  // NEVER discard a route if escapedBosses + knownBosses on that route would reach 3 (instant loss)!
  let adjMain = evalMain.score;
  let adjShort = evalShort.score;
  let bossUrgency = '';
  const fatalIfDiscardMain = state.escapedBosses.length + evalMain.knownBosses >= 3;
  const fatalIfDiscardShort = state.escapedBosses.length + evalShort.knownBosses >= 3;
  if (fatalIfDiscardMain && !fatalIfDiscardShort) {
    adjMain += 20;
    bossUrgency = ' [Urgent: discarding Main Road would reach 3 Escaped Bosses!]';
  } else if (fatalIfDiscardShort && !fatalIfDiscardMain) {
    adjShort += 20;
    bossUrgency = ' [Urgent: discarding Shortcut would reach 3 Escaped Bosses!]';
  }

  const destNote = isDangerousDestination(state)
    ? ` · Prepping before dangerous Destination (${state.destination.card.name})`
    : '';
  const choice = adjMain >= adjShort ? 'main' : 'shortcut';
  const reason = `Fair knowledge — Main Road (${adjMain.toFixed(1)}): [${evalMain.knownNames.join(', ') || 'all hidden'}] vs Shortcut (${adjShort.toFixed(1)}): [${evalShort.knownNames.join(', ') || 'hidden'}]${destNote}${bossUrgency}`;
  return castPathVote(state, botIdx, choice, reason);
}

// ---------- BOT START-OF-TURN PREP & REVEAL ----------

function handleBotPathPrepAndReveal(state, botIdx) {
  const bot = state.players[botIdx];

  // 1. Equip any Equipment from hand if slot is empty (or stronger)
  for (const t of [...bot.treasureHand]) {
    if (t.type === 'Equipment') {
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
    } else if (t.id === 'forgiving_tablet') {
      const cursedAlly = state.players.find(pl => pl.alignment === 1 && pl.classId !== 'dark_knight' && pl.classId !== 'black_mage');
      if (cursedAlly) {
        addLog(state, 'bot', `${bot.name} uses Forgiving Tablet on ${cursedAlly.name}.`, `Lifts ${cursedAlly.name}'s Curse back to Neutral.`);
        playConsumableTreasure(state, botIdx, t.uid, cursedAlly.index);
      }
    } else if (t.id === 'bottled_favor' && bot.alignment < 3 && bot.classId !== 'dark_knight' && bot.classId !== 'black_mage') {
      addLog(state, 'bot', `${bot.name} drinks Bottled Favor.`, 'Blesses self twice → Blessed (+1 Yellow die).');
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
    mahagins_staff: 8.5,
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

  // Rogue / Invisibility Cloak: Curse self to dodge lethal or heavy pending injury
  if ((bot.classId === 'rogue' || (bot.equipment && bot.equipment.id === 'invisibility_cloak')) && bot.alignment > 1) {
    if ((b.pendingInjuries[botIdx] || 0) >= bot.hp || ((b.pendingInjuries[botIdx] || 0) >= 2 && bot.alignment === 3)) {
      useIgnoreInjuryAbility(state, botIdx);
    }
  }

  // Graceweaver: Curse self to heal injured teammate for 2 HP
  if (bot.classId === 'red_mage' && bot.alignment > 1) {
    const hurt = state.players.find(pl => !pl.knockedOut && pl.hp <= 2 && pl.classId !== 'undead');
    if (hurt && (bot.alignment === 3 || hurt.hp <= 1)) {
      useRedMageHeal(state, botIdx, hurt.index);
    }
  }

  // Lighteater (☀ Light, once per attack): Curse self → +2 Purple dice against tough enemies
  if (bot.equipment && bot.equipment.id === 'lighteater' && bot.alignment > 1 && !bot.nextAttackBonusDice?.lighteaterUsed && b.enemyHp >= 8) {
    if (bot.alignment === 3 || b.enemy.isBoss || b.enemyHp >= 12) {
      useLighteater(state, botIdx);
    }
  }

  // Mahagin's Staff (☀ Light): Curse self → +2 Blue dice for Blue-synergy classes or tough enemies when safe
  if (bot.equipment && bot.equipment.id === 'mahagins_staff' && !bot.nextAttackBonusDice?.mahaginsStaffUsed && bot.alignment > 1) {
    const blueSynergy = ['blue_mage', 'soulflayer', 'white_mage', 'mage', 'oathbreaker'].includes(bot.classId);
    const safeToSpend = bot.alignment === 3 || (bot.alignment === 2 && (b.pendingInjuries[botIdx] || 0) === 0 && (b.enemy.isBoss || blueSynergy));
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
    const crit = state.players.find(pl => !pl.knockedOut && pl.hp === 1 && pl.classId !== 'undead');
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
    const pathOpt = opts.find(o => o.id.startsWith('path') || o.id.startsWith('main_') || o.id === 'shortcut_0');
    if (pathOpt) return resolvePendingPrompt(state, pathOpt.id, 'Fortuneteller: Scouting face-down card on the map.');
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
    // Smart Light vs Dark choice
    const preferDark = new Set(['sirens_song', 'orc']);
    const preferLight = new Set(['angel', 'warrior_princess', 'black_dragon', 'brief_respite', 'conscription', 'bandit', 'bandit_gang', 'traveling_merchant']);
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

  if (prompt.type === 'bandit_light_choice') {
    const wantsDark = bot.classId === 'dark_knight' || (bot.classId === 'black_mage' && bot.alignment === 2) || (bot.classId === 'oathbreaker' && bot.alignment === 2) || bot.classId === 'undead';
    const pick = wantsDark ? 'skip_align' : 'gain_align';
    const reason = wantsDark
      ? `Declining Bless so ${getClassDef(bot)?.name} stays dark / avoids unwanted flip.`
      : `Accepting Bless.`;
    return resolvePendingPrompt(state, pick, reason);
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
        return resolvePendingPrompt(state, 'heal', `Healing from ${bot.hp}/4 HP.`);
      }
      // Healthy (or saving Treasure): cycle a bad non-Boss Path card!
      const badPath = bot.pathHand
        .filter(c => !c.isBoss)
        .map(c => ({ c, sc: evaluateCardForParty(state, c) }))
        .sort((a, b) => a.sc - b.sc)[0];
      if (badPath && badPath.sc < 0.4) {
        const cycleOpt = opts.find(o => o.id === `cycle_path_${badPath.c.uid}`);
        if (cycleOpt) {
          return resolvePendingPrompt(
            state,
            cycleOpt.id,
            `Healthy (${bot.hp}/4 HP) — cycling weak Path card (${badPath.c.name}) at the Inn.`
          );
        }
      }
      return resolvePendingPrompt(state, 'skip', `HP (${bot.hp}/4) and Path hand are solid; saving Treasure.`);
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
      if (bot.alignment === 1 && opts.some(o => o.id === 'align')) {
        return resolvePendingPrompt(state, 'align', 'Cursed — paying 1 Treasure at Chapel to Bless back to Neutral.');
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
      return resolvePendingPrompt(state, 'skip', 'Preserving non-Witch Maiden & Status.');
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
      const hasBadPath = bot.pathHand.some(c => !c.isBoss && evaluateCardForParty(state, c) < 0.3);
      if (hasBadPath && opts.some(o => o.id === 'cycle_paths_start')) {
        return resolvePendingPrompt(state, 'cycle_paths_start', 'Cycling weak Path cards in Back Alley.');
      }
      if (bot.treasureHand.some(t => t.id === 'mimic') && opts.some(o => o.id === 'swap_treasure')) {
        return resolvePendingPrompt(state, 'swap_treasure', 'Swapping Mimic for a fresh Treasure in Back Alley.');
      }
      return resolvePendingPrompt(state, 'skip', 'Keeping current class, Treasures, and Path hand.');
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
    if (id === 'trailblaze' || id === 'trailblaze_favor') {
      const wantsDark = bot.classId === 'dark_knight' || bot.classId === 'black_mage' || (bot.classId === 'oathbreaker' && bot.alignment === 2) || bot.classId === 'undead';
      const pick = wantsDark ? 'down' : bot.alignment < 3 ? 'up' : 'down';
      return resolvePendingPrompt(state, pick, wantsDark ? 'Cursing self for Dark class synergy.' : 'Blessing self.');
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
    if (id === 'spooky_graveyard') {
      const hasDiscardedEquip = state.treasureDiscard.some(t => t.type === 'Equipment');
      const pairFree = !isClassPairTaken(state, 'undead');
      // Only take the Undead + Curse twice deal if there's useful Equipment to reclaim and player is classless
      const candidate =
        (hasDiscardedEquip && pairFree && state.players.find(pl => !pl.classId && pl.treasureHand.length < 2 && pl.hp >= 3)) ||
        null;
      const opt = candidate ? opts.find(o => o.id === `pick_${candidate.index}`) : null;
      return resolvePendingPrompt(
        state,
        opt ? opt.id : 'skip',
        opt ? `${candidate.name} takes Spooky Graveyard's Undead deal + discarded Equipment.` : 'Skipping Spooky Graveyard.'
      );
    }
    if (id === 'spooky_graveyard_equip') {
      const scored = opts
        .filter(o => o.id.startsWith('equip_'))
        .map(o => {
          const uid = o.id.slice('equip_'.length);
          const item = state.treasureDiscard.find(t => t.uid === uid);
          return { o, sc: item ? scoreEquipment(item) : 0, name: item?.name || o.label };
        })
        .sort((a, b) => b.sc - a.sc);
      const best = scored[0] || { o: opts[0], name: opts[0]?.label };
      return resolvePendingPrompt(state, best.o.id, `Reclaiming top discarded Equipment (${best.name}).`);
    }
    if (id === 'traveling_merchant_light') {
      const peeked = prompt.extra?.peeked || [];
      const scoreWare = t => {
        if (!t) return -10;
        if (t.type === 'Equipment') {
          if (t.id === 'mimic') return bot.equipment ? 0.5 : 3.5;
          if (!bot.equipment) {
            if (['rapier', 'gun', 'shield', 'dracips_flute', 'invisibility_cloak', 'twin_blades', 'ring_of_protection'].includes(t.id)) return 10;
            return 8;
          }
          // Upgrade check if already holding Equipment
          const curWeak = bot.equipment && ['great_axe', 'cursed_twinaxes', 'mahagins_staff', 'lighteater', 'mimic'].includes(bot.equipment.id);
          if (curWeak && ['rapier', 'gun', 'shield', 'dracips_flute', 'invisibility_cloak', 'twin_blades'].includes(t.id)) {
            return 6.5;
          }
          return 2.5;
        }
        // Consumable tiers
        if (t.id === 'loaded_die' || t.id === 'potion') return 6;
        if (t.id === 'smoke_bomb' || t.id === 'trick_room' || t.id === 'rage_potion') return 5;
        if (t.id === 'wedding_ring') return bot.companion && !bot.companionLocked ? 4 : 1;
        if (t.id === 'bottled_favor') return bot.alignment < 3 ? 3.5 : 1;
        if (t.id === 'forgiving_tablet') return state.players.some(pl => pl.alignment === 1) ? 3.5 : 1.5;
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
