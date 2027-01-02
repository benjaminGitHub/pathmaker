// Pathmaker Interactive Tabletop UI (Solo + PeerJS WebRTC Online Multiplayer)

import { ART_BUNDLE } from '../data/artBundle.js';
import {
  ALIGNMENT_RULES,
  BACKGROUNDS,
  BACKS,
  CLASS_BY_ID,
  CLASS_PAIR_BY_FACE,
  CLASS_PAIRS,
  DICE_DEFS,
  ENEMY_DEFS,
  EVENT_DEFS,
  MAIDEN_DEFS,
  PLAYMAT_BY_ID,
  PLAYMAT_LAYOUTS,
  TREASURE_DEFS,
} from '../data/cards.js';
import { getNextBotActor, stepBotAI } from '../engine/bots.js';
import {
  createInitialGame,
  createWarriorPrincessTestGame,
  getActivePathSlotLabel,
  getClassDef,
  getForcedExtraRollInfo,
  getPayableTreasures,
  getPlayerAttackDicePool,
  getPlayerPendingInjuries,
  getPlaymatLayout,
  getRouteLabel,
  previewRollOutcome,
  statusLabel,
} from '../engine/gameEngine.js';
import {
  MultiplayerManager,
  executePlayerAction,
} from '../net/multiplayer.js';
import {
  FEEDBACK_CATEGORIES,
  buildGameFeedbackContext,
  buildStandaloneFeedbackUrl,
  formatFeedbackText,
  getSavedTesterName,
  isFeedbackEndpointConfigured,
  submitFeedback,
} from '../net/feedback.js';
import { sfx } from './sfx.js';
import { music } from './music.js';
import { uiIcon } from './icons.js';
import { renderGameCard, formatCardRulesHtml, cleanArtUrl } from './cardRenderer.js';
import { WebGLDiceBoxRenderer } from './dice3d.js';
import { STORY_LORE, STORY_SCENES, resolveStoryScene } from '../data/stories.js';

const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
const initialJoinCode = (urlParams.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const initialTestScenario = (urlParams.get('test') || '').toLowerCase();
const initialTestEnemy = (urlParams.get('enemy') || 'red_dragon').toLowerCase();
const initialTestRoad = (urlParams.get('road') || 'light').toLowerCase();

const ui = {
  state:
    initialTestScenario === 'wp_kill'
      ? createWarriorPrincessTestGame({ enemyId: initialTestEnemy, road: initialTestRoad })
      : createInitialGame({ humanBackgroundId: BACKGROUNDS[0].id }),
  mySeatIndex: 0,
  godmode: false,
  botSpeed: 'normal', // 'step' | 'normal' | 'fast'
  dragState: null, // { uid, card, pointerId, startX, startY, offsetX, offsetY, width, active, ghostEl, hoveredSlot }
  mobileSelectedPathUid: null,
  mobileLogOpen: false,
  mobileSheet: null, // null | { kind: 'menu' | 'camp' | 'escaped' | 'ally', playerIndex?: number }
  mobileBattleTab: 'skills', // 'skills' | 'cards'
  lastBattleKey: '',
  mobileHandTab: 'path', // 'path' | 'maiden' | 'treasure'
  magicDrawer: {
    open: false,
    tab: 'path', // 'hero' | 'path' | 'maiden' | 'treasure'
    manual: false,
    animState: 'closed', // 'closed' | 'opening' | 'open' | 'swapping' | 'tucking'
    animSeq: 0,
    glowTab: null,
    glowUntil: 0,
    badge: null, // { tab, text, until }
    autoCloseTimer: null,
    tuckTimer: null,
    openDoneTimer: null,
    flipTimer: null,
    maidenModalTimer: null,
    holdUntil: 0,
    maidenHoldUntil: 0,
    pendingDrawDelayMs: 0,
    lastAutoTurnKey: '',
    lastPhase: '',
    classFlip: null, // { fromClassId, toClassId, flipped, seq }
    justEquippedUid: null,
    trackerInitialized: false,
    prevMyClassId: null,
    prevMyEquipUid: null,
    prevAllyClassIds: {},
    prevAllyEquipUids: {},
    pendingAllyBadges: [],
  },
  suppressClickUntil: 0,
  loadedDieActiveUid: null,
  loadedDieSelectedIndex: null,
  inspectedCard: null, // { card, kind }
  promptCardInspectMap: {}, // optionId -> { card, kind } for active event prompt previews
  activeModal: initialTestScenario === 'wp_kill' ? null : 'welcome', // 'welcome' | 'primer' | 'setup' | 'codex' | 'rules' | 'feedback' | 'heal_target' | 'lantern_target' | 'astrologist' | 'evasive' | 'smoke_bomb' | 'camp_viewer' | 'discard_viewer' | null
  codexTab: 'classes', // 'classes' | 'enemies' | 'events' | 'treasures' | 'maidens'
  feedbackReturnTo: null,
  feedbackDraft: {
    category: 'Bug',
    rating: 0,
    tester: getSavedTesterName(),
    text: '',
    includeContext: true,
    sending: false,
    statusKind: '',
    statusMsg: '',
  },
  primerSlide: 0,
  primerVotePreview: 'main',
  primerStatusPreview: 'neutral',
  primerReturnTo: 'welcome',
  discardViewerKind: null, // 'path' | 'maiden' | 'treasure' | null
  pendingItemAction: null,
  pendingClassStealConfirm: null, // { optionId, paymentUid, targetClass, victimIndex, victimName, victimClass }
  councilSelection: null, // { kind: 'path' | 'maiden' | 'treasure', uid }
  selectedShopPaymentUid: null, // Treasure uid armed for shop/class payment
  shopNeedsPaymentPick: false, // Visual nudge when clicking a shop option with 2+ treasures unselected
  seenChatterSeqs: new Set(), // Chatter seqs already popped in once (prevents replay on re-render)
  peekBoardFromPrompt: false,
  lastPromptKey: '',
  eventFx: {
    seenSeq: 0,
    renderedSpotlightSeq: 0,
    spotlight: null,
    spotlightTimer: null,
    spotlightPaused: false,
    spotlightEndsAt: 0,
    spotlightRemainingMs: 0,
    pendingFloaters: [],
    holdUntil: 0,
  },
  roundIntro: {
    seenKey: '',
    banner: null,
    bannerTimer: null,
    bannerEndsAt: 0,
    bannerRemainingMs: 0,
    pendingDestFlight: null,
    boardIntroUntil: 0,
    botHoldUntil: 0,
    seq: 0,
  },
  evasiveSelected: [],
  seenRevealId: null,
  revealedCardNotice: null,
  receivedMaidenNotice: null,
  receivedMaidenQueue: [],
  seenCampWipeId: null,
  campWipeNotice: null,
  campWipeFlipKey: null,
  campEndFlipKey: null,
  seenWpFinishId: null,
  wpFinishAnim: null,
  wpFinishPending: null,
  wpFinishWaitTimer: null,
  wpFinishTimer: null,
  wpFinishSfxTimer: null,
  campEndDismissed: false,
  victoryBannerDismissed: false,
  defeatSceneTriggered: false,
  defeatSceneCompleted: false,
  defeatBannerDismissed: false,
  defeatSceneTimer: null,
  setupTab: initialJoinCode ? 'join' : 'solo', // 'solo' | 'host' | 'join'
  setupBgId: BACKGROUNDS[0].id,
  setupPlayerCount: 4,
  playerName: 'Adventurer',
  joinRoomCode: initialJoinCode,
  allowHostGodmode: false,
  copyToast: false,
  botTimer: null,
  audioPrev: null,
  diceAnim: {
    seenDangerRollId: null,
    seenAttackRollId: null,
    seenEventRollId: null,
    seenResolveAttackId: null,
    seenDragonBreathId: null,
    seenDangerSpecialId: null,
    seenEnemyFxIds: new Set(),
    seenModSeqs: new Set(),
    recentModSeqs: new Map(),
    active: {},
    injuryAnim: null,
    resolveAnim: null,
    dragonBreathAnim: null,
    dangerSpecialAnim: null,
    enemyFxAnims: [],
    cachedBattleRects: null,
    rafId: null,
    rollPromptStartMs: null,
    rollPromptKey: null,
    eventToast: null,
    renderedEventToastRollId: null,
    eventToastTimer: null,
    dangerClearTimer: null,
    dangerHoldUntilMs: 0,
    settledLayouts: {},
  },
  flipTracker: {
    initialized: false,
    pathFaceUp: new Set(),
    campFaceUp: new Set(),
    classes: [null, null, null, null],
    lastTurnNumber: null,
    botHoldUntil: 0,
    promptHoldUntil: 0,
    promptHoldCardName: '',
    promptHoldTimer: null,
  },
  recentFlips: {
    pathUids: new Map(),
    campSlots: new Map(),
    classes: new Map(),
  },
  drawTracker: {
    initialized: false,
    playerHands: null,
    allKnownUids: new Set(),
    prevMyMaidenUids: new Set(),
    campCount: 0,
    campHoldUntil: 0,
  },
  pendingDrawAnims: [],
  placeTracker: {
    initialized: false,
    turnNumber: null,
    slots: {},
    botHoldUntil: 0,
    inFlightBySeat: {},
  },
  pendingMapPlaceAnims: [],
  lastDragDropPoint: null,
  travelAnim: {
    seenStepKey: '',
    activeKey: '',
    startedAt: 0,
    durationMs: 0,
    inFlightUntil: 0,
    botHoldUntil: 0,
    route: null,
    fromSlotSelector: null,
    toSlotSelector: null,
    targetLabel: '',
    timer: null,
    rafId: null,
    lastFootstepIdx: -1,
    lastCoordsKey: '',
    lastPawnCoords: null,
  },
  storyScene: null, // Active story cutscene runtime object mounted on document.body
  storyDelayTimer: null, // Delay timer waiting for map placement / Camp draw flight before opening scene
  seenStoryEventSeq: 0,
  paused: false,
  pausedAt: 0,
  convergenceAnim: {
    initialized: false,
    seenCount: 0,
    seenUids: new Set(),
    pending: [],
    holdUntil: 0,
  },
  lastTickerLogId: null,
};

function isFullscreenSupported() {
  return Boolean(
    document.fullscreenEnabled ||
      document.webkitFullscreenEnabled ||
      document.documentElement?.requestFullscreen ||
      document.documentElement?.webkitRequestFullscreen
  );
}

function isDocumentFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function toggleFullscreen() {
  if (!isFullscreenSupported()) return;
  try {
    if (isDocumentFullscreen()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      const p = exit?.call(document);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } else {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      const p = req?.call(el);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch (_) {}
}

const mp = new MultiplayerManager({
  onLobbyUpdate: () => {
    render();
  },
  onStatusChange: () => {
    render();
  },
  onStateUpdate: sanitizedState => {
    const wasInSetup = ui.activeModal === 'setup' || ui.activeModal === 'welcome';
    ui.state = sanitizedState;
    ui.mySeatIndex = mp.mySeatIndex;
    if (ui.activeModal === 'setup' || ui.activeModal === 'welcome') ui.activeModal = null;
    ensureDefaultSelection();
    if (wasInSetup && sanitizedState?.status === 'playing' && sanitizedState?.turnNumber === 1) {
      ui.seenStoryEventSeq = sanitizedState?.storyEvent?.seq || 0;
      ui.defeatSceneTriggered = false;
      ui.defeatSceneCompleted = false;
      ui.defeatBannerDismissed = false;
      openStoryScene('convergence_prologue');
    }
    render();
  },
  onRemoteAction: (seatIndex, action, payload) => {
    const changed = executePlayerAction(ui.state, seatIndex, action, payload);
    if (changed) {
      ensureDefaultSelection();
      mp.broadcastGameState(ui.state);
      render();
      scheduleBotIfNeeded();
    }
  },
  onGuestReconnected: seatIndex => {
    if (ui.state && ui.state.players[seatIndex]) {
      ui.state.players[seatIndex].isBot = false;
      mp.broadcastGameState(ui.state);
      render();
    }
  },
  onSeatConvertedToBot: seatIndex => {
    if (ui.state && ui.state.players[seatIndex]) {
      ui.state.players[seatIndex].isBot = true;
      mp.broadcastGameState(ui.state);
      render();
      scheduleBotIfNeeded();
    }
  },
});

const appEl = document.getElementById('app');

function canUseGodmode() {
  if (mp.mode === 'solo') return true;
  if (mp.mode === 'host') return mp.allowHostGodmode;
  return false;
}

function isPreGameOverlayOpen() {
  if (ui.activeModal === 'welcome' || ui.activeModal === 'setup' || ui.activeModal === 'primer') {
    return true;
  }
  if (
    ui.activeModal === 'feedback' &&
    (ui.feedbackReturnTo === 'welcome' || ui.feedbackReturnTo === 'setup')
  ) {
    return true;
  }
  return false;
}

function isGodmodeOn() {
  return ui.godmode && canUseGodmode();
}

function artUrl(path) {
  if (!path) return ART_BUNDLE[BACKS.path] || BACKS.path;
  return ART_BUNDLE[path] || path;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================================
// REUSABLE STORY CUTSCENE OVERLAY (Pyre-inspired shadow vignette + banner)
// ============================================================================
function tokenizeStoryLine(raw) {
  const parts = [];
  const regex = /\{([^}]+)\}/g;
  let last = 0;
  let match;
  while ((match = regex.exec(raw)) !== null) {
    if (match.index > last) parts.push({ type: 'text', value: raw.slice(last, match.index) });
    parts.push({ type: 'kw', value: match[1] });
    last = regex.lastIndex;
  }
  if (last < raw.length) parts.push({ type: 'text', value: raw.slice(last) });
  return parts;
}

function renderStoryTokensPartial(tokens, charCount) {
  let rem = charCount;
  let html = '';
  for (const tok of tokens) {
    if (rem <= 0) break;
    const slice = tok.value.slice(0, rem);
    rem -= slice.length;
    if (tok.type === 'kw') {
      const tip = STORY_LORE[tok.value] || '';
      html += `<span class="story-kw">${esc(slice)}${tip ? `<span class="story-kw-tip">${esc(tip)}</span>` : ''}</span>`;
    } else {
      html += esc(slice);
    }
  }
  return html;
}

function closeStoryScene({ immediate = false, skipRender = false } = {}) {
  const sc = ui.storyScene;
  if (!sc) return;
  if (sc.closing) return;
  sc.closing = true;
  clearTimeout(sc.typeTimer);
  clearTimeout(sc.stepTimer);

  const finalize = () => {
    if (sc.rafId) cancelAnimationFrame(sc.rafId);
    if (sc.resizeHandler) window.removeEventListener('resize', sc.resizeHandler);
    if (sc.root && sc.root.parentNode) sc.root.parentNode.removeChild(sc.root);
    const cb = sc.onComplete;
    ui.storyScene = null;
    syncMusicPhase();
    if (typeof cb === 'function') cb();
    if (!skipRender) {
      render();
      scheduleBotIfNeeded();
    }
  };

  if (immediate || !sc.root) {
    finalize();
    return;
  }

  sc.actorEls.forEach(el => {
    el.classList.remove('is-speaking', 'is-receded');
    el.classList.add('is-vanished');
  });
  if (sc.bannerEl) sc.bannerEl.classList.add('is-hidden');
  sc.root.classList.add('is-closing');
  setTimeout(finalize, 420);
}

function advanceStoryScene() {
  const sc = ui.storyScene;
  if (!sc || sc.closing || sc.transitioning) return;

  sfx.unlock();
  music.unlock();

  // If still typing current line, finish revealing it immediately
  if (sc.isTyping) {
    clearTimeout(sc.typeTimer);
    sc.isTyping = false;
    const beat = sc.scene.beats[sc.beatIndex];
    const tokens = tokenizeStoryLine(beat.text);
    const totalChars = tokens.reduce((sum, t) => sum + t.value.length, 0);
    sc.dialogueEl.innerHTML = renderStoryTokensPartial(tokens, totalChars);
    sc.sealEl.classList.add('is-ready');
    return;
  }

  sfx.storyCue('advance');

  // If more beats remain, dip current speaker back into deep shadow before next emerges
  if (sc.beatIndex < sc.scene.beats.length - 1) {
    sc.transitioning = true;
    sc.sealEl.classList.remove('is-ready');
    sc.actorEls.forEach(el => {
      el.classList.remove('is-speaking');
      el.classList.add('is-receded');
    });
    sc.stepTimer = setTimeout(() => {
      if (!ui.storyScene || ui.storyScene !== sc || sc.closing) return;
      sc.transitioning = false;
      showStoryBeat(sc, sc.beatIndex + 1);
    }, 280);
  } else {
    closeStoryScene();
  }
}

function showStoryBeat(sc, beatIdx) {
  const beat = sc.scene.beats[beatIdx];
  if (!beat) {
    closeStoryScene();
    return;
  }
  sc.beatIndex = beatIdx;
  clearTimeout(sc.typeTimer);
  clearTimeout(sc.stepTimer);

  // Update actor lighting: speaker='all' illuminates the entire cast in unison
  sc.actorEls.forEach((el, id) => {
    el.classList.remove('is-speaking', 'is-receded', 'is-vanished');
    if (beat.speaker === 'all' || id === beat.speaker) {
      el.classList.add('is-speaking');
    } else {
      el.classList.add('is-receded');
    }
  });

  // Update gliding nameplate & progress dots
  sc.nameplateEl.setAttribute('data-pos', beat.pos || 'center');
  if (beat.borderColor) sc.nameplateEl.style.borderColor = beat.borderColor;
  sc.nameplateTextEl.textContent = beat.speakerName || '???';
  sc.dotEls.forEach((dot, idx) => {
    dot.classList.toggle('is-active', idx === beatIdx);
    dot.classList.toggle('is-done', idx < beatIdx);
  });
  if (sc.hintEl) {
    sc.hintEl.textContent =
      sc.scene.id === 'convergence_prologue' && beatIdx === sc.scene.beats.length - 1
        ? 'Click to Begin'
        : 'Click to Continue';
  }

  sc.sealEl.classList.remove('is-ready');
  if (beat.timbre) sfx.storyCue(beat.timbre);

  const tokens = tokenizeStoryLine(beat.text);
  const totalChars = tokens.reduce((sum, t) => sum + t.value.length, 0);
  const isSilentEllipsis = totalChars <= 6;
  let shown = 0;
  sc.isTyping = true;
  sc.dialogueEl.innerHTML = '';

  const stepType = () => {
    if (!ui.storyScene || ui.storyScene !== sc || sc.closing) return;
    shown += isSilentEllipsis ? 1 : 2;
    if (shown >= totalChars) {
      sc.isTyping = false;
      sc.dialogueEl.innerHTML = renderStoryTokensPartial(tokens, totalChars);
      sc.sealEl.classList.add('is-ready');
      return;
    }
    sc.dialogueEl.innerHTML = renderStoryTokensPartial(tokens, shown);
    const ch = beat.text[shown] || '';
    const delay = isSilentEllipsis
      ? 190
      : ch === '.' || ch === '—' || ch === '…'
        ? 78
        : ch === ','
          ? 46
          : 24;
    sc.typeTimer = setTimeout(stepType, delay);
  };
  stepType();
}

function openStoryScene(sceneId, { variantId = null, vars = null, onComplete } = {}) {
  const scene = resolveStoryScene(sceneId, variantId, vars);
  if (!scene) {
    if (typeof onComplete === 'function') onComplete();
    return;
  }
  if (ui.storyDelayTimer) {
    clearTimeout(ui.storyDelayTimer);
    ui.storyDelayTimer = null;
  }
  if (ui.storyScene) closeStoryScene({ immediate: true, skipRender: true });
  pauseBotTimer();

  const existing = document.getElementById('story-overlay-root');
  if (existing) existing.remove();

  const root = document.createElement('div');
  root.id = 'story-overlay-root';
  root.className =
    scene.mode === 'spotlight'
      ? 'story-overlay is-spotlight'
      : scene.mode === 'unison'
        ? 'story-overlay is-unison'
        : 'story-overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', scene.settingLabel || 'Story Scene');

  const dotsHtml =
    scene.beats.length > 1
      ? `<div class="story-progress-dots" aria-hidden="true">${scene.beats
          .map((_, i) => `<span class="story-progress-dot${i === 0 ? ' is-active' : ''}"></span>`)
          .join('')}</div>`
      : '';

  const castHtml = scene.cast
    .map(
      actor => `
        <div class="story-actor is-receded" data-actor="${esc(actor.id)}" data-pos="${esc(actor.pos)}" data-aura="${esc(actor.aura || 'gold')}">
          <div class="story-actor-aura"></div>
          <div class="story-actor-mask">
            <img class="story-actor-img" src="${esc(artUrl(actor.img))}" alt="" draggable="false" />
            <div class="story-actor-cloak"></div>
          </div>
        </div>
      `
    )
    .join('');

  const firstBeat = scene.beats[0] || {};
  const campCalloutHtml = scene.callout
    ? `<div class="story-camp-callout">${esc(scene.callout)}</div>`
    : '';

  root.innerHTML = `
    <div class="story-bg" style="background-image:url('${esc(artUrl(scene.backdrop))}')"></div>
    <div class="story-vignette"></div>
    <canvas class="story-embers"></canvas>
    <div class="story-topbar">
      <span class="story-setting-label">${esc(scene.settingLabel || '')}</span>
      <div class="story-top-actions">
        ${dotsHtml}
        <button type="button" class="story-skip-btn" data-story-skip="1">Skip ⏭</button>
      </div>
    </div>
    <div class="story-stage-frame">
      <div class="story-cast">${castHtml}</div>
      <div class="story-banner-wrap">
        <div class="story-nameplate" data-pos="${esc(firstBeat.pos || 'left')}">
          <span class="story-nameplate-text">${esc(firstBeat.speakerName || '???')}</span>
        </div>
        <div class="story-parchment" data-story-advance="1">
          <svg class="story-lantern-svg" viewBox="0 0 42 78" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M18 2 C18 9, 10 11, 14 17" stroke="#2c2218" stroke-width="2" stroke-linecap="round"/>
            <circle cx="14" cy="19" r="3" stroke="#2c2218" stroke-width="1.6" fill="#463726"/>
            <path d="M7 26 L21 26 L24 31 L4 31 Z" fill="#2c2218" stroke="#18120c" stroke-width="1.2"/>
            <rect x="6" y="31" width="16" height="24" rx="2" fill="#292118" stroke="#18120c" stroke-width="1.6"/>
            <rect class="story-lantern-glow" x="8.5" y="33.5" width="11" height="19" rx="1.5" fill="url(#storyLanternGrad)"/>
            <line x1="14" y1="31" x2="14" y2="55" stroke="#241b13" stroke-width="1.2"/>
            <path d="M5 55 L23 55 L20 60 L8 60 Z" fill="#2c2218" stroke="#18120c" stroke-width="1.2"/>
            <circle cx="14" cy="63" r="2.2" fill="#2c2218"/>
            <defs>
              <radialGradient id="storyLanternGrad" cx="50%" cy="55%" r="60%">
                <stop offset="0%" stop-color="#fff4c4"/>
                <stop offset="48%" stop-color="#9ad891"/>
                <stop offset="100%" stop-color="#2f6642"/>
              </radialGradient>
            </defs>
          </svg>
          <svg class="story-marginalia-right" viewBox="0 0 40 76" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <circle cx="22" cy="18" r="10" stroke="#3a2a1a" stroke-width="1" stroke-dasharray="2 2"/>
            <circle cx="22" cy="18" r="5" stroke="#3a2a1a" stroke-width="0.9"/>
            <circle cx="22" cy="18" r="1.8" fill="#8b341c"/>
            <line x1="22" y1="4" x2="22" y2="33" stroke="#3a2a1a" stroke-width="0.9"/>
            <line x1="9" y1="18" x2="35" y2="18" stroke="#3a2a1a" stroke-width="0.9"/>
            <path d="M22 38 L22 68 M16 46 L28 46 M19 66 L25 66" stroke="#2b1e12" stroke-width="1.4" stroke-linecap="round"/>
            <circle cx="13" cy="61" r="2" fill="#8b341c" opacity="0.65"/>
            <circle cx="30" cy="54" r="1.5" fill="#2b1e12" opacity="0.6"/>
          </svg>
          <p class="story-dialogue-text"></p>
          ${campCalloutHtml}
          <span class="story-hint">Click to Continue</span>
        </div>
        <button type="button" class="story-seal-btn" data-story-advance="1" aria-label="Continue">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="7.5" r="2" fill="#e7cfa0"/>
            <circle cx="7.5" cy="15.5" r="2" fill="#e7cfa0"/>
            <circle cx="16.5" cy="15.5" r="2" fill="#e7cfa0"/>
          </svg>
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(root);

  const actorEls = new Map();
  root.querySelectorAll('.story-actor').forEach(el => {
    actorEls.set(el.dataset.actor, el);
  });

  const sc = {
    scene,
    root,
    actorEls,
    bannerEl: root.querySelector('.story-banner-wrap'),
    nameplateEl: root.querySelector('.story-nameplate'),
    nameplateTextEl: root.querySelector('.story-nameplate-text'),
    dialogueEl: root.querySelector('.story-dialogue-text'),
    sealEl: root.querySelector('.story-seal-btn'),
    hintEl: root.querySelector('.story-hint'),
    dotEls: Array.from(root.querySelectorAll('.story-progress-dot')),
    beatIndex: 0,
    isTyping: false,
    transitioning: false,
    closing: false,
    typeTimer: null,
    stepTimer: null,
    rafId: null,
    resizeHandler: null,
    onComplete,
  };
  ui.storyScene = sc;
  syncMusicPhase();

  const clampStoryTip = kwEl => {
    const tip = kwEl?.querySelector('.story-kw-tip');
    if (!tip) return;
    tip.style.setProperty('--tip-shift-x', '0px');
    tip.classList.remove('is-below');
    const r = tip.getBoundingClientRect();
    const pad = 12;
    let shiftX = 0;
    if (r.left < pad) shiftX = pad - r.left;
    else if (r.right > window.innerWidth - pad) shiftX = window.innerWidth - pad - r.right;
    if (shiftX !== 0) tip.style.setProperty('--tip-shift-x', `${Math.round(shiftX)}px`);
    if (r.top < pad) tip.classList.add('is-below');
  };

  root.addEventListener('pointerover', e => {
    const kw = e.target.closest('.story-kw');
    if (kw) clampStoryTip(kw);
  });

  root.addEventListener('click', e => {
    if (e.target.closest('[data-story-skip]')) {
      e.stopPropagation();
      sfx.storyCue('advance');
      closeStoryScene();
      return;
    }
    const kw = e.target.closest('.story-kw');
    if (kw) {
      e.stopPropagation();
      const wasOpen = kw.classList.contains('is-tip-open');
      root.querySelectorAll('.story-kw.is-tip-open').forEach(el => el.classList.remove('is-tip-open'));
      if (!wasOpen) {
        kw.classList.add('is-tip-open');
        clampStoryTip(kw);
      }
      return;
    }
    if (root.querySelector('.story-kw.is-tip-open')) {
      root.querySelectorAll('.story-kw.is-tip-open').forEach(el => el.classList.remove('is-tip-open'));
      return;
    }
    advanceStoryScene();
  });

  // Drifting ambient ash/ember/firefly motes
  const canvas = root.querySelector('.story-embers');
  const ctx = canvas?.getContext('2d');
  const palette = scene.emberPalette || 'default';
  if (canvas && ctx) {
    const motes = [];
    const resize = () => {
      canvas.width = Math.max(1, window.innerWidth);
      canvas.height = Math.max(1, window.innerHeight);
      if (!motes.length) {
        const count = palette === 'convergence' ? 52 : 34;
        for (let i = 0; i < count; i++) {
          motes.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height,
            vx: (Math.random() - 0.5) * (palette === 'convergence' ? 0.45 : 0.24),
            vy: -(palette === 'convergence' ? 0.35 + Math.random() * 0.65 : 0.15 + Math.random() * 0.32),
            r: 0.9 + Math.random() * (palette === 'convergence' ? 2.4 : 1.8),
            a: 0.14 + Math.random() * (palette === 'convergence' ? 0.58 : 0.4),
            phase: Math.random() * Math.PI * 2,
            warm: Math.random() > 0.42,
          });
        }
      }
    };
    resize();
    sc.resizeHandler = resize;
    window.addEventListener('resize', resize);
    const drawMotes = t => {
      if (!ui.storyScene || ui.storyScene !== sc) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const m of motes) {
        m.x += m.vx + Math.sin(t * 0.0007 + m.phase) * 0.18;
        m.y += m.vy;
        if (m.y < -10) {
          m.y = canvas.height + 8;
          m.x = Math.random() * canvas.width;
        }
        if (m.x < -10) m.x = canvas.width + 8;
        if (m.x > canvas.width + 10) m.x = -8;
        const alpha = m.a * (0.62 + 0.38 * Math.sin(t * 0.002 + m.phase));
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        if (palette === 'witch') {
          ctx.fillStyle = m.warm
            ? `rgba(182, 126, 232, ${alpha.toFixed(3)})`
            : `rgba(120, 218, 152, ${(alpha * 0.85).toFixed(3)})`;
        } else if (palette === 'convergence') {
          ctx.fillStyle = m.warm
            ? `rgba(242, 86, 68, ${alpha.toFixed(3)})`
            : `rgba(246, 214, 134, ${(alpha * 0.9).toFixed(3)})`;
        } else {
          ctx.fillStyle = m.warm
            ? `rgba(222, 156, 76, ${alpha.toFixed(3)})`
            : `rgba(212, 220, 232, ${(alpha * 0.58).toFixed(3)})`;
        }
        ctx.fill();
      }
      sc.rafId = requestAnimationFrame(drawMotes);
    };
    sc.rafId = requestAnimationFrame(drawMotes);
  }

  // Fade in overlay, then emerge Beat 1
  requestAnimationFrame(() => {
    root.classList.add('is-visible');
  });
  sc.stepTimer = setTimeout(() => {
    if (ui.storyScene === sc && !sc.closing) {
      showStoryBeat(sc, 0);
    }
  }, 160);
}

function getStoryQueue(s) {
  if (!s) return [];
  if (Array.isArray(s.storyEventQueue) && s.storyEventQueue.length > 0) return s.storyEventQueue;
  return s.storyEvent ? [s.storyEvent] : [];
}

function isHoldingInitialCampMaiden(s) {
  if (!s || s.turnNumber !== 1 || !Array.isArray(s.camp) || s.camp.length !== 1) return false;
  const queue = getStoryQueue(s);
  const witchEv = queue.find(ev => ev && ev.sceneId === 'witches_abduction');
  if (!witchEv || witchEv.seq <= ui.seenStoryEventSeq) return false;
  const hasUnseenMappingScene = queue.some(
    ev => ev && ev.sceneId === 'companion_mapping_r1' && ev.seq > ui.seenStoryEventSeq
  );
  const showingMappingScene = ui.storyScene?.scene?.id === 'companion_mapping_r1';
  const mapAnimActive =
    (ui.pendingMapPlaceAnims?.length || 0) > 0 ||
    (ui.placeTracker?.botHoldUntil || 0) > Date.now();
  return Boolean(hasUnseenMappingScene || showingMappingScene || mapAnimActive);
}

function getDisplayedCamp(s) {
  if (!s || !Array.isArray(s.camp)) return [];
  return isHoldingInitialCampMaiden(s) ? [] : s.camp;
}

function getDisplayedMaidenDeckCount(s) {
  if (!s || !Array.isArray(s.maidenDeck)) return 0;
  return s.maidenDeck.length + (isHoldingInitialCampMaiden(s) ? 1 : 0);
}

function syncStoryEventBeforeRender() {
  const s = ui.state;
  if (!s) return;
  if (
    isPreGameOverlayOpen() ||
    ui.storyScene ||
    ui.storyDelayTimer ||
    ui.wpFinishAnim ||
    ui.wpFinishPending ||
    ui.paused
  ) {
    return;
  }

  const queue = getStoryQueue(s);
  const nextEv = queue.find(ev => ev && ev.seq && ev.seq > ui.seenStoryEventSeq);

  // Trigger Victory epilogue scenes (boss_victory / camp_climax) right before Victory End Screen
  if (s.status === 'won') {
    if (nextEv && (nextEv.sceneId === 'boss_victory' || nextEv.sceneId === 'camp_climax')) {
      ui.seenStoryEventSeq = nextEv.seq;
      openStoryScene(nextEv.sceneId, {
        variantId: nextEv.variantId,
        onComplete: () => {
          render();
        },
      });
    }
    return;
  }

  // Trigger Witch Defeat scene (if any) BEFORE the 3-boss unison defeat scene, then Defeat End Screen
  if (s.status === 'lost') {
    if (nextEv && nextEv.sceneId === 'camp_climax' && nextEv.variantId === 'witch_defeat') {
      ui.seenStoryEventSeq = nextEv.seq;
      openStoryScene(nextEv.sceneId, {
        variantId: nextEv.variantId,
        onComplete: () => {
          render();
        },
      });
      return;
    }
    if (!ui.defeatSceneTriggered) {
      ui.defeatSceneTriggered = true;
      const hasBossFlight =
        (ui.convergenceAnim?.pending?.length || 0) > 0 ||
        (ui.convergenceAnim?.holdUntil || 0) > Date.now();
      const delayMs = hasBossFlight
        ? Math.min(1550, Math.max(900, (ui.convergenceAnim?.holdUntil || 0) - Date.now()))
        : 120;
      if (ui.defeatSceneTimer) clearTimeout(ui.defeatSceneTimer);
      ui.defeatSceneTimer = setTimeout(() => {
        ui.defeatSceneTimer = null;
        if (ui.state?.status !== 'lost' || ui.activeModal === 'setup') return;
        openStoryScene('convergence_defeat', {
          onComplete: () => {
            ui.defeatSceneCompleted = true;
          },
        });
      }, delayMs);
    }
    return;
  }

  if (s.status !== 'playing') return;
  if (!nextEv) return;

  const now = Date.now();
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';

  // 1. Round 1 companion scenes wait until their mapping placement animation lands on the board
  if (nextEv.sceneId === 'companion_mapping_r1') {
    const mapRemMs = Math.max(0, (ui.placeTracker?.botHoldUntil || 0) - now);
    const hasMapPending = (ui.pendingMapPlaceAnims?.length || 0) > 0 || mapRemMs > 0;
    if (hasMapPending) {
      const waitMs = Math.max(mapRemMs + 80, reduced ? 60 : isFast ? 300 : 480);
      pauseBotTimer();
      ui.storyDelayTimer = setTimeout(() => {
        ui.storyDelayTimer = null;
        if (ui.state?.status !== 'playing' || ui.storyScene) return;
        ui.seenStoryEventSeq = nextEv.seq;
        openStoryScene(nextEv.sceneId, { variantId: nextEv.variantId });
        render();
      }, waitMs);
      return;
    }
  }

  // 2. Witches scene waits until last mapping scene closes, THEN Maiden flies into Camp, THEN Witch speaks
  if (nextEv.sceneId === 'witches_abduction') {
    if (isHoldingInitialCampMaiden(s)) {
      const hasUnseenMapping = queue.some(
        ev => ev && ev.sceneId === 'companion_mapping_r1' && ev.seq > ui.seenStoryEventSeq
      );
      if (!hasUnseenMapping) {
        // Human placed the 4th card — wait for map flight to land, then re-render to launch Camp Maiden draw
        const mapRemMs = Math.max(80, (ui.placeTracker?.botHoldUntil || 0) - now + 60);
        pauseBotTimer();
        ui.storyDelayTimer = setTimeout(() => {
          ui.storyDelayTimer = null;
          render();
        }, mapRemMs);
      }
      return;
    }
    const campDrawPending = (ui.pendingDrawAnims || []).some(a => a.isCamp);
    const campRemMs = Math.max(0, (ui.drawTracker?.campHoldUntil || 0) - now);
    if (campDrawPending || campRemMs > 0) {
      const waitMs = Math.max(campRemMs + 160, reduced ? 150 : isFast ? 380 : 640);
      pauseBotTimer();
      ui.storyDelayTimer = setTimeout(() => {
        ui.storyDelayTimer = null;
        if (ui.state?.status !== 'playing' || ui.storyScene) return;
        ui.seenStoryEventSeq = nextEv.seq;
        openStoryScene(nextEv.sceneId, { variantId: nextEv.variantId });
      }, waitMs);
      return;
    }
  }

  // 3. 2/3 Convergence warning waits until the boss finishes flying into The Convergence
  if (nextEv.sceneId === 'convergence_warning') {
    const hasBossFlight =
      (ui.convergenceAnim?.pending?.length || 0) > 0 || (ui.convergenceAnim?.holdUntil || 0) > now;
    if (hasBossFlight) {
      const waitMs = Math.min(1300, Math.max(650, (ui.convergenceAnim?.holdUntil || 0) - now + 60));
      pauseBotTimer();
      ui.storyDelayTimer = setTimeout(() => {
        ui.storyDelayTimer = null;
        if (ui.state?.status !== 'playing' || ui.storyScene) return;
        ui.seenStoryEventSeq = nextEv.seq;
        openStoryScene(nextEv.sceneId, { variantId: nextEv.variantId });
      }, waitMs);
      return;
    }
  }

  // 4. Boss unmasking intro pauses briefly so the battle arena settles before the Boss speaks
  if (nextEv.sceneId === 'boss_intro' && !reduced) {
    pauseBotTimer();
    ui.storyDelayTimer = setTimeout(() => {
      ui.storyDelayTimer = null;
      if (ui.state?.status !== 'playing' || ui.storyScene) return;
      ui.seenStoryEventSeq = nextEv.seq;
      openStoryScene(nextEv.sceneId, { variantId: nextEv.variantId });
    }, isFast ? 220 : 420);
    return;
  }

  ui.seenStoryEventSeq = nextEv.seq;
  openStoryScene(nextEv.sceneId, { variantId: nextEv.variantId, vars: nextEv.vars || null });
}

function getCardImage(card, kind) {
  if (!card || card.hidden) return artUrl(BACKS[kind] || BACKS.path);
  if (card.img) return cleanArtUrl(card.img);
  return artUrl(BACKS[kind] || BACKS.path);
}

const DIE_CLAW_SVG = `<svg class="die-claw-svg" viewBox="0 0 26 26" style="width:1.08em;height:1.08em;display:inline-block;vertical-align:-0.14em" aria-hidden="true"><path d="M5 3 C3.5 9, 4.5 15, 7 21 C7.4 15.5, 8 10.5, 9.2 5.2 Z" fill="currentColor"/><path d="M11.6 1.5 C10.8 8.5, 11.4 15.5, 13.4 23.5 C14.5 16, 15.2 9.5, 15.6 2.5 Z" fill="currentColor"/><path d="M18 3.5 C18.2 9.5, 19.2 15, 18.8 20.5 C21 15, 22 9.5, 21.6 4.8 Z" fill="currentColor"/></svg>`;
const DIE_DOUBLE_CLAW_SVG = `<svg class="die-claw-svg" viewBox="0 0 36 26" style="width:1.45em;height:1.05em;display:inline-block;vertical-align:-0.14em" aria-hidden="true"><g transform="translate(0,0) scale(0.78,0.92)"><path d="M5 3 C3.5 9, 4.5 15, 7 21 C7.4 15.5, 8 10.5, 9.2 5.2 Z" fill="#ffe9a8"/><path d="M11.6 1.5 C10.8 8.5, 11.4 15.5, 13.4 23.5 C14.5 16, 15.2 9.5, 15.6 2.5 Z" fill="#ffe9a8"/><path d="M18 3.5 C18.2 9.5, 19.2 15, 18.8 20.5 C21 15, 22 9.5, 21.6 4.8 Z" fill="#ffe9a8"/></g><g transform="translate(15,1) scale(0.78,0.92)"><path d="M5 3 C3.5 9, 4.5 15, 7 21 C7.4 15.5, 8 10.5, 9.2 5.2 Z" fill="#ffe9a8"/><path d="M11.6 1.5 C10.8 8.5, 11.4 15.5, 13.4 23.5 C14.5 16, 15.2 9.5, 15.6 2.5 Z" fill="#ffe9a8"/><path d="M18 3.5 C18.2 9.5, 19.2 15, 18.8 20.5 C21 15, 22 9.5, 21.6 4.8 Z" fill="#ffe9a8"/></g></svg>`;

function renderTorchbearerIcon(sizeClass = '') {
  return `<svg class="torchbearer-icon ${sizeClass}" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 2.5C18.2 5.4 19.6 7.4 19.6 9.6C21 8.5 22.1 7.3 22.5 6.4C24 9.5 24 14 21.4 16.4H10.6C8 14 8 9.5 9.5 6.4C9.9 7.3 11 8.5 12.4 9.6C12.4 7.4 13.8 5.4 16 2.5Z" fill="#FF9824" stroke="#241206" stroke-width="1.5" stroke-linejoin="round"/><path d="M16 7.4C17.8 9.8 19.2 12 18.8 14.8H13.2C12.8 12 14.2 9.8 16 7.4Z" fill="#FFF2A8"/><path d="M9.4 15.6H22.6L20.2 21.2H11.8L9.4 15.6Z" fill="#D4A244" stroke="#241206" stroke-width="1.5" stroke-linejoin="round"/><path d="M13.3 21.2H18.7L17.8 29.4C17.7 30 17.2 30.4 16.6 30.4H15.4C14.8 30.4 14.3 30 14.2 29.4L13.3 21.2Z" fill="#6F411E" stroke="#241206" stroke-width="1.4"/></svg>`;
}

function diceFaceIcon(face) {
  if (face === 'hit') return '⚔';
  if (face === 'block') return '🛡';
  if (face === 'injury2') return DIE_DOUBLE_CLAW_SVG;
  if (face === 'injury') return DIE_CLAW_SVG;
  return '·';
}

function diceFaceLabel(face) {
  if (face === 'injury2') return '2× CLAW';
  if (face === 'injury') return 'CLAW';
  if (face === 'hit') return 'HIT';
  if (face === 'block') return 'BLOCK';
  return 'BLANK';
}

function prefersReducedMotion() {
  return Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function getDistinctFacesForColor(color) {
  const faces = DICE_DEFS[color]?.faces || ['blank'];
  const uniq = [];
  for (const f of faces) {
    if (!uniq.includes(f)) uniq.push(f);
  }
  return uniq.length > 0 ? uniq : ['blank'];
}

function cancelInjuryAnim() {
  const ia = ui.diceAnim.injuryAnim;
  if (!ia) return;
  for (const st of ia.steps) {
    if (st.tokenEl && st.tokenEl.parentNode) {
      st.tokenEl.parentNode.removeChild(st.tokenEl);
    }
    st.tokenEl = null;
  }
  ui.diceAnim.injuryAnim = null;
}

function cancelResolveAnim() {
  const ra = ui.diceAnim.resolveAnim;
  if (!ra) return;
  for (const st of ra.steps) {
    if (st.tokenEl && st.tokenEl.parentNode) {
      st.tokenEl.parentNode.removeChild(st.tokenEl);
    }
    st.tokenEl = null;
  }
  if (ra.popups) {
    for (const pop of ra.popups) {
      if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
    }
    ra.popups.length = 0;
  }
  ui.diceAnim.resolveAnim = null;
}

function rectCenter(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return {
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
    cx: r.left + r.width / 2,
    cy: r.top + r.height / 2,
  };
}

function captureBattleAnimRects() {
  const arena = appEl.querySelector('.battle-arena');
  if (!arena) return;
  const prev = ui.diceAnim.cachedBattleRects || {};
  const next = {
    dice: prev.dice || {},
    attackTray: rectCenter(arena.querySelector('[data-dice-tray="attack"]')) || prev.attackTray || null,
    enemyHpBar: rectCenter(arena.querySelector('.enemy-hp-bar-wrap')) || prev.enemyHpBar || null,
    enemyCard: rectCenter(arena.querySelector('.enemy-card-frame')) || prev.enemyCard || null,
    pendingChips: { ...(prev.pendingChips || {}) },
  };
  const attackTray = arena.querySelector('[data-dice-tray="attack"]');
  if (attackTray) {
    const diceMap = {};
    for (const dieEl of attackTray.querySelectorAll('[data-die-idx]')) {
      const rc = rectCenter(dieEl);
      if (rc) diceMap[dieEl.dataset.dieIdx] = rc;
    }
    if (Object.keys(diceMap).length > 0) {
      next.dice = diceMap;
    }
  }
  for (const chipEl of arena.querySelectorAll('.pending-chip[data-pending-player]')) {
    const rc = rectCenter(chipEl);
    if (rc) next.pendingChips[chipEl.dataset.pendingPlayer] = rc;
  }
  for (const mobileSeat of appEl.querySelectorAll('[data-mobile-seat]')) {
    const idx = mobileSeat.dataset.mobileSeat;
    if (idx !== undefined && !next.pendingChips[idx]) {
      const rc = getSeatClawTargetRect(Number(idx)) || rectCenter(mobileSeat);
      if (rc) next.pendingChips[idx] = rc;
    }
  }
  ui.diceAnim.cachedBattleRects = next;
}

function cancelDragonBreathAnim() {
  const db = ui.diceAnim.dragonBreathAnim;
  if (!db) return;
  for (const st of db.steps) {
    if (st.tokenEl && st.tokenEl.parentNode) st.tokenEl.parentNode.removeChild(st.tokenEl);
    st.tokenEl = null;
  }
  for (const el of db.popups || []) {
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }
  ui.diceAnim.dragonBreathAnim = null;
}

function startDragonBreathAnim(breath, startMs) {
  cancelDragonBreathAnim();
  if (!breath) return startMs;
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const roarLeadMs = reduced ? 30 : isFast ? 80 : 160;
  const staggerMs = reduced ? 30 : isFast ? 50 : 85;
  const flightMs = reduced ? 110 : isFast ? 210 : 370;
  const targets = Array.isArray(breath.targets) ? breath.targets : [];

  let maxEndMs = startMs + roarLeadMs + flightMs;
  const steps = targets.map((playerIndex, idx) => {
    const launchAtMs = startMs + roarLeadMs + idx * staggerMs;
    const landAtMs = launchAtMs + flightMs;
    if (landAtMs > maxEndMs) maxEndMs = landAtMs;
    return {
      playerIndex,
      orderIdx: idx,
      launchAtMs,
      landAtMs,
      flightMs,
      launched: false,
      landed: false,
      tokenEl: null,
      sx: 0,
      sy: 0,
      tx: 0,
      ty: 0,
      arcX: 0,
      arcY: 0,
    };
  });

  ui.diceAnim.dragonBreathAnim = {
    breathId: breath.breathId,
    rollId: breath.rollId,
    blanks: breath.blanks || 4,
    startMs,
    roared: false,
    targets,
    hpBefore: [...(breath.hpBefore || [4, 4, 4, 4])],
    hpAfter: [...(breath.hpAfter || [3, 3, 3, 3])],
    displayedHp: [...(breath.hpBefore || [4, 4, 4, 4])],
    steps,
    popups: [],
  };
  ensureDiceAnimLoop();
  return maxEndMs;
}

function cancelDangerSpecialAnim() {
  const ds = ui.diceAnim.dangerSpecialAnim;
  if (!ds) return;
  for (const st of ds.steps || []) {
    if (st.tokenEl && st.tokenEl.parentNode) st.tokenEl.parentNode.removeChild(st.tokenEl);
    st.tokenEl = null;
  }
  for (const el of ds.popups || []) {
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }
  ui.diceAnim.dangerSpecialAnim = null;
}

function startDangerSpecialAnim(spec, startMs) {
  cancelDangerSpecialAnim();
  if (!spec) return startMs;
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const leadMs = reduced ? 30 : isFast ? 85 : 170;
  const staggerMs = reduced ? 28 : isFast ? 52 : 95;
  const flightMs = reduced ? 110 : isFast ? 210 : 380;

  let steps = [];
  let maxEndMs = startMs + leadMs + flightMs;

  if (spec.kind === 'infinite_purity') {
    const indices = Array.isArray(spec.rerolledIndices) ? spec.rerolledIndices : [];
    const flipStagger = reduced ? 20 : isFast ? 45 : 85;
    const holdDur = reduced ? 90 : isFast ? 180 : 320;
    steps = indices.map((dieIdx, idx) => {
      const launchAtMs = startMs + leadMs + idx * flipStagger;
      const landAtMs = launchAtMs + holdDur;
      if (landAtMs > maxEndMs) maxEndMs = landAtMs;
      return {
        kind: 'purity_die',
        dieIdx,
        orderIdx: idx,
        finalDie: spec.finalRedDice?.[dieIdx] || { color: 'red', face: 'blank' },
        launchAtMs,
        landAtMs,
        flightMs: holdDur,
        launched: false,
        landed: false,
        tokenEl: null,
      };
    });
  } else if (spec.kind === 'eternal_demon') {
    const targets = Array.isArray(spec.targets) ? spec.targets : (ui.state?.players || []).map(pl => pl.index);
    steps = targets.map((playerIndex, idx) => {
      const launchAtMs = startMs + leadMs + idx * staggerMs;
      const landAtMs = launchAtMs + flightMs;
      if (landAtMs > maxEndMs) maxEndMs = landAtMs;
      return {
        kind: 'demon_tendril',
        playerIndex,
        orderIdx: idx,
        launchAtMs,
        landAtMs,
        flightMs,
        launched: false,
        landed: false,
        tokenEl: null,
        sx: 0,
        sy: 0,
        tx: 0,
        ty: 0,
        arcX: 0,
        arcY: 0,
      };
    });
  } else if (spec.kind === 'unjust_despot') {
    const stolen = Array.isArray(spec.stolen) ? spec.stolen : [];
    let orderIdx = 0;
    for (const entry of stolen) {
      const cardsToPull = Math.min(2, Math.max(1, entry.count || 0));
      for (let c = 0; c < cardsToPull; c++) {
        const launchAtMs = startMs + leadMs + orderIdx * staggerMs;
        const landAtMs = launchAtMs + flightMs;
        if (landAtMs > maxEndMs) maxEndMs = landAtMs;
        steps.push({
          kind: 'despot_card',
          playerIndex: entry.playerIndex,
          stolenCount: entry.count,
          isFirstForPlayer: c === 0,
          orderIdx,
          launchAtMs,
          landAtMs,
          flightMs,
          launched: false,
          landed: false,
          tokenEl: null,
          sx: 0,
          sy: 0,
          tx: 0,
          ty: 0,
          arcX: 0,
          arcY: 0,
        });
        orderIdx++;
      }
    }
    if (steps.length === 0) {
      maxEndMs = startMs + (reduced ? 120 : isFast ? 260 : 480);
    }
  } else if (spec.kind === 'smarmy_vizir') {
    const flips = Array.isArray(spec.flips) ? spec.flips : [];
    const flipDur = reduced ? 90 : isFast ? 180 : 320;
    steps = flips.map((f, idx) => {
      const launchAtMs = startMs + leadMs + idx * staggerMs;
      const landAtMs = launchAtMs + flipDur;
      if (landAtMs > maxEndMs) maxEndMs = landAtMs;
      return {
        kind: 'vizir_flip',
        playerIndex: f.playerIndex,
        fromName: f.fromName,
        toName: f.toName,
        bouncedBack: Boolean(f.bouncedBack),
        orderIdx: idx,
        launchAtMs,
        landAtMs,
        flightMs: flipDur,
        launched: false,
        landed: false,
        tokenEl: null,
      };
    });
    if (steps.length === 0) {
      maxEndMs = startMs + (reduced ? 120 : isFast ? 260 : 480);
    }
  }

  ui.diceAnim.dangerSpecialAnim = {
    specialId: spec.specialId,
    rollId: spec.rollId,
    kind: spec.kind,
    blanks: spec.blanks || 0,
    delta: spec.delta || 0,
    rerolledSet: new Set(spec.rerolledIndices || []),
    flippedSet: new Set(),
    initialRedDice: spec.initialRedDice || null,
    favorBefore: spec.favorBefore ? [...spec.favorBefore] : null,
    favorAfter: spec.favorAfter ? [...spec.favorAfter] : null,
    displayedFavor: spec.favorBefore ? [...spec.favorBefore] : null,
    startMs,
    endAtMs: maxEndMs,
    announced: false,
    steps,
    popups: [],
  };
  ensureDiceAnimLoop();
  return maxEndMs;
}

function cancelEnemyFxAnims() {
  for (const fx of ui.diceAnim.enemyFxAnims || []) {
    for (const st of fx.steps || []) {
      if (st.tokenEl && st.tokenEl.parentNode) st.tokenEl.parentNode.removeChild(st.tokenEl);
      st.tokenEl = null;
    }
    for (const el of fx.popups || []) {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
  }
  ui.diceAnim.enemyFxAnims = [];
}

function startEnemyFxAnim(fx) {
  if (!fx) return;
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const now = performance.now();
  const flightMs = reduced ? 110 : isFast ? 210 : 370;
  const staggerMs = reduced ? 24 : isFast ? 48 : 80;

  // Delay HP-loss Favor shift slightly so it fires right as unblocked claw / dragon fire impacts
  let startMs = now + 40;
  if (fx.kind === 'hp_favor_shift') {
    const rem = getRemainingBattleDiceAnimMs();
    if (rem > 60) {
      startMs = now + Math.min(rem, isFast ? 260 : 440);
    }
  }

  const steps = [];
  if (fx.kind === 'hp_favor_shift') {
    steps.push({
      kind: 'favor_wisp',
      playerIndex: fx.playerIndex,
      theme: fx.theme || 'necrotic',
      label: fx.label || (fx.delta > 0 ? '☀ +1 Grace!' : '💀 -1 Grace!'),
      delta: fx.delta || -1,
      launchAtMs: startMs,
      landAtMs: startMs + flightMs,
      flightMs,
      launched: false,
      landed: false,
      tokenEl: null,
      sx: 0,
      sy: 0,
      tx: 0,
      ty: 0,
    });
  } else if (fx.kind === 'rabbit_heal') {
    const targets = Array.isArray(fx.targets) ? fx.targets : [];
    targets.forEach((playerIndex, idx) => {
      const launchAtMs = startMs + 90 + idx * staggerMs;
      steps.push({
        kind: 'rabbit_mote',
        playerIndex,
        orderIdx: idx,
        launchAtMs,
        landAtMs: launchAtMs + flightMs,
        flightMs,
        launched: false,
        landed: false,
        tokenEl: null,
        sx: 0,
        sy: 0,
        tx: 0,
        ty: 0,
      });
    });
  } else if (fx.kind === 'light_blessing') {
    steps.push({
      kind: 'blessing_pulse',
      playerIndex: fx.playerIndex,
      label: fx.label || '☀ +1 GRACE!',
      favorAfter: fx.favorAfter,
      launchAtMs: startMs,
      landAtMs: startMs + (reduced ? 160 : 420),
      flightMs: reduced ? 160 : 420,
      launched: false,
      landed: false,
      tokenEl: null,
    });
  } else if (fx.kind === 'enemy_recruit') {
    steps.push({
      kind: 'recruit_spark',
      playerIndex: fx.playerIndex,
      slot: fx.slot || 'equipment',
      label: fx.label || (fx.slot === 'companion' ? '♥ JOINED!' : '⚔ EQUIPPED!'),
      launchAtMs: startMs + 60,
      landAtMs: startMs + 60 + flightMs,
      flightMs,
      launched: false,
      landed: false,
      tokenEl: null,
      sx: 0,
      sy: 0,
      tx: 0,
      ty: 0,
    });
  }

  ui.diceAnim.enemyFxAnims.push({
    fxId: fx.fxId,
    kind: fx.kind,
    enemyId: fx.enemyId,
    label: fx.label || '',
    slot: fx.slot || null,
    startMs,
    announced: false,
    steps,
    popups: [],
  });
  ensureDiceAnimLoop();
}

function resetDiceAnim() {
  const da = ui.diceAnim;
  cancelInjuryAnim();
  cancelResolveAnim();
  cancelDragonBreathAnim();
  cancelDangerSpecialAnim();
  cancelEnemyFxAnims();
  if (da.rafId) {
    cancelAnimationFrame(da.rafId);
    da.rafId = null;
  }
  if (da.eventToastTimer) {
    clearTimeout(da.eventToastTimer);
    da.eventToastTimer = null;
  }
  if (da.dangerClearTimer) {
    clearTimeout(da.dangerClearTimer);
    da.dangerClearTimer = null;
  }
  da.dangerHoldUntilMs = 0;
  da.seenDangerRollId = null;
  da.seenAttackRollId = null;
  da.seenEventRollId = null;
  da.seenResolveAttackId = null;
  da.seenDragonBreathId = null;
  da.seenDangerSpecialId = null;
  da.seenEnemyFxIds.clear();
  da.cachedBattleRects = null;
  da.seenModSeqs.clear();
  da.recentModSeqs.clear();
  da.active = {};
  da.settledLayouts = {};
  da.eventToast = null;
  da.renderedEventToastRollId = null;
  ui.mobileBattleTab = 'skills';
  ui.lastBattleKey = '';
  resetMagicDrawerState();
  ui.audioPrev = null;
  ui.seenRevealId = null;
  ui.revealedCardNotice = null;
  ui.receivedMaidenNotice = null;
  ui.receivedMaidenQueue = [];
  ui.seenCampWipeId = null;
  ui.campWipeNotice = null;
  ui.campWipeFlipKey = null;
  ui.campEndFlipKey = null;
  ui.seenWpFinishId = null;
  dismissWarriorPrincessFinishAnim(true);
  ui.campEndDismissed = false;
  ui.victoryBannerDismissed = false;
  ui.defeatSceneTriggered = false;
  ui.defeatSceneCompleted = false;
  ui.defeatBannerDismissed = false;
  if (ui.defeatSceneTimer) {
    clearTimeout(ui.defeatSceneTimer);
    ui.defeatSceneTimer = null;
  }
  ui.pendingClassStealConfirm = null;
  ui.convergenceAnim = {
    initialized: false,
    seenCount: 0,
    seenUids: new Set(),
    pending: [],
    holdUntil: 0,
  };
  document.querySelectorAll('.convergence-flight-layer').forEach(el => el.remove());
  if (ui.flipTracker?.promptHoldTimer) {
    clearTimeout(ui.flipTracker.promptHoldTimer);
  }
  ui.flipTracker = {
    initialized: false,
    pathFaceUp: new Set(),
    campFaceUp: new Set(),
    classes: [null, null, null, null],
    lastTurnNumber: null,
    botHoldUntil: 0,
    promptHoldUntil: 0,
    promptHoldCardName: '',
    promptHoldTimer: null,
  };
  ui.recentFlips = { pathUids: new Map(), campSlots: new Map(), classes: new Map() };
  ui.drawTracker = {
    initialized: false,
    playerHands: null,
    allKnownUids: new Set(),
    prevMyMaidenUids: new Set(),
    campCount: 0,
    campHoldUntil: 0,
  };
  ui.pendingDrawAnims = [];
  ui.placeTracker = { initialized: false, turnNumber: null, slots: {}, botHoldUntil: 0, inFlightBySeat: {} };
  ui.pendingMapPlaceAnims = [];
  ui.lastDragDropPoint = null;
  if (ui.storyDelayTimer) {
    clearTimeout(ui.storyDelayTimer);
    ui.storyDelayTimer = null;
  }
  ui.paused = false;
  ui.pausedAt = 0;
  document.body.classList.remove('is-game-paused');
  if (ui.travelAnim?.timer) clearTimeout(ui.travelAnim.timer);
  if (ui.travelAnim?.rafId) cancelAnimationFrame(ui.travelAnim.rafId);
  ui.travelAnim = {
    seenStepKey: '',
    activeKey: '',
    startedAt: 0,
    durationMs: 0,
    inFlightUntil: 0,
    botHoldUntil: 0,
    route: null,
    fromSlotSelector: null,
    toSlotSelector: null,
    targetLabel: '',
    timer: null,
    rafId: null,
    lastFootstepIdx: -1,
    lastCoordsKey: '',
    lastPawnCoords: null,
  };
  if (ui.eventFx?.spotlightTimer) {
    clearTimeout(ui.eventFx.spotlightTimer);
  }
  ui.eventFx = {
    seenSeq: ui.state?.eventFxSeq || 0,
    renderedSpotlightSeq: 0,
    spotlight: null,
    spotlightTimer: null,
    spotlightPaused: false,
    spotlightEndsAt: 0,
    spotlightRemainingMs: 0,
    pendingFloaters: [],
    holdUntil: 0,
  };
  if (ui.roundIntro?.bannerTimer) {
    clearTimeout(ui.roundIntro.bannerTimer);
  }
  ui.roundIntro = {
    seenKey: '',
    banner: null,
    bannerTimer: null,
    bannerEndsAt: 0,
    bannerRemainingMs: 0,
    pendingDestFlight: null,
    boardIntroUntil: 0,
    botHoldUntil: 0,
    seq: 0,
  };
  document.querySelectorAll('.draw-flight-card, .dest-flight-card, .map-place-flight-card, .event-seat-floater').forEach(el => el.remove());
}

function startInjuryAssignmentAnim(rollId, assignments, startMs) {
  cancelInjuryAnim();
  if (!assignments || assignments.length === 0) return;

  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const staggerMs = reduced ? 45 : isFast ? 115 : 220;
  const flightMs = reduced ? 90 : isFast ? 190 : 340;
  const seatAssignedCounts = (ui.state?.players || []).map(() => 0);
  const twinTheme = ui.state.battle?.injuryTwinTheme || null;
  const isTwinMode = (ui.state.battle?.injuryChunkSize || 1) === 2;

  let waveIdx = -1;
  let prevPairGroup = null;
  const steps = assignments.map((a, i) => {
    const p = ui.state.players[a.playerIndex];
    const hp = Math.max(0, p?.hp ?? 0);
    const slotOrder = seatAssignedCounts[a.playerIndex] || 0;
    seatAssignedCounts[a.playerIndex] = slotOrder + 1;
    const targetHeartIdx = slotOrder < hp ? hp - 1 - slotOrder : -1;

    const isPaired = isTwinMode && a.pairGroup !== null && a.pairGroup !== undefined;
    if (isPaired && a.pairGroup === prevPairGroup) {
      // Launch simultaneously with its twin claw!
    } else {
      waveIdx++;
      prevPairGroup = isPaired ? a.pairGroup : null;
    }
    const pairSlot = isPaired ? a.pairSlot || 0 : 0;
    const launchAtMs = startMs + waveIdx * staggerMs + (isPaired ? pairSlot * 24 : 0);
    return {
      dieIdx: a.dieIdx,
      playerIndex: a.playerIndex,
      targetHeartIdx,
      isTwin: isPaired,
      pairSlot,
      isTwinLead: isPaired && pairSlot === 0,
      twinTheme: isPaired ? twinTheme || 'pack' : null,
      launchAtMs,
      landAtMs: launchAtMs + flightMs,
      launched: false,
      landed: false,
      tokenEl: null,
      sx: 0,
      sy: 0,
      tx: 0,
      ty: 0,
    };
  });

  ui.diceAnim.injuryAnim = {
    rollId,
    startMs,
    staggerMs,
    flightMs,
    twinTheme,
    twinBannerShown: false,
    steps,
    displayed: (ui.state?.players || []).map(() => 0),
  };
  ensureDiceAnimLoop();
}

function getClassSpecialVfxMeta(classId, className) {
  switch (classId) {
    case 'assassin':
      return { theme: 'shadow', icon: '🗡', title: 'Assassin · Shadow Strike!' };
    case 'black_mage':
      return { theme: 'shadow', icon: '✦', title: 'Duskweaver · Void Blast!' };
    case 'soulflayer':
      return { theme: 'arcane', icon: '⚡', title: 'Soulflayer · Soul Rend!' };
    case 'blue_mage':
      return { theme: 'arcane', icon: '✦', title: 'Mystic · Arcane Surge!' };
    case 'oathbreaker':
      return { theme: 'martial', icon: '⚔', title: 'Oathbreaker · Redemption Smite!' };
    case 'veteran':
      return { theme: 'martial', icon: '🛡', title: 'Veteran · Battle Combo!' };
    default:
      return { theme: 'arcane', icon: '✦', title: `${className || 'Class'} · Special Strike!` };
  }
}

function spawnTransientVfx(className, x, y, text, durationMs, popupList) {
  const el = document.createElement('div');
  el.className = className;
  if (text) el.textContent = text;
  el.style.left = `${x.toFixed(1)}px`;
  el.style.top = `${y.toFixed(1)}px`;
  document.body.appendChild(el);
  if (popupList) popupList.push(el);
  const cleanup = () => {
    if (el.parentNode) el.parentNode.removeChild(el);
  };
  el.addEventListener('animationend', cleanup, { once: true });
  setTimeout(cleanup, durationMs + 160);
  return el;
}

function getEquipHitVfxMeta(equipId, equipName) {
  if (equipId === 'twin_blades') {
    return { theme: 'twin', icon: '⚔', label: 'TWIN BLADES' };
  }
  if (equipId === 'gun') {
    return { theme: 'gun', icon: '💥', label: 'GUN' };
  }
  if (equipId === 'rapier') {
    return { theme: 'rapier', icon: '✦', label: 'RAPIER' };
  }
  if (equipId === 'phantom_kings_crooked_steel') {
    return { theme: 'crooked', icon: '⚡', label: 'CROOKED STEEL' };
  }
  return { theme: 'twin', icon: '⚔', label: String(equipName || 'BONUS').toUpperCase() };
}

function startAttackResolveAnim(resolved) {
  cancelResolveAnim();
  if (!resolved) return;
  const cached = ui.diceAnim.cachedBattleRects;
  if (!cached) return;

  const diceList = resolved.dice || [];
  const hitDice = diceList.filter(d => d.face === 'hit');
  const blockDice = diceList.filter(d => d.face === 'block');
  const unblockedCount = Math.max(0, resolved.unblockedInjuries || 0);
  const special = resolved.classBonusDamage > 0 ? resolved.classSpecial || { classId: 'unknown', className: 'Class', damage: resolved.classBonusDamage, diceIndices: [] } : null;
  if (hitDice.length === 0 && blockDice.length === 0 && unblockedCount === 0 && !special) return;

  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const staggerMs = reduced ? 35 : isFast ? 65 : 110;
  const flightMs = reduced ? 120 : isFast ? 220 : 390;
  const specialFlightMs = reduced ? 150 : isFast ? 280 : 480;
  const blockOffsetMs = hitDice.length > 0 ? (reduced ? 20 : isFast ? 35 : 55) : 0;
  const injStaggerMs = reduced ? 45 : isFast ? 105 : 190;
  const injFlightMs = reduced ? 90 : isFast ? 150 : 260;
  const now = performance.now();

  const steps = [];
  let lastHitLandMs = now;
  let totalHitDamage = 0;
  hitDice.forEach((d, orderIdx) => {
    const src = cached.dice?.[String(d.idx)] || cached.attackTray;
    if (!src) return;
    const hitDmg = Math.max(1, Number(d.hitDmg) || 1);
    const equipBonus = Math.max(0, Number(d.equipBonus) || 0);
    const eqMeta = equipBonus > 0 ? getEquipHitVfxMeta(d.equipId, d.equipName) : null;
    totalHitDamage += hitDmg;
    const launchAtMs = now + orderIdx * staggerMs;
    const landAtMs = launchAtMs + flightMs;
    if (landAtMs > lastHitLandMs) lastHitLandMs = landAtMs;
    steps.push({
      kind: 'hit',
      orderIdx,
      color: d.color,
      face: d.face,
      hitDmg,
      equipBonus,
      equipId: d.equipId || null,
      equipName: d.equipName || null,
      equipTheme: eqMeta?.theme || null,
      equipIcon: eqMeta?.icon || '⚔',
      equipLabel: eqMeta?.label || null,
      sx: src.cx,
      sy: src.cy,
      tx: 0,
      ty: 0,
      rotDir: orderIdx % 2 === 0 ? -16 : 16,
      arcHeight: (equipBonus > 0 ? 48 : 38) + (orderIdx % 3) * 10,
      flightMs,
      launchAtMs,
      landAtMs,
      launched: false,
      landed: false,
      tokenEl: null,
    });
  });

  if (special) {
    const vfxMeta = getClassSpecialVfxMeta(special.classId, special.className);
    const specialStartMs = hitDice.length > 0 ? lastHitLandMs + (reduced ? 20 : isFast ? 40 : 80) : now + 15;
    const triggerSources = (special.diceIndices || [])
      .map(i => cached.dice?.[String(i)])
      .filter(Boolean);
    const avgSrc =
      triggerSources.length > 0
        ? {
            cx: triggerSources.reduce((a, r) => a + r.cx, 0) / triggerSources.length,
            cy: triggerSources.reduce((a, r) => a + r.cy, 0) / triggerSources.length,
          }
        : cached.attackTray || cached.enemyCard;

    if (avgSrc) {
      // Secondary sparks zipping from each triggering combo die into the strike path
      triggerSources.forEach((src, sIdx) => {
        steps.push({
          kind: 'class_special_spark',
          orderIdx: sIdx,
          theme: vfxMeta.theme,
          sx: src.cx,
          sy: src.cy,
          tx: 0,
          ty: 0,
          arcHeight: 24 + sIdx * 14,
          flightMs: Math.round(specialFlightMs * 0.85),
          launchAtMs: specialStartMs,
          landAtMs: specialStartMs + Math.round(specialFlightMs * 0.85),
          launched: false,
          landed: false,
          tokenEl: null,
        });
      });

      steps.push({
        kind: 'class_special',
        orderIdx: 0,
        classId: special.classId,
        className: special.className,
        damage: special.damage,
        doubled: Boolean(special.doubled),
        theme: vfxMeta.theme,
        icon: vfxMeta.icon,
        title: vfxMeta.title,
        sx: avgSrc.cx,
        sy: avgSrc.cy,
        tx: 0,
        ty: 0,
        arcHeight: 54,
        flightMs: specialFlightMs,
        launchAtMs: specialStartMs,
        landAtMs: specialStartMs + specialFlightMs,
        launched: false,
        landed: false,
        tokenEl: null,
      });
    }
  }

  let lastBlockLandMs = now;
  blockDice.forEach((d, orderIdx) => {
    const src = cached.dice?.[String(d.idx)] || cached.attackTray;
    if (!src) return;
    const launchAtMs = now + blockOffsetMs + orderIdx * staggerMs;
    const landAtMs = launchAtMs + flightMs;
    if (landAtMs > lastBlockLandMs) lastBlockLandMs = landAtMs;
    steps.push({
      kind: 'block',
      orderIdx,
      color: d.color,
      face: d.face,
      sx: src.cx,
      sy: src.cy,
      tx: 0,
      ty: 0,
      rotDir: orderIdx % 2 === 0 ? 14 : -14,
      arcHeight: 28 + (orderIdx % 3) * 8,
      flightMs,
      launchAtMs,
      landAtMs,
      launched: false,
      landed: false,
      tokenEl: null,
    });
  });

  if (unblockedCount > 0) {
    const unblockedStartMs =
      blockDice.length > 0
        ? lastBlockLandMs + (reduced ? 10 : isFast ? 15 : 22)
        : now + (reduced ? 20 : isFast ? 40 : 70);
    for (let k = 0; k < unblockedCount; k++) {
      const launchAtMs = unblockedStartMs + k * injStaggerMs;
      steps.push({
        kind: 'unblocked',
        orderIdx: k,
        sx: 0,
        sy: 0,
        tx: 0,
        ty: 0,
        arcX: 0,
        arcY: 0,
        flightMs: injFlightMs,
        launchAtMs,
        landAtMs: launchAtMs + injFlightMs,
        launched: false,
        landed: false,
        tokenEl: null,
      });
    }
  }

  if (steps.length === 0) return;

  const fallbackPlayerHp = ui.state.players[resolved.playerIndex]?.hp ?? 0;
  const playerHpBefore = typeof resolved.playerHpBefore === 'number' ? resolved.playerHpBefore : fallbackPlayerHp;
  const playerHpAfter = typeof resolved.playerHpAfter === 'number' ? resolved.playerHpAfter : fallbackPlayerHp;
  const hasClassSpecial = Boolean(special);
  const enemyHpAfterHits = hasClassSpecial
    ? Math.max(resolved.enemyHpAfter, resolved.enemyHpBefore - (resolved.hitDamage || 0))
    : resolved.enemyHpAfter;

  ui.diceAnim.resolveAnim = {
    resolveId: resolved.resolveId,
    battleEnemyUid: resolved.battleEnemyUid,
    playerIndex: resolved.playerIndex,
    enemyHpBefore: resolved.enemyHpBefore,
    enemyHpAfterHits,
    enemyHpAfter: resolved.enemyHpAfter,
    enemyMaxHp: resolved.enemyMaxHp,
    displayedHp: hitDice.length > 0 || hasClassSpecial ? resolved.enemyHpBefore : resolved.enemyHpAfter,
    totalHitDice: hitDice.length,
    totalHitDamage: Math.max(1, totalHitDamage || hitDice.length),
    hitsLanded: 0,
    hitDamageLanded: 0,
    boostedPopCount: 0,
    hasClassSpecial,
    classSpecialLanded: false,
    totalBlockDice: blockDice.length,
    blocksLaunched: 0,
    blocksLanded: 0,
    pendingBefore: resolved.pendingBefore || 0,
    displayedPending: resolved.pendingBefore || 0,
    canBlock: Boolean(resolved.canBlock),
    isPartialBlock: Boolean(resolved.canBlock && blockDice.length > 0 && (resolved.pendingBefore || 0) > 0 && unblockedCount > 0),
    totalUnblocked: unblockedCount,
    unblockedLaunched: 0,
    unblockedLanded: 0,
    playerHpBefore,
    playerHpAfter,
    displayedPlayerHp: unblockedCount > 0 ? playerHpBefore : playerHpAfter,
    flightMs,
    fallbackHpRect: cached.enemyHpBar || cached.enemyCard || null,
    fallbackEnemyCardRect: cached.enemyCard || cached.enemyHpBar || null,
    fallbackChipRect: cached.pendingChips?.[String(resolved.playerIndex)] || null,
    popups: [],
    steps,
  };
  ensureDiceAnimLoop();
}

function getDisplayedEnemyHp() {
  const s = ui.state;
  const b = s.battle;
  if (s.phase !== 'battle' || !b) return 0;
  const ra = ui.diceAnim.resolveAnim;
  const curUid = b.enemy?.uid || b.enemy?.id || null;
  if (
    ra &&
    ra.battleEnemyUid === curUid &&
    ((ra.totalHitDice > 0 && ra.hitsLanded < ra.totalHitDice) || (ra.hasClassSpecial && !ra.classSpecialLanded))
  ) {
    return ra.displayedHp;
  }
  return b.enemyHp;
}

function getDisplayedPlayerHp(playerIndex) {
  const p = ui.state.players[playerIndex];
  if (!p) return 0;
  const db = ui.diceAnim.dragonBreathAnim;
  if (db && db.displayedHp && typeof db.displayedHp[playerIndex] === 'number') {
    return db.displayedHp[playerIndex];
  }
  const ra = ui.diceAnim.resolveAnim;
  if (ra && ra.playerIndex === playerIndex && ra.totalUnblocked > 0 && ra.unblockedLanded < ra.totalUnblocked) {
    return ra.displayedPlayerHp;
  }
  return p.hp;
}

function getDisplayedPlayerFavor(playerIndex) {
  const p = ui.state.players[playerIndex];
  if (!p) return 2;
  const ds = ui.diceAnim.dangerSpecialAnim;
  if (ds && ds.displayedFavor && typeof ds.displayedFavor[playerIndex] === 'number') {
    return ds.displayedFavor[playerIndex];
  }
  return p.alignment;
}

function syncSeatFavorDom(playerIndex, favorVal) {
  const slider = appEl.querySelector(`.favor-slider[data-favor-slider="${playerIndex}"]`);
  if (!slider) return;
  const v = Math.max(1, Math.min(3, Math.round(favorVal || 2)));
  const rule = ALIGNMENT_RULES[v] || ALIGNMENT_RULES[2];
  slider.classList.toggle('is-dark', v <= 1);
  slider.classList.toggle('is-light', v >= 3);
  slider.classList.toggle('is-neutral', v === 2);
  slider.title = rule.desc;
  const dieTag = v >= 3 ? '<span class="status-badge-die">+1Y</span>' : v <= 1 ? '<span class="status-badge-die">+1R</span>' : '';
  slider.innerHTML = `<span class="status-badge-icon">${rule.icon}</span><span class="status-badge-label">${rule.label}</span>${dieTag}`;
}

function isPendingChipAnimatingFor(playerIndex) {
  const s = ui.state;
  const b = s.battle;
  const ra = ui.diceAnim.resolveAnim;
  if (s.phase !== 'battle' || !b || !ra) return false;
  const curUid = b.enemy?.uid || b.enemy?.id || null;
  return Boolean(
    ra.battleEnemyUid === curUid &&
    ra.playerIndex === playerIndex &&
    ra.pendingBefore > 0 &&
    (ra.blocksLanded < ra.totalBlockDice || ra.unblockedLaunched < ra.totalUnblocked)
  );
}

function getDisplayedPendingInjury(playerIndex) {
  const s = ui.state;
  const b = s.battle;
  if (s.phase !== 'battle' || !b) return 0;
  const ia = ui.diceAnim.injuryAnim;
  if (ia && ia.rollId === b.dangerRollId) {
    return ia.displayed[playerIndex] || 0;
  }
  if (isPendingChipAnimatingFor(playerIndex)) {
    return ui.diceAnim.resolveAnim.displayedPending;
  }
  return b.pendingInjuries[playerIndex] || 0;
}

const HEART_GEM_SVG = `<svg class="heart-gem-svg" viewBox="0 0 24 22" aria-hidden="true"><path class="heart-gem-body" d="M12 20.6C11.4 20.1 2 13.7 2 7.2 2 3.8 4.6 1.4 7.7 1.4c1.9 0 3.5 1 4.3 2.5.8-1.5 2.4-2.5 4.3-2.5C19.4 1.4 22 3.8 22 7.2c0 6.5-9.4 12.9-10 13.4z"/><path class="heart-gem-glint" d="M6.3 5.2c-.9.7-1.4 1.7-1.4 2.8 0 .5.4.8.8.7.5-.1.8-.5.8-1 0-.6.3-1.2.8-1.5.4-.3.5-.8.2-1.2-.3-.4-.8-.4-1.2.2z"/></svg>`;

const HANGING_CLAW_SVG = `<svg viewBox="0 0 26 26" aria-hidden="true"><path d="M5 3 C3.5 9, 4.5 15, 7 21 C7.4 15.5, 8 10.5, 9.2 5.2 Z" fill="#ef4444" stroke="#450a0a" stroke-width="1"/><path d="M6.4 13.5 C6.5 16.5, 6.7 18.8, 7 21 C7.4 18, 7.6 15.8, 7.8 13.5 Z" fill="#fecaca"/><path d="M11.6 1.5 C10.8 8.5, 11.4 15.5, 13.4 23.5 C14.5 16, 15.2 9.5, 15.6 2.5 Z" fill="#dc2626" stroke="#450a0a" stroke-width="1"/><path d="M12.3 13 C12.5 16.8, 12.9 20.2, 13.4 23.5 C14 19.6, 14.3 16.2, 14.4 13 Z" fill="#fecaca"/><path d="M18 3.5 C18.2 9.5, 19.2 15, 18.8 20.5 C21 15, 22 9.5, 21.6 4.8 Z" fill="#ef4444" stroke="#450a0a" stroke-width="1"/><path d="M18.9 13.8 C19.1 16.4, 19 18.5, 18.8 20.5 C19.8 18, 20.3 15.8, 20.5 13.8 Z" fill="#fecaca"/></svg>`;

const CLAW_SLASH_SCAR_SVG = `<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M4 3 L26 27 M10 2 L28 21 M2 10 L20 28" stroke="#ef4444" stroke-width="4.4" stroke-linecap="round" opacity="0.6"/><path d="M4 3 L26 27 M10 2 L28 21 M2 10 L20 28" stroke="#ffe4e6" stroke-width="2.1" stroke-linecap="round"/></svg>`;

const PARRY_SPARK_SVG = `<svg viewBox="0 0 44 44" aria-hidden="true"><path d="M22 2 L25 18 L42 22 L25 26 L22 42 L19 26 L2 22 L19 18 Z" fill="#fff7d6" stroke="#6ee7b7" stroke-width="1.6"/><path d="M8 8 L18 18 M36 8 L26 18 M8 36 L18 26 M36 36 L26 26" stroke="#a7f3d0" stroke-width="2" stroke-linecap="round"/></svg>`;

function spawnClawParryKnockback(x, y, dir = 1, popupList = null) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const spark = document.createElement('div');
  spark.className = 'claw-parry-spark';
  spark.innerHTML = PARRY_SPARK_SVG;
  spark.style.left = `${x.toFixed(1)}px`;
  spark.style.top = `${y.toFixed(1)}px`;
  document.body.appendChild(spark);
  if (popupList) popupList.push(spark);
  setTimeout(() => {
    if (spark.parentNode) spark.parentNode.removeChild(spark);
  }, 360);

  const knocked = document.createElement('div');
  knocked.className = 'claw-parry-knockback';
  knocked.innerHTML = HANGING_CLAW_SVG;
  knocked.style.left = `${x.toFixed(1)}px`;
  knocked.style.top = `${y.toFixed(1)}px`;
  knocked.style.setProperty('--knock-dir', String(dir >= 0 ? 1 : -1));
  document.body.appendChild(knocked);
  if (popupList) popupList.push(knocked);
  setTimeout(() => {
    if (knocked.parentNode) knocked.parentNode.removeChild(knocked);
  }, 560);
}

function formatThreatBadgeText(pendingCount, isLethal) {
  if (pendingCount <= 0) return '';
  return isLethal ? `☠ LETHAL ${pendingCount}✕` : `${pendingCount}✕`;
}

function renderHpPipsHtml(hp, maxHp, pendingCount = 0) {
  const safeHp = Math.max(0, hp || 0);
  const safeMax = Math.max(1, maxHp || 4);
  const safePending = Math.max(0, pendingCount || 0);
  const threatenedCount = Math.min(safeHp, safePending);
  const firstThreatIdx = Math.max(0, safeHp - threatenedCount);
  const isLethal = safeHp > 0 && safePending >= safeHp;
  const overflow = Math.max(0, safePending - safeHp);

  let html = '';
  for (let i = 0; i < safeMax; i++) {
    const filled = i < safeHp;
    const isThreat = filled && i >= firstThreatIdx && i < safeHp;
    html += `<span class="hp-pip heart-gem ${filled ? 'filled' : ''} ${isThreat ? 'is-threatened' : ''} ${
      isThreat && isLethal ? 'is-lethal-heart' : ''
    }" data-hp-idx="${i}">${isThreat ? `<span class="hanging-claw">${HANGING_CLAW_SVG}</span>` : ''}${HEART_GEM_SVG}</span>`;
  }
  if (overflow > 0) {
    html += `<span class="hp-overflow-claw-badge" title="${overflow} extra pending injuries beyond current HP">+${overflow}✕</span>`;
  }
  return html;
}

function getVisibleSeatEl(playerIndex) {
  const desktop = appEl.querySelector(`.seat-card[data-seat-index="${playerIndex}"]`);
  if (desktop) {
    const r = desktop.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return desktop;
  }
  const mobile = appEl.querySelector(`[data-mobile-seat="${playerIndex}"]`);
  if (mobile) {
    const r = mobile.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return mobile;
  }
  return desktop || mobile || null;
}

function getSeatClawTargetRect(playerIndex, heartIdx = -1) {
  const seatCard = appEl.querySelector(`.seat-card[data-seat-index="${playerIndex}"]`);
  const pipsWrap = seatCard?.querySelector(`[data-hp-pips="${playerIndex}"]`);
  if (pipsWrap && heartIdx >= 0) {
    const pipEl = pipsWrap.querySelector(`[data-hp-idx="${heartIdx}"]`);
    if (pipEl) {
      const r = pipEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        return {
          cx: r.left + r.width / 2,
          cy: r.top - 4,
          heartCy: r.top + r.height / 2,
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
        };
      }
    }
  }
  if (pipsWrap) {
    const r = pipsWrap.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return {
        cx: r.right + 6,
        cy: r.top + r.height / 2,
        heartCy: r.top + r.height / 2,
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
      };
    }
  }
  const dstChip = appEl.querySelector(`.pending-chip[data-pending-player="${playerIndex}"]`);
  const chipRc = rectCenter(dstChip);
  if (chipRc && chipRc.width > 0 && chipRc.height > 0) {
    return {
      ...chipRc,
      cx: chipRc.left + Math.max(chipRc.width * 0.55, chipRc.width - 18),
      heartCy: chipRc.cy,
    };
  }
  // Mobile (<= 900px) visible ally pill or bottom self-bar target
  const mobileSeat = appEl.querySelector(`[data-mobile-seat="${playerIndex}"]`);
  if (mobileSeat) {
    const selfThreat = mobileSeat.querySelector(`[data-mobile-self-threat="${playerIndex}"]`);
    const footEl = mobileSeat.querySelector(`[data-mobile-foot="${playerIndex}"]`);
    const hpEl = mobileSeat.querySelector(`[data-mobile-hp="${playerIndex}"]`);
    const candidates = [selfThreat, footEl, hpEl, mobileSeat];
    for (const el of candidates) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        return {
          cx: r.left + r.width / 2,
          cy: r.top + r.height / 2,
          heartCy: r.top + r.height / 2,
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
        };
      }
    }
  }
  return null;
}

function spawnTransientHeartOverlay(pipEl, className, svgHtml, durationMs = 440) {
  if (!pipEl) return;
  const fx = document.createElement('span');
  fx.className = className;
  fx.dataset.transientFx = '1';
  fx.innerHTML = svgHtml;
  pipEl.appendChild(fx);
  setTimeout(() => {
    if (fx.parentNode) fx.parentNode.removeChild(fx);
  }, durationMs);
}

function syncMobileSeatClawsDom(playerIndex, safeHp, safePending, isLethal, opts = {}) {
  const mobileSeat = appEl.querySelector(`[data-mobile-seat="${playerIndex}"]`);
  if (!mobileSeat) return;
  const isBattle = ui.state.phase === 'battle' && Boolean(ui.state.battle);
  mobileSeat.classList.toggle('is-lethal', isBattle && isLethal);

  const hpEl = mobileSeat.querySelector(`[data-mobile-hp="${playerIndex}"]`);
  if (hpEl) {
    if (hpEl.classList.contains('mobile-self-hp')) {
      hpEl.textContent = '♥'.repeat(Math.max(0, safeHp));
    } else {
      hpEl.textContent = `♥${Math.max(0, safeHp)}`;
    }
  }

  const selfThreat = mobileSeat.querySelector(`[data-mobile-self-threat="${playerIndex}"]`);
  if (selfThreat) {
    if (isBattle && safePending > 0) {
      selfThreat.style.display = '';
      selfThreat.className = `mobile-ally-badge mobile-self-claw-badge ${isLethal ? 'is-lethal' : 'is-claws'}`;
      selfThreat.textContent = `🩸 ${safePending}`;
      if (opts.justLatchedIdx != null) pulseElementClass(selfThreat, 'injury-impact', 360);
      if (opts.blockedIdx != null) pulseElementClass(selfThreat, 'block-impact', 360);
    } else {
      selfThreat.style.display = 'none';
    }
  }

  const footEl = mobileSeat.querySelector(`[data-mobile-foot="${playerIndex}"]`);
  if (footEl && isBattle) {
    if (safeHp <= 0) {
      footEl.innerHTML = `<span class="mobile-ally-badge is-lethal">K.O.</span>`;
    } else if (safePending > 0) {
      footEl.innerHTML = `<span class="mobile-ally-badge ${isLethal ? 'is-lethal' : 'is-claws'}">🩸 ${safePending} ${safePending === 1 ? 'Claw' : 'Claws'}</span>`;
    } else {
      footEl.innerHTML = `<span class="mobile-ally-badge is-safe">Safe</span>`;
    }
    const badge = footEl.firstElementChild;
    if (badge) {
      if (opts.justLatchedIdx != null) pulseElementClass(badge, 'injury-impact', 360);
      if (opts.blockedIdx != null) pulseElementClass(badge, 'block-impact', 360);
    }
  }

  if (opts.justLatchedIdx != null) pulseElementClass(mobileSeat, 'injury-impact', 360);
  if (opts.blockedIdx != null) pulseElementClass(mobileSeat, 'block-impact', 360);
  if (opts.slashedIdx != null) pulseElementClass(mobileSeat, 'seat-damage-hit', 380);
}

function syncSeatHpClawsDom(playerIndex, hp, pendingCount, opts = {}) {
  const pl = ui.state.players[playerIndex];
  const safeHp = Math.max(0, hp ?? (pl?.hp || 0));
  const safeMax = Math.max(1, pl?.maxHp || 4);
  const safePending = Math.max(0, pendingCount || 0);
  const threatenedCount = Math.min(safeHp, safePending);
  const firstThreatIdx = Math.max(0, safeHp - threatenedCount);
  const isLethal = safeHp > 0 && safePending >= safeHp;
  const overflow = Math.max(0, safePending - safeHp);

  syncMobileSeatClawsDom(playerIndex, safeHp, safePending, isLethal, opts);

  const seatCard = appEl.querySelector(`.seat-card[data-seat-index="${playerIndex}"]`);
  if (!seatCard) return;

  seatCard.classList.toggle('has-pending-claws', safePending > 0);
  seatCard.classList.toggle('is-lethal-threat', isLethal);

  const threatTag = seatCard.querySelector(`[data-seat-threat="${playerIndex}"]`);
  if (threatTag) {
    if (safePending > 0) {
      threatTag.style.display = '';
      threatTag.classList.toggle('is-lethal', isLethal);
      threatTag.textContent = formatThreatBadgeText(safePending, isLethal);
    } else {
      threatTag.style.display = 'none';
      threatTag.classList.remove('is-lethal');
    }
  }

  const pipsWrap = seatCard.querySelector(`[data-hp-pips="${playerIndex}"]`);
  if (!pipsWrap) return;
  pipsWrap.classList.toggle('has-claws', safePending > 0);

  for (const pip of pipsWrap.querySelectorAll('[data-hp-idx]')) {
    const idx = Number(pip.dataset.hpIdx);
    const filled = idx < safeHp;
    const isThreat = filled && idx >= firstThreatIdx && idx < safeHp;
    pip.classList.toggle('filled', filled);
    pip.classList.toggle('is-threatened', isThreat);
    pip.classList.toggle('is-lethal-heart', isThreat && isLethal);

    const existingClaw = pip.querySelector(':scope > .hanging-claw:not([data-transient-fx])');
    if (isThreat) {
      if (!existingClaw) {
        const claw = document.createElement('span');
        claw.className = 'hanging-claw';
        claw.innerHTML = HANGING_CLAW_SVG;
        pip.insertBefore(claw, pip.firstChild);
        if (opts.justLatchedIdx === idx) {
          pulseElementClass(claw, 'claw-just-latched', 360);
        }
      } else if (opts.justLatchedIdx === idx) {
        pulseElementClass(existingClaw, 'claw-just-latched', 360);
      }
    } else if (existingClaw) {
      existingClaw.remove();
    }

    if (opts.blockedIdx === idx) {
      pulseElementClass(pip, 'heart-parry-shield', 360);
    }
    if (opts.slashedIdx === idx) {
      spawnTransientHeartOverlay(pip, 'hanging-claw is-slashing', HANGING_CLAW_SVG, 460);
      spawnTransientHeartOverlay(pip, 'claw-slash-scar', CLAW_SLASH_SCAR_SVG, 500);
    }
  }

  let overflowEl = pipsWrap.querySelector('.hp-overflow-claw-badge');
  if (overflow > 0) {
    if (!overflowEl) {
      overflowEl = document.createElement('span');
      overflowEl.className = 'hp-overflow-claw-badge';
      pipsWrap.appendChild(overflowEl);
    }
    overflowEl.textContent = `+${overflow}✕`;
    overflowEl.title = `${overflow} extra pending injuries beyond current HP`;
  } else if (overflowEl) {
    overflowEl.remove();
  }

  if (pipsWrap.parentElement) {
    pipsWrap.parentElement.title = `Hit Points (${safeHp}/${safeMax})${
      safePending > 0 ? ` · ${safePending} Pending ${safePending === 1 ? 'Injury' : 'Injuries'}${isLethal ? ' (LETHAL!)' : ''}` : ''
    }`;
  }
}

function updatePendingChipDisplay(playerIndex, stillPending, displayedPending, clawOpts = {}) {
  const b = ui.state.battle;
  const dstChip = appEl.querySelector(`.pending-chip[data-pending-player="${playerIndex}"]`);
  const shownHp = getDisplayedPlayerHp(playerIndex);
  if (stillPending) {
    if (dstChip) {
      const xEl = dstChip.querySelector('.pending-x');
      if (xEl) {
        xEl.textContent = `${displayedPending}✕`;
        xEl.style.color = displayedPending === 0 ? '#8ee0b1' : '';
        xEl.style.fontWeight = '';
      }
      dstChip.classList.toggle('has-injury', displayedPending > 0);
    }
    syncSeatHpClawsDom(playerIndex, shownHp, displayedPending, clawOpts);
  } else {
    const doneThisRound = Boolean(b?.resolvedThisRound?.[playerIndex]);
    const initX = b?.initialInjuries?.[playerIndex] || 0;
    const curX = b?.pendingInjuries?.[playerIndex] || 0;
    if (dstChip) {
      const xEl = dstChip.querySelector('.pending-x');
      if (xEl) {
        if (doneThisRound) {
          dstChip.classList.remove('has-injury');
          xEl.style.color = '#8ee0b1';
          xEl.style.fontWeight = '600';
          xEl.textContent = `✓${initX > 0 ? ` (${initX}✕)` : ''}`;
        } else {
          dstChip.classList.toggle('has-injury', curX > 0);
          xEl.style.color = '';
          xEl.style.fontWeight = '';
          xEl.textContent = `${curX}✕`;
        }
      }
    }
    syncSeatHpClawsDom(playerIndex, shownHp, doneThisRound ? 0 : curX, clawOpts);
  }
}

function spawnHpDamageFloat(x, y, label, isKo = false, popupList = null) {
  const el = document.createElement('div');
  el.className = `hp-damage-float${isKo ? ' is-ko-float' : ''}`;
  el.textContent = label;
  el.style.left = `${x.toFixed(1)}px`;
  el.style.top = `${y.toFixed(1)}px`;
  document.body.appendChild(el);
  if (popupList) popupList.push(el);
  const cleanup = () => {
    if (el.parentNode) el.parentNode.removeChild(el);
  };
  el.addEventListener('animationend', cleanup, { once: true });
  setTimeout(cleanup, 760);
  return el;
}

const DICE_BOX_DIE_SIZE = 34;
const DICE_BOX_PAD = 10;

function getDiceBoxDieSize() {
  return typeof window !== 'undefined' && window.innerWidth <= 760 ? 30 : DICE_BOX_DIE_SIZE;
}

function measureDiceBoxDims() {
  const tray = appEl.querySelector('.wooden-felt-tray .dice-tray');
  if (tray && tray.clientWidth >= 180 && tray.clientHeight >= 110) {
    return { w: tray.clientWidth, h: tray.clientHeight };
  }
  const outer = appEl.querySelector('.wooden-felt-tray');
  if (outer && outer.clientWidth >= 200) {
    return {
      w: Math.max(220, outer.clientWidth - 26),
      h: Math.max(170, outer.clientHeight - 26),
    };
  }
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1366;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const estH = Math.max(170, Math.min(310, Math.round(vh * 0.265) - 26));
  const estW = Math.max(360, Math.min(674, Math.round(Math.min(vw * 0.5, estH * 2.0)) - 26));
  return { w: estW, h: estH };
}

function clampNum(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function getDiceRollOrigin(key, playerIndex = null) {
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 900;
  const D = getDiceBoxDieSize();
  const dims = measureDiceBoxDims();
  const trayEl =
    appEl.querySelector('.wooden-felt-tray .dice-tray') || appEl.querySelector('.wooden-felt-tray');
  const trayRect = trayEl ? trayEl.getBoundingClientRect() : null;
  const hasTrayRect = Boolean(trayRect && trayRect.width > 40 && trayRect.height > 40);

  let srcEl = null;
  if (key === 'danger') {
    srcEl = appEl.querySelector('.enemy-card-frame') || appEl.querySelector('.battle-enemy-col');
  } else if (typeof playerIndex === 'number' && playerIndex >= 0) {
    srcEl = getVisibleSeatEl(playerIndex);
  }

  if (hasTrayRect && srcEl) {
    const srcRect = srcEl.getBoundingClientRect();
    if (srcRect.width > 10 && srcRect.height > 10) {
      const trayCx = trayRect.left + trayRect.width * 0.5;
      const trayCy = trayRect.top + trayRect.height * 0.5;
      const dx = srcRect.left + srcRect.width * 0.5 - trayCx;
      const dy = srcRect.top + srcRect.height * 0.5 - trayCy;
      const dist = Math.hypot(dx, dy);
      if (dist > 12) {
        const nx = dx / dist;
        const ny = dy / dist;
        // Cap extreme ultrawide distances while keeping exact board origin on phones & laptops
        const launchDist = Math.min(dist, 560);
        return {
          nx,
          ny,
          startX: trayRect.width * 0.5 + nx * launchDist - D * 0.5,
          startY: trayRect.height * 0.5 + ny * launchDist - D * 0.5,
        };
      }
    }
  }

  // Deterministic tabletop fallback when DOM isn't mounted yet (e.g., first frame entering battle)
  const w = dims.w;
  const h = dims.h;
  const makeFallback = (nx, ny, dist) => {
    const len = Math.hypot(nx, ny) || 1;
    const ux = nx / len;
    const uy = ny / len;
    return {
      nx: ux,
      ny: uy,
      startX: w * 0.5 + ux * dist - D * 0.5,
      startY: h * 0.5 + uy * dist - D * 0.5,
    };
  };

  if (key === 'danger') {
    return isMobile ? makeFallback(0, -1, h * 0.5 + 115) : makeFallback(-1, 0, w * 0.5 + 185);
  }
  if (typeof playerIndex === 'number' && ui.state?.players?.length) {
    const n = ui.state.players.length;
    if (playerIndex === ui.mySeatIndex) {
      return isMobile ? makeFallback(0, 1, h * 0.5 + 125) : makeFallback(-0.45, 0.89, 280);
    }
    const off = (playerIndex - ui.mySeatIndex + n) % n;
    if (n === 2) return makeFallback(0, -1, h * 0.5 + 145);
    if (off === 1) return makeFallback(-0.78, -0.62, isMobile ? 220 : 340);
    if (off === 2) return makeFallback(0, -1, isMobile ? 190 : 250);
    return makeFallback(0.78, -0.62, isMobile ? 220 : 310);
  }
  return makeFallback(1, 0, w * 0.5 + 90);
}

function generateDiceBoxTrajectories(count, w, h, existingPositions = [], origin = null) {
  const D = getDiceBoxDieSize();
  const pad = DICE_BOX_PAD;
  const minX = pad;
  const maxX = Math.max(pad + 8, w - pad - D);
  const minY = pad;
  const maxY = Math.max(pad + 8, h - pad - D);
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);

  const rawNx = origin?.nx ?? 1;
  const rawNy = origin?.ny ?? 0;
  const originLen = Math.hypot(rawNx, rawNy);
  const nx = originLen > 1e-3 ? rawNx / originLen : 1;
  const ny = originLen > 1e-3 ? rawNy / originLen : 0;
  // Travel direction into the tray (from source player's board toward center)
  const tvx = -nx;
  const tvy = -ny;

  // Keep resting spots slightly away from the entry edge so every die travels cleanly across the felt
  const entryTrimX = Math.min(28, spanX * 0.09);
  const entryTrimY = Math.min(20, spanY * 0.11);
  const scatterMinX = nx < -0.35 ? Math.min(maxX - 12, minX + entryTrimX) : minX;
  const scatterMaxX = nx > 0.35 ? Math.max(minX + 12, maxX - entryTrimX) : maxX;
  const scatterMinY = ny < -0.35 ? Math.min(maxY - 12, minY + entryTrimY) : minY;
  const scatterMaxY = ny > 0.35 ? Math.max(minY + 12, maxY - entryTrimY) : maxY;

  // 1. Pick non-overlapping random resting positions inside the felt box
  const finals = [];
  for (let i = 0; i < count; i++) {
    let chosen = null;
    for (const minDist of [D + 13, D + 7, D + 2]) {
      for (let tries = 0; tries < 75; tries++) {
        const fx = scatterMinX + Math.random() * Math.max(1, scatterMaxX - scatterMinX);
        const fy = scatterMinY + Math.random() * Math.max(1, scatterMaxY - scatterMinY);
        const ok =
          existingPositions.every(p => Math.hypot(p.fx - fx, p.fy - fy) >= minDist) &&
          finals.every(p => Math.hypot(p.fx - fx, p.fy - fy) >= minDist);
        if (ok) {
          chosen = { fx, fy };
          break;
        }
      }
      if (chosen) break;
    }
    if (!chosen) {
      const cols = Math.max(1, Math.floor((maxX - minX) / (D + 6)) + 1);
      const col = i % cols;
      const row = Math.floor(i / cols);
      const gx = clampNum(minX + col * (D + 6) + (Math.random() * 6 - 3), minX, maxX);
      const gy = clampNum(minY + row * (D + 6) + (Math.random() * 6 - 3), minY, maxY);
      chosen = { fx: gx, fy: gy };
    }
    chosen.finalRot = Math.round((Math.random() * 22 - 11) * 10) / 10;
    finals.push(chosen);
  }

  // Rim entry & felt touchdown geometry (in die top-left coords)
  const ocx = (w - D) * 0.5;
  const ocy = (h - D) * 0.5;
  const ohx = (w + D) * 0.5;
  const ohy = (h + D) * 0.5;
  const tEdgeX = Math.abs(nx) > 1e-4 ? ohx / Math.abs(nx) : Infinity;
  const tEdgeY = Math.abs(ny) > 1e-4 ? ohy / Math.abs(ny) : Infinity;
  const hitHorizRail = tEdgeY <= tEdgeX;
  const tEdge = Math.min(tEdgeX, tEdgeY);
  const edgeAnchorX = ocx + nx * tEdge;
  const edgeAnchorY = ocy + ny * tEdge;
  const railTanX = hitHorizRail ? 1 : 0;
  const railTanY = hitHorizRail ? 0 : 1;
  const maxLandSpread = hitHorizRail ? Math.min(spanX * 0.30, 115) : Math.min(spanY * 0.32, 64);

  // Inner felt entry anchor (just inside the rim along the throw direction)
  const innerCx = (minX + maxX) * 0.5;
  const innerCy = (minY + maxY) * 0.5;
  const innerHx = spanX * 0.5;
  const innerHy = spanY * 0.5;
  const tInX = Math.abs(nx) > 1e-4 ? innerHx / Math.abs(nx) : Infinity;
  const tInY = Math.abs(ny) > 1e-4 ? innerHy / Math.abs(ny) : Infinity;
  const tIn = Math.min(tInX, tInY);
  const innerRimX = innerCx + nx * tIn;
  const innerRimY = innerCy + ny * tIn;

  // Board launch anchor (actual player board center if provided, else outside rim)
  const hasExplicitStart = Number.isFinite(origin?.startX) && Number.isFinite(origin?.startY);
  const boardAnchorX = hasExplicitStart ? origin.startX : edgeAnchorX + nx * 70;
  const boardAnchorY = hasExplicitStart ? origin.startY : edgeAnchorY + ny * 70;
  const handPerpX = -ny;
  const handPerpY = nx;

  const xMargin = Math.min(18, spanX * 0.12);
  const yMargin = Math.min(12, spanY * 0.10);
  const WALL_DEFS = {
    left: { nx: -1, ny: 0, isX: true, val: minX },
    right: { nx: 1, ny: 0, isX: true, val: maxX },
    top: { nx: 0, ny: -1, isX: false, val: minY },
    bottom: { nx: 0, ny: 1, isX: false, val: maxY },
  };
  const ALL_WALLS = ['left', 'right', 'top', 'bottom'];

  // Rank cushions for bounce #1: prefer far walls directly ahead of throw, never the entry wall behind the die
  const firstWallPool = [];
  for (const wall of ALL_WALLS) {
    const wd = WALL_DEFS[wall];
    const fwdDot = tvx * wd.nx + tvy * wd.ny;
    if (fwdDot >= -0.22) {
      const weight = fwdDot > 0.35 ? 3 : 1;
      for (let k = 0; k < weight; k++) firstWallPool.push(wall);
    }
  }
  if (firstWallPool.length === 0) firstWallPool.push('left', 'top', 'bottom');

  function pickNextWall(prevWall) {
    const prevDef = WALL_DEFS[prevWall];
    const pool = [];
    for (const wall of ALL_WALLS) {
      if (wall === prevWall) continue;
      const wd = WALL_DEFS[wall];
      const isPerp = wd.isX !== prevDef.isX;
      const weight = isPerp ? 2 : 1;
      for (let k = 0; k < weight; k++) pool.push(wall);
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function reflectOnWall(p0, p1, wall, jitterFrac = 0) {
    const wd = WALL_DEFS[wall];
    if (wd.isX) {
      const wx = wd.val;
      const mirrorX = 2 * wx - p1.x;
      const denom = mirrorX - p0.x;
      let by = Math.abs(denom) > 1 ? p0.y + ((wx - p0.x) / denom) * (p1.y - p0.y) : (p0.y + p1.y) * 0.5;
      if (jitterFrac) by += (Math.random() * 2 - 1) * spanY * jitterFrac;
      by = clampNum(by, minY + yMargin, maxY - yMargin);
      return { x: wx, y: by, wall };
    }
    const wy = wd.val;
    const mirrorY = 2 * wy - p1.y;
    const denom = mirrorY - p0.y;
    let bx = Math.abs(denom) > 1 ? p0.x + ((wy - p0.y) / denom) * (p1.x - p0.x) : (p0.x + p1.x) * 0.5;
    if (jitterFrac) bx += (Math.random() * 2 - 1) * spanX * jitterFrac;
    bx = clampNum(bx, minX + xMargin, maxX - xMargin);
    return { x: bx, y: wy, wall };
  }

  function projectToWall(p0, dirX, dirY, wall) {
    const wd = WALL_DEFS[wall];
    const spreadAng = (Math.random() * 2 - 1) * 0.44;
    const ca = Math.cos(spreadAng);
    const sa = Math.sin(spreadAng);
    const rx = dirX * ca - dirY * sa;
    const ry = dirX * sa + dirY * ca;
    if (wd.isX) {
      const wx = wd.val;
      let by;
      if (Math.abs(rx) > 0.12 && (wx - p0.x) * rx > 0) {
        const t = (wx - p0.x) / rx;
        by = p0.y + ry * t;
      } else {
        by = minY + spanY * (0.18 + Math.random() * 0.64);
      }
      return { x: wx, y: clampNum(by, minY + yMargin, maxY - yMargin), wall };
    }
    const wy = wd.val;
    let bx;
    if (Math.abs(ry) > 0.12 && (wy - p0.y) * ry > 0) {
      const t = (wy - p0.y) / ry;
      bx = p0.x + rx * t;
    } else {
      bx = minX + spanX * (0.18 + Math.random() * 0.64);
    }
    return { x: clampNum(bx, minX + xMargin, maxX - xMargin), y: wy, wall };
  }

  // 2. Build a two-phase throw: airborne toss from rolling player's board over the rim -> felt touchdown -> 1..3 cushion rebounds
  return finals.map(({ fx, fy, finalRot }, idx) => {
    const bounces = 1 + Math.floor(Math.random() * 3); // 1, 2, or 3 wall bounces
    const handFrac = count > 1 ? ((idx + 0.5) / count) * 2 - 1 : 0;

    // Cohesive handful lift-off centered on the rolling player's board
    const handLateral = handFrac * 20 + (Math.random() * 14 - 7);
    const handDepth = Math.random() * 22 - 11;
    const sx = boardAnchorX + handPerpX * handLateral + nx * handDepth;
    const sy = boardAnchorY + handPerpY * handLateral + ny * handDepth;

    // First felt touchdown inside the entry side of the green felt
    const landSpread = (handFrac * 0.62 + (Math.random() * 0.56 - 0.28)) * maxLandSpread;
    const inDepth = (0.16 + Math.random() * 0.16) * Math.min(spanX, spanY);
    const landX = clampNum(innerRimX + railTanX * landSpread + tvx * inDepth, minX + xMargin * 0.5, maxX - xMargin * 0.5);
    const landY = clampNum(innerRimY + railTanY * landSpread + tvy * inDepth, minY + yMargin * 0.5, maxY - yMargin * 0.5);

    const startPt = { x: sx, y: sy, wall: null };
    const landPt = { x: landX, y: landY, wall: 'felt' };
    const endPt = { x: fx, y: fy, wall: null };
    const waypoints = [startPt, landPt];

    const wallSeq = [firstWallPool[Math.floor(Math.random() * firstWallPool.length)]];
    for (let b = 1; b < bounces; b++) {
      wallSeq.push(pickNextWall(wallSeq[b - 1]));
    }

    // Incoming velocity on the felt right after touchdown
    const airDx = landX - sx;
    const airDy = landY - sy;
    const airDist = Math.hypot(airDx, airDy);
    const feltVx = airDist > 1 ? airDx / airDist : tvx;
    const feltVy = airDist > 1 ? airDy / airDist : tvy;

    if (bounces === 1) {
      waypoints.push(reflectOnWall(landPt, endPt, wallSeq[0], 0));
    } else {
      let curPt = landPt;
      let curVx = feltVx;
      let curVy = feltVy;
      for (let b = 0; b < bounces; b++) {
        const wall = wallSeq[b];
        const nextPt =
          b === bounces - 1
            ? reflectOnWall(curPt, endPt, wall, 0.08)
            : projectToWall(curPt, curVx, curVy, wall);
        waypoints.push(nextPt);
        const segDx = nextPt.x - curPt.x;
        const segDy = nextPt.y - curPt.y;
        const segLen = Math.hypot(segDx, segDy) || 1;
        curVx = segDx / segLen;
        curVy = segDy / segLen;
        if (WALL_DEFS[wall].isX) curVx = -curVx;
        else curVy = -curVy;
        curPt = nextPt;
      }
    }

    waypoints.push(endPt);

    const cumDist = [0];
    const cumRx = [0];
    const cumRy = [0];
    let totalDist = 0;
    const degPerPx = (360 / (4 * D)) * 1.18;
    for (let k = 1; k < waypoints.length; k++) {
      const dx = waypoints[k].x - waypoints[k - 1].x;
      const dy = waypoints[k].y - waypoints[k - 1].y;
      const dSeg = Math.hypot(dx, dy);
      totalDist += dSeg;
      cumDist.push(totalDist);
      // Airborne segment spins briskly (~0.75x surface roll rate); felt segments roll without slipping
      const spinMul = k === 1 ? 0.72 : 1.0;
      cumRy.push(cumRy[k - 1] + dx * degPerPx * spinMul);
      cumRx.push(cumRx[k - 1] - dy * degPerPx * spinMul);
    }

    const rawEndRx = cumRx[cumRx.length - 1];
    const rawEndRy = cumRy[cumRy.length - 1];
    const vertDominant = Math.abs(tvy) > Math.abs(tvx);
    const minRxDeg = vertDominant ? 720 : 360;
    const minRyDeg = vertDominant ? 360 : 720;
    const naturalSignX = Math.abs(tvy) > 0.15 ? (tvy < 0 ? 1 : -1) : Math.random() < 0.5 ? -1 : 1;
    const naturalSignY = Math.abs(tvx) > 0.15 ? (tvx > 0 ? 1 : -1) : Math.random() < 0.5 ? -1 : 1;

    let targetEndRx = Math.round(rawEndRx / 360) * 360;
    if (Math.abs(targetEndRx) < minRxDeg) targetEndRx = naturalSignX * minRxDeg;
    let targetEndRy = Math.round(rawEndRy / 360) * 360;
    if (Math.abs(targetEndRy) < minRyDeg) targetEndRy = naturalSignY * minRyDeg;

    const corrRx = targetEndRx - rawEndRx;
    const corrRy = targetEndRy - rawEndRy;

    const spinSign = Math.random() < 0.5 ? -1 : 1;
    const totalYawDeg = spinSign * (120 + bounces * 45 + Math.random() * 95);
    const wobbleSign = Math.random() < 0.5 ? -1 : 1;

    const airFrac = clampNum(0.24 + (airDist / 900) * 0.12, 0.24, 0.36);
    const peakHopZ = clampNum(64 + airDist * 0.085, 68, 108);

    return {
      fx,
      fy,
      finalRot,
      bounces,
      waypoints,
      cumDist,
      cumRx,
      cumRy,
      corrRx,
      corrRy,
      totalDist: Math.max(1, totalDist),
      airDist: Math.max(1, cumDist[1]),
      rollDist: Math.max(1, totalDist - cumDist[1]),
      airFrac,
      peakHopZ,
      totalYawDeg,
      wobbleSign,
      bouncedIdx: 0,
      feltBounceIdx: 0,
      lastBounceMs: -999,
      refW: w,
      refH: h,
    };
  });
}

function getDieCubeFaces(color, topFace) {
  const def = DICE_DEFS[color] || DICE_DEFS.black;
  const pool = [...(def.faces || ['blank', 'blank', 'blank', 'hit', 'hit', 'block'])];
  const idx = pool.indexOf(topFace);
  if (idx >= 0) pool.splice(idx, 1);
  else pool.pop();
  return {
    top: topFace,
    bottom: pool[0] || 'blank',
    right: pool[1] || 'blank',
    left: pool[2] || 'blank',
    front: pool[3] || 'blank',
    back: pool[4] || 'blank',
  };
}

function sampleDiceHopHeight(rollT, bounces) {
  // Post-touchdown felt micro-bounces (rollT in 0..1 after initial felt landing)
  if (rollT <= 0.34) {
    const p = rollT / 0.34;
    return 4 * p * (1 - p) * (20 + bounces * 2.4);
  }
  if (rollT <= 0.64) {
    const p = (rollT - 0.34) / 0.30;
    return 4 * p * (1 - p) * (9.5 + bounces * 1.1);
  }
  if (rollT <= 0.85) {
    const p = (rollT - 0.64) / 0.21;
    return 4 * p * (1 - p) * 3.6;
  }
  return 0;
}

function formatDieRotorTransform(yaw, rx, ry, hopZ = 0) {
  const zExpr = hopZ > 0.05 ? `calc(var(--die-half, 20px) + ${hopZ.toFixed(1)}px)` : `var(--die-half, 20px)`;
  return `translate3d(0,0,${zExpr}) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) rotateZ(${yaw.toFixed(1)}deg)`;
}

function formatDieShadowTransform(yaw, hopZ = 0) {
  const sx = 2.2 + hopZ * 0.32;
  const sy = 3.5 + hopZ * 0.42;
  const sc = 1 + hopZ * 0.008;
  return `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) rotateZ(${yaw.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
}

function formatDieShadowOpacity(hopZ = 0) {
  return clampNum(0.58 - hopZ * 0.0072, 0.2, 0.58).toFixed(2);
}

function render3dDieFacesHtml(color, topFace, { rerolled = false, bonusFromBlueMage = false } = {}) {
  const faces = getDieCubeFaces(color, topFace);
  const renderSideFace = (cls, f) => `
    <div class="die-3d-face ${cls}">
      <span class="die-side-icon">${diceFaceIcon(f)}</span>
      <span class="die-side-text">${diceFaceLabel(f)}</span>
    </div>
  `;
  return `
    <div class="die-3d-face face-top">
      ${rerolled ? `<span class="die-reroll-badge" title="Rerolled by Infinite Purity">↻</span>` : ''}
      ${bonusFromBlueMage ? `<span class="die-bonus-badge" title="Additional Blue die from Mystic">✦</span>` : ''}
      <span class="die-face-icon">${diceFaceIcon(faces.top)}</span>
      <span class="die-face-text">${diceFaceLabel(faces.top)}</span>
    </div>
    ${renderSideFace('face-bottom', faces.bottom)}
    ${renderSideFace('face-right', faces.right)}
    ${renderSideFace('face-left', faces.left)}
    ${renderSideFace('face-front', faces.front)}
    ${renderSideFace('face-back', faces.back)}
  `;
}

function scaleBoxCoord(x, y, refW, refH, liveW, liveH) {
  if (!liveW || !liveH || (Math.abs(liveW - refW) < 4 && Math.abs(liveH - refH) < 4)) {
    return { x, y };
  }
  const D = getDiceBoxDieSize();
  const pad = DICE_BOX_PAD;
  const refSpanX = Math.max(1, refW - 2 * pad - D);
  const refSpanY = Math.max(1, refH - 2 * pad - D);
  const liveSpanX = Math.max(1, liveW - 2 * pad - D);
  const liveSpanY = Math.max(1, liveH - 2 * pad - D);
  const nx = (x - pad) / refSpanX;
  const ny = (y - pad) / refSpanY;
  return {
    x: pad + nx * liveSpanX,
    y: pad + ny * liveSpanY,
  };
}

function sampleDiceBoxPose(meta, elapsed, liveW, liveH) {
  const b = meta.box;
  if (!b) return null;
  const localT = (elapsed - meta.delayMs) / meta.durationMs;
  if (localT <= 0) {
    const startPt = scaleBoxCoord(b.waypoints[0].x, b.waypoints[0].y, b.refW, b.refH, liveW, liveH);
    return {
      x: startPt.x,
      y: startPt.y,
      yaw: b.finalRot - b.totalYawDeg,
      rx: 0,
      ry: 0,
      hopZ: 18,
      opacity: 0,
      u: 0,
      segIdx: 0,
    };
  }
  if (localT >= 1 || meta.landed) {
    const endPt = scaleBoxCoord(b.fx, b.fy, b.refW, b.refH, liveW, liveH);
    return {
      x: endPt.x,
      y: endPt.y,
      yaw: b.finalRot,
      rx: 0,
      ry: 0,
      hopZ: 0,
      opacity: 1,
      u: 1,
      segIdx: b.bounces,
    };
  }

  const airFrac = b.airFrac || 0.28;
  const airDist = b.airDist || b.cumDist[1] || 1;
  const rollDist = b.rollDist || Math.max(1, b.totalDist - airDist);
  const peakHopZ = b.peakHopZ || 82;

  let rawX;
  let rawY;
  let segRx;
  let segRy;
  let uRot;
  let hopZ;
  let wallBounceIdx = 0;

  if (localT <= airFrac) {
    // Phase 1: Airborne toss from the rolling player's board arcing high over the wooden tray rim
    const a = localT / airFrac;
    const ae = a * (1.08 - 0.08 * a);
    const p0 = b.waypoints[0];
    const p1 = b.waypoints[1];
    rawX = p0.x + (p1.x - p0.x) * ae;
    rawY = p0.y + (p1.y - p0.y) * ae;
    segRx = b.cumRx[0] + (b.cumRx[1] - b.cumRx[0]) * ae;
    segRy = b.cumRy[0] + (b.cumRy[1] - b.cumRy[0]) * ae;
    uRot = (ae * airDist) / b.totalDist;
    // Parabolic rim-clearing arc: lifts off board at 18px, peaks over the wood rim, lands cleanly at 0
    hopZ = (1 - a) * (18 * (1 - a) + 4 * peakHopZ * a);
    wallBounceIdx = 0;
  } else {
    // Phase 2: Felt touchdown, rapid deceleration, wooden cushion rebounds, and settle wobble
    const rt = clampNum((localT - airFrac) / Math.max(0.01, 1 - airFrac), 0, 1);
    const uRoll = 1 - Math.pow(1 - rt, 2.25);
    const targetD = airDist + uRoll * rollDist;
    let segIdx = 2;
    while (segIdx < b.cumDist.length - 1 && b.cumDist[segIdx] < targetD) {
      segIdx++;
    }
    const segStartD = b.cumDist[segIdx - 1];
    const segLen = Math.max(0.001, b.cumDist[segIdx] - segStartD);
    const segFrac = clampNum((targetD - segStartD) / segLen, 0, 1);
    const p0 = b.waypoints[segIdx - 1];
    const p1 = b.waypoints[segIdx];
    rawX = p0.x + (p1.x - p0.x) * segFrac;
    rawY = p0.y + (p1.y - p0.y) * segFrac;
    segRx = b.cumRx[segIdx - 1] + (b.cumRx[segIdx] - b.cumRx[segIdx - 1]) * segFrac;
    segRy = b.cumRy[segIdx - 1] + (b.cumRy[segIdx] - b.cumRy[segIdx - 1]) * segFrac;
    uRot = targetD / b.totalDist;
    const bounceAge = elapsed - b.lastBounceMs;
    const wallKickZ = bounceAge >= 0 && bounceAge < 115 ? Math.sin((bounceAge / 115) * Math.PI) * 9 : 0;
    hopZ = sampleDiceHopHeight(rt, b.bounces) + wallKickZ;
    // Number of wooden rim cushions passed so far (segIdx=2 is felt->wall1, segIdx=3 is wall1->wall2, ...)
    wallBounceIdx = Math.max(0, segIdx - 2);
  }

  const scaled = scaleBoxCoord(rawX, rawY, b.refW, b.refH, liveW, liveH);
  let rx = segRx + uRot * b.corrRx;
  let ry = segRy + uRot * b.corrRy;
  if (localT > 0.88) {
    const wt = (localT - 0.88) / 0.12;
    const wobble = Math.sin(wt * Math.PI * 2) * (1 - wt) * 6.5 * b.wobbleSign;
    rx += wobble;
    ry -= wobble * 0.7;
  }

  const yaw = b.finalRot - (1 - uRot) * b.totalYawDeg;
  const opacity = clampNum(localT * 18, 0.28, 1);

  return { x: scaled.x, y: scaled.y, yaw, rx, ry, hopZ, opacity, u: uRot, segIdx: wallBounceIdx };
}

function startDiceAnimation(key, rollId, dice, origin = null) {
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const isDiceBox = key === 'danger' || key === 'attack';
  const now = performance.now();

  let boxTrajs = null;
  let dims = null;
  if (isDiceBox) {
    dims = measureDiceBoxDims();
    boxTrajs = generateDiceBoxTrajectories(dice.length, dims.w, dims.h, [], origin);
    ui.diceAnim.settledLayouts[`${key}:${rollId}`] = {
      refW: dims.w,
      refH: dims.h,
      positions: boxTrajs.map(t => ({ fx: t.fx, fy: t.fy, finalRot: t.finalRot, bounces: t.bounces })),
    };
  }

  const baseDur = reduced ? 110 : isDiceBox ? (isFast ? 450 : 880) : isFast ? 320 : 620;
  const stagger = reduced ? 0 : isDiceBox ? (isFast ? 28 : 55) : isFast ? 28 : 58;

  let maxEndMs = now;
  const meta = dice.map((d, idx) => {
    const dir = idx % 2 === 0 ? -1 : 1;
    const rotStart = dir * (175 + ((idx * 67 + rollId * 29) % 95));
    const rotMid = -Math.round(rotStart * 0.36);
    const rotHop = Math.round(rotStart * 0.16);
    const xStart = dir * (14 + ((idx * 11 + rollId * 7) % 18));
    const delayMs = Math.min(idx * stagger, isFast ? 140 : 260);
    const box = boxTrajs ? boxTrajs[idx] : null;
    const bounceExtra = !reduced && box ? box.bounces * (isFast ? 56 : 96) : 0;
    const durationMs = baseDur + bounceExtra + (reduced ? 0 : ((idx * 37 + rollId * 13) % 70));
    const endMs = now + delayMs + durationMs;
    if (endMs > maxEndMs) maxEndMs = endMs;
    return {
      delayMs,
      durationMs,
      rotStart,
      rotMid,
      rotHop,
      xStart,
      box,
      distinctFaces: getDistinctFacesForColor(d.color),
      lastStep: -1,
      landed: false,
    };
  });

  ui.diceAnim.active[key] = {
    rollId,
    isDiceBox,
    startMs: now,
    dice: dice.map(d => ({ ...d })),
    meta,
    inContact: new Set(),
    pairLastClackMs: new Map(),
  };
  sfx.diceRoll(dice.length, isFast);
  ensureDiceAnimLoop();
  return maxEndMs;
}

function appendBonusDiceAnimation(key, rollId, dice, startIdx, origin = null) {
  const newCount = Math.max(0, dice.length - startIdx);
  if (newCount === 0) return;
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const now = performance.now();
  const dims = measureDiceBoxDims();
  const layoutKey = `${key}:${rollId}`;
  const prevLayout = ui.diceAnim.settledLayouts[layoutKey];
  const existingPositions = prevLayout ? prevLayout.positions.slice(0, startIdx) : [];
  const scaledExisting = existingPositions.map(p => {
    const sc = scaleBoxCoord(p.fx, p.fy, prevLayout?.refW || dims.w, prevLayout?.refH || dims.h, dims.w, dims.h);
    return { fx: sc.x, fy: sc.y, finalRot: p.finalRot, bounces: p.bounces };
  });
  const newTrajs = generateDiceBoxTrajectories(newCount, dims.w, dims.h, scaledExisting, origin);

  ui.diceAnim.settledLayouts[layoutKey] = {
    refW: dims.w,
    refH: dims.h,
    positions: [
      ...scaledExisting,
      ...newTrajs.map(t => ({ fx: t.fx, fy: t.fy, finalRot: t.finalRot, bounces: t.bounces })),
    ],
  };

  const baseDur = reduced ? 110 : isFast ? 400 : 760;
  const stagger = reduced ? 0 : isFast ? 28 : 56;
  const meta = dice.map((d, idx) => {
    if (idx < startIdx) {
      const pos = scaledExisting[idx];
      return {
        delayMs: 0,
        durationMs: 0,
        rotStart: 0,
        rotMid: 0,
        rotHop: 0,
        xStart: 0,
        box: pos ? { fx: pos.fx, fy: pos.fy, finalRot: pos.finalRot, bounces: 0, refW: dims.w, refH: dims.h } : null,
        distinctFaces: getDistinctFacesForColor(d.color),
        lastStep: 99,
        landed: true,
      };
    }
    const localIdx = idx - startIdx;
    const box = newTrajs[localIdx] || null;
    const bounceExtra = !reduced && box ? box.bounces * (isFast ? 58 : 102) : 0;
    const durationMs = baseDur + bounceExtra;
    return {
      delayMs: localIdx * stagger,
      durationMs,
      rotStart: 180,
      rotMid: -60,
      rotHop: 25,
      xStart: 14,
      box,
      distinctFaces: getDistinctFacesForColor(d.color),
      lastStep: -1,
      landed: false,
    };
  });

  ui.diceAnim.active[key] = {
    rollId,
    isDiceBox: true,
    startMs: now,
    dice: dice.map(d => ({ ...d })),
    meta,
    inContact: new Set(),
    pairLastClackMs: new Map(),
  };
  sfx.diceRoll(newCount, isFast);
  ensureDiceAnimLoop();
}

function getRemainingBattleDiceAnimMs() {
  const now = performance.now();
  let maxRem = 0;
  for (const key of ['danger', 'attack']) {
    const anim = ui.diceAnim.active[key];
    if (!anim) continue;
    for (const m of anim.meta) {
      if (m.landed) continue;
      const rem = anim.startMs + m.delayMs + m.durationMs - now;
      if (rem > maxRem) maxRem = rem;
    }
  }
  const db = ui.diceAnim.dragonBreathAnim;
  if (db) {
    for (const st of db.steps) {
      if (st.landed) continue;
      const rem = st.landAtMs - now;
      if (rem > maxRem) maxRem = rem;
    }
  }
  const ds = ui.diceAnim.dangerSpecialAnim;
  if (ds) {
    const remEnd = (ds.endAtMs || 0) - now;
    if (remEnd > maxRem) maxRem = remEnd;
    for (const st of ds.steps || []) {
      if (st.landed) continue;
      const rem = st.landAtMs - now;
      if (rem > maxRem) maxRem = rem;
    }
  }
  const ia = ui.diceAnim.injuryAnim;
  if (ia) {
    for (const st of ia.steps) {
      if (st.landed) continue;
      const rem = st.landAtMs - now;
      if (rem > maxRem) maxRem = rem;
    }
  }
  const ra = ui.diceAnim.resolveAnim;
  if (ra) {
    for (const st of ra.steps) {
      if (st.landed) continue;
      const rem = st.landAtMs - now;
      if (rem > maxRem) maxRem = rem;
    }
  }
  return maxRem;
}

function syncDiceAnimationsBeforeRender() {
  const s = ui.state;
  const b = s.battle;
  const da = ui.diceAnim;
  const now = performance.now();

  for (const [seq, exp] of da.recentModSeqs.entries()) {
    if (exp <= now) da.recentModSeqs.delete(seq);
  }

  if (s.phase === 'battle' && b && b.dangerRollId && b.redDice.length > 0) {
    if (da.seenDangerRollId !== b.dangerRollId) {
      da.seenDangerRollId = b.dangerRollId;
      const isPuritySpecial =
        s.lastEnemyDangerSpecial?.kind === 'infinite_purity' &&
        s.lastEnemyDangerSpecial.rollId === b.dangerRollId &&
        s.lastEnemyDangerSpecial.specialId !== da.seenDangerSpecialId &&
        Array.isArray(s.lastEnemyDangerSpecial.initialRedDice);
      const initialDangerDice = isPuritySpecial ? s.lastEnemyDangerSpecial.initialRedDice : b.redDice;
      const dangerEndMs = startDiceAnimation('danger', b.dangerRollId, initialDangerDice, getDiceRollOrigin('danger'));
      const beatMs = prefersReducedMotion() ? 40 : ui.botSpeed === 'fast' ? 75 : 120;
      let afterDangerMs = dangerEndMs;
      if (
        s.lastRedDragonBreath?.breathId &&
        s.lastRedDragonBreath.rollId === b.dangerRollId &&
        s.lastRedDragonBreath.breathId !== da.seenDragonBreathId &&
        ui.activeModal !== 'setup'
      ) {
        da.seenDragonBreathId = s.lastRedDragonBreath.breathId;
        afterDangerMs = startDragonBreathAnim(s.lastRedDragonBreath, dangerEndMs + beatMs);
      }
      if (
        s.lastEnemyDangerSpecial?.specialId &&
        s.lastEnemyDangerSpecial.rollId === b.dangerRollId &&
        s.lastEnemyDangerSpecial.specialId !== da.seenDangerSpecialId &&
        ui.activeModal !== 'setup'
      ) {
        da.seenDangerSpecialId = s.lastEnemyDangerSpecial.specialId;
        afterDangerMs = startDangerSpecialAnim(s.lastEnemyDangerSpecial, afterDangerMs + beatMs);
      }
      if (b.injuryAssignments?.length > 0 && b.substep === 'attacker_prep') {
        startInjuryAssignmentAnim(b.dangerRollId, b.injuryAssignments, afterDangerMs + beatMs);
      } else {
        cancelInjuryAnim();
      }
    }
  } else {
    delete da.active.danger;
    cancelInjuryAnim();
    if (!b) da.seenDangerRollId = null;
  }

  // Fallback: trigger Red Dragon Fire Breath even if it caused a party K.O. or arrived outside the danger roll frame
  if (!s.lastRedDragonBreath) {
    da.seenDragonBreathId = null;
  } else if (
    s.lastRedDragonBreath.breathId &&
    s.lastRedDragonBreath.breathId !== da.seenDragonBreathId &&
    ui.activeModal !== 'setup'
  ) {
    da.seenDragonBreathId = s.lastRedDragonBreath.breathId;
    startDragonBreathAnim(s.lastRedDragonBreath, now + 60);
  }

  // Fallback for other Danger Specials
  if (!s.lastEnemyDangerSpecial) {
    da.seenDangerSpecialId = null;
  } else if (
    s.lastEnemyDangerSpecial.specialId &&
    s.lastEnemyDangerSpecial.specialId !== da.seenDangerSpecialId &&
    ui.activeModal !== 'setup'
  ) {
    da.seenDangerSpecialId = s.lastEnemyDangerSpecial.specialId;
    startDangerSpecialAnim(s.lastEnemyDangerSpecial, now + 60);
  }

  // Trigger queued Tier 2 & 3 Enemy FX (HP-Loss Favor shifts, Rabbit heal, Light blessings, Enemy recruit)
  if (Array.isArray(s.enemyFxQueue)) {
    for (const fx of s.enemyFxQueue) {
      if (!fx?.fxId || da.seenEnemyFxIds.has(fx.fxId)) continue;
      da.seenEnemyFxIds.add(fx.fxId);
      if (ui.activeModal !== 'setup') {
        startEnemyFxAnim(fx);
      }
    }
  }

  // If the player moved on (rolled attack / modified injuries early / left battle), snap injury animation cleanly
  if (da.injuryAnim) {
    const invalidBattle = s.phase !== 'battle' || !b || b.substep !== 'attacker_prep' || b.dangerRollId !== da.injuryAnim.rollId;
    const injuriesAltered =
      Boolean(b?.initialInjuries) &&
      b.pendingInjuries.some((val, i) => val !== (b.initialInjuries[i] || 0));
    if (invalidBattle || injuriesAltered) {
      cancelInjuryAnim();
    }
  }

  if (s.phase === 'battle' && b && b.lastRoll?.rollId && b.lastRoll.dice?.length > 0) {
    const attackOrigin = getDiceRollOrigin('attack', b.lastRoll.playerIndex);
    if (da.seenAttackRollId !== b.lastRoll.rollId) {
      da.seenAttackRollId = b.lastRoll.rollId;
      da.seenExtraRollId = b.lastRoll.extraRollId || null;
      startDiceAnimation('attack', b.lastRoll.rollId, b.lastRoll.dice, attackOrigin);
    } else if (b.lastRoll.extraRollId && da.seenExtraRollId !== b.lastRoll.extraRollId) {
      da.seenExtraRollId = b.lastRoll.extraRollId;
      appendBonusDiceAnimation(
        'attack',
        b.lastRoll.rollId,
        b.lastRoll.dice,
        typeof b.lastRoll.extraRollStartIdx === 'number' ? b.lastRoll.extraRollStartIdx : b.lastRoll.dice.length - 1,
        attackOrigin
      );
    }
    for (const d of b.lastRoll.dice) {
      if (d.modSeq && !da.seenModSeqs.has(d.modSeq)) {
        da.seenModSeqs.add(d.modSeq);
        da.recentModSeqs.set(d.modSeq, now + 460);
        da.glHoldUntilMs = Math.max(da.glHoldUntilMs || 0, now + 500);
        ensureDiceAnimLoop();
        sfx.loadedDieFlip();
      }
    }
  } else {
    delete da.active.attack;
    if (!b) {
      da.seenAttackRollId = null;
      da.seenExtraRollId = null;
    }
  }

  if (!s.lastResolvedAttack) {
    da.seenResolveAttackId = null;
  } else if (s.lastResolvedAttack.resolveId && s.lastResolvedAttack.resolveId !== da.seenResolveAttackId) {
    da.seenResolveAttackId = s.lastResolvedAttack.resolveId;
    if (ui.activeModal !== 'setup') {
      startAttackResolveAnim(s.lastResolvedAttack);
    }
  }

  if (!s.lastDiceEvent) {
    da.seenEventRollId = null;
  } else if (s.lastDiceEvent.rollId && s.lastDiceEvent.rollId !== da.seenEventRollId) {
    da.seenEventRollId = s.lastDiceEvent.rollId;
    da.eventToast = s.lastDiceEvent;
    startDiceAnimation('event', s.lastDiceEvent.rollId, s.lastDiceEvent.dice || []);
    const toastMs = ui.botSpeed === 'fast' ? 1400 : 2800;
    startDiceEventToastTimer(s.lastDiceEvent.rollId, toastMs);
  }
}

function startDiceEventToastTimer(toastRollId, delayMs) {
  const da = ui.diceAnim;
  if (!da) return;
  if (da.eventToastTimer) {
    clearTimeout(da.eventToastTimer);
    da.eventToastTimer = null;
  }
  const safeMs = Math.max(250, delayMs || 1800);
  da.eventToastRemainingMs = safeMs;
  if (ui.paused) {
    da.eventToastEndsAt = 0;
    return;
  }
  da.eventToastEndsAt = Date.now() + safeMs;
  da.eventToastTimer = setTimeout(() => {
    da.eventToastTimer = null;
    if (ui.paused) return;
    if (ui.diceAnim.eventToast?.rollId === toastRollId) {
      ui.diceAnim.eventToast = null;
      da.eventToastEndsAt = 0;
      da.eventToastRemainingMs = 0;
      delete ui.diceAnim.active.event;
      const el = appEl.querySelector('.dice-event-toast');
      if (el) el.remove();
    }
  }, safeMs);
}

function getDieRenderState(trayKey, idx, die, rollId = null) {
  const anim = ui.diceAnim.active[trayKey];
  const meta = anim?.meta?.[idx];
  const isDiceBox = trayKey === 'danger' || trayKey === 'attack';

  // Hold Infinite Purity's rerolled dice at their initial 'blank' face until the golden reroll flips them!
  let effectiveFace = die.face;
  if (trayKey === 'danger') {
    const ds = ui.diceAnim.dangerSpecialAnim;
    if (ds && ds.kind === 'infinite_purity' && ds.rerolledSet?.has(idx) && !ds.flippedSet?.has(idx)) {
      effectiveFace = ds.initialRedDice?.[idx]?.face || 'blank';
    }
  }

  if (isDiceBox) {
    const liveDims = measureDiceBoxDims();
    if (anim && meta && !meta.landed && meta.box) {
      const elapsed = performance.now() - anim.startMs;
      const pose = sampleDiceBoxPose(meta, elapsed, liveDims.w, liveDims.h);
      const zIdx = 2 + Math.round(pose.hopZ);
      return {
        rolling: true,
        face: effectiveFace,
        extraClass: 'is-box-die is-3d-die is-box-rolling',
        extraStyle: `transform:translate3d(${pose.x.toFixed(1)}px,${pose.y.toFixed(1)}px,0);opacity:${pose.opacity.toFixed(2)};z-index:${zIdx}`,
        rotorStyle: `transform:${formatDieRotorTransform(pose.yaw, pose.rx, pose.ry, pose.hopZ)}`,
        shadowStyle: `transform:${formatDieShadowTransform(pose.yaw, pose.hopZ)};opacity:${formatDieShadowOpacity(pose.hopZ)}`,
      };
    }

    // Settled scattered position inside the wooden dice box
    const layoutKey = rollId != null ? `${trayKey}:${rollId}` : anim ? `${trayKey}:${anim.rollId}` : null;
    const layout = layoutKey ? ui.diceAnim.settledLayouts[layoutKey] : null;
    const pos = layout?.positions?.[idx];
    const isModFlip = Boolean(die.modSeq && (ui.diceAnim.recentModSeqs.get(die.modSeq) || 0) > performance.now());
    if (pos) {
      const sc = scaleBoxCoord(pos.fx, pos.fy, layout.refW, layout.refH, liveDims.w, liveDims.h);
      return {
        rolling: false,
        face: effectiveFace,
        extraClass: `is-box-die is-3d-die${isModFlip ? ' die-mod-flip' : ''}`,
        extraStyle: `transform:translate3d(${sc.x.toFixed(1)}px,${sc.y.toFixed(1)}px,0);z-index:2`,
        rotorStyle: `transform:${formatDieRotorTransform(pos.finalRot, 0, 0, 0)}`,
        shadowStyle: `transform:${formatDieShadowTransform(pos.finalRot, 0)};opacity:${formatDieShadowOpacity(0)}`,
      };
    }
    return {
      rolling: false,
      face: effectiveFace,
      extraClass: `is-3d-die${isModFlip ? ' die-mod-flip' : ''}`,
      extraStyle: '',
      rotorStyle: `transform:${formatDieRotorTransform(0, 0, 0, 0)}`,
      shadowStyle: `transform:${formatDieShadowTransform(0, 0)};opacity:${formatDieShadowOpacity(0)}`,
    };
  }

  if (anim && meta && !meta.landed) {
    const elapsed = performance.now() - anim.startMs;
    const remDelay = Math.round(meta.delayMs - elapsed);
    return {
      rolling: true,
      face: effectiveFace,
      extraClass: 'is-3d-die is-rolling',
      extraStyle: `--die-dur:${meta.durationMs}ms;--die-delay:${remDelay}ms;--die-x:${meta.xStart}px;--die-rot-start:${meta.rotStart}deg;--die-rot-mid:${meta.rotMid}deg;--die-rot-hop:${meta.rotHop}deg`,
      rotorStyle: '',
      shadowStyle: '',
    };
  }

  const isModFlip = Boolean(die.modSeq && (ui.diceAnim.recentModSeqs.get(die.modSeq) || 0) > performance.now());
  return {
    rolling: false,
    face: effectiveFace,
    extraClass: `is-3d-die${isModFlip ? ' die-mod-flip' : ''}`,
    extraStyle: '',
    rotorStyle: `transform:${formatDieRotorTransform(0, 0, 0, 0)}`,
    shadowStyle: `transform:${formatDieShadowTransform(0, 0)};opacity:${formatDieShadowOpacity(0)}`,
  };
}

function pulseElementClass(el, cls, ms) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => {
    el.classList.remove(cls);
  }, ms);
}

let diceBoxGL = null;
function getDiceBoxGL() {
  if (!diceBoxGL && typeof document !== 'undefined') {
    diceBoxGL = new WebGLDiceBoxRenderer();
    diceBoxGL.onContextRestored = () => {
      syncWebGLDiceBoxFrame();
      if (appEl.querySelector('.wooden-felt-tray .dice-tray.tray-roll-prompt')) {
        ensureDiceAnimLoop();
      }
    };
  }
  return diceBoxGL;
}

function getPromptShowcaseFace(color, stepIdx) {
  const palettes = {
    red: ['injury2', 'injury', 'injury2', 'blank'],
    black: ['hit', 'block', 'hit'],
    amber: ['block', 'hit', 'block'],
    blue: ['hit', 'blank', 'hit'],
    purple: ['hit', 'hit', 'blank'],
  };
  const seq = palettes[color] || ['hit', 'block', 'hit'];
  const i = ((stepIdx % seq.length) + seq.length) % seq.length;
  return seq[i];
}

function syncWebGLRollPromptFrame(gl, tray, now) {
  const liveW = tray.clientWidth;
  const liveH = tray.clientHeight;
  if (liveW < 20 || liveH < 20) return false;

  if (!gl.attachToTray(tray)) return false;

  const promptMode = tray.dataset.rollPrompt || 'attack';
  const rawColors = (tray.dataset.promptColors || (promptMode === 'danger' ? 'red,red' : 'black,black'))
    .split(',')
    .map(c => c.trim())
    .filter(Boolean);
  const colors = [rawColors[0] || (promptMode === 'danger' ? 'red' : 'black'), rawColors[1] || rawColors[0] || (promptMode === 'danger' ? 'red' : 'black')];

  const promptKey = `${promptMode}:${tray.id || ''}`;
  if (ui.diceAnim.rollPromptKey !== promptKey || ui.diceAnim.rollPromptStartMs == null) {
    ui.diceAnim.rollPromptKey = promptKey;
    ui.diceAnim.rollPromptStartMs = now;
  }

  const DIE_FLIP_DUR = 660;
  const STAGGER = 110;
  const TOTAL_FLIP = DIE_FLIP_DUR + STAGGER; // 770ms flip sequence
  const PAUSE_DUR = 1000; // 1.0s rest pause before repeating
  const CYCLE_DUR = TOTAL_FLIP + PAUSE_DUR;

  const elapsed = Math.max(0, now - ui.diceAnim.rollPromptStartMs);
  const cycleIdx = Math.floor(elapsed / CYCLE_DUR);
  const cycleT = elapsed % CYCLE_DUR;

  const dieSize = Math.round(getDiceBoxDieSize() * 1.12);
  const gap = Math.round(dieSize * 1.62);
  const cx = liveW * 0.5;
  const baseY = Math.max(12, Math.min(liveH * 0.34 - dieSize * 0.5, liveH - dieSize - 56));
  const hovered = tray.matches(':hover');
  const accentGlow = promptMode === 'danger' ? [1.0, 0.44, 0.30] : [1.0, 0.86, 0.42];

  const items = [];
  for (let idx = 0; idx < 2; idx++) {
    const color = colors[idx];
    const baseX = cx + (idx === 0 ? -gap * 0.5 : gap * 0.5) - dieSize * 0.5;
    const baseYaw = idx === 0 ? -11 : 12;
    const localT = cycleT - idx * STAGGER;

    let x = baseX;
    let y = baseY;
    let yaw = baseYaw;
    let rx = 0;
    let ry = 0;
    let hopZ = hovered ? 3 : 0;
    let scale = hovered ? 1.05 : 1.0;
    let glowStrength = hovered ? 0.30 : 0.06;
    let faceStep = cycleIdx + idx;

    if (localT < 0) {
      // Waiting briefly for staggered flip start: still showing previous cycle's settled face
      faceStep = Math.max(0, cycleIdx - 1) + idx;
    } else if (localT < DIE_FLIP_DUR) {
      const u = localT / DIE_FLIP_DUR;
      if (u < 0.80) {
        const a = u / 0.80;
        const eased = 1 - Math.pow(1 - a, 2.35);
        hopZ = Math.sin(a * Math.PI) * 38 + (hovered ? 3 : 0);
        if (idx === 0) {
          rx = eased * 360;
          ry = Math.sin(a * Math.PI) * 34;
        } else {
          rx = -eased * 360;
          ry = eased * 360;
        }
        x += (idx === 0 ? -1 : 1) * Math.sin(a * Math.PI) * 5;
        yaw = baseYaw + (idx === 0 ? -18 : 18) * Math.sin(a * Math.PI);
        glowStrength = Math.max(glowStrength, Math.sin(a * Math.PI) * 0.24);
        if (a < 0.45) {
          faceStep = Math.max(0, cycleIdx - 1) + idx;
        }
      } else {
        // Soft felt landing bounce before the 1-second pause
        const b = (u - 0.80) / 0.20;
        hopZ = Math.sin(b * Math.PI) * 7 + (hovered ? 3 : 0);
        glowStrength = Math.max(glowStrength, Math.sin(b * Math.PI) * 0.36);
      }
    }

    const topFace = getPromptShowcaseFace(color, faceStep);
    items.push({
      x,
      y,
      hopZ,
      rx,
      ry,
      yaw,
      opacity: 1,
      scale,
      dieSize,
      color,
      faces: getDieCubeFaces(color, topFace),
      rerolled: false,
      bonusFromBlueMage: false,
      modified: false,
      glowColor: accentGlow,
      glowStrength,
    });
  }

  const ok = gl.renderFrame(liveW, liveH, items);
  if (!ok) gl.detachFromTray(tray);
  return ok;
}

function syncWebGLDiceBoxFrame(now = performance.now()) {
  const gl = getDiceBoxGL();
  if (!gl || !gl.isReady()) {
    appEl.querySelectorAll('.wooden-felt-tray .dice-tray.has-webgl-dice').forEach(el => {
      el.classList.remove('has-webgl-dice');
    });
    if (gl) gl.detachFromTray(null, { keepMounted: Boolean(gl.contextLost) });
    return false;
  }
  const s = ui.state;
  const b = s?.battle;
  if (!b || s.phase !== 'battle') {
    ui.diceAnim.rollPromptKey = null;
    ui.diceAnim.rollPromptStartMs = null;
    if (gl.inOverlay) gl.detachFromTray();
    return false;
  }

  const promptTray = appEl.querySelector('.wooden-felt-tray .dice-tray.tray-roll-prompt');
  if (promptTray) {
    return syncWebGLRollPromptFrame(gl, promptTray, now);
  }
  ui.diceAnim.rollPromptKey = null;
  ui.diceAnim.rollPromptStartMs = null;

  const tray = appEl.querySelector('.wooden-felt-tray .dice-tray.is-dice-box');
  if (!tray) {
    if (gl.inOverlay) gl.detachFromTray();
    return false;
  }

  const trayKey = tray.dataset.diceTray;
  if (trayKey !== 'danger' && trayKey !== 'attack') {
    if (gl.inOverlay) gl.detachFromTray();
    return false;
  }

  const dice = trayKey === 'danger' ? b.redDice : b.lastRoll?.dice;
  const rollId = trayKey === 'danger' ? b.dangerRollId : b.lastRoll?.rollId;
  if (!Array.isArray(dice) || dice.length === 0) {
    if (gl.inOverlay) gl.detachFromTray(tray);
    return false;
  }

  const liveW = tray.clientWidth;
  const liveH = tray.clientHeight;
  if (liveW < 20 || liveH < 20) return false;

  const anim = ui.diceAnim.active[trayKey];
  const hasRollingDice = Boolean(anim && anim.meta?.some(m => !m.landed && m.box));
  const noBlockingOverlay =
    !ui.activeModal &&
    !ui.inspectedCard &&
    !ui.storyScene &&
    !ui.mobileSheet &&
    !ui.mobileLogOpen;
  let overlayOpts = null;
  if (hasRollingDice && noBlockingOverlay && !prefersReducedMotion()) {
    const rect = tray.getBoundingClientRect();
    const vw = window.innerWidth || 0;
    const vh = window.innerHeight || 0;
    if (rect.width >= 20 && rect.height >= 20 && vw >= 40 && vh >= 40) {
      overlayOpts = { vw, vh, trayLeft: rect.left, trayTop: rect.top };
    }
  }

  const attached = overlayOpts ? gl.attachToOverlay(tray) : gl.attachToTray(tray);
  if (!attached) return false;
  const layoutKey = rollId != null ? `${trayKey}:${rollId}` : anim ? `${trayKey}:${anim.rollId}` : null;
  const layout = layoutKey ? ui.diceAnim.settledLayouts[layoutKey] : null;
  const dieSize = getDiceBoxDieSize();
  const ds = ui.diceAnim.dangerSpecialAnim;

  const items = [];
  for (let idx = 0; idx < dice.length; idx++) {
    const d = dice[idx];
    const color = trayKey === 'danger' ? 'red' : d.color || 'black';
    const meta = anim?.meta?.[idx];
    const dieEl = tray.querySelector(`[data-die-idx="${idx}"]`);

    // Hold Infinite Purity's rerolled dice on 'blank' until the golden reroll triggers
    let effectiveFace = d.face;
    if (trayKey === 'danger' && ds && ds.kind === 'infinite_purity' && ds.rerolledSet?.has(idx) && !ds.flippedSet?.has(idx)) {
      effectiveFace = ds.initialRedDice?.[idx]?.face || 'blank';
    }

    let x = 12 + idx * (dieSize + 8);
    let y = Math.max(10, (liveH - dieSize) * 0.5);
    let yaw = 0;
    let rx = 0;
    let ry = 0;
    let hopZ = 0;
    let opacity = 1;
    let scale = 1;

    if (anim && meta && !meta.landed && meta.box) {
      const elapsed = now - anim.startMs;
      const pose = sampleDiceBoxPose(meta, elapsed, liveW, liveH);
      if (pose) {
        x = pose.x;
        y = pose.y;
        yaw = pose.yaw;
        rx = pose.rx;
        ry = pose.ry;
        hopZ = pose.hopZ;
        opacity = pose.opacity;
      }
    } else if (layout?.positions?.[idx]) {
      const pos = layout.positions[idx];
      const sc = scaleBoxCoord(pos.fx, pos.fy, layout.refW, layout.refH, liveW, liveH);
      x = sc.x;
      y = sc.y;
      yaw = pos.finalRot || 0;
    }

    // Transient special glows & 3D flips (Loaded Die, Infinite Purity, landing pops, boss flares, hover)
    let glowColor = [0, 0, 0];
    let glowStrength = 0;

    const modExp = d.modSeq ? ui.diceAnim.recentModSeqs.get(d.modSeq) || 0 : 0;
    if (modExp > now) {
      const t = clampNum(1 - (modExp - now) / 460, 0, 1);
      ry += t * 360;
      hopZ += Math.sin(t * Math.PI) * 24;
      glowColor = [1.0, 0.88, 0.42];
      glowStrength = Math.sin(t * Math.PI) * 0.65;
    }

    if (dieEl) {
      if (dieEl.classList.contains('is-box-die')) {
        dieEl.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      }
      if (dieEl.classList.contains('die-purity-reroll')) {
        const st = ds?.steps?.find(s2 => s2.dieIdx === idx);
        const t = st?.flipStartMs ? clampNum((now - st.flipStartMs) / 480, 0, 1) : 0.5;
        rx += t * 360;
        ry += t * 360;
        hopZ += Math.sin(t * Math.PI) * 32;
        glowColor = [1.0, 0.92, 0.52];
        glowStrength = Math.max(glowStrength, 0.62);
      } else if (dieEl.classList.contains('die-dragon-blank-flare')) {
        glowColor = [1.0, 0.48, 0.14];
        glowStrength = Math.max(glowStrength, 0.65);
      } else if (dieEl.classList.contains('die-demon-blank-flare')) {
        glowColor = [0.76, 0.36, 1.0];
        glowStrength = Math.max(glowStrength, 0.62);
      } else if (dieEl.classList.contains('die-despot-blank-flare')) {
        glowColor = [1.0, 0.82, 0.28];
        glowStrength = Math.max(glowStrength, 0.62);
      } else if (dieEl.classList.contains('die-vizir-blank-flare')) {
        glowColor = [0.22, 0.92, 0.76];
        glowStrength = Math.max(glowStrength, 0.62);
      } else if (dieEl.classList.contains('injury-dispatch-pulse')) {
        glowColor = [1.0, 0.32, 0.32];
        glowStrength = Math.max(glowStrength, 0.65);
        scale = 1.07;
      } else if (dieEl.classList.contains('just-landed')) {
        const age = meta?.landedAtMs ? clampNum((now - meta.landedAtMs) / 380, 0, 1) : 0.4;
        const env = Math.max(0, 1 - age);
        if (effectiveFace === 'hit') {
          glowColor = [1.0, 0.86, 0.36];
          glowStrength = Math.max(glowStrength, env * 0.55);
        } else if (effectiveFace === 'block') {
          glowColor = [0.36, 0.92, 0.62];
          glowStrength = Math.max(glowStrength, env * 0.55);
        } else if (effectiveFace === 'injury2') {
          glowColor = [1.0, 0.56, 0.24];
          glowStrength = Math.max(glowStrength, env * 0.78);
        } else if (effectiveFace === 'injury') {
          glowColor = [1.0, 0.36, 0.36];
          glowStrength = Math.max(glowStrength, env * 0.58);
        }
      }
      if (dieEl.classList.contains('clickable') && dieEl.matches(':hover')) {
        glowColor = [1.0, 0.9, 0.52];
        glowStrength = Math.max(glowStrength, 0.42);
        scale = Math.max(scale, 1.06);
      }
    }

    items.push({
      x,
      y,
      hopZ,
      rx,
      ry,
      yaw,
      opacity,
      scale,
      dieSize,
      color,
      faces: getDieCubeFaces(color, effectiveFace),
      rerolled: Boolean(d.rerolled),
      bonusFromBlueMage: Boolean(d.bonusFromBlueMage),
      modified: Boolean(d.modified),
      glowColor,
      glowStrength,
    });
  }

  const ok = gl.renderFrame(liveW, liveH, items, overlayOpts);
  if (!ok) gl.detachFromTray(tray);
  return ok;
}

function ensureDiceAnimLoop() {
  if (ui.diceAnim.rafId) return;
  const tick = () => {
    const now = performance.now();
    const activeEntries = Object.entries(ui.diceAnim.active);
    const ia = ui.diceAnim.injuryAnim;
    const raCheck = ui.diceAnim.resolveAnim;
    const hasRollPrompt = Boolean(appEl.querySelector('.wooden-felt-tray .dice-tray.tray-roll-prompt'));
    const hasSpecials =
      hasRollPrompt ||
      Boolean(ui.diceAnim.dragonBreathAnim) ||
      Boolean(ui.diceAnim.dangerSpecialAnim) ||
      (ui.diceAnim.enemyFxAnims?.length || 0) > 0 ||
      now < (ui.diceAnim.glHoldUntilMs || 0);
    if (activeEntries.length === 0 && !ia && !raCheck && !hasSpecials) {
      syncWebGLDiceBoxFrame(now);
      ui.diceAnim.rafId = null;
      return;
    }

    for (const [key, anim] of activeEntries) {
      const elapsed = now - anim.startMs;
      let allLanded = true;
      const tray = appEl.querySelector(`[data-dice-tray="${key}"]`);
      const liveW = tray?.clientWidth || 0;
      const liveH = tray?.clientHeight || 0;
      const dieSize = anim.isDiceBox ? getDiceBoxDieSize() : 40;
      const framePoses = anim.isDiceBox ? new Array(anim.dice.length) : null;
      const feltIntensities = [0.88, 0.48, 0.26];

      for (let idx = 0; idx < anim.dice.length; idx++) {
        const die = anim.dice[idx];
        const meta = anim.meta[idx];
        if (meta.landed) {
          if (framePoses && meta.box) {
            const endPt = scaleBoxCoord(meta.box.fx, meta.box.fy, meta.box.refW, meta.box.refH, liveW, liveH);
            framePoses[idx] = { x: endPt.x, y: endPt.y, hopZ: 0, vx: 0, vy: 0, u: 1, opacity: 1, landed: true };
          }
          continue;
        }

        const dieEl = tray?.querySelector(`[data-die-idx="${idx}"]`);
        const rotorEl = dieEl?.querySelector('.die-3d-rotor');
        const shadowEl = dieEl?.querySelector('.die-3d-shadow');
        if (elapsed >= meta.delayMs + meta.durationMs) {
          meta.landed = true;
          meta.landedAtMs = now;
          ui.diceAnim.glHoldUntilMs = Math.max(ui.diceAnim.glHoldUntilMs || 0, now + 420);
          sfx.dieLand(die.face);
          if (framePoses && meta.box) {
            const endPt = scaleBoxCoord(meta.box.fx, meta.box.fy, meta.box.refW, meta.box.refH, liveW, liveH);
            framePoses[idx] = { x: endPt.x, y: endPt.y, hopZ: 0, vx: 0, vy: 0, u: 1, opacity: 1, landed: true };
          }
          if (dieEl) {
            const iconEl = dieEl.querySelector('.die-face-icon');
            const textEl = dieEl.querySelector('.die-face-text');
            if (iconEl) iconEl.innerHTML = diceFaceIcon(die.face);
            if (textEl) textEl.textContent = diceFaceLabel(die.face);
            if (anim.isDiceBox && meta.box) {
              const endPt = scaleBoxCoord(meta.box.fx, meta.box.fy, meta.box.refW, meta.box.refH, liveW, liveH);
              dieEl.style.transform = `translate3d(${endPt.x.toFixed(1)}px,${endPt.y.toFixed(1)}px,0)`;
              dieEl.style.opacity = '1';
              dieEl.style.zIndex = '2';
              if (rotorEl) rotorEl.style.transform = formatDieRotorTransform(meta.box.finalRot, 0, 0, 0);
              if (shadowEl) {
                shadowEl.style.transform = formatDieShadowTransform(meta.box.finalRot, 0);
                shadowEl.style.opacity = formatDieShadowOpacity(0);
              }
              dieEl.classList.remove('is-box-rolling');
              dieEl.classList.add('just-landed', `land-${die.face}`);
            } else {
              if (rotorEl) rotorEl.style.transform = formatDieRotorTransform(0, 0, 0, 0);
              if (shadowEl) {
                shadowEl.style.transform = formatDieShadowTransform(0, 0);
                shadowEl.style.opacity = formatDieShadowOpacity(0);
              }
              dieEl.classList.remove('is-rolling');
              dieEl.classList.add('just-landed', `land-${die.face}`);
            }
            setTimeout(() => {
              dieEl.classList.remove('just-landed');
            }, 380);
          }
        } else {
          allLanded = false;
          if (anim.isDiceBox && meta.box) {
            const pose = sampleDiceBoxPose(meta, elapsed, liveW, liveH);
            if (pose) {
              const pan = liveW > 0 ? clampNum(((pose.x + dieSize * 0.5) / liveW) * 0.9 - 0.45, -0.45, 0.45) : 0;

              // Wooden tray rim wall bounce SFX
              if (pose.segIdx > meta.box.bouncedIdx && pose.segIdx <= meta.box.bounces) {
                meta.box.bouncedIdx = pose.segIdx;
                meta.box.lastBounceMs = elapsed;
                const wallIntensity = clampNum(0.95 - pose.u * 0.62, 0.24, 1.0);
                sfx.dieWallBounce(wallIntensity, pan);
              }

              // Felt floor hop touchdown SFX (first thud at exact airborne touchdown airFrac, then micro-bounces)
              const localT = (elapsed - meta.delayMs) / Math.max(1, meta.durationMs);
              const airFrac = meta.box.airFrac || 0.28;
              const rollSpan = Math.max(0.01, 1 - airFrac);
              const fThresh = [airFrac, airFrac + rollSpan * 0.34, airFrac + rollSpan * 0.64];
              const fIdx = meta.box.feltBounceIdx || 0;
              if (fIdx < fThresh.length && localT >= fThresh[fIdx]) {
                meta.box.feltBounceIdx = fIdx + 1;
                sfx.dieFeltBounce(feltIntensities[fIdx], pan);
              }

              // Record live velocity & 3D position for die-to-die collision clacks
              let vx = 0;
              let vy = 0;
              if (meta._prevPose) {
                const dt = Math.max(4, now - meta._prevPose.t);
                vx = (pose.x - meta._prevPose.x) / dt;
                vy = (pose.y - meta._prevPose.y) / dt;
              }
              meta._prevPose = { x: pose.x, y: pose.y, t: now };
              if (framePoses) {
                framePoses[idx] = {
                  x: pose.x,
                  y: pose.y,
                  hopZ: pose.hopZ,
                  vx,
                  vy,
                  u: pose.u,
                  opacity: pose.opacity,
                  landed: false,
                };
              }

              if (dieEl) {
                dieEl.style.transform = `translate3d(${pose.x.toFixed(1)}px,${pose.y.toFixed(1)}px,0)`;
                dieEl.style.opacity = pose.opacity.toFixed(2);
                dieEl.style.zIndex = String(2 + Math.round(pose.hopZ));
                if (rotorEl) {
                  rotorEl.style.transform = formatDieRotorTransform(pose.yaw, pose.rx, pose.ry, pose.hopZ);
                }
                if (shadowEl) {
                  shadowEl.style.transform = formatDieShadowTransform(pose.yaw, pose.hopZ);
                  shadowEl.style.opacity = formatDieShadowOpacity(pose.hopZ);
                }
              }
            }
          }
        }
      }

      // Pairwise die-to-die collision detection -> crisp acrylic collision clacks!
      if (framePoses && framePoses.length >= 2) {
        if (!anim.inContact) anim.inContact = new Set();
        if (!anim.pairLastClackMs) anim.pairLastClackMs = new Map();
        const contactDist = dieSize * 1.08;
        const releaseDist = contactDist * 1.16;
        for (let i = 0; i < framePoses.length; i++) {
          const pi = framePoses[i];
          if (!pi || pi.opacity <= 0.35) continue;
          for (let j = i + 1; j < framePoses.length; j++) {
            const pj = framePoses[j];
            if (!pj || pj.opacity <= 0.35) continue;
            if (pi.landed && pj.landed) continue;
            const pairKey = `${i}:${j}`;
            const dxy = Math.hypot(pi.x - pj.x, pi.y - pj.y);
            const dz = Math.abs(pi.hopZ - pj.hopZ);
            if (dxy < contactDist && dz < dieSize * 0.95) {
              if (!anim.inContact.has(pairKey)) {
                anim.inContact.add(pairKey);
                const lastClack = anim.pairLastClackMs.get(pairKey) || 0;
                if (now - lastClack >= 115) {
                  const relSpeed = Math.hypot(pi.vx - pj.vx, pi.vy - pj.vy);
                  const intensity =
                    relSpeed > 0.015
                      ? clampNum(relSpeed / 1.05, 0.28, 1.0)
                      : clampNum(1 - Math.min(pi.u, pj.u) * 0.65, 0.3, 0.85);
                  const midPan =
                    liveW > 0
                      ? clampNum((((pi.x + pj.x) * 0.5 + dieSize * 0.5) / liveW) * 0.9 - 0.45, -0.45, 0.45)
                      : 0;
                  sfx.dieClack(intensity, midPan);
                  anim.pairLastClackMs.set(pairKey, now);
                }
              }
            } else if (dxy > releaseDist || dz > dieSize * 1.08) {
              anim.inContact.delete(pairKey);
            }
          }
        }
      }

      if (allLanded) {
        delete ui.diceAnim.active[key];
        if (key === 'danger' && !ui.diceAnim.injuryAnim && !ui.diceAnim.dragonBreathAnim) {
          // Zero injuries rolled: hold landed blanks briefly so player can see them, then switch tray to attacker
          const holdMs = prefersReducedMotion() ? 120 : ui.botSpeed === 'fast' ? 220 : 480;
          ui.diceAnim.dangerHoldUntilMs = performance.now() + holdMs;
          if (ui.diceAnim.dangerClearTimer) clearTimeout(ui.diceAnim.dangerClearTimer);
          ui.diceAnim.dangerClearTimer = setTimeout(() => {
            ui.diceAnim.dangerClearTimer = null;
            ui.diceAnim.dangerHoldUntilMs = 0;
            if (ui.state.phase === 'battle' && ui.state.battle?.substep === 'attacker_prep') {
              render();
            }
          }, holdMs);
        } else if (key === 'attack') {
          const preview = appEl.querySelector('.outcome-preview.is-rolling-pending');
          if (preview) {
            preview.classList.remove('is-rolling-pending');
            preview.classList.add('outcome-revealed');
          }
          const confirmTray = appEl.querySelector('.wooden-felt-tray.is-confirm-pending');
          if (confirmTray) {
            confirmTray.classList.remove('is-confirm-pending');
          }
        } else if (key === 'event') {
          const toast = appEl.querySelector('.dice-event-toast.is-rolling-pending');
          if (toast && ui.diceAnim.eventToast) {
            toast.classList.remove('is-rolling-pending');
            const resEl = toast.querySelector('.dice-event-toast-result');
            if (resEl) resEl.textContent = ui.diceAnim.eventToast.resultText;
          }
        }
      }
    }

    // Animate Red Dragon Fire Breath (4+ Red Blanks -> sweeping flame jets to every living player!)
    if (ui.diceAnim.dragonBreathAnim) {
      const db = ui.diceAnim.dragonBreathAnim;
      let allBreathLanded = true;

      if (now >= db.startMs && !db.roared) {
        db.roared = true;
        sfx.dragonBreath();

        const enemyFrame = appEl.querySelector('.enemy-card-frame');
        if (enemyFrame) {
          pulseElementClass(enemyFrame, 'enemy-dragon-breath', 850);
          const er = rectCenter(enemyFrame);
          if (er) {
            spawnTransientVfx(
              'dragon-breath-banner',
              er.cx,
              Math.max(44, er.top - 10),
              `🔥 RED DRAGON · FIRE BREATH! (-1 HP ALL)`,
              1350,
              db.popups
            );
          }
        } else {
          spawnTransientVfx(
            'dragon-breath-banner',
            window.innerWidth * 0.5,
            window.innerHeight * 0.38,
            `🔥 RED DRAGON · FIRE BREATH! (-1 HP ALL)`,
            1350,
            db.popups
          );
        }

        // Heat-wash vignette flash
        const vig = document.createElement('div');
        vig.className = 'dragon-breath-vignette';
        document.body.appendChild(vig);
        db.popups.push(vig);
        setTimeout(() => {
          if (vig.parentNode) vig.parentNode.removeChild(vig);
        }, 980);

        // Flare the 4+ Red Blank dice in the tray
        const dangerTray = appEl.querySelector('[data-dice-tray="danger"]');
        if (dangerTray && ui.state.battle?.redDice) {
          ui.state.battle.redDice.forEach((d, idx) => {
            if (d.face === 'blank') {
              const dieEl = dangerTray.querySelector(`[data-die-idx="${idx}"]`);
              if (dieEl) pulseElementClass(dieEl, 'die-dragon-blank-flare', 820);
            }
          });
        }
      }

      for (const st of db.steps) {
        if (st.landed) continue;

        if (!st.launched) {
          allBreathLanded = false;
          if (now >= st.launchAtMs) {
            st.launched = true;
            const enemyFrame = appEl.querySelector('.enemy-card-frame');
            const sr = rectCenter(enemyFrame);
            const sx = sr ? sr.cx : window.innerWidth * 0.22;
            const sy = sr ? sr.top + sr.height * 0.4 : window.innerHeight * 0.45;

            const seatCard = getVisibleSeatEl(st.playerIndex);
            const hpBefore = db.hpBefore[st.playerIndex] || 1;
            const hitPipIdx = Math.max(0, hpBefore - 1);
            const pipEl =
              seatCard?.querySelector(`[data-hp-pips="${st.playerIndex}"] [data-hp-idx="${hitPipIdx}"]`) ||
              seatCard?.querySelector(`[data-hp-pips="${st.playerIndex}"]`) ||
              seatCard;
            const tr = rectCenter(pipEl);
            if (tr) {
              st.sx = sx;
              st.sy = sy;
              st.tx = tr.cx;
              st.ty = tr.cy;
              st.arcY = st.ty < st.sy ? -42 : 28;
              st.arcX = (st.orderIdx % 2 === 0 ? -1 : 1) * 28;

              const jet = document.createElement('div');
              jet.className = 'dragon-breath-jet';
              const initAngle = Math.atan2(st.ty - st.sy, st.tx - st.sx) * (180 / Math.PI);
              jet.style.transform = `translate3d(${st.sx.toFixed(1)}px, ${st.sy.toFixed(1)}px, 0) rotate(${initAngle.toFixed(1)}deg) scale(0.85)`;
              document.body.appendChild(jet);
              st.tokenEl = jet;
            }
          }
        }

        if (st.launched && !st.landed) {
          const t = Math.min(1, Math.max(0, (now - st.launchAtMs) / st.flightMs));
          if (st.tokenEl) {
            const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
            const x = st.sx + (st.tx - st.sx) * ease + Math.sin(t * Math.PI) * st.arcX;
            const y = st.sy + (st.ty - st.sy) * ease + Math.sin(t * Math.PI) * st.arcY;
            const tPrev = Math.max(0, t - 0.04);
            const easePrev = tPrev < 0.5 ? 2 * tPrev * tPrev : 1 - Math.pow(-2 * tPrev + 2, 2) / 2;
            const xPrev = st.sx + (st.tx - st.sx) * easePrev + Math.sin(tPrev * Math.PI) * st.arcX;
            const yPrev = st.sy + (st.ty - st.sy) * easePrev + Math.sin(tPrev * Math.PI) * st.arcY;
            const angle = Math.atan2(y - yPrev, x - xPrev) * (180 / Math.PI);
            const scale = 0.85 + Math.sin(t * Math.PI) * 0.45;
            st.tokenEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
          }

          if (t >= 1) {
            st.landed = true;
            if (st.tokenEl && st.tokenEl.parentNode) {
              st.tokenEl.parentNode.removeChild(st.tokenEl);
            }
            st.tokenEl = null;

            const prevHp = db.displayedHp[st.playerIndex];
            const nextHp = db.hpAfter[st.playerIndex];
            db.displayedHp[st.playerIndex] = nextHp;
            const isFatalHit = nextHp <= 0 && prevHp > 0;
            sfx.playerDamage(1, { isKo: isFatalHit, totalDamage: Math.max(1, db.steps.length) });

            if (st.tx || st.ty) {
              spawnTransientVfx('dragon-fire-burst', st.tx, st.ty, '', 500, db.popups);
              const fl = spawnHpDamageFloat(st.tx, st.ty - 10, isFatalHit ? 'K.O.!' : '-1 HP', isFatalHit, db.popups);
              if (fl && !isFatalHit) fl.classList.add('is-fire-float');
            }

            syncSeatHpClawsDom(st.playerIndex, nextHp, getDisplayedPendingInjury(st.playerIndex));
            const seatCard = getVisibleSeatEl(st.playerIndex);
            const pl = ui.state.players[st.playerIndex];
            if (seatCard) {
              const lostPip = seatCard.querySelector(`[data-hp-pips="${st.playerIndex}"] [data-hp-idx="${Math.max(0, prevHp - 1)}"]`);
              if (lostPip && nextHp < prevHp) pulseElementClass(lostPip, 'hp-pip-lost', 420);
              if (nextHp <= 0 && pl?.knockedOut) {
                seatCard.classList.add('is-ko');
                const koTag = seatCard.querySelector(`[data-seat-ko="${st.playerIndex}"]`);
                if (koTag) koTag.style.display = '';
              }
              pulseElementClass(seatCard, 'seat-damage-hit', 420);
              pulseElementClass(seatCard, 'seat-fire-scorch', 540);
            }
          } else {
            allBreathLanded = false;
          }
        }
      }

      if (allBreathLanded && db.roared) {
        ui.diceAnim.dragonBreathAnim = null;
        if (
          !ui.diceAnim.dangerSpecialAnim &&
          !ui.diceAnim.injuryAnim &&
          ui.state.phase === 'battle' &&
          ui.state.battle?.substep === 'attacker_prep'
        ) {
          const holdMs = prefersReducedMotion() ? 80 : ui.botSpeed === 'fast' ? 140 : 280;
          ui.diceAnim.dangerHoldUntilMs = performance.now() + holdMs;
          if (ui.diceAnim.dangerClearTimer) clearTimeout(ui.diceAnim.dangerClearTimer);
          ui.diceAnim.dangerClearTimer = setTimeout(() => {
            ui.diceAnim.dangerClearTimer = null;
            ui.diceAnim.dangerHoldUntilMs = 0;
            if (ui.state.phase === 'battle' && ui.state.battle?.substep === 'attacker_prep') {
              render();
            }
          }, holdMs);
        }
      }
    }

    // Animate Tier-1 Enemy Danger-Roll Specials (Infinite Purity, Eternal Demon, Unjust Despot, Smarmy Vizir)
    if (ui.diceAnim.dangerSpecialAnim) {
      const ds = ui.diceAnim.dangerSpecialAnim;
      let allSpecDone = true;

      if (!ds.announced && now >= ds.startMs) {
        ds.announced = true;
        const enemyFrame = appEl.querySelector('.enemy-card-frame');
        const er = rectCenter(enemyFrame);
        const bx = er ? er.cx : window.innerWidth * 0.5;
        const by = er ? Math.max(44, er.top - 10) : window.innerHeight * 0.34;
        const dangerTray = appEl.querySelector('[data-dice-tray="danger"]');

        const metaMap = {
          infinite_purity: {
            sfxFn: () => sfx.purityReroll(),
            cardCls: 'enemy-purity-glow',
            vigCls: 'is-purity',
            banCls: 'is-purity',
            banTxt: `☀ INFINITE PURITY · PURIFYING REROLL!`,
            blankCls: null,
          },
          eternal_demon: {
            sfxFn: () => sfx.demonCorrupt(),
            cardCls: 'enemy-demon-corrupt',
            vigCls: 'is-demon',
            banCls: 'is-demon',
            banTxt: `☾ ABYSSAL FIEND · ALL -1 GRACE!`,
            blankCls: 'die-demon-blank-flare',
          },
          unjust_despot: {
            sfxFn: () => sfx.despotSeizure(),
            cardCls: 'enemy-despot-seize',
            vigCls: 'is-despot',
            banCls: 'is-despot',
            banTxt: `👑 GILDED TYRANT · ROYAL SEIZURE!`,
            blankCls: 'die-despot-blank-flare',
          },
          smarmy_vizir: {
            sfxFn: () => sfx.vizirClassFlip(),
            cardCls: 'enemy-vizir-flip',
            vigCls: 'is-vizir',
            banCls: 'is-vizir',
            banTxt: `🎭 SMARMY VIZIR · CLASS FLIP!`,
            blankCls: 'die-vizir-blank-flare',
          },
        };
        const m = metaMap[ds.kind];
        if (m) {
          m.sfxFn();
          if (enemyFrame) pulseElementClass(enemyFrame, m.cardCls, 760);
          spawnTransientVfx(`enemy-special-banner ${m.banCls}`, bx, by, m.banTxt, 1340, ds.popups);
          const vig = document.createElement('div');
          vig.className = `enemy-special-vignette ${m.vigCls}`;
          document.body.appendChild(vig);
          ds.popups.push(vig);
          setTimeout(() => {
            if (vig.parentNode) vig.parentNode.removeChild(vig);
          }, 960);

          if (m.blankCls && dangerTray && ui.state.battle?.redDice) {
            ui.state.battle.redDice.forEach((d, idx) => {
              if (d.face === 'blank') {
                const dieEl = dangerTray.querySelector(`[data-die-idx="${idx}"]`);
                if (dieEl) pulseElementClass(dieEl, m.blankCls, 820);
              }
            });
          }
        }
      }

      if (!ds.announced) {
        allSpecDone = false;
      }

      const dangerTray = appEl.querySelector('[data-dice-tray="danger"]');
      for (const st of ds.steps || []) {
        if (st.landed) continue;

        if (!st.launched) {
          allSpecDone = false;
          if (now >= st.launchAtMs) {
            st.launched = true;
            if (st.kind === 'purity_die') {
              ds.flippedSet.add(st.dieIdx);
              const dieEl = dangerTray?.querySelector(`[data-die-idx="${st.dieIdx}"]`);
              if (dieEl) {
                const f = st.finalDie?.face || 'blank';
                const iconEl = dieEl.querySelector('.die-face-icon');
                const textEl = dieEl.querySelector('.die-face-text');
                if (iconEl) iconEl.innerHTML = diceFaceIcon(f);
                if (textEl) textEl.textContent = diceFaceLabel(f);
                dieEl.title = `Red: ${diceFaceLabel(f)} (Rerolled)`;
                pulseElementClass(dieEl, 'die-purity-reroll', 520);
              }
              sfx.dieLand('red');
            } else if (st.kind === 'demon_tendril') {
              const enemyFrame = appEl.querySelector('.enemy-card-frame');
              const sr = rectCenter(enemyFrame);
              const slider = appEl.querySelector(`.favor-slider[data-favor-slider="${st.playerIndex}"]`);
              const seatCard = getVisibleSeatEl(st.playerIndex);
              const tr = rectCenter(slider || seatCard);
              if (tr) {
                st.sx = sr ? sr.cx : window.innerWidth * 0.22;
                st.sy = sr ? sr.top + sr.height * 0.42 : window.innerHeight * 0.44;
                st.tx = tr.cx;
                st.ty = tr.cy;
                st.arcY = st.ty < st.sy ? -36 : 26;
                st.arcX = (st.orderIdx % 2 === 0 ? -1 : 1) * 26;
                const orb = document.createElement('div');
                orb.className = 'enemy-special-orb is-demon';
                const ang = Math.atan2(st.ty - st.sy, st.tx - st.sx) * (180 / Math.PI);
                orb.style.transform = `translate3d(${st.sx.toFixed(1)}px, ${st.sy.toFixed(1)}px, 0) rotate(${ang.toFixed(1)}deg)`;
                document.body.appendChild(orb);
                st.tokenEl = orb;
              }
            } else if (st.kind === 'despot_card') {
              const seatCard = getVisibleSeatEl(st.playerIndex);
              const pile =
                seatCard?.querySelector(`[data-bot-hand-pile="${st.playerIndex}:treasure"]`) ||
                (st.playerIndex === ui.mySeatIndex ? appEl.querySelector('.hand-group:last-child') : null) ||
                seatCard;
              const sr = rectCenter(pile);
              const enemyFrame = appEl.querySelector('.enemy-card-frame');
              const tr = rectCenter(enemyFrame) || { cx: window.innerWidth * 0.22, cy: window.innerHeight * 0.44 };
              if (sr) {
                st.sx = sr.cx;
                st.sy = sr.cy;
                st.tx = tr.cx;
                st.ty = tr.cy;
                st.arcY = -34;
                st.arcX = (st.orderIdx % 2 === 0 ? -1 : 1) * 22;
                if (st.isFirstForPlayer) {
                  spawnTransientVfx(
                    'enemy-fx-float is-despot',
                    sr.cx,
                    sr.cy - 14,
                    `-${st.stolenCount} Treasure${st.stolenCount === 1 ? '' : 's'}!`,
                    980,
                    ds.popups
                  );
                }
                const cardEl = document.createElement('div');
                cardEl.className = 'despot-seize-card';
                cardEl.textContent = '👑';
                cardEl.style.transform = `translate3d(${st.sx.toFixed(1)}px, ${st.sy.toFixed(1)}px, 0) scale(1)`;
                document.body.appendChild(cardEl);
                st.tokenEl = cardEl;
              }
            } else if (st.kind === 'vizir_flip') {
              const seatCard = getVisibleSeatEl(st.playerIndex);
              const clsBtn = seatCard?.querySelector('[data-slot="class"]') || seatCard;
              if (clsBtn) {
                pulseElementClass(clsBtn, 'vizir-class-flipping', 700);
                const cr = rectCenter(clsBtn);
                if (cr) {
                  const lbl = st.bouncedBack
                    ? `${st.fromName} ↻ ${st.toName}`
                    : `${st.fromName} → ${st.toName}`;
                  spawnTransientVfx('enemy-fx-float is-vizir', cr.cx, cr.cy - 16, lbl, 1080, ds.popups);
                }
              }
            }
          }
        }

        if (st.launched && !st.landed) {
          const t = Math.min(1, Math.max(0, (now - st.launchAtMs) / st.flightMs));
          if (st.tokenEl) {
            const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
            const x = st.sx + (st.tx - st.sx) * ease + Math.sin(t * Math.PI) * st.arcX;
            const y = st.sy + (st.ty - st.sy) * ease + Math.sin(t * Math.PI) * st.arcY;
            if (st.kind === 'demon_tendril') {
              const tPrev = Math.max(0, t - 0.04);
              const easePrev = tPrev < 0.5 ? 2 * tPrev * tPrev : 1 - Math.pow(-2 * tPrev + 2, 2) / 2;
              const xPrev = st.sx + (st.tx - st.sx) * easePrev + Math.sin(tPrev * Math.PI) * st.arcX;
              const yPrev = st.sy + (st.ty - st.sy) * easePrev + Math.sin(tPrev * Math.PI) * st.arcY;
              const ang = Math.atan2(y - yPrev, x - xPrev) * (180 / Math.PI);
              st.tokenEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${ang.toFixed(1)}deg) scale(${(0.85 + Math.sin(t * Math.PI) * 0.35).toFixed(3)})`;
            } else if (st.kind === 'despot_card') {
              const rot = (st.orderIdx % 2 === 0 ? 1 : -1) * t * 320;
              const sc = 1.05 - t * 0.45;
              const op = t > 0.8 ? Math.max(0, (1 - t) / 0.2) : 1;
              st.tokenEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
              st.tokenEl.style.opacity = op.toFixed(3);
            }
          }

          if (t >= 1) {
            st.landed = true;
            if (st.tokenEl && st.tokenEl.parentNode) st.tokenEl.parentNode.removeChild(st.tokenEl);
            st.tokenEl = null;

            if (st.kind === 'demon_tendril' && ds.displayedFavor && ds.favorAfter) {
              ds.displayedFavor[st.playerIndex] = ds.favorAfter[st.playerIndex];
              syncSeatFavorDom(st.playerIndex, ds.favorAfter[st.playerIndex]);
              const slider = appEl.querySelector(`.favor-slider[data-favor-slider="${st.playerIndex}"]`);
              if (slider) pulseElementClass(slider, 'favor-corrupt-hit', 520);
              if (st.tx || st.ty) {
                spawnTransientVfx('enemy-fx-float is-demon', st.tx, st.ty - 14, '💀 -1 Grace!', 960, ds.popups);
              }
            }
          } else {
            allSpecDone = false;
          }
        }
      }

      if (allSpecDone && ds.announced && now >= (ds.endAtMs || 0)) {
        ui.diceAnim.dangerSpecialAnim = null;
        if (
          !ui.diceAnim.injuryAnim &&
          ui.state.phase === 'battle' &&
          ui.state.battle?.substep === 'attacker_prep'
        ) {
          const holdMs = prefersReducedMotion() ? 80 : ui.botSpeed === 'fast' ? 140 : 280;
          ui.diceAnim.dangerHoldUntilMs = performance.now() + holdMs;
          if (ui.diceAnim.dangerClearTimer) clearTimeout(ui.diceAnim.dangerClearTimer);
          ui.diceAnim.dangerClearTimer = setTimeout(() => {
            ui.diceAnim.dangerClearTimer = null;
            ui.diceAnim.dangerHoldUntilMs = 0;
            if (ui.state.phase === 'battle' && ui.state.battle?.substep === 'attacker_prep') {
              render();
            }
          }, holdMs);
        }
      }
    }

    // Animate Pending Injury claws flying clockwise from rolled Red Injury dice straight onto players' threatened HP hearts
    if (ui.diceAnim.injuryAnim) {
      const inj = ui.diceAnim.injuryAnim;
      let allInjLanded = true;
      const dangerTray = appEl.querySelector('[data-dice-tray="danger"]');

      for (const st of inj.steps) {
        if (st.landed) continue;

        if (!st.launched) {
          allInjLanded = false;
          if (now >= st.launchAtMs) {
            st.launched = true;
            const srcDie = dangerTray?.querySelector(`[data-die-idx="${st.dieIdx}"]`);
            const sr = rectCenter(srcDie) || rectCenter(dangerTray);
            const dstRect = getSeatClawTargetRect(st.playerIndex, st.targetHeartIdx);
            if (sr && dstRect) {
              if (st.isTwin) {
                if (st.isTwinLead) {
                  sfx.twinClawStrike(st.twinTheme || 'pack');
                  if (!inj.twinBannerShown) {
                    inj.twinBannerShown = true;
                    const tr = rectCenter(dangerTray);
                    const isBolt = st.twinTheme === 'lightning';
                    spawnTransientVfx(
                      `twin-claw-banner ${isBolt ? 'is-lightning' : 'is-pack'}`,
                      tr ? tr.cx : window.innerWidth * 0.5,
                      tr ? Math.max(44, tr.top - 10) : window.innerHeight * 0.42,
                      isBolt ? '⚡ ×2 TWIN STRIKE!' : '🐺 ×2 PACK RUSH!',
                      980
                    );
                  }
                }
              } else {
                sfx.injuryLaunch();
              }
              if (srcDie) pulseElementClass(srcDie, 'injury-dispatch-pulse', 320);
              st.sx = sr.cx;
              st.sy = sr.cy;
              st.tx = dstRect.cx;
              st.ty = dstRect.cy;
              st.twinSpread = st.isTwin ? (st.pairSlot === 0 ? -15 : 15) : 0;

              const tok = document.createElement('div');
              tok.className = `injury-flight-token is-claw-flight${
                st.isTwin ? (st.twinTheme === 'lightning' ? ' is-twin-lightning' : ' is-twin-pack') : ''
              }`;
              tok.innerHTML = HANGING_CLAW_SVG;
              tok.style.transform = `translate3d(${st.sx.toFixed(1)}px, ${st.sy.toFixed(1)}px, 0) scale(0.9)`;
              document.body.appendChild(tok);
              st.tokenEl = tok;
            }
          }
        }

        if (st.launched && !st.landed) {
          const t = Math.min(1, Math.max(0, (now - st.launchAtMs) / inj.flightMs));
          if (st.tokenEl) {
            const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            const arcY = -Math.sin(t * Math.PI) * 46;
            const spreadX = Math.sin(t * Math.PI) * (st.twinSpread || 0);
            const x = st.sx + (st.tx - st.sx) * ease + spreadX;
            const y = st.sy + (st.ty - st.sy) * ease + arcY;
            const scale = 0.85 + Math.sin(t * Math.PI) * 0.45 - ease * 0.12;
            const dir = st.tx >= st.sx ? 1 : -1;
            const rot = Math.sin(t * Math.PI) * 26 * dir;
            st.tokenEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
          }

          if (t >= 1) {
            st.landed = true;
            if (st.tokenEl && st.tokenEl.parentNode) {
              st.tokenEl.parentNode.removeChild(st.tokenEl);
            }
            st.tokenEl = null;

            inj.displayed[st.playerIndex] = (inj.displayed[st.playerIndex] || 0) + 1;
            const count = inj.displayed[st.playerIndex];
            const shownHp = getDisplayedPlayerHp(st.playerIndex);
            sfx.injuryImpact();

            const dstChip = appEl.querySelector(`.pending-chip[data-pending-player="${st.playerIndex}"]`);
            if (dstChip) {
              dstChip.classList.add('has-injury');
              const xEl = dstChip.querySelector('.pending-x');
              if (xEl) xEl.textContent = `${count}✕`;
              pulseElementClass(dstChip, 'injury-impact', 360);
            }

            syncSeatHpClawsDom(st.playerIndex, shownHp, count, { justLatchedIdx: st.targetHeartIdx });
            const seatCard = getVisibleSeatEl(st.playerIndex);
            if (seatCard) {
              pulseElementClass(seatCard, 'injury-impact', 360);
            }
          } else {
            allInjLanded = false;
          }
        }
      }

      if (allInjLanded) {
        ui.diceAnim.injuryAnim = null;
        const statusEl = appEl.querySelector('.pending-assign-status');
        if (statusEl) statusEl.textContent = `Clockwise from ${ui.state.players[ui.state.leaderIndex]?.name || 'Torchbearer'}`;
        // Clear spent Red Danger dice out of the shared felt tray once all injuries have landed!
        const holdMs = prefersReducedMotion() ? 60 : ui.botSpeed === 'fast' ? 120 : 260;
        ui.diceAnim.dangerHoldUntilMs = performance.now() + holdMs;
        if (ui.diceAnim.dangerClearTimer) clearTimeout(ui.diceAnim.dangerClearTimer);
        ui.diceAnim.dangerClearTimer = setTimeout(() => {
          ui.diceAnim.dangerClearTimer = null;
          ui.diceAnim.dangerHoldUntilMs = 0;
          if (ui.state.phase === 'battle' && ui.state.battle?.substep === 'attacker_prep') {
            render();
          }
        }, holdMs);
      }
    }

    // Animate resolved Attack Dice: Hit dice -> Enemy HP bar, Block dice -> Hanging Claws, Unblocked Claws -> Downward Slash across HP Hearts
    if (ui.diceAnim.resolveAnim) {
      const ra = ui.diceAnim.resolveAnim;
      let allResolveLanded = true;
      const sameBattle =
        ui.state.phase === 'battle' &&
        Boolean(ui.state.battle) &&
        (ui.state.battle.enemy?.uid || ui.state.battle.enemy?.id) === ra.battleEnemyUid;

      for (const st of ra.steps) {
        if (st.landed) continue;

        if (!st.launched) {
          allResolveLanded = false;
          if (now >= st.launchAtMs) {
            st.launched = true;
            if (st.kind === 'unblocked') {
              ra.unblockedLaunched++;
              const prevHp = ra.displayedPlayerHp;
              const hitIdx = prevHp > 0 ? prevHp - 1 : -1;
              ra.displayedPending = Math.max(0, ra.displayedPending - 1);
              ra.displayedPlayerHp = Math.max(ra.playerHpAfter, prevHp - 1);
              const isFatalHit = ra.displayedPlayerHp === 0 && prevHp > 0;
              if (ra.displayedPlayerHp < prevHp) {
                const dmgSoFar = Math.max(1, ra.playerHpBefore - ra.displayedPlayerHp);
                const totalDmg = Math.max(1, ra.playerHpBefore - ra.playerHpAfter);
                if (ra.isPartialBlock && ra.unblockedLaunched === 1) {
                  sfx.shieldBreakClash(dmgSoFar, { isKo: isFatalHit, totalDamage: totalDmg });
                } else {
                  sfx.playerDamage(dmgSoFar, { isKo: isFatalHit, totalDamage: totalDmg });
                }
              }

              const chipEl = sameBattle
                ? appEl.querySelector(`.pending-chip[data-pending-player="${ra.playerIndex}"]`)
                : null;
              if (sameBattle) {
                if (chipEl) pulseElementClass(chipEl, 'injury-impact', 320);
                updatePendingChipDisplay(
                  ra.playerIndex,
                  ra.unblockedLaunched < ra.totalUnblocked,
                  ra.displayedPending,
                  hitIdx >= 0 ? { slashedIdx: hitIdx } : {}
                );
              } else {
                syncSeatHpClawsDom(
                  ra.playerIndex,
                  ra.displayedPlayerHp,
                  ra.displayedPending,
                  hitIdx >= 0 ? { slashedIdx: hitIdx } : {}
                );
              }

              const seatCard = getVisibleSeatEl(ra.playerIndex);
              const pl = ui.state.players[ra.playerIndex];
              const pipEl =
                hitIdx >= 0
                  ? seatCard?.querySelector(`[data-hp-pips="${ra.playerIndex}"] [data-hp-idx="${hitIdx}"]`)
                  : seatCard?.querySelector(`[data-hp-pips="${ra.playerIndex}"]`);
              if (pipEl && ra.displayedPlayerHp < prevHp) {
                pulseElementClass(pipEl, 'hp-pip-lost', 420);
              }
              if (seatCard) {
                if (ra.displayedPlayerHp <= 0 && pl?.knockedOut) {
                  seatCard.classList.add('is-ko');
                  const koTag = seatCard.querySelector(`[data-seat-ko="${ra.playerIndex}"]`);
                  if (koTag) koTag.style.display = '';
                }
                pulseElementClass(seatCard, 'seat-damage-hit', 380);
              }

              const targetRect = rectCenter(pipEl || seatCard);
              if (targetRect && prevHp > 0) {
                spawnHpDamageFloat(
                  targetRect.cx,
                  targetRect.cy - 10,
                  isFatalHit ? 'K.O.!' : '-1 HP',
                  isFatalHit,
                  ra.popups
                );
              }
            } else if (st.kind === 'class_special_spark' || st.kind === 'class_special') {
              const targetRect =
                (sameBattle && rectCenter(appEl.querySelector('.enemy-card-frame'))) ||
                ra.fallbackEnemyCardRect ||
                ra.fallbackHpRect;
              if (targetRect) {
                st.tx = targetRect.cx;
                st.ty = targetRect.cy;
                if (st.kind === 'class_special_spark') {
                  const tok = document.createElement('div');
                  tok.className = `resolve-flight-special-spark theme-${st.theme}`;
                  tok.dataset.flightKind = 'class_special_spark';
                  tok.style.transform = `translate3d(${st.sx.toFixed(1)}px, ${st.sy.toFixed(1)}px, 0) scale(1)`;
                  document.body.appendChild(tok);
                  st.tokenEl = tok;
                } else {
                  sfx.classSpecialLaunch(st.classId);
                  const bannerText = `${st.icon} ${st.title}${st.doubled ? ' ×2!' : ''}`;
                  const midX = (st.sx + st.tx) * 0.5;
                  const midY = Math.min(st.sy, st.ty) - 34;
                  spawnTransientVfx(`class-special-banner theme-${st.theme}`, midX, midY, bannerText, 1250, ra.popups);

                  const tok = document.createElement('div');
                  tok.className = `resolve-flight-special theme-${st.theme}`;
                  tok.dataset.flightKind = 'class_special';
                  tok.innerHTML = `<span class="special-orb-icon">${st.icon}</span><span class="special-orb-dmg">-${st.damage}</span>`;
                  tok.style.transform = `translate3d(${st.sx.toFixed(1)}px, ${st.sy.toFixed(1)}px, 0) scale(0.9)`;
                  document.body.appendChild(tok);
                  st.tokenEl = tok;
                }
              }
            } else {
              let targetRect = null;
              if (st.kind === 'hit') {
                targetRect = (sameBattle && rectCenter(appEl.querySelector('.enemy-hp-bar-wrap'))) || ra.fallbackHpRect;
                if (targetRect) {
                  const spreadFrac = 0.25 + ((st.orderIdx * 0.23) % 0.52);
                  st.tx = targetRect.left + targetRect.width * spreadFrac;
                  st.ty = targetRect.cy;
                }
              } else {
                ra.blocksLaunched++;
                const pendingBeforeThis = Math.max(0, ra.pendingBefore - (ra.blocksLaunched - 1));
                const blockHeartIdx =
                  ra.canBlock && pendingBeforeThis > 0 && pendingBeforeThis <= ra.playerHpBefore
                    ? ra.playerHpBefore - pendingBeforeThis
                    : -1;
                st.blockHeartIdx = blockHeartIdx;
                targetRect = getSeatClawTargetRect(ra.playerIndex, blockHeartIdx) || ra.fallbackChipRect;
                if (targetRect) {
                  st.tx = targetRect.cx;
                  st.ty = targetRect.cy;
                }
              }

              if (targetRect) {
                const def = DICE_DEFS[st.color] || DICE_DEFS.black;
                const isBoosted = st.kind === 'hit' && (st.equipBonus || 0) > 0;
                const tok = document.createElement('div');
                tok.className = `resolve-flight-die ${st.kind === 'hit' ? 'flight-hit' : 'flight-block'}${isBoosted ? ` is-equip-boosted theme-${st.equipTheme || 'twin'}` : ''}`;
                tok.dataset.flightKind = st.kind;
                tok.style.background = def.color;
                tok.style.color = def.textColor;
                const boostBadge = isBoosted ? `<span class="flight-boost-pill">×${st.hitDmg}</span>` : '';
                tok.innerHTML = `<span class="die-face-icon">${diceFaceIcon(st.face)}</span><span class="die-face-text">${diceFaceLabel(st.face)}</span>${boostBadge}`;
                tok.style.transform = `translate3d(${st.sx.toFixed(1)}px, ${st.sy.toFixed(1)}px, 0) scale(1)`;
                document.body.appendChild(tok);
                st.tokenEl = tok;
              }
            }
          }
        }

        if (st.launched && !st.landed) {
          const stepDur = st.flightMs || ra.flightMs;
          const t = Math.min(1, Math.max(0, (now - st.launchAtMs) / stepDur));
          if (st.tokenEl) {
            const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            if (st.kind === 'class_special' || st.kind === 'class_special_spark') {
              const arcY = -Math.sin(t * Math.PI) * st.arcHeight;
              const x = st.sx + (st.tx - st.sx) * ease;
              const y = st.sy + (st.ty - st.sy) * ease + arcY;
              const scale =
                st.kind === 'class_special'
                  ? 0.95 + Math.sin(t * Math.PI) * 0.38
                  : 1.0 + Math.sin(t * Math.PI) * 0.3 - ease * 0.35;
              const rot = st.kind === 'class_special' ? t * 360 : t * 240;
              const opacity = t > 0.88 ? Math.max(0, (1 - t) / 0.12) : 1;
              st.tokenEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
              st.tokenEl.style.opacity = opacity.toFixed(3);
            } else {
              const isBoosted = st.kind === 'hit' && (st.equipBonus || 0) > 0;
              const arcY = -Math.sin(t * Math.PI) * st.arcHeight;
              const x = st.sx + (st.tx - st.sx) * ease;
              const y = st.sy + (st.ty - st.sy) * ease + arcY;
              const scale = (isBoosted ? 1.12 : 1.0) + Math.sin(t * Math.PI) * (isBoosted ? 0.24 : 0.16) - ease * 0.24;
              const rot = Math.sin(t * Math.PI) * st.rotDir;
              const opacity = t > 0.85 ? Math.max(0, (1 - t) / 0.15) : 1;
              st.tokenEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
              st.tokenEl.style.opacity = opacity.toFixed(3);
            }
          }

          if (t >= 1) {
            st.landed = true;
            if (st.tokenEl && st.tokenEl.parentNode) {
              st.tokenEl.parentNode.removeChild(st.tokenEl);
            }
            st.tokenEl = null;

            if (st.kind === 'hit') {
              ra.hitsLanded++;
              const dmgThisDie = Math.max(1, Number(st.hitDmg) || 1);
              ra.hitDamageLanded = (ra.hitDamageLanded || 0) + dmgThisDie;
              const hitTargetHp = ra.hasClassSpecial ? ra.enemyHpAfterHits : ra.enemyHpAfter;
              const drop = Math.max(0, ra.enemyHpBefore - hitTargetHp);
              const frac = ra.hitDamageLanded / Math.max(1, ra.totalHitDamage || ra.totalHitDice);
              ra.displayedHp = Math.max(hitTargetHp, ra.enemyHpBefore - Math.round(drop * frac));

              const isBoosted = (st.equipBonus || 0) > 0;
              if (isBoosted) {
                sfx.enemyHitBoosted(dmgThisDie, st.equipId || '');
                if (st.tx || st.ty) {
                  const themeCls = `theme-${st.equipTheme || 'twin'}`;
                  spawnTransientVfx(`equip-hit-burst ${themeCls}`, st.tx, st.ty, '', 440, ra.popups);
                  const popIdx = ra.boostedPopCount || 0;
                  ra.boostedPopCount = popIdx + 1;
                  const calloutY = Math.max(46, st.ty - 24 - (popIdx % 3) * 26);
                  const calloutX = st.tx + ((popIdx % 2 === 0 ? -1 : 1) * (popIdx > 0 ? 18 : 0));
                  const labelText = `${st.equipIcon || '⚔'} -${dmgThisDie} · ${st.equipLabel || 'BONUS'}!`;
                  spawnTransientVfx(`equip-hit-callout ${themeCls}`, calloutX, calloutY, labelText, 980, ra.popups);
                }
              } else {
                sfx.enemyHit();
              }

              if (sameBattle) {
                const hpWrap = appEl.querySelector('.enemy-hp-bar-wrap');
                const hpFill = hpWrap?.querySelector('.enemy-hp-fill');
                const hpLabel = hpWrap?.querySelector('.enemy-hp-label');
                const enemyFrame = appEl.querySelector('.enemy-card-frame');
                const hpPill = enemyFrame?.querySelector('.stat-pill.hp');
                const pct = Math.max(0, Math.min(100, (ra.displayedHp / Math.max(1, ra.enemyMaxHp)) * 100));
                if (hpFill) hpFill.style.width = `${pct}%`;
                if (hpLabel) hpLabel.textContent = `${ra.displayedHp} / ${ra.enemyMaxHp} HP`;
                if (hpPill) hpPill.textContent = `♥ ${ra.displayedHp}/${ra.enemyMaxHp}`;
                pulseElementClass(hpWrap, 'hp-impact-hit', isBoosted ? 420 : 340);
                pulseElementClass(enemyFrame, isBoosted ? 'enemy-card-hit-heavy' : 'enemy-card-hit', isBoosted ? 360 : 280);
              }
            } else if (st.kind === 'class_special') {
              ra.classSpecialLanded = true;
              ra.displayedHp = ra.enemyHpAfter;
              sfx.classSpecialImpact(st.classId);
              if (st.doubled) {
                sfx.volatileOverload();
              }

              if (st.tx || st.ty) {
                spawnTransientVfx(`special-impact-burst theme-${st.theme}`, st.tx, st.ty, '', 540, ra.popups);
                if (st.doubled) {
                  spawnTransientVfx('volatile-overload-ring', st.tx, st.ty, '', 580, ra.popups);
                  spawnTransientVfx(
                    'enemy-special-banner is-overload',
                    st.tx,
                    Math.max(40, st.ty - 40),
                    '⚡ ×2 VOLATILE OVERLOAD!',
                    1180,
                    ra.popups
                  );
                }
                spawnTransientVfx(
                  `special-dmg-float theme-${st.theme}`,
                  st.tx,
                  st.ty - 14,
                  `-${st.damage} HP!`,
                  950,
                  ra.popups
                );
              }

              if (sameBattle) {
                const hpWrap = appEl.querySelector('.enemy-hp-bar-wrap');
                const hpFill = hpWrap?.querySelector('.enemy-hp-fill');
                const hpLabel = hpWrap?.querySelector('.enemy-hp-label');
                const enemyFrame = appEl.querySelector('.enemy-card-frame');
                const hpPill = enemyFrame?.querySelector('.stat-pill.hp');
                const pct = Math.max(0, Math.min(100, (ra.displayedHp / Math.max(1, ra.enemyMaxHp)) * 100));
                if (hpFill) hpFill.style.width = `${pct}%`;
                if (hpLabel) hpLabel.textContent = `${ra.displayedHp} / ${ra.enemyMaxHp} HP`;
                if (hpPill) hpPill.textContent = `♥ ${ra.displayedHp}/${ra.enemyMaxHp}`;
                pulseElementClass(hpWrap, 'hp-impact-hit', 460);
                pulseElementClass(enemyFrame, st.doubled ? 'enemy-volatile-overload' : 'enemy-special-hit', 540);
              }
            } else if (st.kind === 'block') {
              ra.blocksLanded++;
              const didParry = Boolean(ra.canBlock && ra.displayedPending > 0);
              if (didParry) {
                ra.displayedPending = Math.max(0, ra.displayedPending - 1);
                // On the final block before unblocked damage breaks through, let shieldBreakClash carry the single cohesive clash sound
                if (!(ra.isPartialBlock && ra.blocksLanded >= ra.totalBlockDice)) {
                  sfx.shieldParry();
                }
                const knockDir = st.tx >= st.sx ? 1 : -1;
                if (st.tx || st.ty) {
                  spawnClawParryKnockback(st.tx, st.ty, knockDir, ra.popups);
                }
              } else {
                sfx.dieLand('block');
              }

              const clawOpts =
                didParry && typeof st.blockHeartIdx === 'number' && st.blockHeartIdx >= 0
                  ? { blockedIdx: st.blockHeartIdx }
                  : {};
              if (sameBattle) {
                const dstChip = appEl.querySelector(`.pending-chip[data-pending-player="${ra.playerIndex}"]`);
                if (dstChip) pulseElementClass(dstChip, 'block-impact', 360);
                const stillPending =
                  ra.pendingBefore > 0 &&
                  (ra.blocksLanded < ra.totalBlockDice || ra.unblockedLaunched < ra.totalUnblocked);
                updatePendingChipDisplay(ra.playerIndex, stillPending, ra.displayedPending, clawOpts);
              } else {
                syncSeatHpClawsDom(ra.playerIndex, ra.displayedPlayerHp, ra.displayedPending, clawOpts);
              }
            } else if (st.kind === 'unblocked') {
              ra.unblockedLanded++;
            }
          } else {
            allResolveLanded = false;
          }
        }
      }

      if (allResolveLanded) {
        const finishedPlayerIdx = ra.playerIndex;
        ui.diceAnim.resolveAnim = null;
        if (sameBattle && ui.state.battle) {
          const b = ui.state.battle;
          const hpWrap = appEl.querySelector('.enemy-hp-bar-wrap');
          const hpFill = hpWrap?.querySelector('.enemy-hp-fill');
          const hpLabel = hpWrap?.querySelector('.enemy-hp-label');
          const hpPill = appEl.querySelector('.enemy-card-frame .stat-pill.hp');
          const pct = Math.max(0, Math.min(100, (b.enemyHp / Math.max(1, b.enemyMaxHp)) * 100));
          if (hpFill) hpFill.style.width = `${pct}%`;
          if (hpLabel) hpLabel.textContent = `${b.enemyHp} / ${b.enemyMaxHp} HP`;
          if (hpPill) hpPill.textContent = `♥ ${b.enemyHp}/${b.enemyMaxHp}`;
          updatePendingChipDisplay(finishedPlayerIdx, false, 0);
        }
        const pl = ui.state.players[finishedPlayerIdx];
        const seatCard = getVisibleSeatEl(finishedPlayerIdx);
        if (pl && seatCard) {
          syncSeatHpClawsDom(finishedPlayerIdx, pl.hp, sameBattle ? getDisplayedPendingInjury(finishedPlayerIdx) : 0);
          seatCard.classList.toggle('is-ko', Boolean(pl.knockedOut));
          const koTag = seatCard.querySelector(`[data-seat-ko="${finishedPlayerIdx}"]`);
          if (koTag) koTag.style.display = pl.knockedOut ? '' : 'none';
        }
      }
    }

    // Animate Tier 2 & 3 Enemy FX (HP-loss Favor shifts, Rabbit heal, Light blessings, Enemy recruit)
    if (ui.diceAnim.enemyFxAnims.length > 0) {
      const remainingFx = [];
      for (const fx of ui.diceAnim.enemyFxAnims) {
        let allFxDone = true;

        if (!fx.announced && now >= fx.startMs) {
          fx.announced = true;
          const cx = window.innerWidth * 0.5;
          const cy = window.innerHeight * 0.42;
          if (fx.kind === 'rabbit_heal') {
            sfx.rabbitHeal();
            spawnTransientVfx('enemy-special-banner is-rabbit', cx, cy - 20, '🐇 RABBIT DEFEATED · +1 HP ALL!', 1260, fx.popups);
          } else if (fx.kind === 'light_blessing') {
            sfx.lightBlessing();
            const vig = document.createElement('div');
            vig.className = 'enemy-special-vignette is-blessing';
            document.body.appendChild(vig);
            fx.popups.push(vig);
            setTimeout(() => {
              if (vig.parentNode) vig.parentNode.removeChild(vig);
            }, 960);
            spawnTransientVfx('enemy-special-banner is-blessing', cx, cy - 20, fx.label || '☀ +1 GRACE!', 1320, fx.popups);
          } else if (fx.kind === 'enemy_recruit') {
            sfx.enemyRecruit(fx.slot || 'equipment');
            spawnTransientVfx('enemy-special-banner is-recruit', cx, cy - 20, fx.label || '⚔ RECRUITED!', 1260, fx.popups);
          }
        }
        if (!fx.announced) allFxDone = false;

        for (const st of fx.steps || []) {
          if (st.landed) continue;

          if (!st.launched) {
            allFxDone = false;
            if (now >= st.launchAtMs) {
              st.launched = true;
              if (st.kind === 'favor_wisp') {
                sfx.favorShiftFx(st.theme || 'necrotic');
                const seatCard = getVisibleSeatEl(st.playerIndex);
                const hpEl = seatCard?.querySelector(`[data-hp-pips="${st.playerIndex}"]`) || seatCard;
                const sliderEl = seatCard?.querySelector(`.favor-slider[data-favor-slider="${st.playerIndex}"]`) || seatCard;
                const sr = rectCenter(hpEl);
                const tr = rectCenter(sliderEl);
                if (sr && tr) {
                  st.sx = sr.cx;
                  st.sy = sr.cy;
                  st.tx = tr.cx;
                  st.ty = tr.cy;
                  const orbCls =
                    st.theme === 'spore_light'
                      ? 'is-spore-light'
                      : st.theme === 'spore_dark'
                      ? 'is-spore-dark'
                      : 'is-necrotic';
                  const orb = document.createElement('div');
                  orb.className = `enemy-special-orb ${orbCls}`;
                  orb.style.transform = `translate3d(${st.sx.toFixed(1)}px, ${st.sy.toFixed(1)}px, 0)`;
                  document.body.appendChild(orb);
                  st.tokenEl = orb;
                }
              } else if (st.kind === 'rabbit_mote') {
                const seatCard = getVisibleSeatEl(st.playerIndex);
                const hpEl = seatCard?.querySelector(`[data-hp-pips="${st.playerIndex}"]`) || seatCard;
                const tr = rectCenter(hpEl);
                if (tr) {
                  st.sx = window.innerWidth * 0.5;
                  st.sy = window.innerHeight * 0.44;
                  st.tx = tr.cx;
                  st.ty = tr.cy;
                  const orb = document.createElement('div');
                  orb.className = 'enemy-special-orb is-rabbit-heal';
                  orb.style.transform = `translate3d(${st.sx.toFixed(1)}px, ${st.sy.toFixed(1)}px, 0)`;
                  document.body.appendChild(orb);
                  st.tokenEl = orb;
                }
              } else if (st.kind === 'blessing_pulse') {
                const sliderEl = appEl.querySelector(`.favor-slider[data-favor-slider="${st.playerIndex}"]`);
                const seatCard = getVisibleSeatEl(st.playerIndex);
                if (sliderEl) pulseElementClass(sliderEl, 'favor-bless-hit', 780);
                const tr = rectCenter(sliderEl || seatCard);
                if (tr) {
                  spawnTransientVfx(
                    'enemy-fx-float is-blessing',
                    tr.cx,
                    tr.cy - 14,
                    `☀ ${statusLabel(st.favorAfter ?? 3)}!`,
                    1040,
                    fx.popups
                  );
                }
              } else if (st.kind === 'recruit_spark') {
                const seatCard = getVisibleSeatEl(st.playerIndex);
                const slotEl = seatCard?.querySelector(`[data-slot="${st.slot}"]`) || seatCard;
                const tr = rectCenter(slotEl);
                if (tr) {
                  st.sx = window.innerWidth * 0.5;
                  st.sy = window.innerHeight * 0.44;
                  st.tx = tr.cx;
                  st.ty = tr.cy;
                  const orb = document.createElement('div');
                  orb.className = `enemy-special-orb ${st.slot === 'companion' ? 'is-recruit-comp' : 'is-recruit-equip'}`;
                  orb.style.transform = `translate3d(${st.sx.toFixed(1)}px, ${st.sy.toFixed(1)}px, 0)`;
                  document.body.appendChild(orb);
                  st.tokenEl = orb;
                }
              }
            }
          }

          if (st.launched && !st.landed) {
            const t = Math.min(1, Math.max(0, (now - st.launchAtMs) / st.flightMs));
            if (st.tokenEl) {
              const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
              const arcY = -Math.sin(t * Math.PI) * 28;
              const x = st.sx + (st.tx - st.sx) * ease;
              const y = st.sy + (st.ty - st.sy) * ease + arcY;
              const sc = 0.8 + Math.sin(t * Math.PI) * 0.45;
              st.tokenEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
            }

            if (t >= 1) {
              st.landed = true;
              if (st.tokenEl && st.tokenEl.parentNode) st.tokenEl.parentNode.removeChild(st.tokenEl);
              st.tokenEl = null;

              if (st.kind === 'favor_wisp') {
                const sliderEl = appEl.querySelector(`.favor-slider[data-favor-slider="${st.playerIndex}"]`);
                if (sliderEl) {
                  pulseElementClass(sliderEl, st.delta > 0 ? 'favor-bless-hit' : 'favor-corrupt-hit', 520);
                }
                if (st.tx || st.ty) {
                  const flCls =
                    st.theme === 'spore_light'
                      ? 'is-spore-light'
                      : st.theme === 'spore_dark'
                      ? 'is-spore-dark'
                      : 'is-necrotic';
                  spawnTransientVfx(`enemy-fx-float ${flCls}`, st.tx, st.ty - 14, st.label, 960, fx.popups);
                }
              } else if (st.kind === 'rabbit_mote') {
                const seatCard = getVisibleSeatEl(st.playerIndex);
                if (seatCard) pulseElementClass(seatCard, 'seat-heal-glow', 580);
                if (st.tx || st.ty) {
                  spawnTransientVfx('enemy-fx-float is-heal', st.tx, st.ty - 14, '+1 HP', 960, fx.popups);
                }
              } else if (st.kind === 'recruit_spark') {
                const seatCard = getVisibleSeatEl(st.playerIndex);
                const slotEl = seatCard?.querySelector(`[data-slot="${st.slot}"]`);
                if (slotEl) pulseElementClass(slotEl, 'recruit-slot-flash', 660);
                if (st.tx || st.ty) {
                  spawnTransientVfx(
                    'enemy-fx-float is-recruit',
                    st.tx,
                    st.ty - 14,
                    st.slot === 'companion' ? '♥ JOINED!' : '⚔ EQUIPPED!',
                    1020,
                    fx.popups
                  );
                }
              }
            } else {
              allFxDone = false;
            }
          }
        }

        if (!allFxDone) remainingFx.push(fx);
      }
      ui.diceAnim.enemyFxAnims = remainingFx;
    }

    syncWebGLDiceBoxFrame(now);

    if (
      Object.keys(ui.diceAnim.active).length > 0 ||
      ui.diceAnim.dragonBreathAnim ||
      ui.diceAnim.dangerSpecialAnim ||
      ui.diceAnim.injuryAnim ||
      ui.diceAnim.resolveAnim ||
      ui.diceAnim.enemyFxAnims.length > 0 ||
      now < (ui.diceAnim.glHoldUntilMs || 0) ||
      Boolean(appEl.querySelector('.wooden-felt-tray .dice-tray.tray-roll-prompt'))
    ) {
      ui.diceAnim.rafId = requestAnimationFrame(tick);
    } else {
      ui.diceAnim.rafId = null;
    }
  };
  ui.diceAnim.rafId = requestAnimationFrame(tick);
}

function captureAudioSnapshot(s) {
  return {
    status: s.status,
    phase: s.phase,
    turnNumber: s.turnNumber,
    pathPlaced:
      (s.gateRoad || []).filter(Boolean).length +
      (s.mainRoad || []).filter(Boolean).length +
      (s.shortcut || []).filter(Boolean).length +
      (s.destination ? 1 : 0),
    votesCount: s.votes.filter(Boolean).length,
    pathProgress: s.pathProgress,
    pathSubstep: s.pathSubstep,
    campCount: s.camp.length,
    campRevealKey: s.lastCampReveal ? JSON.stringify(s.lastCampReveal) : '',
    consumableSeq: s.lastConsumableFx?.seq || 0,
    battleEnemyId: s.battle?.enemy?.id || null,
    battleEnemyIsBoss: Boolean(s.battle?.enemy?.isBoss),
    battleEnemyHp: s.battle ? s.battle.enemyHp : null,
    hps: s.players.map(p => p.hp),
    classes: s.players.map(p => p.classId || null),
    treasureCounts: s.players.map(p => (p.treasureHand || []).length),
    gearSig: s.players.map(p => `${p.classId || ''}|${p.equipment?.id || ''}|${p.companion?.id || ''}`).join(';'),
  };
}

function syncAudioFromState() {
  const s = ui.state;
  const cur = captureAudioSnapshot(s);
  const prev = ui.audioPrev;
  ui.audioPrev = cur;

  if (!prev || ui.activeModal === 'setup') return;

  if (prev.status === 'playing' && cur.status === 'won') {
    if (cur.campRevealKey && cur.campRevealKey !== prev.campRevealKey) sfx.campRevealBuild();
    sfx.victory();
    return;
  }
  if (prev.status === 'playing' && cur.status === 'lost') {
    if (cur.campRevealKey && cur.campRevealKey !== prev.campRevealKey) sfx.campWipeRumble();
    sfx.defeat();
    return;
  }

  if (cur.campRevealKey && cur.campRevealKey !== prev.campRevealKey) {
    if ((s.lastCampReveal?.witchCount || 0) > 0) {
      sfx.campWipeRumble();
    } else {
      sfx.campRevealBuild();
    }
  }

  if (cur.consumableSeq && cur.consumableSeq !== prev.consumableSeq && s.lastConsumableFx?.id) {
    sfx.useConsumable(s.lastConsumableFx.id);
  }

  if (prev.phase !== 'battle' && cur.phase === 'battle') {
    if (cur.battleEnemyIsBoss) sfx.bossBattleStart();
    else sfx.battleStart();
  } else if (prev.phase === 'battle' && cur.phase !== 'battle') {
    sfx.enemyDefeated();
  } else if (prev.phase === 'battle' && cur.phase === 'battle' && prev.battleEnemyHp !== null && cur.battleEnemyHp < prev.battleEnemyHp) {
    if (!ui.diceAnim.resolveAnim || ui.diceAnim.resolveAnim.totalHitDice === 0) {
      sfx.enemyHit();
    }
  }

  let maxSingleDmg = 0;
  let totalPartyDmg = 0;
  let anyKo = false;
  let anyHeal = false;
  const animDmgPlayer =
    ui.diceAnim.resolveAnim && ui.diceAnim.resolveAnim.totalUnblocked > 0
      ? ui.diceAnim.resolveAnim.playerIndex
      : -1;
  const dragonBreathTargetSet = ui.diceAnim.dragonBreathAnim
    ? new Set(ui.diceAnim.dragonBreathAnim.targets || [])
    : null;
  for (let i = 0; i < cur.hps.length; i++) {
    if (cur.hps[i] < prev.hps[i]) {
      if (i !== animDmgPlayer && !(dragonBreathTargetSet && dragonBreathTargetSet.has(i))) {
        const drop = prev.hps[i] - cur.hps[i];
        totalPartyDmg += drop;
        if (drop > maxSingleDmg) maxSingleDmg = drop;
        if (cur.hps[i] <= 0 && prev.hps[i] > 0) anyKo = true;
      }
    } else if (cur.hps[i] > prev.hps[i]) {
      anyHeal = true;
    }
  }
  if (maxSingleDmg > 0) {
    const scaledAmt = Math.max(maxSingleDmg, totalPartyDmg >= 4 ? 3 : totalPartyDmg >= 2 ? 2 : 1);
    sfx.playerDamage(scaledAmt, { isKo: anyKo, totalDamage: totalPartyDmg });
  } else if (anyHeal && !(prev.phase === 'battle' && cur.phase !== 'battle')) sfx.heal();

  // Detect Class promotion (flip from side A -> side B of the same double-sided Class card)
  let promoted = false;
  for (let i = 0; i < cur.classes.length; i++) {
    const beforeCid = prev.classes?.[i];
    const afterCid = cur.classes[i];
    if (beforeCid && afterCid && beforeCid !== afterCid) {
      const pBefore = CLASS_PAIR_BY_FACE[beforeCid];
      const pAfter = CLASS_PAIR_BY_FACE[afterCid];
      if (pBefore && pAfter && pBefore.pairId === pAfter.pairId) {
        promoted = true;
        break;
      }
    }
  }
  if (promoted) {
    sfx.classPromote();
  }

  if (cur.votesCount > prev.votesCount) {
    sfx.vote();
  }
  if (
    cur.phase === 'pathing' &&
    prev.phase === 'pathing' &&
    (cur.pathProgress > prev.pathProgress || (cur.pathSubstep === 'resolving' && prev.pathSubstep === 'prep'))
  ) {
    sfx.cardReveal();
  }
  if (cur.campCount > prev.campCount) {
    sfx.campRescue();
  }
  if (!promoted && cur.gearSig !== prev.gearSig) {
    const paidTreasure = cur.treasureCounts.some((cnt, i) => cnt < (prev.treasureCounts?.[i] || 0));
    if (paidTreasure && cur.consumableSeq === prev.consumableSeq && cur.phase !== 'battle') {
      sfx.shopBuy();
    } else {
      sfx.equip();
    }
  }
}

function computeMusicPhase() {
  const s = ui.state;
  if (ui.storyScene) {
    const sc = ui.storyScene.scene;
    if (sc?.id === 'convergence_defeat') return 'silent';
    if (sc?.id === 'convergence_prologue') return 'prologue';
    if (sc?.mode !== 'spotlight') return 'lobby';
  }
  if (ui.activeModal === 'setup') return 'lobby';
  if (s.status === 'won') return 'victory';
  if (s.status === 'lost') return 'defeat';
  if (s.status !== 'playing') return 'silent';
  if (s.phase === 'battle') {
    if (s.battle?.enemy?.id === 'warrior_princess') return 'battle_warrior_princess';
    if (s.battle?.enemy?.isBoss) return 'boss_battle';
    return s.battle?.alignmentMode === 'dark' ? 'battle_dreadwood' : 'battle_kings';
  }
  if (s.phase === 'placement' || s.phase === 'voting' || s.phase === 'pathing') {
    return s.phase;
  }
  return 'lobby';
}

function syncMusicPhase() {
  music.setPhase(computeMusicPhase());
}

function categoryIcon(cat) {
  const map = { Star: '★', Crescent: '☾', Shield: '🛡', Wand: '✦', None: '●' };
  return map[cat] || '●';
}

function renderDicePoolChips(pool) {
  const order = ['black', 'blue', 'amber', 'purple', 'red'];
  const chips = [];
  for (const col of order) {
    const n = pool[col] || 0;
    const def = DICE_DEFS[col];
    for (let i = 0; i < n; i++) {
      chips.push(
        `<span class="die-pip" title="${def.name} die" style="background:${def.color};color:${def.textColor}">${col[0].toUpperCase()}</span>`
      );
    }
  }
  return chips.join('');
}

function dispatchAction(action, payload = {}) {
  if (mp.mode === 'guest') {
    mp.sendActionToHost(action, payload);
    return true;
  }
  const changed = executePlayerAction(ui.state, ui.mySeatIndex, action, payload);
  if (changed) {
    ensureDefaultSelection();
    if (mp.mode === 'host') mp.broadcastGameState(ui.state);
    render();
    scheduleBotIfNeeded();
  }
  return changed;
}

const PAUSE_BOT_MODALS = new Set(['setup', 'astrologist', 'evasive', 'heal_target', 'smoke_bomb', 'loaded_die', 'camp_viewer', 'discard_viewer', 'bg_confirm']);

function isBotPausedByUI() {
  return Boolean(
    ui.paused ||
      PAUSE_BOT_MODALS.has(ui.activeModal) ||
      ui.revealedCardNotice ||
      ui.campWipeNotice ||
      ui.receivedMaidenNotice ||
      ui.wpFinishAnim ||
      ui.wpFinishPending ||
      ui.pendingClassStealConfirm ||
      ui.storyScene ||
      ui.storyDelayTimer
  );
}

function getWpFinishRoot() {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById('wp-finish-root');
  if (!el) {
    el = document.createElement('div');
    el.id = 'wp-finish-root';
    el.addEventListener('click', e => {
      if (e.target.closest('[data-action="dismiss-wp-finish"]')) {
        dismissWarriorPrincessFinishAnim();
      }
    });
    document.body.appendChild(el);
  }
  return el;
}

function getRemainingPreWpAnimMs() {
  const diceRem = getRemainingBattleDiceAnimMs();
  const fxRem = getRemainingEventFxMs();
  const resolveBusy = Boolean(ui.diceAnim?.resolveAnim);
  const enemyFxBusy = (ui.diceAnim?.enemyFxAnims?.length || 0) > 0;
  const noticeBusy =
    ui.paused ||
    Boolean(ui.storyScene) ||
    Boolean(ui.campWipeNotice) ||
    Boolean(ui.revealedCardNotice) ||
    Boolean(ui.diceAnim?.eventToast);
  return Math.max(diceRem, fxRem, resolveBusy || enemyFxBusy ? 120 : 0, noticeBusy ? 200 : 0);
}

function dismissWarriorPrincessFinishAnim(skipRender = false) {
  if (ui.wpFinishWaitTimer) {
    clearTimeout(ui.wpFinishWaitTimer);
    ui.wpFinishWaitTimer = null;
  }
  if (ui.wpFinishTimer) {
    clearTimeout(ui.wpFinishTimer);
    ui.wpFinishTimer = null;
  }
  if (ui.wpFinishSfxTimer) {
    clearTimeout(ui.wpFinishSfxTimer);
    ui.wpFinishSfxTimer = null;
  }
  const root = typeof document !== 'undefined' ? document.getElementById('wp-finish-root') : null;
  if (root) root.innerHTML = '';
  const hadAny = Boolean(ui.wpFinishAnim || ui.wpFinishPending);
  ui.wpFinishAnim = null;
  ui.wpFinishPending = null;
  if (!hadAny) return;
  if (!skipRender) {
    render();
    scheduleBotIfNeeded();
  }
}

function tryStartPendingWarriorPrincessFinish() {
  if (ui.wpFinishWaitTimer) {
    clearTimeout(ui.wpFinishWaitTimer);
    ui.wpFinishWaitTimer = null;
  }
  const fin = ui.wpFinishPending;
  if (!fin || ui.wpFinishAnim) return;

  const waitMs = getRemainingPreWpAnimMs();
  if (waitMs > 0) {
    ui.wpFinishWaitTimer = setTimeout(
      tryStartPendingWarriorPrincessFinish,
      Math.min(220, Math.max(70, Math.ceil(waitMs) + 30))
    );
    return;
  }

  ui.wpFinishPending = null;
  ui.wpFinishAnim = fin;
  const root = getWpFinishRoot();
  if (root) {
    // Mount outside #app so subsequent render() calls never wipe & restart the CSS animations
    root.innerHTML = renderWarriorPrincessFinishOverlay();
  }
  // Wait 0.5s after the kill screen appears before playing the slash SFX & animation
  ui.wpFinishSfxTimer = setTimeout(() => {
    ui.wpFinishSfxTimer = null;
    if (!ui.wpFinishAnim) return;
    try {
      sfx.warriorPrincessSlash();
    } catch (_) {}
  }, 500);
  ui.wpFinishTimer = setTimeout(() => {
    dismissWarriorPrincessFinishAnim();
  }, 2240);
}

function syncWarriorPrincessFinishAnim(s) {
  const fin = s?.lastWarriorPrincessFinish;
  if (!fin || !fin.id || fin.id === ui.seenWpFinishId) return;
  ui.seenWpFinishId = fin.id;
  dismissWarriorPrincessFinishAnim(true);
  ui.wpFinishPending = fin;
  tryStartPendingWarriorPrincessFinish();
}

function renderWarriorPrincessFinishOverlay() {
  const fin = ui.wpFinishAnim;
  if (!fin || !fin.enemy) return '';
  const cardHtml = renderGameCard(fin.enemy, 'enemy', {
    mode: 'full',
    liveHp: 0,
    maxHp: fin.enemyMaxHp || fin.enemy.hp || 1,
  });
  return `
    <div class="wp-finish-backdrop" data-action="dismiss-wp-finish" role="presentation" title="Click to continue">
      <div class="wp-finish-stage">
        <div class="wp-hero-figure">
          <img class="wp-hero-img" src="${esc(artUrl('assets/art/enemies/warrior_princess.webp'))}" alt="Warrior Princess" />
          <div class="wp-blade-glint"></div>
        </div>
        <div class="wp-card-stage">
          <div class="wp-card-half is-top">${cardHtml}</div>
          <div class="wp-card-half is-bottom">${cardHtml}</div>
          <svg class="wp-slash-svg" viewBox="0 0 260 340" aria-hidden="true">
            <defs>
              <linearGradient id="wpArcGrad" x1="0%" y1="80%" x2="100%" y2="20%">
                <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
                <stop offset="28%" stop-color="#e8f3ff" stop-opacity="0.95" />
                <stop offset="58%" stop-color="#ffffff" stop-opacity="1" />
                <stop offset="85%" stop-color="#ffe7b3" stop-opacity="0.9" />
                <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
              </linearGradient>
              <filter id="wpArcGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            <path class="wp-slash-arc" d="M -28 268 Q 124 148 288 74 Q 134 176 -28 268 Z" fill="url(#wpArcGrad)" filter="url(#wpArcGlow)" />
            <line class="wp-cut-seam" x1="0" y1="252" x2="260" y2="88" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" filter="url(#wpArcGlow)" />
          </svg>
        </div>
      </div>
      <div class="wp-slash-flash"></div>
    </div>
  `;
}

function findClassStealVictim(state, myIdx, optionId) {
  if (!optionId || typeof optionId !== 'string' || !optionId.startsWith('class_')) return null;
  const base = optionId.split('__')[0];
  const cid = base.slice('class_'.length);
  const targetClass = CLASS_BY_ID[cid];
  const targetPair = CLASS_PAIR_BY_FACE[cid];
  if (!targetClass || !targetPair) return null;
  const victim = state.players.find(
    other => other.index !== myIdx && other.classId && CLASS_PAIR_BY_FACE[other.classId] === targetPair
  );
  if (!victim) return null;
  return {
    optionId,
    targetClass,
    victimIndex: victim.index,
    victimName: victim.name,
    victimClass: CLASS_BY_ID[victim.classId],
  };
}

function pauseBotTimer() {
  if (ui.botTimer) {
    clearTimeout(ui.botTimer);
    ui.botTimer = null;
  }
}

function setGamePaused(nextPaused) {
  const want = Boolean(nextPaused);
  if (ui.paused === want) return;
  sfx.pauseToggle(want);
  const now = Date.now();
  ui.paused = want;
  document.body.classList.toggle('is-game-paused', want);

  const ef = ui.eventFx;
  const da = ui.diceAnim;
  const ri = ui.roundIntro;

  if (want) {
    ui.pausedAt = now;
    pauseBotTimer();

    // Freeze Event Spotlight popup & remaining timer
    if (ef?.spotlight) {
      if (ef.spotlightTimer) {
        clearTimeout(ef.spotlightTimer);
        ef.spotlightTimer = null;
      }
      if (ef.spotlightEndsAt > 0) {
        ef.spotlightRemainingMs = Math.max(450, ef.spotlightEndsAt - now);
      } else if (!ef.spotlightRemainingMs) {
        ef.spotlightRemainingMs = ef.spotlight.durationMs || 2200;
      }
      ef.spotlightEndsAt = 0;
      ef.spotlightPaused = true;
    }

    // Freeze Dice Event Toast popup
    if (da?.eventToast) {
      if (da.eventToastTimer) {
        clearTimeout(da.eventToastTimer);
        da.eventToastTimer = null;
      }
      if (da.eventToastEndsAt > 0) {
        da.eventToastRemainingMs = Math.max(450, da.eventToastEndsAt - now);
      }
      da.eventToastEndsAt = 0;
    }

    // Freeze Round Start Banner popup
    if (ri?.banner) {
      if (ri.bannerTimer) {
        clearTimeout(ri.bannerTimer);
        ri.bannerTimer = null;
      }
      if (ri.bannerEndsAt > 0) {
        ri.bannerRemainingMs = Math.max(450, ri.bannerEndsAt - now);
      }
      ri.bannerEndsAt = 0;
    }

    // Freeze bot chatter expiration cleanup
    if (ui.chatterCleanupTimer) {
      clearTimeout(ui.chatterCleanupTimer);
      ui.chatterCleanupTimer = null;
    }

    // Freeze pending story delay timer (will re-sync cleanly on resume)
    if (ui.storyDelayTimer) {
      clearTimeout(ui.storyDelayTimer);
      ui.storyDelayTimer = null;
    }

    // Pause active floating seat popups in mid-air
    document.querySelectorAll('.event-seat-floater').forEach(el => {
      try {
        el.getAnimations().forEach(a => a.pause());
      } catch (_) {}
    });

    render();
  } else {
    const pausedDur = ui.pausedAt ? Math.max(0, now - ui.pausedAt) : 0;
    ui.pausedAt = 0;

    // Preserve remaining lifetime for non-sticky bot chatter bubbles
    if (pausedDur > 0 && ui.state?.botChatter) {
      for (const c of Object.values(ui.state.botChatter)) {
        if (c && !c.stickyPhase && typeof c.at === 'number') {
          c.at += pausedDur;
        }
      }
    }

    // Resume Event Spotlight countdown
    if (ef?.spotlight) {
      ef.spotlightPaused = false;
      const rem = Math.max(450, ef.spotlightRemainingMs || 1200);
      ef.holdUntil = now + Math.min(rem, 2400);
      startEventSpotlightTimer(ef.spotlight.seq, rem);
    }

    // Resume Dice Event Toast countdown
    if (da?.eventToast) {
      const rem = Math.max(450, da.eventToastRemainingMs || 1200);
      startDiceEventToastTimer(da.eventToast.rollId, rem);
    }

    // Resume Round Start Banner countdown
    if (ri?.banner) {
      const rem = Math.max(450, ri.bannerRemainingMs || 1200);
      startRoundBannerTimer(ri.banner.seq, rem);
    }

    // Resume floating seat popups
    document.querySelectorAll('.event-seat-floater').forEach(el => {
      try {
        el.getAnimations().forEach(a => a.play());
      } catch (_) {}
    });

    render();
    scheduleBotIfNeeded();
  }
}

function syncRevealedCardBeforeRender() {
  const rev = ui.state?.lastRevealedCard;
  if (!rev || rev.revealId === ui.seenRevealId) return;
  ui.seenRevealId = rev.revealId;
  if (ui.activeModal !== 'setup') {
    ui.revealedCardNotice = rev;
    pauseBotTimer();
    if (rev.kind === 'maiden' && String(rev.location || '').toLowerCase().includes('camp')) {
      sfx.campPeek(Boolean(rev.card?.isWitch));
    }
  }
}

function syncCampWipeBeforeRender() {
  const rev = ui.state?.lastCampReveal;
  if (!rev || rev.outcome !== 'wiped' || !Array.isArray(rev.cards) || rev.cards.length === 0) return;
  const revKey = rev.revealId || rev.cards.map(c => c?.uid || c?.id || '').join('|');
  if (revKey === ui.seenCampWipeId) return;
  ui.seenCampWipeId = revKey;
  if (ui.activeModal !== 'setup' && ui.activeModal !== 'welcome') {
    ui.campWipeNotice = rev;
    pauseBotTimer();
    sfx.campWipeRumble();
  }
}

function getActiveFlipInfo(flipMap, key) {
  if (!flipMap || key === null || key === undefined || key === '') return null;
  const info = flipMap.get(key);
  if (!info || !info.durationMs) return null;
  const elapsed = Date.now() - info.startedAt;
  if (elapsed >= info.durationMs) {
    flipMap.delete(key);
    return null;
  }
  return {
    durationMs: info.durationMs,
    delayMs: -Math.max(0, Math.round(elapsed)),
  };
}

function isPromptHeldForFlip() {
  return Date.now() < (ui.flipTracker?.promptHoldUntil || 0);
}

function syncCardFlipsBeforeRender() {
  const s = ui.state;
  const ft = ui.flipTracker;
  const rf = ui.recentFlips;
  const now = Date.now();
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const pathFlipMs = reduced ? 0 : isFast ? 520 : 950;
  const miniFlipMs = reduced ? 0 : isFast ? 480 : 880;

  // Prune completed flip timers while keeping in-flight flips alive across rapid re-renders
  for (const map of [rf.pathUids, rf.campSlots, rf.classes]) {
    for (const [k, info] of map.entries()) {
      if (!info || now - info.startedAt >= info.durationMs) {
        map.delete(k);
      }
    }
  }

  const curPath = new Set();
  const curPathCardByUid = new Map();
  const curCamp = new Set();
  const curClasses = s.players.map(p => p.classId || null);

  if (s.phase === 'pathing' && s.chosenPath) {
    const lists =
      s.chosenPath === 'gate'
        ? [s.activePath || [], s.mainRoad || [], s.shortcut || [], s.destination ? [s.destination] : []]
        : [s.activePath || []];
    for (const arr of lists) {
      arr.forEach(sl => {
        if (sl && sl.faceUp && sl.card && !sl.card.hidden) {
          const uid = sl.card.uid || sl.card.name || '';
          if (uid) {
            curPath.add(uid);
            curPathCardByUid.set(uid, sl.card);
          }
        }
      });
    }
  } else {
    for (const arr of [s.gateRoad || [], s.mainRoad || [], s.shortcut || [], s.destination ? [s.destination] : []]) {
      arr.forEach(sl => {
        if (sl && sl.faceUp && sl.card && !sl.card.hidden) {
          const uid = sl.card.uid || sl.card.name || '';
          if (uid) {
            curPath.add(uid);
            curPathCardByUid.set(uid, sl.card);
          }
        }
      });
    }
  }
  s.camp.forEach((m, idx) => {
    if (m && m.faceUpInCamp && !m.hidden) {
      curCamp.add(`${idx}:${m.uid || m.name}`);
    }
  });

  const anyRoadPlaced =
    (s.gateRoad || []).some(Boolean) ||
    (s.mainRoad || []).some(Boolean) ||
    (s.shortcut || []).some(Boolean);
  const isFreshRoundDestStart =
    s.phase === 'placement' && !anyRoadPlaced && ft.lastTurnNumber !== null && s.turnNumber !== ft.lastTurnNumber;
  const freshDestUid = isFreshRoundDestStart ? s.destination?.card?.uid || s.destination?.card?.name || '' : '';

  const newlyFlippedPathCards = [];
  const canAnimate =
    ft.initialized &&
    !isPreGameOverlayOpen();

  if (canAnimate) {
    for (const uid of curPath) {
      if (!ft.pathFaceUp.has(uid)) {
        if (freshDestUid && uid === freshDestUid) continue; // Handled by launchRoundStartAnims()
        if (pathFlipMs > 0) {
          rf.pathUids.set(uid, { startedAt: now, durationMs: pathFlipMs });
        }
        const card = curPathCardByUid.get(uid);
        if (card) newlyFlippedPathCards.push(card);
      }
    }
    for (const k of curCamp) {
      if (!ft.campFaceUp.has(k) && miniFlipMs > 0) {
        rf.campSlots.set(k, { startedAt: now, durationMs: miniFlipMs });
      }
    }
    curClasses.forEach((cid, idx) => {
      if (cid && ft.classes[idx] && cid !== ft.classes[idx] && miniFlipMs > 0) {
        rf.classes.set(idx, { startedAt: now, durationMs: miniFlipMs });
      }
    });
  }

  // When a face-down Path card flips during travel, hold prompt modals & bots briefly
  // so every player clearly sees the 3D flip on the board before any modal covers it.
  if (newlyFlippedPathCards.length > 0 && s.phase === 'pathing' && pathFlipMs > 0) {
    ft.botHoldUntil = Math.max(ft.botHoldUntil || 0, now + pathFlipMs + 80);
    if (s.pendingPrompt) {
      const holdUntil = now + pathFlipMs;
      ft.promptHoldUntil = Math.max(ft.promptHoldUntil || 0, holdUntil);
      ft.promptHoldCardName = newlyFlippedPathCards[0]?.name || s.pendingPrompt.card?.name || 'Path Card';
      if (ft.promptHoldTimer) clearTimeout(ft.promptHoldTimer);
      ft.promptHoldTimer = setTimeout(() => {
        ft.promptHoldTimer = null;
        if (Date.now() >= (ft.promptHoldUntil || 0)) {
          ft.promptHoldUntil = 0;
          ft.promptHoldCardName = '';
        }
        render();
        scheduleBotIfNeeded();
      }, Math.max(40, holdUntil - Date.now() + 24));
    }
  } else if (!s.pendingPrompt && ft.promptHoldUntil > 0 && now >= ft.promptHoldUntil) {
    ft.promptHoldUntil = 0;
    ft.promptHoldCardName = '';
  }

  ft.initialized = true;
  ft.lastTurnNumber = s.turnNumber;
  ft.pathFaceUp = curPath;
  ft.campFaceUp = curCamp;
  ft.classes = curClasses;
}

function isMobileViewport() {
  return typeof window !== 'undefined' && window.innerWidth <= 900;
}

function resetMagicDrawerState() {
  const md = ui.magicDrawer;
  if (!md) return;
  if (md.autoCloseTimer) clearTimeout(md.autoCloseTimer);
  if (md.tuckTimer) clearTimeout(md.tuckTimer);
  if (md.openDoneTimer) clearTimeout(md.openDoneTimer);
  if (md.flipTimer) clearTimeout(md.flipTimer);
  if (md.maidenModalTimer) clearTimeout(md.maidenModalTimer);
  md.open = false;
  md.tab = 'path';
  md.manual = false;
  md.animState = 'closed';
  md.glowTab = null;
  md.glowUntil = 0;
  md.badge = null;
  md.autoCloseTimer = null;
  md.tuckTimer = null;
  md.openDoneTimer = null;
  md.flipTimer = null;
  md.maidenModalTimer = null;
  md.holdUntil = 0;
  md.maidenHoldUntil = 0;
  md.pendingDrawDelayMs = 0;
  md.lastAutoTurnKey = '';
  md.lastPhase = '';
  md.classFlip = null;
  md.justEquippedUid = null;
  md.trackerInitialized = false;
  md.prevMyClassId = null;
  md.prevMyEquipUid = null;
  md.prevAllyClassIds = {};
  md.prevAllyEquipUids = {};
  md.pendingAllyBadges = [];
}

function openMobileMagicDrawer(tab, opts = {}) {
  const md = ui.magicDrawer;
  if (!md) return;
  const validTab = ['hero', 'path', 'maiden', 'treasure'].includes(tab) ? tab : 'path';
  const wasOpen = md.open && md.animState !== 'tucking';
  const prevTab = md.tab;

  if (md.autoCloseTimer) {
    clearTimeout(md.autoCloseTimer);
    md.autoCloseTimer = null;
  }
  if (md.tuckTimer) {
    clearTimeout(md.tuckTimer);
    md.tuckTimer = null;
  }
  if (md.openDoneTimer) {
    clearTimeout(md.openDoneTimer);
    md.openDoneTimer = null;
  }

  md.open = true;
  md.tab = validTab;
  if (validTab === 'path' || validTab === 'maiden' || validTab === 'treasure') {
    ui.mobileHandTab = validTab;
  }
  if (opts.manual) {
    md.manual = true;
  } else if (opts.manual === false) {
    md.manual = false;
  }

  const reduced = prefersReducedMotion();
  const inflateMs = reduced ? 60 : 560;
  md.animSeq = (md.animSeq || 0) + 1;
  const seq = md.animSeq;

  if (!wasOpen) {
    md.animState = reduced ? 'open' : 'opening';
    if (!reduced) {
      md.openDoneTimer = setTimeout(() => {
        md.openDoneTimer = null;
        if (md.animSeq === seq && md.open && md.animState === 'opening') {
          md.animState = 'open';
          const dock = appEl.querySelector('.player-dock');
          if (dock) dock.classList.remove('is-drawer-opening');
        }
      }, inflateMs + 40);
    }
  } else if (prevTab !== validTab) {
    md.animState = reduced ? 'open' : 'swapping';
    if (!reduced) {
      md.openDoneTimer = setTimeout(() => {
        md.openDoneTimer = null;
        if (md.animSeq === seq && md.open && md.animState === 'swapping') {
          md.animState = 'open';
          const dock = appEl.querySelector('.player-dock');
          if (dock) dock.classList.remove('is-drawer-swapping');
        }
      }, 240);
    }
  } else {
    md.animState = 'open';
  }

  const now = Date.now();
  if (opts.glow) {
    md.glowTab = validTab;
    md.glowUntil = now + (opts.glowMs || 1900);
  }
  if (opts.badge) {
    md.badge = { tab: validTab, text: opts.badge, until: now + (opts.badgeMs || 2600) };
  }
  if (opts.holdMs && opts.holdMs > 0) {
    md.holdUntil = Math.max(md.holdUntil || 0, now + opts.holdMs);
  }
  if (opts.autoCloseMs && opts.autoCloseMs > 0 && !md.manual) {
    md.autoCloseTimer = setTimeout(() => {
      md.autoCloseTimer = null;
      if (md.animSeq === seq && md.open && !md.manual) {
        closeMobileMagicDrawer({ auto: true });
      }
    }, opts.autoCloseMs);
  }
}

function closeMobileMagicDrawer(opts = {}) {
  const md = ui.magicDrawer;
  if (!md || !md.open) return;
  if (opts.auto && md.manual) return;
  if (opts.auto && ui.dragState?.active) return;

  if (md.autoCloseTimer) {
    clearTimeout(md.autoCloseTimer);
    md.autoCloseTimer = null;
  }
  if (md.openDoneTimer) {
    clearTimeout(md.openDoneTimer);
    md.openDoneTimer = null;
  }
  if (md.tuckTimer) {
    clearTimeout(md.tuckTimer);
    md.tuckTimer = null;
  }

  const finishClose = () => {
    md.open = false;
    md.manual = false;
    md.animState = 'closed';
    md.classFlip = null;
    md.justEquippedUid = null;
    ui.mobileSelectedPathUid = null;
    if (opts.render !== false) {
      render();
      scheduleBotIfNeeded();
    }
  };

  const dock = appEl.querySelector('.player-dock');
  if (opts.immediate || prefersReducedMotion() || !isMobileViewport() || !dock) {
    finishClose();
    return;
  }

  md.animState = 'tucking';
  md.animSeq = (md.animSeq || 0) + 1;
  const seq = md.animSeq;
  dock.classList.remove('is-drawer-opening', 'is-drawer-swapping');
  dock.classList.add('is-drawer-tucking');
  const backdrop = appEl.querySelector('.magic-drawer-backdrop');
  if (backdrop) backdrop.classList.add('is-tucking');

  md.tuckTimer = setTimeout(() => {
    md.tuckTimer = null;
    if (md.animSeq !== seq) return;
    finishClose();
  }, 390);
}

function syncMagicDrawerBeforeRender() {
  const s = ui.state;
  const md = ui.magicDrawer;
  if (!s || !md) return;

  const myIdx = ui.mySeatIndex;
  const me = s.players?.[myIdx] || null;
  const preGame = isPreGameOverlayOpen();

  const curMyClassId = me?.classId || null;
  const curMyEquipUid = me?.equipment?.uid || null;
  const curAllyClassIds = {};
  const curAllyEquipUids = {};
  for (const pl of s.players || []) {
    if (pl.index === myIdx) continue;
    curAllyClassIds[pl.index] = pl.classId || null;
    curAllyEquipUids[pl.index] = pl.equipment?.uid || null;
  }

  const updateTrackers = () => {
    md.trackerInitialized = !preGame;
    md.prevMyClassId = curMyClassId;
    md.prevMyEquipUid = curMyEquipUid;
    md.prevAllyClassIds = curAllyClassIds;
    md.prevAllyEquipUids = curAllyEquipUids;
    md.lastPhase = s.phase;
  };

  md.pendingDrawDelayMs = 0;

  if (preGame || s.status !== 'playing' || !me) {
    if (md.open && (preGame || s.status !== 'playing')) {
      closeMobileMagicDrawer({ immediate: true, render: false });
    }
    updateTrackers();
    return;
  }

  if (!isMobileViewport()) {
    updateTrackers();
    return;
  }

  const now = Date.now();
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const wasOpen = md.open && md.animState !== 'tucking';
  const prevTab = md.tab;
  const isMyPlacementNow =
    s.phase === 'placement' &&
    s.activePlayerIndex === myIdx &&
    !me.isBot &&
    !s.pendingPrompt &&
    !ui.activeModal &&
    !ui.storyScene;
  const isCouncilTurnNow =
    Boolean(s.pendingPrompt && s.pendingPrompt.type === 'council_pick' && s.pendingPrompt.playerIndex === myIdx && !me.isBot);

  if (md.trackerInitialized) {
    // 1. Ally Pill Mirror badges for Class flips / Equipment pickups on mobile
    for (const pl of s.players) {
      if (pl.index === myIdx) continue;
      const prevCls = md.prevAllyClassIds[pl.index] || null;
      const prevEq = md.prevAllyEquipUids[pl.index] || null;
      if (pl.classId && pl.classId !== prevCls) {
        const cDef = CLASS_BY_ID[pl.classId];
        md.pendingAllyBadges.push({
          seat: pl.index,
          text: `→ ${cDef?.name || 'Class'}!`,
          tone: 'arcane',
        });
      } else if (pl.equipment?.uid && pl.equipment.uid !== prevEq) {
        md.pendingAllyBadges.push({
          seat: pl.index,
          text: `⚔ ${pl.equipment.name}`,
          tone: 'gold',
        });
      }
    }

    // 2. Local Player Class Gain / 3D Class Flip -> Auto-open Hero drawer!
    if (curMyClassId && curMyClassId !== md.prevMyClassId) {
      const prevCls = md.prevMyClassId;
      const inflateDelay = wasOpen && prevTab === 'hero' ? 140 : reduced ? 40 : 620;
      const totalHold = reduced ? 320 : isFast ? 1550 : 2550;
      if (md.flipTimer) {
        clearTimeout(md.flipTimer);
        md.flipTimer = null;
      }
      openMobileMagicDrawer('hero', {
        manual: false,
        glow: true,
        badge: prevCls ? 'FLIP!' : 'CLASS!',
        holdMs: totalHold,
        autoCloseMs: totalHold + 100,
      });
      if (prevCls && !reduced) {
        const flipSeq = md.animSeq;
        md.classFlip = { fromClassId: prevCls, toClassId: curMyClassId, flipped: false, seq: flipSeq };
        md.flipTimer = setTimeout(() => {
          md.flipTimer = null;
          if (!md.classFlip || md.classFlip.seq !== flipSeq) return;
          md.classFlip.flipped = true;
          const flipEl = document.getElementById('mobile-hero-class-flip');
          if (flipEl) flipEl.classList.add('is-flipped');
          try {
            sfx.cardFlip();
          } catch (_) {}
        }, inflateDelay);
      } else {
        md.classFlip = null;
      }
    } else if (curMyEquipUid && curMyEquipUid !== md.prevMyEquipUid) {
      // 3. Local Player Equipped New Gear -> Auto-open Hero drawer!
      md.justEquippedUid = curMyEquipUid;
      const holdMs = reduced ? 240 : isFast ? 1300 : 1950;
      openMobileMagicDrawer('hero', {
        manual: false,
        glow: true,
        badge: 'EQUIP',
        holdMs,
        autoCloseMs: holdMs + 80,
      });
    }

    // 4. Local Player Newly Drawn Cards -> Inflate matching compartment BEFORE card glides in!
    const localDraws = (ui.pendingDrawAnims || []).filter(a => a && a.isLocal);
    if (localDraws.length > 0) {
      const hasMaiden = localDraws.some(a => a.deckKind === 'maiden');
      const hasLoot = localDraws.some(a => a.deckKind === 'treasure');
      const hasPath = localDraws.some(a => a.deckKind === 'path');
      const targetTab = hasMaiden ? 'maiden' : hasLoot ? 'treasure' : hasPath ? 'path' : null;

      if (targetTab) {
        const needInflate = !(wasOpen && prevTab === targetTab);
        const inflateWait = reduced ? 0 : needInflate ? 500 : 90;
        const flightMs = reduced ? 120 : isFast ? 260 : 520;
        md.pendingDrawDelayMs = inflateWait;

        if (targetTab === 'maiden') {
          const settleHold = reduced ? 200 : isFast ? 520 : 820;
          const modalDelay = inflateWait + flightMs + settleHold;
          openMobileMagicDrawer('maiden', {
            manual: false,
            glow: true,
            badge: '+1 ♥',
            holdMs: modalDelay + 120,
            autoCloseMs: 0, // stays open behind the Maiden Received modal!
          });
          if (ui.receivedMaidenNotice) {
            md.maidenHoldUntil = Math.max(md.maidenHoldUntil || 0, now + modalDelay);
            if (md.maidenModalTimer) clearTimeout(md.maidenModalTimer);
            md.maidenModalTimer = setTimeout(() => {
              md.maidenModalTimer = null;
              if (Date.now() >= (md.maidenHoldUntil || 0)) {
                md.maidenHoldUntil = 0;
              }
              render();
            }, modalDelay + 25);
          }
        } else if (targetTab === 'treasure') {
          const holdMs = inflateWait + flightMs + (reduced ? 250 : isFast ? 750 : 1250);
          openMobileMagicDrawer('treasure', {
            manual: false,
            glow: true,
            badge: '+1 💰',
            holdMs,
            autoCloseMs: holdMs + 80,
          });
        } else if (targetTab === 'path') {
          const holdMs = inflateWait + flightMs + (reduced ? 200 : isFast ? 600 : 950);
          openMobileMagicDrawer('path', {
            manual: false,
            glow: true,
            badge: '+1 🗺',
            holdMs: isMyPlacementNow ? inflateWait + flightMs : holdMs,
            autoCloseMs: isMyPlacementNow ? 0 : holdMs + 80,
          });
        }
      }
    }
  }

  // 5. Auto-open Path drawer when it becomes your turn to Map (or Council pick)
  if (isMyPlacementNow) {
    const turnKey = `${s.turnNumber}:${s.activePlayerIndex}:${me.pathHand.length}`;
    if (turnKey !== md.lastAutoTurnKey) {
      md.lastAutoTurnKey = turnKey;
      if (!md.open || md.tab !== 'path') {
        openMobileMagicDrawer('path', {
          manual: false,
          glow: true,
          badge: 'TURN',
          autoCloseMs: 0,
        });
      }
    }
  } else if (isCouncilTurnNow) {
    if (!md.open) {
      openMobileMagicDrawer(ui.mobileHandTab || 'path', { manual: false, glow: true, badge: 'PICK', autoCloseMs: 0 });
    }
  } else if (
    md.open &&
    !md.manual &&
    !ui.receivedMaidenNotice &&
    md.lastPhase !== s.phase &&
    (s.phase === 'voting' || s.phase === 'battle') &&
    now >= (md.holdUntil || 0)
  ) {
    // Gently tuck drawer on phase transition into Voting or Battle so playmat/dice arena are wide open
    closeMobileMagicDrawer({ immediate: true, render: false });
  }

  updateTrackers();
}

function spawnMobileAllyBadge(seatIndex, text, tone = 'gold') {
  if (!isMobileViewport()) return;
  const pill = appEl.querySelector(`.mobile-ally-pill[data-mobile-seat="${seatIndex}"]`);
  if (!pill) return;
  pill.classList.remove('is-ally-card-landed');
  void pill.offsetWidth;
  pill.classList.add('is-ally-card-landed');
  setTimeout(() => pill.classList.remove('is-ally-card-landed'), 1450);

  const badge = document.createElement('div');
  badge.className = `mobile-ally-float-tag tone-${tone}`;
  badge.textContent = text;
  pill.appendChild(badge);
  setTimeout(() => badge.remove(), 2200);
}

function launchPendingAllyBadges() {
  const md = ui.magicDrawer;
  if (!md || !md.pendingAllyBadges?.length) return;
  const items = md.pendingAllyBadges.splice(0, md.pendingAllyBadges.length);
  items.forEach((item, idx) => {
    setTimeout(() => {
      spawnMobileAllyBadge(item.seat, item.text, item.tone);
    }, idx * 140);
  });
}

function collectPlayerOwnedUids(state) {
  const set = new Set();
  for (const pl of state.players) {
    for (const c of pl.pathHand) if (c?.uid) set.add(c.uid);
    for (const c of pl.maidenHand) if (c?.uid) set.add(c.uid);
    for (const c of pl.treasureHand) if (c?.uid) set.add(c.uid);
    if (pl.equipment?.uid) set.add(pl.equipment.uid);
    if (pl.companion?.uid) set.add(pl.companion.uid);
  }
  for (const m of getDisplayedCamp(state)) if (m?.uid) set.add(m.uid);
  return set;
}

function syncCardDrawsBeforeRender() {
  const s = ui.state;
  const dt = ui.drawTracker;
  const myIdx = ui.mySeatIndex;
  const curHands = s.players.map(pl => ({
    pathCount: pl.pathHand.length,
    bossCount: pl.pathHand.filter(c => c?.isBoss).length,
    maidenCount: pl.maidenHand.length,
    treasureCount: pl.treasureHand.length,
  }));
  const curKnownUids = collectPlayerOwnedUids(s);
  const anims = [];

  // Count Path cards placed onto the map on this render per seat so multiplayer guests
  // still see hidden-hand teammates draw replacement Path cards (3 -> 2 -> 3)!
  const seatCount = s.players.length;
  const placedPathBySeat = Array(seatCount).fill(0);
  const placedBossBySeat = Array(seatCount).fill(0);
  for (const pAnim of ui.pendingMapPlaceAnims || []) {
    if (pAnim.placedBy >= 0 && pAnim.placedBy < seatCount) {
      placedPathBySeat[pAnim.placedBy]++;
      if (pAnim.isBoss) placedBossBySeat[pAnim.placedBy]++;
    }
  }
  const pathDeckShrank =
    typeof dt.prevPathDeckLen === 'number' ? Math.max(0, dt.prevPathDeckLen - s.pathDeck.length) : null;

  const canAnimate =
    dt.initialized &&
    !isPreGameOverlayOpen() &&
    Boolean(dt.playerHands);

  const prevMyMaidenUids = dt.prevMyMaidenUids instanceof Set ? dt.prevMyMaidenUids : new Set();
  const meNow = s.players[myIdx];
  const curMyMaidenUids = new Set((meNow?.maidenHand || []).map(c => c?.uid).filter(Boolean));

  if (s.status !== 'playing') {
    ui.receivedMaidenNotice = null;
    ui.receivedMaidenQueue = [];
  }

  if (canAnimate) {
    const me = meNow;
    const handKinds = [
      { kind: 'path', prop: 'pathHand', countKey: 'pathCount' },
      { kind: 'maiden', prop: 'maidenHand', countKey: 'maidenCount' },
      { kind: 'treasure', prop: 'treasureHand', countKey: 'treasureCount' },
    ];

    // 1. Local player's drawn cards (exact UID matching prevents false triggers on swaps/transfers)
    if (me) {
      for (const { kind, prop } of handKinds) {
        for (const c of me[prop]) {
          if (c?.uid && !dt.allKnownUids.has(c.uid)) {
            anims.push({
              deckKind: kind,
              targetSeat: myIdx,
              targetUid: c.uid,
              isLocal: true,
              isBoss: Boolean(c.isBoss),
            });
          }
        }
      }

      // Queue private "Maiden Received" detail modal whenever a new Maiden enters the local player's hand
      if (s.status === 'playing' && !me.isBot) {
        for (const c of me.maidenHand) {
          if (!c?.uid || c.hidden || prevMyMaidenUids.has(c.uid)) continue;
          const alreadyQueued =
            ui.receivedMaidenNotice?.uid === c.uid ||
            ui.receivedMaidenQueue.some(item => item?.uid === c.uid);
          if (!alreadyQueued) {
            const entry = { card: c, uid: c.uid };
            if (!ui.receivedMaidenNotice) {
              ui.receivedMaidenNotice = entry;
            } else {
              ui.receivedMaidenQueue.push(entry);
            }
            pauseBotTimer();
          }
        }
      }
    }

    // 2. Other players' drawn cards (works in both Solo/Host and sanitized Guest views)
    for (const pl of s.players) {
      if (pl.index === myIdx) continue;
      const prevH = dt.playerHands[pl.index];
      if (!prevH) continue;
      for (const { kind, prop, countKey } of handKinds) {
        const cards = pl[prop];
        const hasVisibleUids = cards.length > 0 && cards.every(c => c?.uid && !c.hidden);
        if (hasVisibleUids) {
          for (const c of cards) {
            if (!dt.allKnownUids.has(c.uid)) {
              anims.push({
                deckKind: kind,
                targetSeat: pl.index,
                targetUid: null,
                isLocal: false,
                isBoss: Boolean(c.isBoss),
              });
            }
          }
        } else {
          let drawCount = Math.max(0, cards.length - prevH[countKey]);
          if (kind === 'path' && placedPathBySeat[pl.index] > 0 && (pathDeckShrank === null || pathDeckShrank > 0)) {
            const baselineAfterPlace = Math.max(0, prevH.pathCount - placedPathBySeat[pl.index]);
            drawCount = Math.max(drawCount, cards.length - baselineAfterPlace);
            if (pathDeckShrank !== null) drawCount = Math.min(drawCount, pathDeckShrank);
          }
          let newBossCount = 0;
          if (kind === 'path') {
            const curBoss = curHands[pl.index].bossCount;
            const prevBossAfterPlace = Math.max(0, (prevH.bossCount || 0) - placedBossBySeat[pl.index]);
            newBossCount = Math.max(0, curBoss - prevBossAfterPlace);
          }
          for (let k = 0; k < drawCount; k++) {
            anims.push({
              deckKind: kind,
              targetSeat: pl.index,
              targetUid: null,
              isLocal: false,
              isBoss: kind === 'path' && k < newBossCount,
            });
          }
        }
      }
    }

    // 3. Maiden dealt directly from deck into Camp (e.g., Reward overflow)
    const displayedCamp = getDisplayedCamp(s);
    if (displayedCamp.length > dt.campCount) {
      for (let i = dt.campCount; i < displayedCamp.length; i++) {
        const m = displayedCamp[i];
        const isNewFromDeck = m?.uid ? !dt.allKnownUids.has(m.uid) : true;
        if (isNewFromDeck) {
          anims.push({ deckKind: 'maiden', targetCampIdx: i, isCamp: true, isLocal: false, isBoss: false });
        }
      }
    }
  }

  const displayedCampNow = getDisplayedCamp(s);
  dt.initialized = !isPreGameOverlayOpen();
  dt.playerHands = curHands;
  dt.allKnownUids = curKnownUids;
  dt.prevMyMaidenUids = curMyMaidenUids;
  dt.campCount = displayedCampNow.length;
  dt.prevPathDeckLen = s.pathDeck.length;
  ui.pendingDrawAnims = anims.slice(0, 10);
  if (ui.pendingDrawAnims.some(a => a.isCamp)) {
    const reduced = prefersReducedMotion();
    const isFast = ui.botSpeed === 'fast';
    dt.campHoldUntil = Math.max(dt.campHoldUntil || 0, Date.now() + (reduced ? 120 : isFast ? 340 : 540));
  }
}

function getDeckPileSourceRect(deckKind) {
  const matPile = appEl.querySelector(`[data-deck-pile="${deckKind}"]`);
  if (matPile) {
    const r = matPile.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return { el: matPile, rect: r };
  }
  const hudChip = appEl.querySelector(`[data-deck-pile-hud="${deckKind}"]`);
  if (hudChip) {
    const r = hudChip.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return { el: hudChip, rect: r };
  }
  const mobilePill = appEl.querySelector(`.mobile-deck-pill[data-deck="${deckKind}"]`);
  if (mobilePill) {
    const r = mobilePill.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return { el: mobilePill, rect: r };
  }
  const board = appEl.querySelector('.center-board');
  if (board) {
    const b = board.getBoundingClientRect();
    if (b.width > 0 && b.height > 0) {
      return {
        el: null,
        rect: { left: b.left + 18, top: b.top + 18, width: 48, height: 68 },
      };
    }
  }
  return null;
}

function launchPendingDrawAnims(extraDelayMs = 0) {
  const queue = ui.pendingDrawAnims;
  if (!queue || queue.length === 0) return;
  ui.pendingDrawAnims = [];

  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const isMob = isMobileViewport();
  const drawerDelayMs = isMob && !reduced ? ui.magicDrawer?.pendingDrawDelayMs || 0 : 0;
  if (ui.magicDrawer) ui.magicDrawer.pendingDrawDelayMs = 0;

  const staggerMs = reduced ? 20 : isFast ? 70 : 120;
  const flightMs = reduced ? 120 : isFast ? 260 : isMob ? 520 : 440;

  const resolveDestEl = item => {
    if (item.isLocal && item.targetUid) {
      return (
        appEl.querySelector(`.hand-card[data-hand-uid="${CSS.escape(item.targetUid)}"]`) ||
        appEl.querySelector(`[data-hand-row="${item.deckKind}"]`)
      );
    }
    if (item.isCamp) {
      return (
        appEl.querySelector(`[data-camp-slot="${item.targetCampIdx}"]`) ||
        appEl.querySelector('.camp-zone-box')
      );
    }
    if (item.targetSeat !== undefined) {
      return (
        appEl.querySelector(`[data-bot-hand-pile="${item.targetSeat}:${item.deckKind}"]`) ||
        getVisibleSeatEl(item.targetSeat)
      );
    }
    return null;
  };

  queue.forEach((item, idx) => {
    const initialDestEl = resolveDestEl(item);
    const localDrawerWait = item.isLocal ? drawerDelayMs : 0;
    const delay = (reduced ? 0 : Math.max(extraDelayMs, localDrawerWait)) + idx * staggerMs;

    // Hide newly drawn local card or Camp slot immediately so it never flashes before the flight lands
    if (
      !reduced &&
      initialDestEl &&
      ((item.isLocal && initialDestEl.classList.contains('hand-card')) ||
        (item.isCamp && initialDestEl.classList.contains('camp-slot')))
    ) {
      initialDestEl.classList.add('draw-card-incoming');
    }

    const startLaunch = () => {
      const src = getDeckPileSourceRect(item.deckKind);
      const destEl = resolveDestEl(item) || initialDestEl;
      const destRect = destEl ? destEl.getBoundingClientRect() : null;
      const hasGeometry = Boolean(src && destRect && (destRect.width > 0 || destRect.height > 0));

      if (reduced || !hasGeometry) {
        try {
          sfx.cardDraw({ kind: item.deckKind, isBoss: item.isBoss, isLocal: item.isLocal });
        } catch (_) {}
        if (initialDestEl) initialDestEl.classList.remove('draw-card-incoming');
        if (item.isLocal && destEl) {
          destEl.classList.remove('draw-card-incoming');
          destEl.classList.add('draw-card-arrived', `draw-arrived-${item.deckKind}`);
          if (item.isBoss) destEl.classList.add('is-boss-arrived');
          setTimeout(() => {
            destEl.classList.remove('draw-card-arrived', `draw-arrived-${item.deckKind}`, 'is-boss-arrived');
          }, 520);
        }
        return;
      }

      if (
        (item.isLocal && destEl.classList.contains('hand-card')) ||
        (item.isCamp && destEl.classList.contains('camp-slot'))
      ) {
        destEl.classList.add('draw-card-incoming');
      }

      const startW = Math.max(44, Math.min(68, src.rect.width || 56));
      const startH = Math.round(startW * 1.4);
      const startX = src.rect.left + src.rect.width / 2 - startW / 2;
      const startY = src.rect.top + src.rect.height / 2 - startH / 2;

      const endX = destRect.left + destRect.width / 2 - startW / 2;
      const endY = destRect.top + destRect.height / 2 - startH / 2;
      const dx = endX - startX;
      const dy = endY - startY;
      const midX = dx * 0.48;
      const midY = dy * 0.4 - Math.min(64, Math.max(24, Math.hypot(dx, dy) * 0.14));
      const endScale = item.isLocal
        ? Math.max(1.05, Math.min(1.55, (destRect.width || startW) / startW))
        : item.isCamp
          ? Math.max(0.75, Math.min(1.2, (destRect.width || startW) / startW))
          : 0.66;
      const tiltDeg = dx >= 0 ? 10 : -10;
      const backArt = item.isBoss ? BACKS.boss : BACKS[item.deckKind] || BACKS.path;

      const fly = document.createElement('div');
      fly.className = `draw-flight-card draw-kind-${item.deckKind} ${item.isBoss ? 'is-boss-draw' : ''}`;
      fly.style.width = `${startW}px`;
      fly.style.height = `${startH}px`;
      fly.style.left = `${Math.round(startX)}px`;
      fly.style.top = `${Math.round(startY)}px`;
      fly.innerHTML = `<img src="${artUrl(backArt)}" alt="" draggable="false" />`;

      document.body.appendChild(fly);
      // Tactile recoil lift & glow on source deck pile
      if (src.el) {
        src.el.classList.remove('deck-pile-draw-pulse');
        void src.el.offsetWidth;
        src.el.classList.add('deck-pile-draw-pulse');
        setTimeout(() => src.el.classList.remove('deck-pile-draw-pulse'), 320);
      }

      try {
        sfx.cardDraw({ kind: item.deckKind, isBoss: item.isBoss, isLocal: item.isLocal });
      } catch (_) {}

      const anim = fly.animate(
        [
          {
            transform: 'translate3d(0px, -6px, 0) scale(1.04) rotate(0deg)',
            opacity: 0.98,
          },
          {
            transform: `translate3d(${Math.round(midX)}px, ${Math.round(midY)}px, 0) scale(${Math.max(1.14, endScale * 1.06).toFixed(3)}) rotate(${tiltDeg}deg)`,
            opacity: 1,
            offset: 0.5,
          },
          {
            transform: `translate3d(${Math.round(dx)}px, ${Math.round(dy)}px, 0) scale(${endScale.toFixed(3)}) rotate(0deg)`,
            opacity: item.isLocal ? 0.96 : 0.85,
          },
        ],
        {
          duration: flightMs,
          easing: 'cubic-bezier(0.22, 0.88, 0.32, 1)',
          fill: 'forwards',
        }
      );

      let cleaned = false;
      const finish = () => {
        if (cleaned) return;
        cleaned = true;
        fly.remove();
        const liveDest = resolveDestEl(item);
        if (initialDestEl && initialDestEl !== liveDest) {
          initialDestEl.classList.remove('draw-card-incoming');
        }
        if (destEl && destEl !== liveDest) {
          destEl.classList.remove('draw-card-incoming');
        }
        if (item.isLocal && liveDest?.classList.contains('hand-card')) {
          liveDest.classList.remove('draw-card-incoming', 'draw-card-arrived', `draw-arrived-${item.deckKind}`, 'is-boss-arrived');
          void liveDest.offsetWidth;
          liveDest.classList.add('draw-card-arrived', `draw-arrived-${item.deckKind}`);
          if (item.isBoss) liveDest.classList.add('is-boss-arrived');
          try {
            sfx.cardHandSnap({ kind: item.deckKind, isBoss: item.isBoss });
          } catch (_) {}
          setTimeout(() => {
            liveDest.classList.remove('draw-card-arrived', `draw-arrived-${item.deckKind}`, 'is-boss-arrived');
          }, 680);
        } else if (liveDest) {
          liveDest.classList.remove('draw-card-incoming', 'draw-target-bump');
          void liveDest.offsetWidth;
          liveDest.classList.add('draw-target-bump');
          if (item.isCamp) {
            try {
              sfx.cardHandSnap({ kind: 'maiden', isBoss: false });
            } catch (_) {}
          } else if (!item.isLocal && isMob && item.targetSeat !== undefined) {
            const label =
              item.deckKind === 'treasure'
                ? '+1 💰'
                : item.deckKind === 'maiden'
                  ? '+1 ♥'
                  : item.isBoss
                    ? '+1 ☠ Boss'
                    : null;
            if (label) {
              const tone = item.isBoss ? 'bad' : item.deckKind === 'maiden' ? 'maiden' : 'gold';
              spawnMobileAllyBadge(item.targetSeat, label, tone);
            }
          }
          setTimeout(() => liveDest.classList.remove('draw-target-bump'), 380);
        }
      };

      anim.addEventListener('finish', finish, { once: true });
      anim.addEventListener('cancel', finish, { once: true });
      setTimeout(finish, flightMs + 160);
    };

    const holdUntil = Date.now() + delay + flightMs + (isFast ? 120 : 280);
    ui.drawTracker.botHoldUntil = Math.max(ui.drawTracker.botHoldUntil || 0, holdUntil);

    if (delay > 0) setTimeout(startLaunch, delay);
    else startLaunch();
  });
}

function syncMapPlacementsBeforeRender() {
  const s = ui.state;
  const pt = ui.placeTracker;
  if (!s || !pt) return;

  const roadEntries = [];
  (s.gateRoad || []).forEach((sl, idx) => {
    roadEntries.push([`gate:${idx}`, sl, `.anchor-g${idx + 1} .path-slot`]);
  });
  (s.mainRoad || []).forEach((sl, idx) => {
    roadEntries.push([`main:${idx}`, sl, `.anchor-m${idx + 1} .path-slot`]);
  });
  (s.shortcut || []).forEach((sl, idx) => {
    roadEntries.push([`shortcut:${idx}`, sl, `.anchor-s${idx + 1} .path-slot`]);
  });

  const curSlots = {};
  for (const [key, sl] of roadEntries) {
    if (sl && sl.card) {
      curSlots[key] = sl.card.uid || sl.card.name || 'placed';
    }
  }

  const sameRound = pt.turnNumber === s.turnNumber;
  const canAnimate =
    pt.initialized &&
    sameRound &&
    !isPreGameOverlayOpen();

  const queued = [];
  if (canAnimate) {
    for (const [key, sl, anchorSelector] of roadEntries) {
      if (sl && sl.card && !pt.slots[key]) {
        queued.push({
          slotKey: key,
          anchorSelector,
          placedBy: sl.placedBy,
          isLocal: sl.placedBy === ui.mySeatIndex,
          faceUp: Boolean(sl.faceUp),
          isBoss: Boolean(sl.card.isBoss),
          cardUid: sl.card.uid || sl.card.name || '',
        });
      }
    }
  }

  pt.initialized = true;
  pt.turnNumber = s.turnNumber;
  pt.slots = curSlots;

  if (queued.length > 0) {
    const reduced = prefersReducedMotion();
    const isFast = ui.botSpeed === 'fast';
    const flightMs = reduced ? 0 : isFast ? 210 : 350;
    const holdMs = reduced ? 60 : isFast ? 280 : 480;
    const now = Date.now();
    pt.botHoldUntil = Math.max(pt.botHoldUntil || 0, now + holdMs);
    if (!pt.inFlightBySeat || typeof pt.inFlightBySeat !== 'object') pt.inFlightBySeat = {};
    for (const q of queued) {
      if (q.placedBy !== null && q.placedBy !== undefined && !q.isLocal && flightMs > 0) {
        pt.inFlightBySeat[q.placedBy] = Math.max(pt.inFlightBySeat[q.placedBy] || 0, now + flightMs + 60);
      }
    }
    ui.pendingMapPlaceAnims.push(...queued);
  }
}

function launchPendingMapPlaceAnims() {
  const queue = ui.pendingMapPlaceAnims;
  if (!queue || queue.length === 0) return false;
  ui.pendingMapPlaceAnims = [];

  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const flightMs = reduced ? 0 : isFast ? 210 : 350;
  let launchedFlight = false;

  queue.forEach((item, idx) => {
    const destEl = appEl.querySelector(item.anchorSelector);
    const recentDragDrop =
      item.isLocal && ui.lastDragDropPoint && Date.now() - ui.lastDragDropPoint.at < 950;
    if (recentDragDrop) {
      ui.lastDragDropPoint = null;
    }

    const triggerLanding = (restartFlip = false) => {
      const hadSeatHold =
        item.placedBy !== null &&
        item.placedBy !== undefined &&
        (ui.placeTracker?.inFlightBySeat?.[item.placedBy] || 0) > 0;
      if (hadSeatHold) {
        ui.placeTracker.inFlightBySeat[item.placedBy] = 0;
      }
      const liveDest = appEl.querySelector(item.anchorSelector) || destEl;
      if (destEl) destEl.classList.remove('map-card-incoming');
      if (liveDest) {
        liveDest.classList.remove('map-card-incoming', 'map-card-just-landed', 'is-boss-landed');
        void liveDest.offsetWidth;
        liveDest.classList.add('map-card-just-landed');
        if (item.isBoss) liveDest.classList.add('is-boss-landed');
        if (restartFlip && item.faceUp) {
          const flipper = liveDest.querySelector('.slot-card-flipper');
          const front = liveDest.querySelector('.slot-card-flip-front');
          if (flipper) {
            flipper.style.animationDelay = '0ms';
            flipper.style.animation = 'none';
            void flipper.offsetWidth;
            flipper.style.animation = '';
          }
          if (front) {
            front.style.animationDelay = '0ms';
            front.style.animation = 'none';
            void front.offsetWidth;
            front.style.animation = '';
          }
        }
        setTimeout(() => {
          liveDest.classList.remove('map-card-just-landed', 'is-boss-landed');
        }, 520);
      }
      try {
        sfx.mapCardPlace({ faceUp: item.faceUp, isBoss: item.isBoss });
      } catch (_) {}
      // If a bot's mapping chatter line was waiting for this card to land (and no story timer will render right after), reveal it now
      if (hadSeatHold && !ui.storyDelayTimer && !ui.storyScene && ui.state?.botChatter?.[item.placedBy]) {
        setTimeout(() => {
          if (!ui.storyScene) render();
        }, 40);
      }
    };

    if (reduced || recentDragDrop || !destEl) {
      triggerLanding(false);
      return;
    }

    const destRect = destEl.getBoundingClientRect();
    let srcEl = null;
    if (item.isLocal) {
      srcEl =
        appEl.querySelector('.player-dock [data-hand-row="path"]') ||
        appEl.querySelector('.player-dock');
    } else if (item.placedBy !== null && item.placedBy !== undefined) {
      srcEl =
        appEl.querySelector(`[data-bot-hand-pile="${item.placedBy}:path"]`) ||
        getVisibleSeatEl(item.placedBy);
    }

    const srcRect = srcEl ? srcEl.getBoundingClientRect() : null;
    if (
      !srcRect ||
      (srcRect.width === 0 && srcRect.height === 0) ||
      (destRect.width === 0 && destRect.height === 0)
    ) {
      triggerLanding(false);
      return;
    }

    launchedFlight = true;
    destEl.classList.add('map-card-incoming');

    // Keep face-up flip timestamp aligned with landing so rapid re-renders don't finish the flip early
    if (item.faceUp && item.cardUid && ui.recentFlips?.pathUids?.has(item.cardUid)) {
      const fInfo = ui.recentFlips.pathUids.get(item.cardUid);
      fInfo.startedAt = Date.now() + flightMs;
    }

    const startW = Math.max(46, Math.min(74, item.isLocal ? 66 : 52));
    const startH = Math.round(startW * 1.4);
    const startX = srcRect.left + srcRect.width / 2 - startW / 2;
    const startY = srcRect.top + srcRect.height / 2 - startH / 2;
    const endX = destRect.left + destRect.width / 2 - startW / 2;
    const endY = destRect.top + destRect.height / 2 - startH / 2;
    const dx = endX - startX;
    const dy = endY - startY;
    const midX = dx * 0.48;
    const midY = dy * 0.44 - Math.min(54, Math.max(22, Math.hypot(dx, dy) * 0.14));
    const endScale = Math.max(0.85, Math.min(1.85, destRect.width / startW));
    const tiltDeg = dx >= 0 ? 8 : -8;

    const fly = document.createElement('div');
    fly.className = `map-place-flight-card ${item.isBoss ? 'is-boss-flight' : ''} ${item.faceUp ? 'is-faceup-flight' : ''}`;
    fly.style.width = `${startW}px`;
    fly.style.height = `${startH}px`;
    fly.style.left = `${Math.round(startX)}px`;
    fly.style.top = `${Math.round(startY)}px`;
    fly.innerHTML = `<img src="${artUrl(item.isBoss ? BACKS.boss : BACKS.path)}" alt="" draggable="false" />`;

    const delay = idx * (isFast ? 60 : 95);
    const startFlight = () => {
      document.body.appendChild(fly);
      try {
        sfx.cardWhoosh();
      } catch (_) {}

      const anim = fly.animate(
        [
          {
            transform: 'translate3d(0px, 0px, 0) scale(0.92) rotate(0deg)',
            opacity: 0.94,
          },
          {
            transform: `translate3d(${Math.round(midX)}px, ${Math.round(midY)}px, 0) scale(${(endScale * 1.1).toFixed(3)}) rotate(${tiltDeg}deg)`,
            opacity: 1,
            offset: 0.52,
          },
          {
            transform: `translate3d(${Math.round(dx)}px, ${Math.round(dy)}px, 0) scale(${endScale.toFixed(3)}) rotate(0deg)`,
            opacity: 1,
          },
        ],
        {
          duration: flightMs,
          easing: 'cubic-bezier(0.2, 0.85, 0.3, 1)',
          fill: 'forwards',
        }
      );

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (fly.parentNode) fly.remove();
        triggerLanding(true);
      };
      anim.addEventListener('finish', finish, { once: true });
      anim.addEventListener('cancel', finish, { once: true });
      setTimeout(finish, flightMs + 140);
    };

    if (delay > 0) setTimeout(startFlight, delay);
    else startFlight();
  });

  return launchedFlight;
}

function isPartyTraveling() {
  return Date.now() < (ui.travelAnim?.inFlightUntil || 0);
}

function getSlotAnchorSelector(slot, isShortTravel = false) {
  if (!slot) return null;
  if (slot.isDestination) return '.anchor-dest';
  const rIdx = slot.roadSlotIndex ?? 0;
  if (slot.origin === 'gate') return `.anchor-g${rIdx + 1}`;
  if (slot.origin === 'shortcut' || (!slot.origin && isShortTravel)) return `.anchor-s${rIdx + 1}`;
  return `.anchor-m${rIdx + 1}`;
}

function syncTravelAnimBeforeRender() {
  const s = ui.state;
  const ta = ui.travelAnim;
  if (!s || !ta) return;

  const isOverlayOpen = isPreGameOverlayOpen();

  if (s.status !== 'playing' || isOverlayOpen) {
    if (ta.timer) {
      clearTimeout(ta.timer);
      ta.timer = null;
    }
    if (ta.rafId) {
      cancelAnimationFrame(ta.rafId);
      ta.rafId = null;
    }
    ta.inFlightUntil = 0;
    return;
  }

  if (s.phase !== 'pathing' || !s.chosenPath) {
    if (s.phase !== 'battle') {
      ta.seenStepKey = '';
      ta.activeKey = '';
    }
    if (ta.timer) {
      clearTimeout(ta.timer);
      ta.timer = null;
    }
    if (ta.rafId) {
      cancelAnimationFrame(ta.rafId);
      ta.rafId = null;
    }
    ta.inFlightUntil = 0;
    return;
  }

  if (s.pathSubstep !== 'prep') return;

  const stepKey = `${s.turnNumber}:${s.chosenPath}:${s.pathProgress}`;
  if (stepKey === ta.seenStepKey) return;

  ta.seenStepKey = stepKey;
  const slots = s.activePath || [];
  const isShort = s.chosenPath === 'shortcut';
  const fromSlot = s.pathProgress > 0 ? slots[s.pathProgress - 1] : null;
  const toSlot = slots[s.pathProgress] || null;
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const durationMs = reduced ? 0 : isFast ? 520 : 1080;

  if (ta.timer) {
    clearTimeout(ta.timer);
    ta.timer = null;
  }
  if (ta.rafId) {
    cancelAnimationFrame(ta.rafId);
    ta.rafId = null;
  }

  ta.activeKey = stepKey;
  ta.route = s.chosenPath;
  const gateAlreadyCleared =
    s.chosenPath !== 'gate' && (s.gateRoad || []).some(sl => sl && sl.resolved);
  ta.fromSlotSelector = fromSlot
    ? getSlotAnchorSelector(fromSlot, isShort)
    : gateAlreadyCleared
    ? '.anchor-g1'
    : null;
  ta.toSlotSelector = toSlot ? getSlotAnchorSelector(toSlot, isShort) : '.anchor-dest';
  ta.targetLabel = getActivePathSlotLabel(s, s.pathProgress);
  ta.lastFootstepIdx = -1;

  if (durationMs <= 0) {
    ta.startedAt = 0;
    ta.durationMs = 0;
    ta.inFlightUntil = 0;
    return;
  }

  const now = Date.now();
  ta.startedAt = now;
  ta.durationMs = durationMs;
  ta.inFlightUntil = now + durationMs + 120;
  ta.botHoldUntil = Math.max(ta.botHoldUntil || 0, now + durationMs + (isFast ? 140 : 280));

  ta.timer = setTimeout(() => {
    ta.timer = null;
    if (ta.activeKey !== stepKey) return;
    ta.inFlightUntil = 0;
    try {
      sfx.partyArrive(isShort);
    } catch (_) {}
    render();
    scheduleBotIfNeeded();
  }, durationMs + 28);
}

function getRemainingEventFxMs() {
  const ef = ui.eventFx;
  const now = Date.now();
  const roundHold = Math.max(0, (ui.roundIntro?.botHoldUntil || 0) - now);
  const flipHold = Math.max(0, (ui.flipTracker?.botHoldUntil || 0) - now);
  const placeHold = Math.max(0, (ui.placeTracker?.botHoldUntil || 0) - now);
  const drawHold = Math.max(0, (ui.drawTracker?.botHoldUntil || 0) - now);
  const travelHold = Math.max(0, (ui.travelAnim?.botHoldUntil || 0) - now);
  const convHold = Math.max(0, (ui.convergenceAnim?.holdUntil || 0) - now);
  const drawerHold = Math.max(0, (ui.magicDrawer?.holdUntil || 0) - now);
  const baseHold = Math.max(roundHold, flipHold, placeHold, drawHold, travelHold, convHold, drawerHold);
  if (!ef) return baseHold;
  if (ef.spotlightPaused && ef.spotlight) return Math.max(550, baseHold);
  return Math.max(baseHold, Math.max(0, (ef.holdUntil || 0) - now));
}

function captureBossConvergenceOrigin(boss) {
  const selectors = [
    boss?.uid ? `.path-slot[data-card-uid="${CSS.escape(boss.uid)}"]` : null,
    boss?.id ? `.path-slot .game-card[data-card-id="${CSS.escape(boss.id)}"]` : null,
    '.enemy-card-stage',
    '.path-slot img[alt="Face-down Boss card"]',
    boss?.uid ? `[data-uid="${CSS.escape(boss.uid)}"]` : null,
    '.mini-back-stack.is-boss-hand',
  ].filter(Boolean);
  for (const sel of selectors) {
    const el = appEl.querySelector(sel);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 8 && r.height > 8) {
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      }
    }
  }
  const board = appEl.querySelector('.center-board');
  if (board) {
    const b = board.getBoundingClientRect();
    if (b.width > 0 && b.height > 0) {
      return { left: b.left + b.width / 2 - 46, top: b.top + b.height / 2 - 64, width: 92, height: 128 };
    }
  }
  return {
    left: window.innerWidth / 2 - 46,
    top: window.innerHeight / 2 - 64,
    width: 92,
    height: 128,
  };
}

function syncConvergenceAnimBeforeRender() {
  const s = ui.state;
  const ca = ui.convergenceAnim;
  if (!s || !ca) return;
  const escaped = Array.isArray(s.escapedBosses) ? s.escapedBosses : [];

  if (isPreGameOverlayOpen()) {
    ca.initialized = false;
    ca.seenCount = escaped.length;
    ca.seenUids = new Set(escaped.map(b => b?.uid || b?.id).filter(Boolean));
    ca.pending = [];
    return;
  }

  if (escaped.length < ca.seenCount) {
    ca.seenCount = escaped.length;
    ca.seenUids = new Set(escaped.map(b => b?.uid || b?.id).filter(Boolean));
    ca.pending = [];
    return;
  }

  if (ca.initialized && escaped.length > ca.seenCount) {
    for (let i = ca.seenCount; i < escaped.length; i++) {
      const boss = escaped[i];
      if (!boss) continue;
      const key = boss.uid || `${boss.id}_${i}`;
      if (ca.seenUids.has(key)) continue;
      ca.seenUids.add(key);
      ca.pending.push({
        boss: { ...boss },
        slotIdx: i,
        newTotal: i + 1,
        originRect: captureBossConvergenceOrigin(boss),
      });
    }
  } else {
    ca.seenUids = new Set(escaped.map((b, i) => b?.uid || `${b?.id}_${i}`).filter(Boolean));
  }

  ca.initialized = true;
  ca.seenCount = escaped.length;
}

function findConvergenceTarget(slotIdx) {
  const candidates = [
    appEl.querySelector(`[data-convergence-slot="${slotIdx}"]`),
    appEl.querySelector('.boss-zone-box'),
    appEl.querySelector('.mobile-hdr-pill.is-escaped'),
    appEl.querySelector('.counter-chip.danger-chip'),
  ].filter(Boolean);
  for (const el of candidates) {
    const r = el.getBoundingClientRect();
    if (r.width > 4 && r.height > 4) return { el, rect: r };
  }
  return null;
}

function launchPendingConvergenceAnims() {
  const ca = ui.convergenceAnim;
  if (!ca || !ca.pending || ca.pending.length === 0) return;
  const items = ca.pending.splice(0, ca.pending.length);
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const totalFlightMs = reduced ? 320 : isFast ? 900 : 1420;
  const staggerMs = reduced ? 120 : isFast ? 350 : 620;
  ca.holdUntil = Math.max(ca.holdUntil || 0, Date.now() + totalFlightMs + (items.length - 1) * staggerMs + 280);

  items.forEach((item, idx) => {
    const target = findConvergenceTarget(item.slotIdx);
    const destEl = target?.el || null;
    if (destEl && destEl.classList.contains('boss-slot')) {
      destEl.classList.add('is-convergence-incoming');
    }

    setTimeout(() => {
      try {
        sfx.convergenceToll(item.newTotal);
      } catch (_) {}

      const freshTarget = findConvergenceTarget(item.slotIdx) || target;
      const destRect = freshTarget?.rect || {
        left: window.innerWidth - 90,
        top: 64,
        width: 56,
        height: 76,
      };
      const origin = item.originRect || {
        left: window.innerWidth / 2 - 46,
        top: window.innerHeight / 2 - 64,
        width: 92,
        height: 128,
      };

      const layer = document.createElement('div');
      layer.className = 'convergence-flight-layer';

      const ribbon = document.createElement('div');
      ribbon.className = 'convergence-flight-ribbon';
      ribbon.innerHTML = `
        <div class="convergence-flight-ribbon-eyebrow">${
          item.newTotal >= 3
            ? '💀 THE CONVERGENCE IS COMPLETE · 3/3'
            : `⚠ CONVERGENCE GROWS · ${item.newTotal}/3`
        }</div>
        <div class="convergence-flight-ribbon-title">${esc(item.boss.name)} joins The Convergence!</div>
      `;
      layer.appendChild(ribbon);

      const card = document.createElement('div');
      card.className = 'convergence-flight-card';
      card.style.width = `${origin.width}px`;
      card.style.height = `${origin.height}px`;
      card.style.transform = `translate3d(${origin.left}px, ${origin.top}px, 0)`;
      card.innerHTML = `
        <div class="convergence-flight-ring"></div>
        <div class="convergence-flight-inner">
          <img src="${esc(cleanArtUrl(item.boss.img))}" alt="${esc(item.boss.name)}" draggable="false" />
          <div class="convergence-flight-title">${esc(item.boss.name)}</div>
        </div>
      `;
      layer.appendChild(card);
      document.body.appendChild(layer);

      requestAnimationFrame(() => {
        ribbon.classList.add('is-shown');
      });

      const hoverW = Math.min(138, Math.max(106, window.innerWidth * 0.14));
      const hoverH = Math.round(hoverW * 1.38);
      const hoverX = Math.round(window.innerWidth / 2 - hoverW / 2);
      const hoverY = Math.round(Math.max(window.innerHeight * 0.34, 150) - hoverH * 0.15);

      let arrived = false;
      const onArrive = () => {
        if (arrived) return;
        arrived = true;
        try {
          sfx.convergenceImpact();
        } catch (_) {}
        const liveSlot = appEl.querySelector(`[data-convergence-slot="${item.slotIdx}"]`);
        if (liveSlot) {
          liveSlot.classList.remove('is-convergence-incoming');
          liveSlot.classList.remove('is-convergence-slam');
          void liveSlot.offsetWidth;
          liveSlot.classList.add('is-convergence-slam');
          setTimeout(() => liveSlot.classList.remove('is-convergence-slam'), 650);
        }
        const pulseEls = appEl.querySelectorAll('.boss-zone-box, .mobile-hdr-pill.is-escaped, .counter-chip.danger-chip');
        pulseEls.forEach(el => {
          el.classList.remove('is-convergence-pulse');
          void el.offsetWidth;
          el.classList.add('is-convergence-pulse');
          setTimeout(() => el.classList.remove('is-convergence-pulse'), 820);
        });
        card.style.opacity = '0';
        ribbon.classList.remove('is-shown');
        setTimeout(() => {
          if (layer.parentNode) layer.parentNode.removeChild(layer);
        }, 360);
      };

      setTimeout(onArrive, totalFlightMs + 220);
      if (typeof card.animate === 'function' && !reduced) {
        try {
          const anim = card.animate(
            [
              {
                transform: `translate3d(${origin.left}px, ${origin.top}px, 0) scale(1) rotate(-4deg)`,
                width: `${origin.width}px`,
                height: `${origin.height}px`,
                offset: 0,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              },
              {
                transform: `translate3d(${hoverX}px, ${hoverY}px, 0) scale(1.06) rotate(0deg)`,
                width: `${hoverW}px`,
                height: `${hoverH}px`,
                offset: 0.32,
                easing: 'ease-in-out',
              },
              {
                transform: `translate3d(${hoverX}px, ${hoverY - 6}px, 0) scale(1.08) rotate(1deg)`,
                width: `${hoverW}px`,
                height: `${hoverH}px`,
                offset: 0.60,
                easing: 'cubic-bezier(0.55, 0.05, 0.35, 1)',
              },
              {
                transform: `translate3d(${destRect.left}px, ${destRect.top}px, 0) scale(1) rotate(0deg)`,
                width: `${Math.max(40, destRect.width)}px`,
                height: `${Math.max(54, destRect.height)}px`,
                offset: 1,
              },
            ],
            { duration: totalFlightMs, fill: 'forwards' }
          );
          anim.addEventListener('finish', onArrive, { once: true });
          anim.addEventListener('cancel', onArrive, { once: true });
        } catch (_) {
          onArrive();
        }
      } else {
        setTimeout(onArrive, totalFlightMs);
      }
    }, idx * staggerMs);
  });
}

function syncRoundStartBeforeRender() {
  const s = ui.state;
  const ri = ui.roundIntro;
  if (!s || !ri) return;
  const anyRoadPlaced =
    (s.gateRoad || []).some(Boolean) ||
    (s.mainRoad || []).some(Boolean) ||
    (s.shortcut || []).some(Boolean);
  if (s.phase !== 'placement' || anyRoadPlaced) {
    if (ri.banner) {
      ri.banner = null;
      if (ri.bannerTimer) {
        clearTimeout(ri.bannerTimer);
        ri.bannerTimer = null;
      }
    }
    return;
  }
  if (
    s.status !== 'playing' ||
    isPreGameOverlayOpen() ||
    ui.storyScene
  ) {
    return;
  }
  const destCard = s.destination?.card || null;
  const mat = getPlaymatLayout(s);
  const key = `${s.turnNumber}:${mat.id}:${destCard ? destCard.uid || destCard.name : 'no_dest'}`;
  if (key === ri.seenKey) return;

  ri.seenKey = key;
  ri.seq = (ri.seq || 0) + 1;
  const seq = ri.seq;
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const now = Date.now();
  const bannerMs = reduced ? 900 : isFast ? 1450 : 2100;
  const botHoldMs = reduced ? 180 : isFast ? 620 : destCard ? 1080 : 850;

  ri.banner = {
    seq,
    turnNumber: s.turnNumber,
    matLabel: mat.matLabel,
    matName: mat.name,
    leaderName: s.players[s.leaderIndex]?.name || 'Torchbearer',
    leaderIdx: s.leaderIndex,
    destName: destCard ? destCard.name : 'Final Stretch (Deck Empty)',
    isBoss: Boolean(destCard?.isBoss),
    durationMs: bannerMs,
  };
  ri.pendingDestFlight = destCard
    ? {
        card: destCard,
        isBoss: Boolean(destCard.isBoss),
        turnNumber: s.turnNumber,
      }
    : null;
  ri.boardIntroUntil = now + (reduced ? 180 : 740);
  ri.botHoldUntil = now + botHoldMs;

  startRoundBannerTimer(seq, bannerMs);
}

function startRoundBannerTimer(seq, delayMs) {
  const ri = ui.roundIntro;
  if (!ri) return;
  if (ri.bannerTimer) {
    clearTimeout(ri.bannerTimer);
    ri.bannerTimer = null;
  }
  const safeMs = Math.max(250, delayMs || 1500);
  ri.bannerRemainingMs = safeMs;
  if (ui.paused) {
    ri.bannerEndsAt = 0;
    return;
  }
  ri.bannerEndsAt = Date.now() + safeMs;
  ri.bannerTimer = setTimeout(() => {
    ri.bannerTimer = null;
    if (ui.paused) return;
    if (!ri.banner || ri.banner.seq !== seq) return;
    ri.banner = null;
    ri.bannerEndsAt = 0;
    ri.bannerRemainingMs = 0;
    const el = document.getElementById('round-start-banner');
    if (el) el.remove();
  }, safeMs);
}

function launchRoundStartAnims() {
  const ri = ui.roundIntro;
  const flight = ri?.pendingDestFlight;
  if (!flight) return;
  ri.pendingDestFlight = null;

  const destSlotEl = appEl.querySelector('.anchor-dest .destination-slot');
  if (!destSlotEl) return;

  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const flightMs = reduced ? 120 : isFast ? 270 : 450;

  const playArrivalFlip = () => {
    const liveDest = appEl.querySelector('.anchor-dest .destination-slot');
    if (!liveDest) return;
    liveDest.classList.remove('dest-card-incoming');
    liveDest.classList.remove('card-just-flipped', 'dest-just-arrived', 'is-boss-arrival');
    void liveDest.offsetWidth;
    liveDest.classList.add('card-just-flipped', 'dest-just-arrived');
    if (flight.isBoss) liveDest.classList.add('is-boss-arrival');
    try {
      sfx.eventReveal?.(flight.isBoss ? 'danger' : 'light');
    } catch (_) {}
    setTimeout(() => {
      liveDest.classList.remove('card-just-flipped', 'dest-just-arrived', 'is-boss-arrival');
    }, 1050);
  };

  if (reduced) {
    playArrivalFlip();
    return;
  }

  const src = getDeckPileSourceRect('path');
  const destRect = destSlotEl.getBoundingClientRect();
  if (!src || (destRect.width === 0 && destRect.height === 0)) {
    playArrivalFlip();
    return;
  }

  destSlotEl.classList.add('dest-card-incoming');

  const startW = Math.max(46, Math.min(72, src.rect.width || 60));
  const startH = Math.round(startW * 1.4);
  const startX = src.rect.left + src.rect.width / 2 - startW / 2;
  const startY = src.rect.top + src.rect.height / 2 - startH / 2;

  const endX = destRect.left + destRect.width / 2 - startW / 2;
  const endY = destRect.top + destRect.height / 2 - startH / 2;
  const dx = endX - startX;
  const dy = endY - startY;
  const midX = dx * 0.5;
  const midY = dy * 0.44 - Math.min(58, Math.max(24, Math.hypot(dx, dy) * 0.14));
  const endScale = Math.max(0.85, Math.min(1.65, destRect.width / startW));

  const fly = document.createElement('div');
  fly.className = `dest-flight-card ${flight.isBoss ? 'is-boss-flight' : ''}`;
  fly.style.width = `${startW}px`;
  fly.style.height = `${startH}px`;
  fly.style.left = `${Math.round(startX)}px`;
  fly.style.top = `${Math.round(startY)}px`;
  fly.innerHTML = `<img src="${artUrl(flight.isBoss ? BACKS.boss : BACKS.path)}" alt="" draggable="false" />`;
  document.body.appendChild(fly);

  if (src.el) {
    src.el.classList.remove('deck-pile-draw-pulse');
    void src.el.offsetWidth;
    src.el.classList.add('deck-pile-draw-pulse');
    setTimeout(() => src.el.classList.remove('deck-pile-draw-pulse'), 300);
  }

  try {
    sfx.cardPlace?.();
  } catch (_) {}

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (fly.parentNode) fly.remove();
    playArrivalFlip();
  };

  setTimeout(finish, flightMs + 140);
  try {
    const anim = fly.animate(
      [
        {
          transform: 'translate3d(0px, 0px, 0) scale(0.96) rotate(-4deg)',
          opacity: 0.96,
        },
        {
          transform: `translate3d(${Math.round(midX)}px, ${Math.round(midY)}px, 0) scale(${(endScale * 1.12).toFixed(2)}) rotate(6deg)`,
          opacity: 1,
          offset: 0.54,
        },
        {
          transform: `translate3d(${Math.round(dx)}px, ${Math.round(dy)}px, 0) scale(${endScale.toFixed(2)}) rotate(0deg)`,
          opacity: 1,
        },
      ],
      {
        duration: flightMs,
        easing: 'cubic-bezier(0.2, 0.86, 0.28, 1)',
        fill: 'forwards',
      }
    );
    anim.addEventListener('finish', finish, { once: true });
    anim.addEventListener('cancel', finish, { once: true });
  } catch (_) {
    finish();
  }
}

function renderRoundStartBanner() {
  const ri = ui.roundIntro;
  const b = ri?.banner;
  if (!b || ui.state?.phase !== 'placement') return '';
  const now = ui.paused && ui.pausedAt ? ui.pausedAt : Date.now();
  const totalMs = Math.max(250, b.durationMs || 2100);
  const remMs = ui.paused
    ? Math.max(0, Math.min(totalMs, ri.bannerRemainingMs ?? totalMs))
    : ri.bannerEndsAt > 0
    ? Math.max(0, Math.min(totalMs, ri.bannerEndsAt - now))
    : totalMs;
  const elapsedMs = Math.max(0, totalMs - remMs);
  return `
    <div id="round-start-banner" class="round-start-banner ${b.isBoss ? 'is-boss-round' : ''}" style="--round-banner-ms:${totalMs}ms;--round-banner-delay:-${Math.round(elapsedMs)}ms" aria-live="polite">
      <div class="round-start-crest">
        <span class="round-start-title">✦ Round ${b.turnNumber}${b.matName ? ` · ${esc(b.matName)}` : ''} ✦</span>
        <span class="round-start-sep">·</span>
        <span class="round-start-leader">${renderTorchbearerIcon('is-sm')} ${b.leaderName === 'You' ? 'You carry the Torch' : `${esc(b.leaderName)} · Torchbearer`}</span>
        <span class="round-start-sep">·</span>
        <span class="round-start-dest ${b.isBoss ? 'is-boss' : ''}">${b.isBoss ? '⚠ Boss Destination: ' : 'Destination: '}<strong>${esc(b.destName)}</strong></span>
      </div>
    </div>
  `;
}

function clearEventSpotlight() {
  const ef = ui.eventFx;
  if (!ef) return;
  if (ef.spotlightTimer) {
    clearTimeout(ef.spotlightTimer);
    ef.spotlightTimer = null;
  }
  ef.spotlight = null;
  ef.spotlightPaused = false;
  ef.spotlightEndsAt = 0;
  ef.spotlightRemainingMs = 0;
  ef.holdUntil = 0;
}

function startEventSpotlightTimer(seq, delayMs) {
  const ef = ui.eventFx;
  if (!ef) return;
  if (ef.spotlightTimer) {
    clearTimeout(ef.spotlightTimer);
    ef.spotlightTimer = null;
  }
  const safeMs = Math.max(300, delayMs || 2200);
  ef.spotlightRemainingMs = safeMs;
  if (ui.paused) {
    ef.spotlightPaused = true;
    ef.spotlightEndsAt = 0;
    return;
  }
  ef.spotlightEndsAt = Date.now() + safeMs;
  ef.spotlightTimer = setTimeout(() => {
    ef.spotlightTimer = null;
    if (ui.paused) return;
    if (!ef.spotlight || ef.spotlight.seq !== seq) return;
    if (ef.spotlightPaused) return;
    ef.spotlight = null;
    ef.spotlightEndsAt = 0;
    ef.spotlightRemainingMs = 0;
    ef.holdUntil = 0;
    render();
    scheduleBotIfNeeded();
  }, safeMs);
}

function buildEventDeltaPills(d) {
  const pills = [];
  if (d.hpDelta > 0) pills.push({ text: `+${d.hpDelta} ♥ HP`, tone: 'good' });
  if (d.hpDelta < 0) pills.push({ text: `${d.hpDelta} ♥ HP`, tone: 'bad' });
  if (d.favorDelta > 0) pills.push({ text: d.favorDelta >= 2 ? '☀ +2 Grace' : '☀ +1 Grace', tone: 'gold' });
  if (d.favorDelta < 0) pills.push({ text: d.favorDelta <= -2 ? '💀 Lose All Grace' : '💀 -1 Grace', tone: 'arcane' });
  if (d.newClassName) pills.push({ text: `⚔ ${d.newClassName}`, tone: 'gold' });
  if (d.newEqName) pills.push({ text: `⚔ ${d.newEqName}`, tone: 'good' });
  if (d.newCompName) pills.push({ text: `♥ ${d.newCompName}`, tone: 'good' });
  if (d.lostCompName) pills.push({ text: `💔 Lost ${d.lostCompName}`, tone: 'bad' });
  if (d.trDelta > 0) pills.push({ text: `+${d.trDelta} 🎁 Treasure`, tone: 'gold' });
  if (d.trDelta < 0) pills.push({ text: `${d.trDelta} 🎁`, tone: 'bad' });
  if (d.mDelta > 0) pills.push({ text: `+${d.mDelta} 🌹 Maiden`, tone: 'good' });
  return pills;
}

function syncEventFxBeforeRender() {
  const s = ui.state;
  const ef = ui.eventFx;
  if (!ef) return;
  if (s?.phase === 'battle' && ef.spotlight) {
    clearEventSpotlight();
  }
  const queue = s?.eventFxQueue;
  if (!Array.isArray(queue) || queue.length === 0) return;

  if (ui.activeModal === 'setup') {
    ef.seenSeq = s.eventFxSeq || queue[queue.length - 1]?.seq || 0;
    return;
  }

  const unseen = queue.filter(item => item && item.seq > ef.seenSeq);
  if (unseen.length === 0) return;
  ef.seenSeq = unseen[unseen.length - 1].seq;

  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const now = Date.now();

  for (const item of unseen) {
    if (item.kind === 'event_resolved') {
      const durationMs = reduced ? 1200 : isFast ? 1550 : 3400;
      const holdMs = durationMs + 80;
      ef.spotlight = {
        ...item,
        durationMs,
      };
      ef.spotlightPaused = false;
      ef.holdUntil = Math.max(ef.holdUntil || 0, now + holdMs);
      startEventSpotlightTimer(item.seq, durationMs);
      try {
        sfx.eventReveal?.(item.tone || 'neutral');
      } catch (_) {}

      // Queue per-seat stat floaters
      for (const d of item.deltas || []) {
        const pills = buildEventDeltaPills(d);
        pills.forEach(p => {
          ef.pendingFloaters.push({ targetType: 'seat', seatIndex: d.playerIndex, text: p.text, tone: p.tone });
        });
      }
      if (item.campDelta > 0) {
        ef.pendingFloaters.push({ targetType: 'camp', text: `+${item.campDelta} Camp`, tone: 'good' });
      } else if (item.campDelta < 0) {
        ef.pendingFloaters.push({ targetType: 'camp', text: `${item.campDelta} Camp Purged`, tone: 'gold' });
      }
      if (item.bossDelta > 0) {
        ef.pendingFloaters.push({ targetType: 'boss', text: `⚠ Boss Converged!`, tone: 'bad' });
      }
    } else if (item.kind === 'seat_action') {
      const hasNegative =
        item.bossDelta > 0 || (item.deltas || []).some(d => d.hpDelta < 0 || d.favorDelta < 0 || d.lostCompName);
      if (item.isBot) {
        const stepHold = reduced ? 180 : isFast ? 420 : 950;
        ef.holdUntil = Math.max(ef.holdUntil || 0, now + stepHold);
        if (!item.skipped) {
          try {
            sfx.seatPop?.(hasNegative);
          } catch (_) {}
        }
      }
      const actionText = item.skipped
        ? `${item.cardName}: Passed`
        : `${item.cardName}: ${item.actionLabel}`;
      ef.pendingFloaters.push({
        targetType: 'seat',
        seatIndex: item.actorIndex,
        text: actionText,
        tone: item.skipped ? 'muted' : hasNegative ? 'bad' : 'gold',
      });
      for (const d of item.deltas || []) {
        const pills = buildEventDeltaPills(d);
        pills.slice(0, 2).forEach(p => {
          ef.pendingFloaters.push({ targetType: 'seat', seatIndex: d.playerIndex, text: p.text, tone: p.tone });
        });
      }
      if (item.campDelta < 0) {
        ef.pendingFloaters.push({ targetType: 'camp', text: `✦ Witch Purged!`, tone: 'good' });
      }
    }
  }

  if (ef.pendingFloaters.length > 14) {
    ef.pendingFloaters = ef.pendingFloaters.slice(-14);
  }
}

function launchPendingEventFloaters() {
  const ef = ui.eventFx;
  if (!ef || !ef.pendingFloaters || ef.pendingFloaters.length === 0) return;
  const batch = ef.pendingFloaters.splice(0, ef.pendingFloaters.length);
  const reduced = prefersReducedMotion();
  const isFast = ui.botSpeed === 'fast';
  const durationMs = reduced ? 700 : isFast ? 1150 : 1750;

  const perTargetCount = new Map();
  const pulsedSeats = new Set();

  batch.forEach(item => {
    let anchor = null;
    let key = '';
    if (item.targetType === 'seat') {
      anchor = getVisibleSeatEl(item.seatIndex);
      key = `seat:${item.seatIndex}`;
    } else if (item.targetType === 'camp') {
      anchor = appEl.querySelector('.camp-zone-box');
      key = 'camp';
    } else if (item.targetType === 'boss') {
      anchor = appEl.querySelector('.boss-zone-box');
      key = 'boss';
    }
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const stackIdx = perTargetCount.get(key) || 0;
    perTargetCount.set(key, stackIdx + 1);

    // Subtle border-glow pulse on affected seat mat
    if (item.targetType === 'seat' && item.tone !== 'muted' && !pulsedSeats.has(item.seatIndex)) {
      pulsedSeats.add(item.seatIndex);
      const pulseCls =
        item.tone === 'bad'
          ? 'event-seat-pulse-bad'
          : item.tone === 'good'
          ? 'event-seat-pulse-good'
          : 'event-seat-pulse-gold';
      anchor.classList.remove('event-seat-pulse-good', 'event-seat-pulse-bad', 'event-seat-pulse-gold');
      void anchor.offsetWidth;
      anchor.classList.add(pulseCls);
      setTimeout(() => anchor.classList.remove(pulseCls), 900);
    }

    const el = document.createElement('div');
    el.className = `event-seat-floater tone-${item.tone || 'gold'}`;
    el.textContent = item.text;
    const x = rect.left + rect.width / 2;
    const startY = Math.max(16, rect.top + 14 + stackIdx * 24);
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(startY)}px`;

    const delay = stackIdx * (isFast ? 95 : 140);
    setTimeout(() => {
      document.body.appendChild(el);
      const anim = el.animate(
        [
          { opacity: 0, transform: 'translate(-50%, 10px) scale(0.88)' },
          { opacity: 1, transform: 'translate(-50%, -4px) scale(1.03)', offset: 0.18 },
          { opacity: 1, transform: 'translate(-50%, -18px) scale(1)', offset: 0.72 },
          { opacity: 0, transform: 'translate(-50%, -34px) scale(0.96)' },
        ],
        { duration: durationMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
      );
      if (ui.paused) {
        try {
          anim.pause();
        } catch (_) {}
      }
      const cleanup = () => el.remove();
      anim.addEventListener('finish', cleanup, { once: true });
      anim.addEventListener('cancel', cleanup, { once: true });
      setTimeout(() => {
        if (!ui.paused && anim.playState !== 'paused') cleanup();
      }, durationMs + 160);
    }, delay);
  });
}

function renderEventSpotlight() {
  const s = ui.state;
  const myIdx = ui.mySeatIndex;
  const spot = ui.eventFx?.spotlight;
  if (!spot || !spot.card) return '';
  if (ui.activeModal === 'setup' || ui.revealedCardNotice || ui.campWipeNotice || ui.receivedMaidenNotice) return '';
  // Never cover a human interactive prompt modal
  const hasHumanBlockingPrompt = Boolean(
    s.pendingPrompt &&
    s.pendingPrompt.playerIndex === myIdx &&
    !s.players[myIdx]?.isBot &&
    !isMyCouncilPrompt(s) &&
    !ui.peekBoardFromPrompt
  );
  if (hasHumanBlockingPrompt) return '';

  const modeBadge =
    spot.mode === 'light'
      ? `${uiIcon('crown')} King's Road`
      : spot.mode === 'dark'
      ? `${uiIcon('dreadwood')} Dreadwood`
      : spot.tone === 'danger'
      ? `${uiIcon('danger')} Hazard Event`
      : `${uiIcon('sparkles')} Event Resolved`;

  const chips = [];
  for (const d of spot.deltas || []) {
    const pills = buildEventDeltaPills(d);
    pills.slice(0, 2).forEach(p => {
      chips.push(`<span class="event-delta-chip tone-${p.tone}">${esc(d.playerName)}: ${esc(p.text)}</span>`);
    });
  }
  if (spot.campDelta > 0) chips.push(`<span class="event-delta-chip tone-good">${uiIcon('camp')} Camp +${spot.campDelta}</span>`);
  else if (spot.campDelta < 0) chips.push(`<span class="event-delta-chip tone-gold">${uiIcon('camp')} Camp ${spot.campDelta}</span>`);
  if (spot.bossDelta > 0) chips.push(`<span class="event-delta-chip tone-bad">${uiIcon('danger')} Convergence +${spot.bossDelta}</span>`);

  const ef = ui.eventFx;
  const isEntering = ef.renderedSpotlightSeq !== spot.seq;
  const now = ui.paused && ui.pausedAt ? ui.pausedAt : Date.now();
  const totalMs = Math.max(300, spot.durationMs || 2800);
  const isSpotPaused = Boolean(ui.paused || ef.spotlightPaused);
  const remMs = isSpotPaused
    ? Math.max(0, Math.min(totalMs, ef.spotlightRemainingMs ?? totalMs))
    : ef.spotlightEndsAt > 0
    ? Math.max(0, Math.min(totalMs, ef.spotlightEndsAt - now))
    : totalMs;
  const elapsedMs = Math.max(0, totalMs - remMs);

  return `
    <div id="event-spotlight" class="event-spotlight-stage tone-${esc(spot.tone || 'neutral')}${isEntering ? ' is-entering' : ''}${isSpotPaused ? ' is-paused' : ''}" style="--spot-ms:${totalMs}ms;--spot-delay:-${Math.round(elapsedMs)}ms">
      <div class="event-spotlight-card">
        <div class="event-spotlight-art" data-action="inspect-spotlight-card" title="Click to inspect ${esc(spot.card.name)}">
          ${renderGameCard(spot.card, 'event', { mode: 'compact' })}
        </div>
        <div class="event-spotlight-body">
          <div class="event-spotlight-top">
            <span class="event-spotlight-badge">${modeBadge}${ui.paused ? ` · ${uiIcon('pause')} Paused` : ''}</span>
            <button type="button" class="btn btn-xs" data-action="dismiss-event-spotlight" title="Dismiss and continue">✕</button>
          </div>
          <h3 class="event-spotlight-title">${esc(spot.card.name)}</h3>
          <div class="event-spotlight-actor">${esc(spot.actorName)} revealed ${esc(spot.slotLabel || 'Path Event')}</div>
          <ul class="event-spotlight-lines">
            ${(spot.summaryLines || []).map(line => `<li>${esc(line)}</li>`).join('')}
          </ul>
          ${chips.length > 0 ? `<div class="event-spotlight-chips">${chips.slice(0, 6).join('')}</div>` : ''}
        </div>
        <div class="event-spotlight-progress" aria-hidden="true">
          <div class="event-spotlight-progress-fill"></div>
        </div>
      </div>
    </div>
  `;
}

function scheduleBotIfNeeded() {
  pauseBotTimer();
  if (mp.mode === 'guest') return; // Host runs all bots authoritatively!
  if (isBotPausedByUI()) return;
  if (ui.state.status !== 'playing') return;

  const actor = getNextBotActor(ui.state);
  if (!actor) return;
  if (ui.botSpeed === 'step') return; // Wait for manual Step button / Spacebar

  const baseDelay = ui.botSpeed === 'fast' ? 180 : 1350;
  const battleAnimRem = getRemainingBattleDiceAnimMs();
  const battlePad = battleAnimRem > 0 ? battleAnimRem + (ui.botSpeed === 'fast' ? 150 : 900) : 0;
  const eventRem = getRemainingEventFxMs();
  const delay = Math.max(baseDelay, Math.round(battlePad), Math.round(eventRem));

  ui.botTimer = setTimeout(() => {
    ui.botTimer = null;
    if (isBotPausedByUI() || mp.mode === 'guest') return;
    if (ui.eventFx?.spotlightPaused && ui.eventFx?.spotlight) {
      scheduleBotIfNeeded();
      return;
    }
    stepBotAI(ui.state);
    ensureDefaultSelection();
    if (mp.mode === 'host') mp.broadcastGameState(ui.state);
    render();
    scheduleBotIfNeeded();
  }, delay);
}

function isMyPlacementTurn() {
  const s = ui.state;
  const myIdx = ui.mySeatIndex;
  const me = s.players[myIdx];
  return Boolean(s.phase === 'placement' && s.activePlayerIndex === myIdx && me && !me.isBot);
}

function createDragGhost(card, renderKind) {
  const ghost = document.createElement('div');
  ghost.className = 'path-drag-ghost';
  ghost.innerHTML = `
    <div class="hand-card-thumb has-live-card">
      ${renderGameCard(card, renderKind || card.cardType, { mode: 'compact' })}
    </div>
  `;
  return ghost;
}

function positionDragGhost(ghostEl, clientX, clientY, offsetX, offsetY) {
  const x = Math.round(clientX - offsetX);
  const y = Math.round(clientY - offsetY);
  ghostEl.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(-2deg) scale(1.04)`;
}

function getValidDropTargets(dragKind, card) {
  if (dragKind === 'path') {
    return Array.from(appEl.querySelectorAll('.path-slot.drop-ready[data-drop-path][data-drop-slot]'));
  }
  const s = ui.state;
  const me = s.players[ui.mySeatIndex];
  const targets = [];
  if (dragKind === 'maiden') {
    const campEl = appEl.querySelector('[data-drop-zone="camp"]');
    if (campEl) targets.push(campEl);
    if (card?.canCompanion && me && !me.companion) {
      const compEl = appEl.querySelector('[data-drop-zone="companion"]');
      if (compEl) targets.push(compEl);
    }
  } else if (dragKind === 'equip') {
    const eqEl = appEl.querySelector('[data-drop-zone="equip"]');
    if (eqEl) targets.push(eqEl);
  } else if (dragKind === 'potion') {
    appEl.querySelectorAll('[data-drop-zone^="heal-"]').forEach(el => targets.push(el));
  } else if (dragKind === 'shop_pay') {
    appEl.querySelectorAll('[data-shop-drop-option]').forEach(el => targets.push(el));
  }
  return targets;
}

function setDragTargetHighlights(dragKind, card, enabled) {
  appEl.querySelectorAll('.drag-target-ready').forEach(el => el.classList.remove('drag-target-ready'));
  if (!enabled) return;
  for (const el of getValidDropTargets(dragKind, card)) {
    el.classList.add('drag-target-ready');
  }
}

function findDropSlotAt(clientX, clientY) {
  const d = ui.dragState;
  const kind = d?.dragKind || 'path';
  const targets = getValidDropTargets(kind, d?.card);
  for (const el of targets) {
    const rect = el.getBoundingClientRect();
    if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
      return el;
    }
  }
  return null;
}

function setHoveredDropSlot(nextSlot) {
  const d = ui.dragState;
  if (!d) return;
  if (d.hoveredSlot === nextSlot) return;
  if (d.hoveredSlot) {
    d.hoveredSlot.classList.remove('drag-over');
    const oldHint = d.hoveredSlot.querySelector('.slot-drop-hint');
    if (oldHint) oldHint.textContent = 'Drop Card';
  }
  d.hoveredSlot = nextSlot;
  if (nextSlot) {
    nextSlot.classList.add('drag-over');
    const newHint = nextSlot.querySelector('.slot-drop-hint');
    if (newHint) newHint.textContent = 'Drop Here!';
  }
}

function cancelPathDrag() {
  const d = ui.dragState;
  if (!d) return;
  setHoveredDropSlot(null);
  setDragTargetHighlights(null, null, false);
  if (d.ghostEl && d.ghostEl.parentNode) {
    d.ghostEl.parentNode.removeChild(d.ghostEl);
  }
  document.body.classList.remove('is-dragging-path-card');
  appEl.querySelector('.player-dock.is-drag-tucked')?.classList.remove('is-drag-tucked');
  appEl.querySelectorAll('.dragging-source').forEach(el => el.classList.remove('dragging-source'));
  ui.dragState = null;
}

function ensureDefaultSelection() {
  const me = ui.state.players[ui.mySeatIndex];
  const d = ui.dragState;
  if (d) {
    const outsideBattle = ui.state.status === 'playing' && ui.state.phase !== 'battle';
    let stillValid = false;
    if (d.dragKind === 'path') {
      stillValid = isMyPlacementTurn() && Boolean(me?.pathHand.some(c => c.uid === d.uid));
    } else if (d.dragKind === 'maiden') {
      stillValid = outsideBattle && Boolean(me?.maidenHand.some(c => c.uid === d.uid));
    } else if (d.dragKind === 'equip') {
      stillValid = outsideBattle && Boolean(me?.treasureHand.some(c => c.uid === d.uid));
    } else if (d.dragKind === 'potion') {
      stillValid = ui.state.status === 'playing' && Boolean(me?.treasureHand.some(c => c.uid === d.uid));
    } else if (d.dragKind === 'shop_pay') {
      stillValid =
        ui.state.status === 'playing' &&
        ui.state.pendingPrompt?.playerIndex === ui.mySeatIndex &&
        Boolean(me && getPayableTreasures(me).some(c => c.uid === d.uid));
    }
    if (!stillValid) cancelPathDrag();
  }
  if (ui.mobileSelectedPathUid) {
    const stillValid = isMyPlacementTurn() && me?.pathHand.some(c => c.uid === ui.mobileSelectedPathUid);
    if (!stillValid) ui.mobileSelectedPathUid = null;
  }
}

// ---------- RENDERERS ----------

function renderTopBar() {
  const s = ui.state;
  const totalSteps = Math.max(1, s.activePath?.length || (s.chosenPath === 'shortcut' ? 2 : 4));
  const routeLabel = getRouteLabel(s.chosenPath);
  const phaseLabel = {
    placement: `Round ${s.turnNumber} · Mapping`,
    voting: `Round ${s.turnNumber} · Travel Vote`,
    pathing: `Round ${s.turnNumber} · Travel · ${routeLabel} (${Math.min(totalSteps, s.pathProgress + 1)}/${totalSteps})`,
    battle: `Battle · Round ${s.battle?.round || 1}`,
  }[s.phase];

  const botActor = mp.mode !== 'guest' ? getNextBotActor(s) : null;
  const hasAnyBots = s.players.some(p => p.isBot);

  const mobilePhaseLabel = {
    placement: `R${s.turnNumber} · Mapping`,
    voting: `R${s.turnNumber} · Vote`,
    pathing:
      s.chosenPath === 'gate'
        ? `R${s.turnNumber} · Gatehouse`
        : `R${s.turnNumber} · ${s.chosenPath === 'shortcut' ? 'Dreadwood' : "King's Rd"} ${Math.min(totalSteps, s.pathProgress + 1)}/${totalSteps}`,
    battle: `Battle · R${s.battle?.round || 1}`,
  }[s.phase] || phaseLabel;
  const topIsBossMobile = Boolean(s.pathDeck[s.pathDeck.length - 1]?.isBoss);

  const canFullscreen = isFullscreenSupported();
  const isFullscreen = canFullscreen && isDocumentFullscreen();

  return `
    <header class="top-bar" data-phase="${s.phase}">
      <div class="mobile-slim-bar">
        <div class="mobile-slim-left">
          <span class="phase-badge mobile-phase-pill ${s.phase === 'battle' ? 'phase-battle' : ''}">${esc(mobilePhaseLabel)}</span>
          ${topIsBossMobile ? `<span class="mobile-boss-top-pip" title="Boss on top of Path Deck!">${uiIcon('danger')} Boss</span>` : ''}
        </div>
        <div class="mobile-slim-right">
          ${
            s.status === 'playing'
              ? `<button type="button" class="mobile-hdr-pill is-icon is-pause ${ui.paused ? 'is-active' : ''}" data-action="toggle-pause" title="${ui.paused ? 'Resume game & timers [P]' : 'Pause game & popup timers [P]'}">${ui.paused ? uiIcon('play') : uiIcon('pause')}</button>`
              : ''
          }
          ${
            initialTestScenario === 'wp_kill'
              ? `<button type="button" class="mobile-hdr-pill is-step" data-action="reset-wp-test" title="Reset Warrior Princess kill test">↻ WP</button>`
              : ''
          }
          ${
            ui.botSpeed === 'step' && botActor
              ? `<button type="button" class="mobile-hdr-pill is-icon is-step" data-action="step-bot" title="Step ${esc(s.players[botActor.playerIndex].name)}">${uiIcon('play')}</button>`
              : ''
          }
          <button type="button" class="mobile-hdr-pill is-camp ${ui.mobileSheet?.kind === 'camp' ? 'is-active' : ''}" data-action="open-mobile-sheet" data-sheet="camp" title="View Camp (${getDisplayedCamp(s).length}/4)">
            ${uiIcon('camp')} <strong>${getDisplayedCamp(s).length}/4</strong>
          </button>
          <button type="button" class="mobile-hdr-pill is-escaped ${s.escapedBosses.length > 0 ? 'has-escaped' : ''} ${ui.mobileSheet?.kind === 'escaped' ? 'is-active' : ''}" data-action="open-mobile-sheet" data-sheet="escaped" title="View The Convergence (${s.escapedBosses.length}/3)">
            ${uiIcon('dreadwood')} <strong>${s.escapedBosses.length}/3</strong>
          </button>
          <button type="button" class="mobile-hdr-pill is-icon ${ui.mobileLogOpen ? 'is-active' : ''}" data-action="toggle-mobile-log" title="Chronicle &amp; Chat">${uiIcon('book')}</button>
          ${
            canFullscreen
              ? `<button type="button" class="mobile-hdr-pill is-icon is-fullscreen ${isFullscreen ? 'is-active' : ''}" data-action="toggle-fullscreen" aria-label="${isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}" title="${isFullscreen ? 'Exit Fullscreen [F]' : 'Enter Fullscreen [F]'}">${isFullscreen ? uiIcon('fullscreenExit') : uiIcon('fullscreen')}</button>`
              : ''
          }
          <button type="button" class="mobile-hdr-pill is-menu ${ui.mobileSheet?.kind === 'menu' ? 'is-active' : ''}" data-action="open-mobile-sheet" data-sheet="menu" aria-label="Menu" title="Table Menu">☰</button>
        </div>
      </div>

      <div class="brand-group">
        <h1 class="brand-title">TREASURES AND MAIDENS</h1>
        <span class="phase-badge ${s.phase === 'battle' ? 'phase-battle' : ''}">${esc(phaseLabel)}</span>
        ${
          s.players.length === 2
            ? `<span class="duo-mode-pill" title="True 2-Adventurer Mode: scaled enemy HP &amp; Danger; each hero places 2 road cards during Mapping">${uiIcon('sword')} Duo · 2P</span>`
            : ''
        }
        ${
          mp.mode !== 'solo' && mp.roomCode
            ? `<button class="mp-chip ${mp.status === 'disconnected' || mp.status === 'error' ? 'offline' : ''}" data-action="copy-invite" title="Click to copy Invite Link">
                ${mp.mode === 'host' ? uiIcon('crown') : uiIcon('sparkles')} Room ${esc(mp.roomCode)}${ui.copyToast ? ' · Copied!' : ''}
              </button>`
            : ''
        }
      </div>

      <div class="hud-counters">
        ${(() => {
          const topIsBoss = Boolean(s.pathDeck[s.pathDeck.length - 1]?.isBoss);
          return `<button type="button" class="counter-chip deck-hud-chip ${topIsBoss ? 'is-boss-top' : ''}" data-action="open-discard" data-deck="path" data-deck-pile-hud="path" title="${
            topIsBoss
              ? `BOSS ON TOP OF PATH DECK! (${s.pathDeck.length} left · ${s.pathDiscard.length} discarded) — click to browse discard`
              : `Path Deck (${s.pathDeck.length} left · ${s.pathDiscard.length} discarded) — click to browse discard`
          }">Path <strong>${s.pathDeck.length}</strong>${topIsBoss ? `<span class="deck-boss-pip">Boss Top</span>` : ''}</button>`;
        })()}
        <button type="button" class="counter-chip deck-hud-chip" data-action="open-discard" data-deck="maiden" data-deck-pile-hud="maiden" title="Maiden Deck (${getDisplayedMaidenDeckCount(s)} left · ${s.maidenDiscard.length} discarded) — click to browse discard">Maidens <strong>${getDisplayedMaidenDeckCount(s)}</strong></button>
        <button type="button" class="counter-chip deck-hud-chip" data-action="open-discard" data-deck="treasure" data-deck-pile-hud="treasure" title="Treasure Deck (${s.treasureDeck.length} left · ${s.treasureDiscard.length} discarded) — click to browse discard">Treasures <strong>${s.treasureDeck.length}</strong></button>
        <button type="button" class="counter-chip camp-chip" data-action="open-camp" style="cursor:pointer" title="View Camp (${getDisplayedCamp(s).length}/4 Maidens — click to inspect anytime, even in Battle)">${uiIcon('camp')} Camp <strong>${getDisplayedCamp(s).length}/4</strong>${getDisplayedCamp(s).some(m => m.faceUpInCamp) ? ` ${uiIcon('eye')}` : ''}</button>
        <span class="counter-chip danger-chip" title="The Convergence — If 3 Bosses converge, the party loses">${uiIcon('dreadwood')} Convergence <strong>${s.escapedBosses.length}/3</strong></span>
      </div>

      <div class="hud-controls">
        ${
          initialTestScenario === 'wp_kill'
            ? `<button id="btn-reset-wp-test" class="btn btn-primary btn-sm" data-action="reset-wp-test" title="Reset Warrior Princess finishing-blow test">↻ Replay WP Test</button>`
            : ''
        }
        ${
          s.status === 'playing'
            ? `<button id="btn-pause-toggle" class="btn btn-sm btn-pause ${ui.paused ? 'is-paused' : ''}" data-action="toggle-pause" title="${ui.paused ? 'Resume game & popup timers [P]' : 'Pause game & freeze popup timers [P]'}">${ui.paused ? `${uiIcon('play')} Resume` : `${uiIcon('pause')} Pause`}</button>`
            : ''
        }
        ${
          ui.botSpeed === 'step' && botActor
            ? `<button id="btn-step-bot" class="btn btn-primary btn-sm" data-action="step-bot">Step Bot: ${esc(s.players[botActor.playerIndex].name)} ${uiIcon('play')}</button>`
            : ''
        }
        ${
          canUseGodmode()
            ? `<button id="btn-godmode" class="btn btn-sm btn-godmode ${isGodmodeOn() ? 'active' : ''}" data-action="toggle-godmode" title="Toggle Godmode [G] — see all hands, hidden cards & AI reasoning">
                ${uiIcon('eye')} ${isGodmodeOn() ? 'GODMODE ON' : 'Godmode'}
              </button>`
            : ''
        }
        ${
          mp.mode !== 'guest' && hasAnyBots
            ? `<select id="select-bot-speed" class="speed-select" title="Bot Pacing">
                <option value="step" ${ui.botSpeed === 'step' ? 'selected' : ''}>Bots: Step-by-Step</option>
                <option value="normal" ${ui.botSpeed === 'normal' ? 'selected' : ''}>Bots: Normal</option>
                <option value="fast" ${ui.botSpeed === 'fast' ? 'selected' : ''}>Bots: Fast</option>
              </select>`
            : ''
        }
        <button id="btn-mobile-log" class="btn btn-sm ${ui.mobileLogOpen ? 'btn-primary' : ''}" data-action="toggle-mobile-log" title="Toggle Leather Chronicle Journal & Table Chat">${uiIcon('book')} Log</button>
        <button id="btn-music-toggle" class="btn btn-sm ${music.isMuted() ? 'btn-audio-off' : ''}" data-action="toggle-music" title="Music: ${music.isMuted() ? 'OFF' : `ON (${computeMusicPhase().replace('_', ' ')})`} [N]">${music.isMuted() ? '🎵✕' : '🎵'}</button>
        <button id="btn-sfx-toggle" class="btn btn-sm ${sfx.isMuted() ? 'btn-audio-off' : ''}" data-action="toggle-sfx" title="Sound Effects: ${sfx.isMuted() ? 'OFF' : 'ON'} [M]">${sfx.isMuted() ? '🔇' : '🔊'}</button>
        ${
          canFullscreen
            ? `<button id="btn-fullscreen-toggle" class="btn btn-sm btn-fullscreen ${isFullscreen ? 'is-active' : ''}" data-action="toggle-fullscreen" aria-label="${isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}" title="${isFullscreen ? 'Exit Fullscreen [F]' : 'Enter Fullscreen [F]'}">${isFullscreen ? uiIcon('fullscreenExit') : uiIcon('fullscreen')}</button>`
            : ''
        }
        <button id="btn-codex" class="btn btn-sm" data-action="open-codex">${uiIcon('book')} Codex</button>
        <button id="btn-rules" class="btn btn-sm" data-action="open-rules">Rules</button>
        <button id="btn-feedback" class="btn btn-sm" data-action="open-feedback" title="Send Playtest Feedback">${uiIcon('feedback')} Feedback</button>
        <button id="btn-new-game" class="btn btn-sm" data-action="open-setup">${mp.mode !== 'solo' ? 'Lobby' : 'New Game'}</button>
      </div>
    </header>
  `;
}

function renderPauseRibbon() {
  if (!ui.paused || ui.state?.status !== 'playing') return '';
  if (isPreGameOverlayOpen()) return '';
  return `
    <div id="pause-ribbon" class="pause-ribbon" role="status" aria-live="polite">
      <span class="pause-ribbon-dot" aria-hidden="true"></span>
      <span class="pause-ribbon-label">PAUSED · Bots &amp; popup timers frozen</span>
      <button type="button" class="btn btn-xs btn-primary pause-ribbon-btn" data-action="toggle-pause">${uiIcon('play')} Resume <kbd>P</kbd></button>
    </div>
  `;
}

const BOT_CHATTER_TTL_MS = 3600;

function getActiveBotChatter(s, playerIndex) {
  if (!s || s.status !== 'playing' || playerIndex === ui.mySeatIndex) return null;
  const c = s.botChatter?.[playerIndex];
  if (!c || !c.text) return null;
  const clockNow = ui.paused && ui.pausedAt ? ui.pausedAt : Date.now();
  if (c.stickyPhase === 'map_vote') {
    if ((ui.placeTracker?.inFlightBySeat?.[playerIndex] || 0) > clockNow) return null;
    return c.round === s.turnNumber && (s.phase === 'placement' || s.phase === 'voting') ? c : null;
  }
  if (c.stickyPhase === 'voting') {
    return c.round === s.turnNumber && s.phase === 'voting' ? c : null;
  }
  const age = clockNow - (c.at || 0);
  return age >= 0 && age < BOT_CHATTER_TTL_MS ? c : null;
}

function scheduleBotChatterCleanup(s) {
  if (ui.chatterCleanupTimer) {
    clearTimeout(ui.chatterCleanupTimer);
    ui.chatterCleanupTimer = null;
  }
  if (ui.paused || !s?.botChatter || s.status !== 'playing') return;
  let soonest = Infinity;
  const now = Date.now();
  for (const [idxStr, c] of Object.entries(s.botChatter)) {
    const idx = Number(idxStr);
    if (!c || idx === ui.mySeatIndex || c.stickyPhase) continue;
    const rem = BOT_CHATTER_TTL_MS - (now - (c.at || 0));
    if (rem > 0 && rem < soonest) soonest = rem;
  }
  if (soonest < Infinity) {
    ui.chatterCleanupTimer = setTimeout(() => {
      ui.chatterCleanupTimer = null;
      if (!ui.paused) render();
    }, Math.max(120, soonest + 40));
  }
}

function renderMobileAllyStrip() {
  const s = ui.state;
  const isBattle = s.phase === 'battle' && Boolean(s.battle);
  const b = s.battle;
  const attackerIdx = isBattle ? b.attackerOrder[b.attackerPos] : -1;
  const councilSel = isMyCouncilPrompt(s) ? getCouncilSelectedCard(s) : null;
  let latestSpeaker = null;

  const n = s.players.length;
  const allyOffsets = Array.from({ length: Math.max(0, n - 1) }, (_, idx) => idx + 1);
  const alliesHtml = allyOffsets
    .map((off, colIdx) => {
      const p = s.players[(ui.mySeatIndex + off) % n];
      const cls = getClassDef(p);
      const pool = getPlayerAttackDicePool(s, p.index);
      const diceCount = Object.values(pool).reduce((a, c) => a + c, 0);
      const isLeader = s.leaderIndex === p.index;
      const shownHp = getDisplayedPlayerHp(p.index);
      const shownKo = shownHp <= 0 || p.knockedOut;
      const pendingX = isBattle ? getDisplayedPendingInjury(p.index) : 0;
      const isLethal = isBattle && pendingX > 0 && pendingX >= shownHp;
      const doneThisRound = isBattle && Boolean(b.resolvedThisRound?.[p.index]) && !isPendingChipAnimatingFor(p.index);
      const isActive =
        (isBattle && b.substep !== 'roll_danger' && attackerIdx === p.index) ||
        ((s.phase === 'placement' || s.phase === 'pathing') && s.activePlayerIndex === p.index);
      const hasBoss = p.pathHand.some(c => c.isBoss);
      const statusGlyph = p.alignment === 3 ? '☀' : p.alignment === 1 ? '☾' : '○';
      const statusCls = p.alignment === 3 ? 'is-blessed' : p.alignment === 1 ? 'is-cursed' : 'is-neutral';
      const chatter = getActiveBotChatter(s, p.index);
      if (chatter && (!latestSpeaker || chatter.seq > latestSpeaker.chatter.seq)) {
        latestSpeaker = { player: p, colIdx, chatter };
      }

      // Council gift target shortcut on mobile
      let actionAttrs = `data-action="open-mobile-sheet" data-sheet="ally" data-player="${p.index}"`;
      let councilCanGive = false;
      if (councilSel) {
        const cap = councilSel.kind === 'path' ? 3 : councilSel.kind === 'maiden' ? 1 : 2;
        const cnt =
          councilSel.kind === 'path'
            ? p.pathHand.length
            : councilSel.kind === 'maiden'
              ? p.maidenHand.length
              : p.treasureHand.length;
        if (cnt < cap) {
          councilCanGive = true;
          actionAttrs = `data-action="resolve-prompt" data-option="pass_${councilSel.kind}_${esc(councilSel.uid)}_${p.index}"`;
        }
      }

      let contextBadge = '';
      if (councilCanGive) {
        contextBadge = `<span class="mobile-ally-badge is-council">🎁 Give</span>`;
      } else if (s.phase === 'voting') {
        const v = s.votes[p.index];
        contextBadge =
          v === 'shortcut'
            ? `<span class="mobile-ally-badge is-danger">Dreadwood</span>`
            : v === 'main'
              ? `<span class="mobile-ally-badge is-main">King's Rd</span>`
              : `<span class="mobile-ally-badge is-dim">Voting…</span>`;
      } else if (isBattle) {
        if (shownKo) {
          contextBadge = `<span class="mobile-ally-badge is-lethal">K.O.</span>`;
        } else if (pendingX > 0) {
          contextBadge = `<span class="mobile-ally-badge ${isLethal ? 'is-lethal' : 'is-claws'}">🩸 ${pendingX} ${pendingX === 1 ? 'Claw' : 'Claws'}</span>`;
        } else if (doneThisRound) {
          contextBadge = `<span class="mobile-ally-badge is-safe">✓ Done</span>`;
        } else {
          contextBadge = `<span class="mobile-ally-badge is-safe">Safe</span>`;
        }
      } else {
        contextBadge = `<span class="mobile-ally-role">${esc(cls ? cls.name : p.background.name)}</span>`;
      }

      return `
        <button type="button" class="mobile-ally-pill ${isActive ? 'is-active' : ''} ${isLethal ? 'is-lethal' : ''} ${councilCanGive ? 'is-council-target' : ''}" data-mobile-seat="${p.index}" ${actionAttrs}>
          <div class="mobile-ally-top">
            <img class="mobile-ally-avatar" src="${artUrl(p.portrait)}" alt="${esc(p.name)}" />
            <div class="mobile-ally-meta">
              <div class="mobile-ally-name-row">
                <span class="mobile-ally-name">${esc(p.name)}${isLeader ? ` ${renderTorchbearerIcon('is-sm')}` : ''}</span>
                ${hasBoss ? `<span class="mobile-ally-boss-dot" title="Holding crimson-backed Boss"></span>` : ''}
              </div>
              <div class="mobile-ally-stats">
                <span class="mobile-ally-hp" data-mobile-hp="${p.index}">♥${shownHp}</span>
                <span class="mobile-ally-status ${statusCls}">${statusGlyph}</span>
                <span class="mobile-ally-dice">${diceCount}d</span>
              </div>
            </div>
          </div>
          <div class="mobile-ally-foot" data-mobile-foot="${p.index}">${contextBadge}</div>
        </button>
      `;
    })
    .join('');

  const mobileChatterFresh = latestSpeaker && !ui.seenChatterSeqs.has(latestSpeaker.chatter.seq);
  const mobileBubbleHtml = latestSpeaker
    ? `<div class="mobile-chatter-bubble ${mobileChatterFresh ? 'is-fresh' : ''} from-col-${latestSpeaker.colIdx} tone-${esc(latestSpeaker.chatter.tone)}" data-chatter-seq="${latestSpeaker.chatter.seq}" role="status">
         <span class="mobile-chatter-who">${esc(latestSpeaker.player.name)}:</span>
         <span class="mobile-chatter-text">“${esc(latestSpeaker.chatter.text)}”</span>
       </div>`
    : '';

  return `<section class="mobile-ally-strip ${n === 2 ? 'is-duo' : ''}" aria-label="Teammates">${alliesHtml}${mobileBubbleHtml}</section>`;
}

function renderMobileActionTicker() {
  const s = ui.state;
  const latest = s.log?.[0];
  if (!latest) return '';
  const isFresh = Boolean(ui.lastTickerLogId && ui.lastTickerLogId !== latest.id);
  ui.lastTickerLogId = latest.id;
  return `
    <button type="button" class="mobile-action-ticker kind-${esc(latest.kind || 'system')} ${isFresh ? 'is-fresh' : ''}" data-action="toggle-mobile-log" title="Tap to open full Chronicle">
      <span class="mobile-ticker-turn">R${latest.turn}</span>
      <span class="mobile-ticker-text">${esc(latest.text)}</span>
      <span class="mobile-ticker-cta">Log ›</span>
    </button>
  `;
}

function renderMobileSheets() {
  const sh = ui.mobileSheet;
  if (!sh) return '';
  const s = ui.state;
  const hasAnyBots = s.players.some(p => p.isBot);
  let title = '';
  let body = '';

  if (sh.kind === 'menu') {
    title = 'Table Menu';
    const speedLabel = ui.botSpeed === 'step' ? 'Step-by-Step' : ui.botSpeed === 'fast' ? 'Fast' : 'Normal';
    const canFullscreen = isFullscreenSupported();
    const isFullscreen = canFullscreen && isDocumentFullscreen();
    body = `
      <div class="mobile-sheet-grid">
        ${
          canUseGodmode()
            ? `<button type="button" class="mobile-sheet-tile ${isGodmodeOn() ? 'is-on' : ''}" data-action="toggle-godmode">
                 <span>👁 Godmode</span><strong>${isGodmodeOn() ? 'ON' : 'OFF'}</strong>
               </button>`
            : ''
        }
        ${
          mp.mode !== 'guest' && hasAnyBots
            ? `<button type="button" class="mobile-sheet-tile" data-action="mobile-cycle-bot-speed">
                 <span>⚡ Bot Speed</span><strong>${speedLabel}</strong>
               </button>`
            : ''
        }
        ${
          canFullscreen
            ? `<button type="button" class="mobile-sheet-tile ${isFullscreen ? 'is-on' : ''}" data-action="toggle-fullscreen">
                 <span>${isFullscreen ? uiIcon('fullscreenExit') : uiIcon('fullscreen')} Fullscreen</span><strong>${isFullscreen ? 'ON' : 'OFF'}</strong>
               </button>`
            : ''
        }
        <button type="button" class="mobile-sheet-tile ${music.isMuted() ? '' : 'is-on'}" data-action="toggle-music">
          <span>🎵 Music</span><strong>${music.isMuted() ? 'OFF' : 'ON'}</strong>
        </button>
        <button type="button" class="mobile-sheet-tile ${sfx.isMuted() ? '' : 'is-on'}" data-action="toggle-sfx">
          <span>🔊 SFX</span><strong>${sfx.isMuted() ? 'OFF' : 'ON'}</strong>
        </button>
        <button type="button" class="mobile-sheet-tile" data-action="open-codex">
          <span>${uiIcon('book')} Cards</span><strong>Codex</strong>
        </button>
        <button type="button" class="mobile-sheet-tile" data-action="open-rules">
          <span>📖 Rules</span><strong>Guide</strong>
        </button>
        <button type="button" class="mobile-sheet-tile" data-action="open-feedback">
          <span>${uiIcon('feedback')} Playtest</span><strong>Feedback</strong>
        </button>
      </div>
      <div class="mobile-sheet-decks">
        <button type="button" class="mobile-deck-pill" data-action="open-discard" data-deck="path">Path Deck <strong>${s.pathDeck.length}</strong> (${s.pathDiscard.length} disc.)</button>
        <button type="button" class="mobile-deck-pill" data-action="open-discard" data-deck="maiden">Maidens <strong>${s.maidenDeck.length}</strong></button>
        <button type="button" class="mobile-deck-pill" data-action="open-discard" data-deck="treasure">Treasures <strong>${s.treasureDeck.length}</strong></button>
      </div>
      <button type="button" class="btn btn-danger mobile-sheet-cta" data-action="open-setup">${mp.mode !== 'solo' ? 'Open Lobby' : 'Start New Game'}</button>
    `;
  } else if (sh.kind === 'camp') {
    title = `🔥 Camp (${s.camp.length} / 4 Maidens)`;
    body = `
      <p class="mobile-sheet-sub">Reach 4 safe Maidens in Camp (0 Witches) to win immediately. Tap any face-up Maiden to inspect.</p>
      <div class="mobile-camp-grid">
        ${[0, 1, 2, 3]
          .map(i => {
            const m = s.camp[i];
            if (!m) {
              return `<div class="mobile-camp-slot is-empty"><span>${['I', 'II', 'III', 'IV'][i]}</span></div>`;
            }
            const showFace = (m.faceUpInCamp || isGodmodeOn()) && !m.hidden;
            return showFace
              ? `<button type="button" class="mobile-camp-slot is-filled" data-action="inspect-camp-card" data-idx="${i}">
                   ${renderGameCard(m, 'maiden', { mode: 'compact' })}
                 </button>`
              : `<div class="mobile-camp-slot is-hidden">
                   <img src="${artUrl(BACKS.maiden)}" alt="Hidden Camp Maiden" />
                 </div>`;
          })
          .join('')}
      </div>
    `;
  } else if (sh.kind === 'escaped') {
    title = `💀 The Convergence (${s.escapedBosses.length} / 3)`;
    body = `
      <p class="mobile-sheet-sub">When a Boss is discarded unchecked, it joins The Convergence. If all 3 converge, the party loses.</p>
      <div class="mobile-escaped-grid">
        ${[0, 1, 2]
          .map(i => {
            const b = s.escapedBosses[i];
            if (!b) {
              return `<div class="mobile-camp-slot is-empty is-danger"><span>${['I', 'II', 'III'][i]}</span></div>`;
            }
            return `<button type="button" class="mobile-camp-slot is-filled is-danger" data-action="inspect-escaped-boss" data-idx="${i}">
                      ${renderGameCard(b, 'enemy', { mode: 'compact' })}
                    </button>`;
          })
          .join('')}
      </div>
    `;
  } else if (sh.kind === 'ally') {
    const p = s.players[sh.playerIndex];
    if (!p) return '';
    const cls = getClassDef(p);
    const pool = getPlayerAttackDicePool(s, p.index);
    const bossInHand = p.pathHand.filter(c => c?.isBoss).length;
    const hasBoss = bossInHand > 0;
    const shownHp = getDisplayedPlayerHp(p.index);
    const stLabel = statusLabel(p.alignment);
    title = `${p.name} · ${stLabel}`;
    body = `
      <div class="mobile-ally-sheet-head">
        <img src="${artUrl(p.portrait)}" alt="${esc(p.name)}" class="mobile-ally-sheet-avatar" />
        <div class="mobile-ally-sheet-info">
          <div class="mobile-ally-sheet-hp">HP: <strong>${'♥'.repeat(Math.max(0, shownHp))}</strong> (${shownHp}/${p.maxHp}) ${s.leaderIndex === p.index ? `· ${renderTorchbearerIcon('is-sm')} Torchbearer` : ''}</div>
          <div class="mobile-ally-sheet-dice">Attack Dice: ${renderDicePoolChips(pool)}</div>
          <div class="mobile-ally-sheet-counts" aria-label="Cards in hand">
            <span class="ally-hand-chip ${p.pathHand.length > 0 ? 'has-cards' : 'is-empty'}" title="Path cards in hand: ${p.pathHand.length}/3">${uiIcon('path')}<strong>${p.pathHand.length}/3</strong></span>
            ${hasBoss ? `<span class="ally-hand-chip is-boss" title="Holding ${bossInHand} crimson-backed Boss card${bossInHand > 1 ? 's' : ''}">${uiIcon('dreadwood')}<strong>${bossInHand}</strong></span>` : ''}
            <span class="ally-hand-chip is-maiden ${p.maidenHand.length > 0 ? 'has-cards' : 'is-empty'}" title="Maidens in hand: ${p.maidenHand.length}/1">${uiIcon('maiden')}<strong>${p.maidenHand.length}/1</strong></span>
            <span class="ally-hand-chip is-treasure ${p.treasureHand.length > 0 ? 'has-cards' : 'is-empty'}" title="Treasures in hand: ${p.treasureHand.length}/2">${uiIcon('treasure')}<strong>${p.treasureHand.length}/2</strong></span>
          </div>
        </div>
      </div>
      ${hasBoss ? `<div class="mobile-ally-boss-alert">⚠ Holding a crimson-backed Boss card!</div>` : ''}
      <div class="mobile-ally-slots">
        <button type="button" class="mobile-ally-slot-row" data-action="inspect-seat-slot" data-player="${p.index}" data-slot="background">
          <span>✦ Background</span><strong>${esc(p.background.name)}${p.background.used ? ' (Used)' : ''}</strong>
        </button>
        ${
          cls
            ? `<button type="button" class="mobile-ally-slot-row" data-action="inspect-seat-slot" data-player="${p.index}" data-slot="class">
                 <span>${categoryIcon(cls.category)} Class</span><strong>${esc(cls.name)}</strong>
               </button>`
            : `<div class="mobile-ally-slot-row is-empty"><span>Class</span><strong>Empty</strong></div>`
        }
        ${
          p.equipment
            ? `<button type="button" class="mobile-ally-slot-row" data-action="inspect-seat-slot" data-player="${p.index}" data-slot="equipment">
                 <span>⚔ Equipment</span><strong>${esc(p.equipment.name)}</strong>
               </button>`
            : `<div class="mobile-ally-slot-row is-empty"><span>⚔ Equipment</span><strong>Empty</strong></div>`
        }
        ${
          p.companion
            ? `<button type="button" class="mobile-ally-slot-row" data-action="inspect-seat-slot" data-player="${p.index}" data-slot="companion">
                 <span>${p.companionLocked ? '💍' : '♥'} Companion</span><strong>${esc(p.companion.name)}</strong>
               </button>`
            : `<div class="mobile-ally-slot-row is-empty"><span>♥ Companion</span><strong>Empty</strong></div>`
        }
      </div>
    `;
  }

  return `
    <div class="mobile-sheet-backdrop" data-action="close-mobile-sheet">
      <div class="mobile-sheet-panel">
        <div class="mobile-sheet-header">
          <h3 class="mobile-sheet-title">${title}</h3>
          <button type="button" class="btn btn-xs" data-action="close-mobile-sheet" aria-label="Close">✕</button>
        </div>
        <div class="mobile-sheet-body">${body}</div>
      </div>
    </div>
  `;
}

function isMyCouncilPrompt(s = ui.state) {
  return Boolean(
    s?.status === 'playing' &&
    s.pendingPrompt &&
    s.pendingPrompt.type === 'group_event_choice' &&
    s.pendingPrompt.eventId === 'council' &&
    s.pendingPrompt.playerIndex === ui.mySeatIndex &&
    !s.players[ui.mySeatIndex]?.isBot
  );
}

function getCouncilSelectedCard(s = ui.state) {
  if (!isMyCouncilPrompt(s) || !ui.councilSelection) return null;
  const me = s.players[ui.mySeatIndex];
  const { kind, uid } = ui.councilSelection;
  let card = null;
  if (kind === 'path') card = me.pathHand.find(c => c.uid === uid) || null;
  else if (kind === 'maiden') card = me.maidenHand.find(c => c.uid === uid) || null;
  else if (kind === 'treasure') card = me.treasureHand.find(c => c.uid === uid) || null;
  return card ? { kind, uid, card } : null;
}

function renderCharacterMat(p, isTopRow) {
  const s = ui.state;
  const cls = getClassDef(p);
  const pool = getPlayerAttackDicePool(s, p.index);
  const isLeader = s.leaderIndex === p.index;
  const botActor = getNextBotActor(s);
  const isActiveActor =
    (botActor && botActor.playerIndex === p.index) ||
    (s.phase === 'placement' && s.activePlayerIndex === p.index) ||
    (s.phase === 'pathing' && s.activePlayerIndex === p.index) ||
    (s.phase === 'battle' &&
      s.battle?.substep !== 'roll_danger' &&
      s.battle?.attackerOrder?.[s.battle.attackerPos] === p.index);

  const shownHp = getDisplayedPlayerHp(p.index);
  const shownKo = Boolean(p.knockedOut && shownHp <= 0);
  const pendingX = getDisplayedPendingInjury(p.index);
  const isLethalThreat = shownHp > 0 && pendingX >= shownHp;
  const hpPips = renderHpPipsHtml(shownHp, p.maxHp, pendingX);
  const shownFavor = getDisplayedPlayerFavor(p.index);
  const statusRule = ALIGNMENT_RULES[shownFavor] || ALIGNMENT_RULES[2];
  const alignModeCls = shownFavor <= 1 ? 'is-dark' : shownFavor >= 3 ? 'is-light' : 'is-neutral';
  const dieTag = shownFavor >= 3 ? '<span class="status-badge-die">+1Y</span>' : shownFavor <= 1 ? '<span class="status-badge-die">+1R</span>' : '';
  const alignPips = `
    <span class="favor-slider status-badge grace-card-slot ${alignModeCls}" data-favor-slider="${p.index}" title="${esc(statusRule.desc)}">
      <span class="status-badge-icon">${statusRule.icon}</span>
      <span class="status-badge-label">${statusRule.label}</span>
      ${dieTag}
    </span>
  `;

  const voteChip =
    s.phase === 'voting' && s.votes[p.index]
      ? `<span class="wooden-vote-chit chit-${s.votes[p.index]}" title="Pointed to ${getRouteLabel(s.votes[p.index])}">${getRouteLabel(s.votes[p.index])}</span>`
      : '';

  const isMe = p.index === ui.mySeatIndex;
  const outsideBattle = s.status === 'playing' && s.phase !== 'battle';
  const classFlipInfo = getActiveFlipInfo(ui.recentFlips?.classes, p.index);

  const lobbySeat = mp.mode !== 'solo' ? mp.lobbySeats[p.index] : null;
  const onlineBadge =
    lobbySeat && lobbySeat.mode === 'human' && p.index !== ui.mySeatIndex
      ? lobbySeat.connected
        ? '<span class="mp-chip">Online</span>'
        : `<span class="mp-chip offline">Offline</span>${
            mp.mode === 'host'
              ? `<button class="btn btn-xs" data-action="host-kick-seat" data-seat="${p.index}" title="Hand disconnected seat to AI Bot">Bot Takeover</button>`
              : ''
          }`
      : p.isBot && mp.mode !== 'solo'
      ? '<span class="tag" style="background:#2d251f;color:var(--text-dim)">AI Bot</span>'
      : '';

  let handHtml = '';
  if (isTopRow) {
    if (!isGodmodeOn()) {
      const bossInHand = p.pathHand.filter(c => c?.isBoss).length;
      const normalPathInHand = p.pathHand.length - bossInHand;
      handHtml = `
        <div class="bot-hand-strip">
          <div class="bot-hand-hidden">
            <span class="mini-back-stack ally-hand-chip ${normalPathInHand > 0 ? 'has-cards' : 'is-empty'}" data-bot-hand-pile="${p.index}:path" title="Path cards in hand: ${normalPathInHand}/3">${uiIcon('path')}<strong>${normalPathInHand}</strong></span>
            ${
              bossInHand > 0
                ? `<span class="mini-back-stack is-boss-hand ally-hand-chip is-boss" title="${esc(p.name)} is holding ${bossInHand} Boss card${bossInHand > 1 ? 's' : ''} (distinct Boss card back)"><img class="mini-back-img" src="${artUrl(BACKS.boss)}" alt="Boss card back" /><strong>${bossInHand}</strong></span>`
                : ''
            }
            <span class="mini-back-stack ally-hand-chip is-maiden ${p.maidenHand.length > 0 ? 'has-cards' : 'is-empty'}" data-bot-hand-pile="${p.index}:maiden" title="Maidens in hand: ${p.maidenHand.length}/1">${uiIcon('maiden')}<strong>${p.maidenHand.length}</strong></span>
            <span class="mini-back-stack ally-hand-chip is-treasure ${p.treasureHand.length > 0 ? 'has-cards' : 'is-empty'}" data-bot-hand-pile="${p.index}:treasure" title="Treasures in hand: ${p.treasureHand.length}/2">${uiIcon('treasure')}<strong>${p.treasureHand.length}</strong></span>
          </div>
        </div>
      `;
    } else {
      const allCards = [
        ...p.pathHand.map(c => ({ card: c, kind: c.cardType, label: c.name })),
        ...p.maidenHand.map(c => ({ card: c, kind: 'maiden', label: c.name })),
        ...p.treasureHand.map(c => ({ card: c, kind: 'treasure', label: c.name })),
      ];
      handHtml = `
        <div class="bot-hand-strip">
          <div class="godmode-hand">
            <span class="tag tag-god">HAND (${allCards.length})</span>
            ${
              allCards.length === 0
                ? '<span style="font-size:10px;color:var(--text-dim)">Empty hand</span>'
                : allCards
                    .map(
                      ({ card, kind, label }) => `
                      <button class="god-mini-card ${card.isWitch ? 'witch-card' : ''}" data-action="inspect-bot-card" data-player="${p.index}" data-kind="${kind}" data-uid="${esc(card.uid)}" title="Inspect ${esc(label)}">
                        <img src="${esc(getCardImage(card, kind))}" alt="" />
                        <span>${card.isWitch ? '⚠ ' : ''}${esc(label)}</span>
                      </button>
                    `
                    )
                    .join('')
            }
          </div>
        </div>
      `;
    }
  }

  const councilSel = !isMe ? getCouncilSelectedCard(s) : null;
  let councilTargetBarHtml = '';
  let councilSeatEligible = false;
  if (councilSel) {
    const count =
      councilSel.kind === 'treasure'
        ? p.treasureHand.length
        : councilSel.kind === 'maiden'
        ? p.maidenHand.length
        : p.pathHand.length;
    const cap = councilSel.kind === 'treasure' ? 2 : councilSel.kind === 'maiden' ? 1 : 3;
    const kindLbl = councilSel.kind === 'treasure' ? 'Tr' : councilSel.kind === 'maiden' ? 'Maiden' : 'Path';
    if (count < cap) {
      councilSeatEligible = true;
      councilTargetBarHtml = `
        <button type="button"
                class="council-target-btn"
                data-action="resolve-prompt"
                data-option="pass_${councilSel.kind}_${esc(councilSel.uid)}_${p.index}"
                title="Give ${esc(councilSel.card.name)} to ${esc(p.name)}">
          <span class="council-target-main">🎁 Give ${esc(councilSel.card.name)} → ${esc(p.name)}</span>
          <span class="council-target-meta">${count}/${cap} ${kindLbl}</span>
        </button>
      `;
    } else {
      councilTargetBarHtml = `
        <div class="council-target-btn is-full" style="opacity:0.55;cursor:not-allowed;pointer-events:none;border-style:dashed" title="${esc(p.name)} is already at the ${cap}-${kindLbl} hand limit">
          <span class="council-target-main">Hand Full</span>
          <span class="council-target-meta">${count}/${cap} ${kindLbl}</span>
        </div>
      `;
    }
  }

  const chatter = isTopRow ? getActiveBotChatter(s, p.index) : null;
  const chatterFresh = chatter && !ui.seenChatterSeqs.has(chatter.seq);
  const chatterHtml = chatter
    ? `<div class="bot-chatter-bubble ${chatterFresh ? 'is-fresh' : ''} tone-${esc(chatter.tone)}" data-chatter-seq="${chatter.seq}" role="status">
         <span class="bot-chatter-quote">“${esc(chatter.text)}”</span>
       </div>`
    : '';

  return `
    <div class="seat-card ${s.phase === 'battle' ? 'in-battle-mat' : ''} ${isLeader ? 'is-leader' : ''} ${isActiveActor ? 'is-active-actor' : ''} ${shownKo ? 'is-ko' : ''} ${pendingX > 0 ? 'has-pending-claws' : ''} ${isLethalThreat ? 'is-lethal-threat' : ''} ${councilSeatEligible ? 'is-council-target' : ''}"
         data-seat-index="${p.index}"
         data-drop-zone="heal-${p.index}">
      <div class="seat-header">
        <img class="seat-avatar" src="${artUrl(p.portrait)}" alt="${esc(p.name)}" />
        <div class="seat-identity">
          <div class="seat-name-row">
            <span class="seat-name">${esc(p.name)}${isMe ? ' (You)' : ''}</span>
            ${isLeader ? `<span class="leader-medallion" title="Torchbearer — places 1 road card face-up anywhere, breaks ties, reveals encounters, rolls Danger &amp; takes the first hit">${renderTorchbearerIcon('is-sm')} Torchbearer</span>` : ''}
            ${
              (s.phase === 'placement' || s.phase === 'pathing') && s.activePlayerIndex === p.index && !isLeader
                ? `<span class="tag" style="background:#2c5f9e;color:#eef6ff">${s.phase === 'placement' ? 'Mapping' : 'Revealing'}</span>`
                : ''
            }
            ${onlineBadge}
            <span class="tag tag-ko" data-seat-ko="${p.index}" style="${shownKo ? '' : 'display:none'}">K.O.</span>
            <span class="wound-token-badge ${isLethalThreat ? 'is-lethal' : ''}" data-seat-threat="${p.index}" style="${pendingX > 0 ? '' : 'display:none'}">${formatThreatBadgeText(pendingX, isLethalThreat)}</span>
            ${voteChip}
          </div>
          <div class="seat-stats-row">
            <span class="hp-stat-wrap" title="Hit Points (${shownHp}/${p.maxHp})${pendingX > 0 ? ` · ${pendingX} Pending ${pendingX === 1 ? 'Injury' : 'Injuries'}${isLethalThreat ? ' (LETHAL!)' : ''}` : ''}"><span class="hp-pips ${pendingX > 0 ? 'has-claws' : ''}" data-hp-pips="${p.index}">${hpPips}</span></span>
            <span class="favor-stat-wrap" title="Grace Slot: 0 Grace (empty +1 Red die) · 1 Grace (Grace card) · 2 Grace (flipped +1 Amber die)">${alignPips}</span>
          </div>
        </div>
      </div>

      <div class="seat-gear-row">
        <button class="gear-pill socket-pill ${p.background.used ? 'used' : ''}" data-action="inspect-seat-slot" data-player="${p.index}" data-slot="background" title="Background: ${esc(p.background.ability)}">
          ✦ ${esc(p.background.name)}
        </button>
        ${
          cls
            ? `<button class="gear-pill socket-pill ${classFlipInfo ? 'card-just-flipped' : ''}" ${classFlipInfo ? `style="animation-duration:${classFlipInfo.durationMs}ms;animation-delay:${classFlipInfo.delayMs}ms"` : ''} data-action="inspect-seat-slot" data-player="${p.index}" data-slot="class" title="${esc(cls.effect1)} ${esc(cls.effect2)}">${categoryIcon(cls.category)} ${esc(cls.name)}</button>`
            : `<span class="gear-pill socket-pill empty">Class: Empty</span>`
        }
        ${
          p.equipment
            ? `<button class="gear-pill socket-pill" ${isMe && outsideBattle ? 'data-drop-zone="equip"' : ''} data-action="inspect-seat-slot" data-player="${p.index}" data-slot="equipment" title="${esc(p.equipment.effect)}">⚔ ${esc(p.equipment.name)}</button>`
            : `<span class="gear-pill socket-pill empty" ${isMe && outsideBattle ? 'data-drop-zone="equip"' : ''}>⚔ Equip</span>`
        }
        ${
          p.companion
            ? `<button class="gear-pill socket-pill" data-action="inspect-seat-slot" data-player="${p.index}" data-slot="companion" title="${esc(p.companion.companionEffect)}">${p.companionLocked ? '💍' : '♥'} ${esc(p.companion.name)}</button>`
            : `<span class="gear-pill socket-pill empty" ${isMe && outsideBattle ? 'data-drop-zone="companion"' : ''}>♥ Companion</span>`
        }
      </div>

      <div class="dice-mini-row" title="Current Attack Dice Pool">
        <span style="font-size:10px;color:var(--text-dim);margin-right:3px;">Dice:</span>
        ${renderDicePoolChips(pool)}
      </div>

      ${handHtml}
      ${councilTargetBarHtml}
      ${chatterHtml}
    </div>
  `;
}

function renderActionBanner() {
  const s = ui.state;
  const myIdx = ui.mySeatIndex;
  const leader = s.players[s.leaderIndex];
  const active = s.players[s.activePlayerIndex];
  const botActor = mp.mode !== 'guest' ? getNextBotActor(s) : null;

  if (s.status !== 'playing') {
    const isWin = s.status === 'won';
    const endedByCampLoss = !isWin && Boolean(s.lastCampReveal?.endedGame && s.lastCampReveal?.cards?.length > 0);
    return `
      <div class="action-banner ${isWin ? 'is-victory-banner' : ''}">
        <div class="action-banner-text"><strong>${isWin ? '🏆 VICTORY!' : '💀 DEFEAT!'}</strong> ${esc(s.endReason)}</div>
        <div class="action-banner-actions">
          ${
            isWin
              ? `<button class="btn btn-sm" data-action="reopen-victory-banner">🏆 Victory Banner</button>`
              : `<button class="btn btn-sm" data-action="reopen-defeat-banner">💀 Defeat Summary</button>`
          }
          <button class="btn btn-primary btn-sm" data-action="open-setup">Play Again</button>
        </div>
      </div>
    `;
  }

  if (isMyCouncilPrompt(s)) {
    const sel = getCouncilSelectedCard(s);
    if (!sel) {
      return `
        <div class="action-banner is-council-active">
          <div class="action-banner-text">
            <strong>⚖️ Council — Your Turn:</strong> Pick any card in your hand below to pass it to a teammate with room, or discard &amp; redraw 1 Path card.
          </div>
          <div class="action-banner-actions">
            <button class="btn btn-xs" data-action="inspect-council-card" title="View Council card text">🔍 Card</button>
            <button id="btn-council-skip" class="btn btn-sm" data-action="resolve-prompt" data-option="skip">Skip Council</button>
          </div>
        </div>
      `;
    }
    const kindName = sel.kind === 'treasure' ? 'Treasure' : sel.kind === 'maiden' ? 'Maiden' : 'Path';
    return `
      <div class="action-banner is-council-active">
        <div class="action-banner-text">
          <strong>⚖️ Council · ${esc(sel.card.name)} (${kindName}):</strong> Click a teammate's seat above to pass it${sel.kind === 'path' ? ', or Discard &amp; Draw 1.' : '.'}
        </div>
        <div class="action-banner-actions">
          ${
            sel.kind === 'path'
              ? `<button id="btn-council-cycle" class="btn btn-sm ${sel.card.isBoss ? 'btn-danger' : 'btn-emerald'}" data-action="resolve-prompt" data-option="cycle_path_${esc(sel.uid)}">${sel.card.isBoss ? '⚠️ Discard Boss (Escapes!) &amp; Draw 1' : '♻️ Discard &amp; Draw 1'}</button>`
              : ''
          }
          <button class="btn btn-xs" data-action="council-clear-card">Change Card</button>
          <button id="btn-council-skip" class="btn btn-xs" data-action="resolve-prompt" data-option="skip">Skip</button>
        </div>
      </div>
    `;
  }

  if (isPromptHeldForFlip()) {
    const revName = ui.flipTracker?.promptHoldCardName || s.pendingPrompt?.card?.name || 'Path Card';
    return `
      <div class="action-banner is-reveal-beat">
        <div class="action-banner-text">
          <strong>✦ Revealing ${esc(revName)}...</strong>
        </div>
      </div>
    `;
  }

  if (isPartyTraveling()) {
    const roadName =
      s.chosenPath === 'shortcut' ? 'Dreadwood' : s.chosenPath === 'gate' ? 'the Gatehouse road' : "King's Road";
    const destLbl = ui.travelAnim?.targetLabel || getActivePathSlotLabel(s, s.pathProgress);
    return `
      <div class="action-banner is-travel-march ${s.chosenPath === 'shortcut' ? 'is-danger-march' : ''}">
        <div class="action-banner-text">
          <strong>🏮 Traveling along ${esc(roadName)}</strong> → heading to <strong>${esc(destLbl)}</strong>...
        </div>
      </div>
    `;
  }

  if (s.pendingPrompt) {
    const waiter = s.players[s.pendingPrompt.playerIndex];
    if (waiter?.isBot) {
      return `
        <div class="action-banner">
          <div class="action-banner-text">
            <strong>${esc(waiter.name)}</strong> is choosing: <strong>${esc(s.pendingPrompt.title)}</strong>...
          </div>
          <div class="action-banner-actions">
            ${ui.botSpeed === 'step' && botActor ? `<button class="btn btn-primary btn-sm" data-action="step-bot">Step ${esc(waiter.name)} ▶</button>` : ''}
          </div>
        </div>
      `;
    }
    if (s.pendingPrompt.playerIndex !== myIdx && waiter) {
      return `
        <div class="action-banner">
          <div class="action-banner-text">
            <strong>Waiting for ${esc(waiter.name)}</strong> to choose (${esc(s.pendingPrompt.title)})...
          </div>
        </div>
      `;
    }
  }

  if (s.phase === 'placement') {
    const deckEmpty = s.pathDeck.length === 0;
    const noDest = !s.destination;
    const mat = getPlaymatLayout(s);
    const hasGate = (s.gateRoad || []).length > 0;
    const slotChoicesText = hasGate
      ? "Gatehouse, King's Road, or Dreadwood"
      : "King's Road or Dreadwood";
    if (active.index === myIdx && !active.isBot) {
      const isMyLeader = myIdx === s.leaderIndex;
      const isDuo = s.players.length === 2;
      const placedSoFar = s.placedCountThisRound?.[myIdx] || 0;
      const isFaceUpPlacement = isMyLeader && placedSoFar === 0;
      const duoStepTag = isDuo ? ` · Card ${placedSoFar + 1}/2` : '';
      let bannerMsg = '';
      let mobileBannerMsg = '';
      if (isFaceUpPlacement) {
        bannerMsg = noDest
          ? `<strong>Final Stretch (Torchbearer${duoStepTag}):</strong> Path Deck is empty (no Destination, no redraws)! Place 1 FACE-UP card on any open road space.`
          : `<strong>Your Mapping Turn (Torchbearer${duoStepTag} · ${esc(mat.name)}):</strong> Destination is set! Place 1 FACE-UP card on any open road space (${slotChoicesText}).`;
        mobileBannerMsg = `<strong>Your Turn (Torchbearer${duoStepTag}):</strong> Drag a path card (below) to any road slot.`;
      } else {
        bannerMsg = deckEmpty
          ? `<strong>Final Stretch${duoStepTag ? ` (${duoStepTag.slice(3)})` : ''}:</strong> Path Deck is empty (no redraws)! Place 1 face-down Path card on any open road space.`
          : `<strong>Your Mapping Turn (${esc(mat.name)}${duoStepTag}):</strong> Place 1 face-down Path card on any open road space (${slotChoicesText}).`;
        mobileBannerMsg = `<strong>Your Turn${duoStepTag}:</strong> Drag a path card (below) to any road slot.`;
      }
      return `
        <div class="action-banner">
          <div class="action-banner-text">
            <span class="desktop-only-inline">${bannerMsg}</span>
            <span class="mobile-only-inline">${mobileBannerMsg}</span>
          </div>
          <div class="action-banner-actions desktop-only-inline">
            <span style="font-size:11px;color:${deckEmpty ? '#f5b870' : 'var(--text-muted)'}">${
              deckEmpty
                ? '⚠ Path Deck Empty · Play out remaining hands (lose if all cards run dry)'
                : `Torchbearer: <strong>${esc(leader.name)}</strong> · ${esc(mat.matLabel)}: ${esc(mat.name)} · Torchbearer places 1 Face-Up`
            }</span>
          </div>
        </div>
      `;
    }
    const roleHint =
      active.index === s.leaderIndex
        ? 'placing 1 face-up Path card'
        : 'placing 1 hidden Path card';
    return `
      <div class="action-banner">
        <div class="action-banner-text">
          <strong>${esc(active.name)}</strong> is Mapping (${roleHint})... <span class="desktop-only-inline">${deckEmpty ? '(⚠ Path Deck Empty · Final Stretch)' : `(Torchbearer: <strong>${esc(leader.name)}</strong> · ${esc(mat.name)})`}</span>
        </div>
        <div class="action-banner-actions">
          ${ui.botSpeed === 'step' && botActor ? `<button class="btn btn-primary btn-sm" data-action="step-bot">Step ${esc(active.name)} ▶</button>` : ''}
        </div>
      </div>
    `;
  }

  if (s.phase === 'voting') {
    const myVote = s.votes[myIdx];
    const gateCleared = (s.gateRoad || []).some(sl => sl && sl.resolved);
    const gateCount = (s.gateRoad || []).filter(sl => sl && !sl.resolved).length;
    const mainCount = gateCount + (s.mainRoad || []).filter(Boolean).length + (s.destination ? 1 : 0);
    const shortCount = gateCount + (s.shortcut || []).filter(Boolean).length + (s.destination ? 1 : 0);
    const keptText = s.destination
      ? '<strong>Destination</strong> is always kept.'
      : 'no Destination (Path Deck empty).';
    const humans = s.players.filter(p => !p.isBot);
    const isSoloHumanBreaker = humans.length === 1 && humans[0].index === myIdx;
    const desktopTieText = isSoloHumanBreaker
      ? '<strong>You</strong> break ties.'
      : `Torchbearer (${esc(leader.name)}) breaks ties.`;
    const mobileTieText = isSoloHumanBreaker ? 'You break ties.' : 'Torchbearer breaks ties.';
    return `
      <div class="action-banner">
        <div class="action-banner-text">
          <span class="desktop-only-inline">
            <strong>${gateCleared ? 'Gatehouse Cleared · Fork Vote!' : 'Travel Vote!'}</strong> ${
              !myVote
                ? `Click <strong>King's Road</strong> (${mainCount} encounter${mainCount === 1 ? '' : 's'}) or <strong>Dreadwood</strong> (${shortCount} encounter${shortCount === 1 ? '' : 's'}) on the signpost to point!`
                : 'Waiting for remaining votes...'
            } Unchosen route is discarded (Bosses join The Convergence!); ${keptText} ${desktopTieText}
          </span>
          <span class="mobile-only-inline">
            <strong>${gateCleared ? 'Fork Vote!' : 'Travel Vote!'}</strong> ${
              !myVote
                ? `Tap <strong>King's Road</strong> or <strong>Dreadwood</strong> below. ${mobileTieText}`
                : 'Waiting for remaining votes...'
            }
          </span>
        </div>
        <div class="action-banner-actions">
          ${myVote ? `<span class="wooden-vote-chit chit-${myVote}">You pointed: ${getRouteLabel(myVote)}</span>` : ''}
          ${ui.botSpeed === 'step' && botActor ? `<button class="btn btn-primary btn-sm" data-action="step-bot">Next Bot Vote ▶</button>` : ''}
        </div>
      </div>
    `;
  }

  if (s.phase === 'pathing') {
    const totalSteps = Math.max(1, s.activePath?.length || 1);
    const curLbl = getActivePathSlotLabel(s, s.pathProgress);
    if (active.index === myIdx && !active.isBot && s.pathSubstep === 'prep') {
      return `
        <div class="action-banner">
          <div class="action-banner-text">
            <strong>Your Turn (${esc(curLbl)} · ${s.pathProgress + 1}/${totalSteps}):</strong> Optional prep (equip Equipment, play/rescue/set Maidens), then <strong>click the highlighted card on the board</strong> to reveal! (Torchbearer: <strong>${esc(leader.name)}</strong>)
          </div>
          <div class="action-banner-actions"></div>
        </div>
      `;
    }
    return `
      <div class="action-banner">
        <div class="action-banner-text">
          <strong>${esc(active.name)}</strong> is revealing ${esc(curLbl)} (${s.pathProgress + 1}/${totalSteps})... (Torchbearer: <strong>${esc(leader.name)}</strong>)
        </div>
        <div class="action-banner-actions">
          ${ui.botSpeed === 'step' && botActor ? `<button class="btn btn-primary btn-sm" data-action="step-bot">Step ${esc(active.name)} ▶</button>` : ''}
        </div>
      </div>
    `;
  }

  if (s.phase === 'battle' && s.battle) {
    const b = s.battle;
    const activeAttackerIdx = b.attackerOrder[b.attackerPos];
    const activeAttacker = s.players[activeAttackerIdx];
    let msg = '';
    if (b.substep === 'roll_danger') {
      msg = `<strong>Combat Round ${b.round}:</strong> Torchbearer <strong>${esc(leader.name)}</strong> ${leader.name === 'You' ? 'roll' : 'rolls'} ${b.danger} Red Danger ${b.danger === 1 ? 'die' : 'dice'}.`;
    } else if (b.substep === 'attacker_prep') {
      msg = `<strong>${activeAttacker?.index === myIdx ? 'Your' : `${esc(activeAttacker?.name)}'s`} Attack:</strong> Use combat abilities or roll attack dice!`;
    } else if (b.substep === 'post_roll') {
      const forcedExtra = getForcedExtraRollInfo(s);
      msg = forcedExtra
        ? `<strong>${esc(s.players[b.lastRoll.playerIndex].name)} Rolled!</strong> ${esc(forcedExtra.bannerText)}`
        : `<strong>${esc(s.players[b.lastRoll.playerIndex].name)} Rolled!</strong> Review dice, use combat abilities or items if desired, then resolve.`;
    }
    return `
      <div class="action-banner">
        <div class="action-banner-text">${msg}</div>
        <div class="action-banner-actions">
          ${ui.botSpeed === 'step' && botActor ? `<button class="btn btn-primary btn-sm" data-action="step-bot">Step Bot ▶</button>` : ''}
        </div>
      </div>
    `;
  }

  return '';
}

function renderSingleMapSlot({
  slot,
  pathKey,
  slotIdx,
  slotTitle,
  numeral = '',
  isFaceUpRule = false,
  canDropHere = false,
  isCurrentStep = false,
  isDestinationSlot = false,
  isShortcutSlot = false,
  isGateSlot = false,
  flipKeyPrefix = pathKey,
}) {
  const s = ui.state;
  const myIdx = ui.mySeatIndex;
  const isResolved = Boolean(slot && slot.resolved);

  if (!slot) {
    const isTapPlaceReady = canDropHere && Boolean(ui.mobileSelectedPathUid);
    return `
      <div class="path-slot scenic-deboss-slot ${isFaceUpRule ? 'face-up-slot' : ''} ${isDestinationSlot ? 'destination-slot' : ''} ${isShortcutSlot ? 'shortcut-slot' : ''} ${isGateSlot ? 'gate-slot' : ''} ${canDropHere ? 'drop-ready' : ''} ${isTapPlaceReady ? 'tap-ready' : ''}"
           ${canDropHere ? `data-drop-path="${pathKey}" data-drop-slot="${slotIdx}"` : ''}
           ${isTapPlaceReady ? `data-action="tap-place-slot" data-path="${pathKey}" data-slot="${slotIdx}"` : ''}>
        <span class="deboss-corner dc-tl" aria-hidden="true"></span>
        <span class="deboss-corner dc-tr" aria-hidden="true"></span>
        <span class="deboss-corner dc-bl" aria-hidden="true"></span>
        <span class="deboss-corner dc-br" aria-hidden="true"></span>
        <div class="slot-placeholder scenic-deboss-inner">
          ${numeral ? `<span class="deboss-numeral">${esc(numeral)}</span>` : ''}
          <strong>${esc(slotTitle)}</strong>
          <span>${isFaceUpRule ? 'FACE-UP' : 'Hidden'}</span>
          ${canDropHere ? `<div class="slot-drop-hint">${isTapPlaceReady ? 'Tap to Place' : 'Drop Card'}</div>` : ''}
        </div>
      </div>
    `;
  }

  const card = slot.card;
  const humanPlaced = slot.placedBy === myIdx;
  const canSee = (slot.faceUp || humanPlaced || isGodmodeOn()) && !card?.hidden;
  const isBossBack = !canSee && Boolean(card?.isBoss);
  const isGodPeek = !slot.faceUp && !humanPlaced && isGodmodeOn();
  const isSelfPeek = !slot.faceUp && humanPlaced;
  const flipUid = card?.uid || card?.name || '';
  const flipInfo = slot.faceUp && canSee ? getActiveFlipInfo(ui.recentFlips?.pathUids, flipUid) : null;
  const traveling = isPartyTraveling();
  const canRevealHere = Boolean(
    isCurrentStep &&
      !isResolved &&
      !traveling &&
      s.phase === 'pathing' &&
      s.pathSubstep === 'prep' &&
      s.activePlayerIndex === myIdx &&
      !s.players[myIdx]?.isBot
  );
  const faceHtml = canSee
    ? renderGameCard(card, card.cardType, {
        mode: 'compact',
        attrs: canRevealHere
          ? ''
          : `data-action="inspect-board-card" data-path="${pathKey}" data-slot="${slotIdx}" title="Click to inspect ${esc(card.name)}"`,
        ribbonText: isGodPeek ? 'GODMODE PEEK' : isSelfPeek ? 'YOUR FACE-DOWN' : '',
        ribbonTone: isGodPeek ? 'god' : 'self',
      })
    : isBossBack
    ? `
      <img class="slot-card-img" src="${artUrl(BACKS.boss)}" alt="Face-down Boss card" />
      <div class="slot-card-overlay is-boss-overlay">BOSS · ${esc(s.players[slot.placedBy]?.name || '?')}</div>
    `
    : `
      <img class="slot-card-img" src="${artUrl(BACKS.path)}" alt="Face-down Path card" />
      <div class="slot-card-overlay">Face-Down (${esc(s.players[slot.placedBy]?.name || '?')})</div>
    `;
  const cardBodyHtml = flipInfo
    ? `
      <div class="slot-card-flipper card-just-flipped has-flip-back" style="animation-duration:${flipInfo.durationMs}ms;animation-delay:${flipInfo.delayMs}ms">
        <div class="slot-card-flip-front" style="animation-duration:${flipInfo.durationMs}ms;animation-delay:${flipInfo.delayMs}ms">
          ${faceHtml}
        </div>
        <div class="slot-card-flip-back" aria-hidden="true">
          <img class="slot-card-img" src="${artUrl(card?.isBoss ? BACKS.boss : BACKS.path)}" alt="" />
        </div>
      </div>
    `
    : faceHtml;

  return `
    <div ${canRevealHere ? `id="btn-reveal-card" data-action="reveal-path" role="button" tabindex="0" title="${slot.faceUp ? `Click to enter ${esc(card?.name || slotTitle)}` : isBossBack ? `Click to reveal Face-Down BOSS at ${esc(slotTitle)}` : `Click to reveal ${esc(slotTitle)}`}"` : isBossBack ? `title="Face-down BOSS card placed by ${esc(s.players[slot.placedBy]?.name || '?')} (distinct Boss card back)"` : ''}
         class="path-slot scenic-placed-slot ${isDestinationSlot ? 'destination-slot' : ''} ${isShortcutSlot ? 'shortcut-slot' : ''} ${isGateSlot ? 'gate-slot' : ''} ${isBossBack ? 'is-boss-back' : ''} ${isCurrentStep && !traveling ? 'current-step' : ''} ${canRevealHere ? 'is-reveal-clickable' : ''} ${isResolved ? 'resolved-step' : ''} ${flipInfo ? 'has-active-flip' : ''}">
      ${isDestinationSlot ? `<div class="scenic-dest-halo" aria-hidden="true"></div><div class="scenic-wax-seal" title="Destination Seal" aria-hidden="true">✦</div>` : ''}
      ${
        isCurrentStep && !traveling
          ? `<div class="scenic-lantern-pawn" title="Party Lantern is currently here">
               <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 3h6v2h1a1 1 0 0 1 1 1v2h-1.2l1.2 9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2l1.2-9H7V6a1 1 0 0 1 1-1h1V3zm1.3 6-.9 7h5.2l-.9-7h-3.4zM12 10.5c1 1.1 1.4 2 1.4 2.8a1.4 1.4 0 0 1-2.8 0c0-.8.4-1.7 1.4-2.8z"/></svg>
             </div>`
          : ''
      }
      ${cardBodyHtml}
      ${
        canRevealHere && canSee
          ? `<button type="button" class="slot-inspect-btn" data-action="inspect-board-card" data-path="${pathKey}" data-slot="${slotIdx}" title="Inspect ${esc(card.name)}">🔍</button>`
          : ''
      }
      ${
        canRevealHere
          ? `<div class="slot-reveal-pill">${slot.faceUp ? '▶ Click to Enter' : '▶ Click to Reveal'}</div>`
          : ''
      }
      ${isResolved ? `<div class="scenic-cleared-seal" title="Encounter Cleared">✓</div>` : ''}
    </div>
  `;
}

function renderScenicPathBoard({ isTravel = false } = {}) {
  const s = ui.state;
  const myIdx = ui.mySeatIndex;
  const mat = getPlaymatLayout(s);
  const gateLen = (s.gateRoad || []).length;
  const mainLen = (s.mainRoad || []).length;
  const shortLen = (s.shortcut || []).length;
  const myTurnToMap = !isTravel && isMyPlacementTurn() && s.players[myIdx].pathHand.length > 0;
  const activeMappingFaceUp = !isTravel && s.phase === 'placement' && s.activePlayerIndex === s.leaderIndex;

  const anyRoadPlaced =
    (s.gateRoad || []).some(Boolean) ||
    (s.mainRoad || []).some(Boolean) ||
    (s.shortcut || []).some(Boolean);
  const canSwitchPlaymat =
    isGodmodeOn() && !isTravel && s.phase === 'placement' && !anyRoadPlaced && myIdx === 0;

  const isVoting = s.phase === 'voting';
  const myVote = isVoting ? s.votes[myIdx] : null;
  const canClickSignpost = isVoting && !myVote && !s.players[myIdx]?.isBot;
  const votersMain = isVoting ? s.players.filter((_, i) => s.votes[i] === 'main') : [];
  const votersShort = isVoting ? s.players.filter((_, i) => s.votes[i] === 'shortcut') : [];

  const gateFilled = (s.gateRoad || []).filter(sl => sl && !sl.resolved).length;
  const mainVoteCount = gateFilled + (s.mainRoad || []).filter(Boolean).length + (s.destination ? 1 : 0);
  const shortVoteCount = gateFilled + (s.shortcut || []).filter(Boolean).length + (s.destination ? 1 : 0);

  const chosenRoad = isTravel ? s.chosenPath : null;
  const activeSlots = isTravel ? s.activePath || [] : [];
  const isGateTravel = chosenRoad === 'gate';
  const isMainTravel = chosenRoad === 'main';
  const isShortTravel = chosenRoad === 'shortcut';

  // Resolve slot data for each physical landmark space across Mapping, Gatehouse Travel, Voting, and Branch Travel
  const gateSlots = isGateTravel ? Array(gateLen).fill(null) : [...(s.gateRoad || [])];
  const mainSlots = isTravel && !isGateTravel ? Array(mainLen).fill(null) : [...(s.mainRoad || [])];
  const shortSlots = isTravel && !isGateTravel ? Array(shortLen).fill(null) : [...(s.shortcut || [])];
  let destSlot = isTravel && !isGateTravel ? null : s.destination;

  const gateActiveIdxs = Array(gateLen).fill(-1);
  const mainActiveIdxs = Array(mainLen).fill(-1);
  const shortActiveIdxs = Array(shortLen).fill(-1);
  let destActiveIdx = -1;

  if (isTravel) {
    activeSlots.forEach((sl, idx) => {
      if (!sl) return;
      if (sl.isDestination) {
        destSlot = sl;
        destActiveIdx = idx;
      } else if (sl.origin === 'gate') {
        const rIdx = sl.roadSlotIndex ?? 0;
        if (rIdx >= 0 && rIdx < gateSlots.length) {
          gateSlots[rIdx] = sl;
          gateActiveIdxs[rIdx] = idx;
        }
      } else if (sl.origin === 'shortcut' || (!sl.origin && isShortTravel)) {
        const rIdx = sl.roadSlotIndex ?? 0;
        if (rIdx >= 0 && rIdx < shortSlots.length) {
          shortSlots[rIdx] = sl;
          shortActiveIdxs[rIdx] = idx;
        }
      } else {
        const rIdx = sl.roadSlotIndex ?? idx;
        if (rIdx >= 0 && rIdx < mainSlots.length) {
          mainSlots[rIdx] = sl;
          mainActiveIdxs[rIdx] = idx;
        }
      }
    });
  }

  const destIdx = isTravel && !isGateTravel ? destActiveIdx : 0;
  const isRoundEntering = !isTravel && s.phase === 'placement' && (ui.roundIntro?.boardIntroUntil || 0) > Date.now();
  const numerals = ['I', 'II', 'III'];
  const mainRots = ['-1.5deg', '1.2deg', '-1.0deg'];
  const shortRots = ['1.4deg', '-1.1deg', '1.2deg'];

  const gateAnchorsHtml = gateSlots
    .map((sl, i) => {
      const aIdx = gateActiveIdxs[i];
      const canDropHere = myTurnToMap && s.gateRoad?.[i] === null;
      return `
        <div class="scenic-slot-anchor anchor-g${i + 1}" style="--slot-rot:-0.8deg">
          ${renderSingleMapSlot({
            slot: sl,
            pathKey: isTravel && aIdx >= 0 ? 'active' : 'gate',
            slotIdx: isTravel && aIdx >= 0 ? aIdx : i,
            slotTitle: 'Gatehouse',
            numeral: '⛩',
            isFaceUpRule: activeMappingFaceUp,
            canDropHere,
            isCurrentStep: isTravel && aIdx >= 0 && s.pathProgress === aIdx,
            isGateSlot: true,
            flipKeyPrefix: isTravel && aIdx >= 0 ? 'active' : 'gate',
          })}
          <span class="scenic-gate-ribbon" title="Always resolved first (King's Road rules) before voting at the fork">Gatehouse</span>
        </div>
      `;
    })
    .join('');

  const mainAnchorsHtml = mainSlots
    .map((sl, i) => {
      const aIdx = mainActiveIdxs[i];
      const canDropHere = myTurnToMap && s.mainRoad?.[i] === null;
      const slotTitle = mainLen > 1 ? `King's Rd ${i + 1}` : "King's Rd";
      return `
        <div class="scenic-slot-anchor anchor-m${i + 1} ${isShortTravel ? 'is-dimmed' : ''}" style="--slot-rot:${mainRots[i] || '0deg'}">
          ${renderSingleMapSlot({
            slot: sl,
            pathKey: isMainTravel ? 'active' : 'main',
            slotIdx: isMainTravel ? Math.max(0, aIdx) : i,
            slotTitle,
            numeral: numerals[i] || String(i + 1),
            isFaceUpRule: activeMappingFaceUp,
            canDropHere,
            isCurrentStep: isMainTravel && aIdx >= 0 && s.pathProgress === aIdx,
            flipKeyPrefix: isMainTravel ? 'active' : 'main',
          })}
        </div>
      `;
    })
    .join('');

  const shortAnchorsHtml = shortSlots
    .map((sl, i) => {
      const aIdx = shortActiveIdxs[i];
      const canDropHere = myTurnToMap && s.shortcut?.[i] === null;
      const slotTitle = shortLen > 1 ? `Dreadwood ${i + 1}` : 'Dreadwood';
      return `
        <div class="scenic-slot-anchor anchor-s${i + 1} ${isMainTravel ? 'is-dimmed' : ''}" style="--slot-rot:${shortRots[i] || '0deg'}">
          ${renderSingleMapSlot({
            slot: sl,
            pathKey: isShortTravel ? 'active' : 'shortcut',
            slotIdx: isShortTravel ? Math.max(0, aIdx) : i,
            slotTitle,
            numeral: shortLen > 1 ? `💀${numerals[i] || i + 1}` : '💀',
            isFaceUpRule: activeMappingFaceUp,
            canDropHere,
            isCurrentStep: isShortTravel && aIdx >= 0 && s.pathProgress === aIdx,
            isShortcutSlot: true,
            flipKeyPrefix: isShortTravel ? 'active' : 'shortcut',
          })}
        </div>
      `;
    })
    .join('');

  return `
    <div class="scenic-path-board mat-${mat.id} ${isTravel ? `is-travel-mode travel-${chosenRoad}` : ''} ${isVoting ? 'is-voting-mode' : ''} ${isRoundEntering ? 'is-round-entering' : ''}"
         data-playmat="${mat.id}">
      ${renderRoundStartBanner()}
      <div class="scenic-board-vignette" aria-hidden="true"></div>
      <div class="scenic-board-stitch" aria-hidden="true"></div>

      <!-- Subtle cartographer playmat plate (with Godmode 1-click mat switcher before first placement) -->
      <div class="scenic-mat-hud" title="${esc(mat.matLabel)} · ${esc(mat.name)} — ${esc(mat.subtitle)}">
        <span class="scenic-mat-badge">
          <span class="scenic-mat-side">${esc(mat.matLabel)}</span>
          <span class="scenic-mat-name">${esc(mat.name)}</span>
        </span>
        ${
          canSwitchPlaymat
            ? `<div class="scenic-mat-switcher" role="group" aria-label="Switch Playmat (Godmode)">
                 ${PLAYMAT_LAYOUTS.map(
                   m => `<button type="button" class="scenic-mat-btn ${m.id === mat.id ? 'is-active' : ''}" data-action="switch-playmat" data-playmat="${m.id}" title="Switch to ${esc(m.matLabel)}: ${esc(m.name)} (${esc(m.subtitle)})">${esc(m.matLabel.replace('Mat ', ''))}</button>`
                 ).join('')}
               </div>`
            : ''
        }
      </div>

      <!-- Subtle cartographer trail dots tracing the painted roads of the active playmat -->
      <svg class="scenic-roads-svg" viewBox="0 0 760 378" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <filter id="scenicTrailShadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#0f0904" flood-opacity="0.88" />
          </filter>
          <filter id="scenicLitGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="3.4" flood-color="${isShortTravel ? '#ff6d59' : '#ffd86b'}" flood-opacity="0.95" />
          </filter>
          <mask id="scenicLitMask">
            <path class="scenic-trail-mask-path"
                  d="M 188 156 C 220 138, 244 122, 272 118 C 326 112, 356 130, 392 128 C 442 124, 480 112, 514 116 C 562 122, 606 146, 646 168"
                  fill="none" stroke="#ffffff" stroke-width="22" stroke-linecap="round" />
          </mask>
        </defs>
        ${
          gateLen > 0
            ? `<path class="scenic-trail-line trail-gate ${isTravel ? 'is-travel-base' : ''}"
                     d="M 48 210 L 330 175"
                     filter="url(#scenicTrailShadow)" />`
            : ''
        }
        <path class="scenic-trail-line trail-main ${isShortTravel ? 'is-dimmed' : isMainTravel ? 'is-travel-base' : ''}"
              d="M 188 156 C 220 138, 244 122, 272 118 C 326 112, 356 130, 392 128 C 442 124, 480 112, 514 116 C 562 122, 606 146, 646 168"
              filter="url(#scenicTrailShadow)" />
        <path class="scenic-trail-line trail-shortcut ${isMainTravel ? 'is-dimmed' : isShortTravel ? 'is-travel-base' : ''}"
              d="M 188 202 C 236 242, 304 286, 392 292 C 496 298, 574 252, 646 176"
              filter="url(#scenicTrailShadow)" />
        ${
          isTravel
            ? `<path class="scenic-trail-lit ${isShortTravel ? 'lit-shortcut' : 'lit-main'}"
                     d="M 188 156 C 220 138, 244 122, 272 118 C 326 112, 356 130, 392 128 C 442 124, 480 112, 514 116 C 562 122, 606 146, 646 168"
                     mask="url(#scenicLitMask)"
                     filter="url(#scenicLitGlow)" />`
            : ''
        }
      </svg>

      ${
        isTravel
          ? `<div class="scenic-party-march ${isShortTravel ? 'is-danger-march' : 'is-king-march'} ${isPartyTraveling() ? 'is-marching' : 'is-parked'}" aria-hidden="true">
               ${s.players
                 .map((_, orderIdx) => {
                   const p = s.players[(s.leaderIndex + orderIdx) % s.players.length];
                   if (!p) return '';
                   const cachedPt =
                     ui.travelAnim?.lastCoordsKey === `${s.turnNumber}:${s.chosenPath}`
                       ? ui.travelAnim?.lastPawnCoords?.[orderIdx]
                       : null;
                   const inlinePos = cachedPt
                     ? `transform:translate3d(${cachedPt.x.toFixed(1)}px,${cachedPt.y.toFixed(1)}px,0);opacity:1;`
                     : '';
                   return `
                     <div class="march-pawn ${orderIdx === 0 ? 'is-leader-pawn' : ''} ${p.knockedOut ? 'is-ko-pawn' : ''}"
                          data-march-idx="${orderIdx}"
                          style="--bob-delay:${orderIdx * 105}ms;transition:none;${inlinePos}">
                       ${orderIdx === 0 ? `<span class="march-leader-crown" aria-hidden="true">${renderTorchbearerIcon('is-pawn')}</span>` : ''}
                       <span class="march-pawn-disc">
                         <img src="${artUrl(p.portrait)}" alt="" draggable="false" />
                       </span>
                       <span class="march-pawn-shadow" aria-hidden="true"></span>
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
          : ''
      }

      <!-- Illustrated Storybook Tactics Crossroads Signpost (clickable planks to vote) -->
      <div class="scenic-crossroads-assembly ${canClickSignpost ? 'is-voting' : ''}">
        <!-- Tall Hand-inked Oak Post, Hanging Road-Lantern & Mossy Stone Cairn -->
        <svg class="scenic-post-svg" viewBox="0 0 64 158" aria-hidden="true">
          <defs>
            <linearGradient id="spPostWood" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#8b5e34" />
              <stop offset="32%" stop-color="#694322" />
              <stop offset="72%" stop-color="#482c15" />
              <stop offset="100%" stop-color="#2c190b" />
            </linearGradient>
            <linearGradient id="spPostCap" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#9e7144" />
              <stop offset="100%" stop-color="#3c2412" />
            </linearGradient>
            <radialGradient id="spLanternGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#ffe79e" stop-opacity="0.95" />
              <stop offset="42%" stop-color="#f29f38" stop-opacity="0.48" />
              <stop offset="100%" stop-color="#d96b18" stop-opacity="0" />
            </radialGradient>
            <linearGradient id="spLanternGlass" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#fff4c4" />
              <stop offset="55%" stop-color="#f5a93b" />
              <stop offset="100%" stop-color="#b85b18" />
            </linearGradient>
            <linearGradient id="spRock" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#7c7666" />
              <stop offset="100%" stop-color="#3b372d" />
            </linearGradient>
          </defs>
          <!-- Ground contact shadow -->
          <ellipse cx="36" cy="147" rx="23" ry="6.5" fill="rgba(10, 7, 4, 0.58)" />
          <!-- Warm hanging lantern ambient glow -->
          <circle class="signpost-lantern-halo" cx="12" cy="43" r="15" fill="url(#spLanternGlow)" />
          <!-- Forged iron bracket arm & hanging lantern -->
          <path d="M 32 25 C 21 24, 15 24, 12 29" fill="none" stroke="#1c1512" stroke-width="2.6" stroke-linecap="round" />
          <path d="M 31 32 C 24 31, 21 27, 20 25" fill="none" stroke="#1c1512" stroke-width="1.6" stroke-linecap="round" />
          <path d="M 32 24.4 C 21 23.4, 15 23.5, 12 28.5" fill="none" stroke="#5b524b" stroke-width="0.8" stroke-linecap="round" />
          <line x1="12" y1="29" x2="12" y2="34" stroke="#221a16" stroke-width="1.4" />
          <!-- Lantern cap, glass & base -->
          <path d="M 7.5 36.5 L 12 32.5 L 16.5 36.5 Z" fill="#3a2f2a" stroke="#150f0c" stroke-width="1.2" stroke-linejoin="round" />
          <path d="M 8.5 36.5 L 15.5 36.5 L 14.5 46.5 L 9.5 46.5 Z" fill="url(#spLanternGlass)" stroke="#1b120c" stroke-width="1.3" stroke-linejoin="round" />
          <line x1="12" y1="36.5" x2="12" y2="46.5" stroke="#2c1d12" stroke-width="0.9" opacity="0.7" />
          <rect x="8.5" y="46.5" width="7" height="2.4" rx="1" fill="#382d27" stroke="#150f0c" stroke-width="1.1" />
          <circle cx="12" cy="41.5" r="2.2" fill="#fffbe0" opacity="0.92" />

          <!-- Tall hand-hewn weathered oak timber post -->
          <path d="M 30 21 C 29.5 60, 28.5 104, 27.2 143 L 43.8 143 C 42.6 102, 42 60, 41 21 Z"
                fill="url(#spPostWood)" stroke="#1a1008" stroke-width="1.9" stroke-linejoin="round" />
          <!-- Sunlit left edge highlight & wood grain fissures -->
          <path d="M 31.5 23 C 31 62, 30 104, 29.3 140" fill="none" stroke="rgba(255, 224, 168, 0.28)" stroke-width="1.2" stroke-linecap="round" />
          <path d="M 34.5 26 C 34 52, 35.5 78, 34 106 C 33.5 118, 34.5 129, 33.5 139" fill="none" stroke="#2a170a" stroke-width="0.95" opacity="0.65" />
          <path d="M 38.5 32 C 39 64, 37.5 94, 39 128" fill="none" stroke="#261408" stroke-width="0.9" opacity="0.55" />
          <ellipse cx="36" cy="112" rx="2.1" ry="3.5" fill="#321c0d" stroke="#1d1007" stroke-width="0.8" opacity="0.82" />
          <!-- Forged iron collar bands near top & lower shaft -->
          <path d="M 29.4 24.5 Q 35.5 26.2 41.6 24.5 L 41.8 29 Q 35.5 30.8 29.2 29 Z" fill="#3b3634" stroke="#14100e" stroke-width="1.2" />
          <circle cx="33" cy="27.3" r="0.95" fill="#8e857a" />
          <circle cx="38" cy="27.3" r="0.95" fill="#8e857a" />
          <path d="M 28.4 123 Q 35.5 124.8 42.6 123 L 42.8 127 Q 35.5 128.8 28.2 127 Z" fill="#3b3634" stroke="#14100e" stroke-width="1.15" />
          <circle cx="33" cy="125.5" r="0.9" fill="#8e857a" />
          <circle cx="38" cy="125.5" r="0.9" fill="#8e857a" />
          <!-- Carved timber cap & iron finial -->
          <path d="M 26.5 21.5 L 35.5 13.5 L 44.5 21.5 Z" fill="url(#spPostCap)" stroke="#1a1008" stroke-width="1.7" stroke-linejoin="round" />
          <path d="M 35.5 13.5 L 35.5 7.5" stroke="#1a120d" stroke-width="2.2" stroke-linecap="round" />
          <circle cx="35.5" cy="7.5" r="2.6" fill="#9c7a45" stroke="#1a1008" stroke-width="1.3" />
          <circle cx="34.7" cy="6.7" r="0.85" fill="#f3d89b" />

          <!-- Mossy cobblestone cairn & grass tufts rooting post into the road fork -->
          <path d="M 20.5 145 Q 21.5 135 28.8 136 Q 34 138 33 146 Z" fill="url(#spRock)" stroke="#1a1610" stroke-width="1.4" stroke-linejoin="round" />
          <path d="M 38 146 Q 40 136 47.2 137 Q 53.2 139 51.2 146 Z" fill="url(#spRock)" stroke="#1a1610" stroke-width="1.4" stroke-linejoin="round" />
          <path d="M 27.5 147 Q 33 139 41.2 140 Q 45.2 142 44.2 148 Z" fill="#5e594c" stroke="#1a1610" stroke-width="1.3" stroke-linejoin="round" />
          <!-- Moss cap & tufts of grass -->
          <path d="M 22.5 138 Q 25.8 135 29.8 137" fill="none" stroke="#5b7838" stroke-width="2.1" stroke-linecap="round" />
          <path d="M 41 138 Q 45 136 49 138" fill="none" stroke="#4f6b32" stroke-width="1.8" stroke-linecap="round" />
          <path d="M 18.5 146 Q 15.5 138 13.5 134 M 20.5 146 Q 19.5 139 17.5 136 M 50.5 146 Q 53.5 139 56.5 135 M 48.5 146 Q 51.5 141 53.5 138"
                fill="none" stroke="#4c6b2d" stroke-width="1.5" stroke-linecap="round" />
        </svg>

        <!-- Upper Carved Oak Arrow Plank: King's Road (Main Road) -->
        <button type="button"
                ${canClickSignpost ? 'id="btn-vote-main"' : ''}
                class="scenic-signpost plank-main ${canClickSignpost ? 'is-vote-clickable' : ''} ${myVote === 'main' ? 'is-my-vote' : ''} ${isShortTravel ? 'is-dimmed' : ''}"
                ${canClickSignpost ? `data-action="vote" data-path="main" title="Click to point to King's Road (${mainVoteCount} encounter${mainVoteCount === 1 ? '' : 's'})"` : 'tabindex="-1"'}>
          <svg class="signpost-plank-svg" viewBox="0 0 172 44" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="spKingWood" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#966939" />
                <stop offset="35%" stop-color="#704823" />
                <stop offset="82%" stop-color="#4e2f15" />
                <stop offset="100%" stop-color="#3a210e" />
              </linearGradient>
            </defs>
            <!-- 3D wooden plank underside thickness -->
            <path d="M 7 34 Q 72 36.5 142 35 L 166 20 L 166 24 L 142 39.2 Q 72 40.5 8 38 L 4.5 31 Z"
                  fill="#231207" stroke="#130903" stroke-width="1.1" stroke-linejoin="round" />
            <!-- Hand-hewn oak arrow plank silhouette -->
            <path class="plank-body-fill"
                  d="M 6 6 Q 68 3.5 142 5.2 L 166 20 L 142 35 Q 72 36.5 7 34.2 L 4 27 L 8.5 20 L 4 13 Z"
                  fill="url(#spKingWood)" stroke="#1b1007" stroke-width="2" stroke-linejoin="round" />
            <!-- Warm beveled top catchlight & inlaid royal brass trim -->
            <path d="M 10 8.5 Q 70 6.5 140 8 L 161 20" fill="none" stroke="rgba(255, 229, 173, 0.38)" stroke-width="1.3" stroke-linecap="round" />
            <path d="M 22 10.5 L 138 10.2 L 154 20 L 138 30.2 L 22 30.2" fill="none" stroke="rgba(229, 189, 108, 0.34)" stroke-width="1" stroke-linejoin="round" />
            <!-- Organic woodgrain lines -->
            <path d="M 24 14.5 Q 64 13 108 15 M 38 26.5 Q 84 28 130 25.5" fill="none" stroke="#2c1709" stroke-width="0.9" opacity="0.45" />
            <!-- Iron nail heads bolted over the timber post -->
            <circle cx="15" cy="14" r="2.2" fill="#2c2623" stroke="#0f0b09" stroke-width="1" />
            <circle cx="14.4" cy="13.4" r="0.7" fill="#9a8d7d" />
            <circle cx="15" cy="27" r="2.2" fill="#2c2623" stroke="#0f0b09" stroke-width="1" />
            <circle cx="14.4" cy="26.4" r="0.7" fill="#9a8d7d" />
          </svg>
          <span class="signpost-label-content">
            <svg class="signpost-emblem emblem-crown" viewBox="0 0 16 14" aria-hidden="true">
              <path d="M 2 11 L 1 4 L 5 7 L 8 2.2 L 11 7 L 15 4 L 14 11 Z" fill="#f5cc70" stroke="#2b1908" stroke-width="1.2" stroke-linejoin="round" />
              <rect x="2" y="11" width="12" height="2" rx="0.6" fill="#d9a441" stroke="#2b1908" stroke-width="1" />
            </svg>
            <span class="signpost-title-text">King's Road</span>
            ${canClickSignpost ? `<span class="signpost-point-badge">${mainVoteCount}</span>` : ''}
          </span>
        </button>

        <!-- Lower Weathered Hazard Arrow Plank: Dreadwood (Shortcut) -->
        <button type="button"
                ${canClickSignpost ? 'id="btn-vote-shortcut"' : ''}
                class="scenic-signpost plank-shortcut ${canClickSignpost ? 'is-vote-clickable' : ''} ${myVote === 'shortcut' ? 'is-my-vote' : ''} ${isMainTravel ? 'is-dimmed' : ''}"
                ${canClickSignpost ? `data-action="vote" data-path="shortcut" title="Click to point to Dreadwood (${shortVoteCount} encounter${shortVoteCount === 1 ? '' : 's'})"` : 'tabindex="-1"'}>
          <svg class="signpost-plank-svg" viewBox="0 0 158 44" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="spDangerWood" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#5a2724" />
                <stop offset="38%" stop-color="#3c1b1c" />
                <stop offset="85%" stop-color="#251113" />
                <stop offset="100%" stop-color="#170a0c" />
              </linearGradient>
            </defs>
            <!-- 3D wooden plank underside thickness -->
            <path d="M 6 34.5 L 44 35 L 49 32.5 L 54 35.5 Q 92 36.8 128 35.5 L 152 21 L 152 25 L 128 39.5 Q 92 40.5 54 39.2 L 49 36.2 L 44 38.8 L 6 38.2 Z"
                  fill="#120708" stroke="#080304" stroke-width="1.1" stroke-linejoin="round" />
            <!-- Cracked, chipped & jagged hazard timber silhouette -->
            <path class="plank-body-fill"
                  d="M 5 7 Q 42 5.5 76 6.8 L 81 11.2 L 86 6.2 Q 110 5.5 128 6.5 L 152 21 L 128 35.5 Q 92 36.8 54 35.5 L 49 32.2 L 44 35 L 6 34.5 L 9.5 25.5 L 4.5 20 L 8.5 13.5 Z"
                  fill="url(#spDangerWood)" stroke="#130708" stroke-width="2" stroke-linejoin="round" />
            <!-- Weathered crimson warning rim & cracked wood grain -->
            <path d="M 10 9.2 Q 44 8 74 9 M 88 8.6 L 126 9.2 L 147 21" fill="none" stroke="rgba(236, 128, 108, 0.36)" stroke-width="1.2" stroke-linecap="round" />
            <path d="M 24 15.5 Q 58 14 96 16.5 M 32 26.8 Q 76 28.5 118 26" fill="none" stroke="#18090a" stroke-width="1" opacity="0.65" />
            <path d="M 81 11.2 L 79.5 18.5" fill="none" stroke="#140708" stroke-width="1.1" opacity="0.75" />
            <!-- Iron reinforcing bolts over the post -->
            <circle cx="15" cy="14" r="2.2" fill="#2b2526" stroke="#0c0809" stroke-width="1" />
            <circle cx="14.4" cy="13.4" r="0.7" fill="#8f8082" />
            <circle cx="15" cy="27" r="2.2" fill="#2b2526" stroke="#0c0809" stroke-width="1" />
            <circle cx="14.4" cy="26.4" r="0.7" fill="#8f8082" />
          </svg>
          <span class="signpost-label-content">
            <svg class="signpost-emblem emblem-danger" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M 8 2 C 4.8 2 3 4.2 3 7.2 C 3 9.1 4 10.4 5.2 11.1 L 5.2 13.2 L 10.8 13.2 L 10.8 11.1 C 12 10.4 13 9.1 13 7.2 C 13 4.2 11.2 2 8 2 Z"
                    fill="#f3d7cf" stroke="#1e0b0c" stroke-width="1.3" stroke-linejoin="round" />
              <circle cx="6.2" cy="7.3" r="1.15" fill="#2a0d0e" />
              <circle cx="9.8" cy="7.3" r="1.15" fill="#2a0d0e" />
              <line x1="7" y1="11.2" x2="7" y2="13.2" stroke="#1e0b0c" stroke-width="1" />
              <line x1="9" y1="11.2" x2="9" y2="13.2" stroke="#1e0b0c" stroke-width="1" />
            </svg>
            <span class="signpost-title-text">Dreadwood</span>
            ${canClickSignpost ? `<span class="signpost-point-badge">${shortVoteCount}</span>` : ''}
          </span>
        </button>

        <!-- Physical Wooden Hero Portrait Vote Tokens anchored to the signpost planks -->
        ${
          votersMain.length > 0
            ? `<div class="scenic-vote-cluster cluster-main" aria-label="Votes for King's Road">
                 ${votersMain
                   .map(
                     p => `<div class="scenic-vote-token" title="${esc(p.name)} pointed to King's Road">
                             <img src="${artUrl(p.portrait)}" alt="${esc(p.name)}" />
                           </div>`
                   )
                   .join('')}
               </div>`
            : ''
        }
        ${
          votersShort.length > 0
            ? `<div class="scenic-vote-cluster cluster-shortcut" aria-label="Votes for Dreadwood">
                 ${votersShort
                   .map(
                     p => `<div class="scenic-vote-token token-shortcut" title="${esc(p.name)} pointed to Dreadwood">
                             <img src="${artUrl(p.portrait)}" alt="${esc(p.name)}" />
                           </div>`
                   )
                   .join('')}
               </div>`
            : ''
        }
      </div>

      ${
        isTravel
          ? `<div class="scenic-travel-pill">
               ${
                 isGateTravel
                   ? '⛩ Gatehouse Approach · Resolve before the Fork'
                   : `🏮 ${esc(getRouteLabel(chosenRoad))} · Step ${Math.min(Math.max(1, activeSlots.length), s.pathProgress + 1)} / ${Math.max(1, activeSlots.length)}`
               }
             </div>`
          : ''
      }

      <!-- Physical Map Card Spaces anchored to painted landmarks (desktop: display:contents; mobile: Option A Route Lanes) -->
      ${(() => {
        const renderLaneVoters = (voters, isDread) =>
          voters.length > 0
            ? `<span class="mobile-lane-voters">${voters
                .map(
                  p =>
                    `<img class="mobile-lane-voter-avatar ${isDread ? 'is-dread' : ''}" src="${artUrl(p.portrait)}" alt="${esc(p.name)}" title="${esc(p.name)}" />`
                )
                .join('')}</span>`
            : '';

        const mainLaneHeaderHtml = isVoting
          ? canClickSignpost
            ? `<button type="button" class="mobile-lane-vote-btn is-main ${myVote === 'main' ? 'is-my-vote' : ''}" data-action="vote" data-path="main" title="Tap to vote King's Road (${mainVoteCount} encounter${mainVoteCount === 1 ? '' : 's'})">
                 <span class="mobile-lane-vote-label">${uiIcon('crown')} ${myVote === 'main' ? "Voted King's Rd" : "Vote King's Rd"} · ${mainVoteCount}</span>
                 ${renderLaneVoters(votersMain, false)}
               </button>`
            : `<div class="mobile-lane-vote-btn is-main is-static ${myVote === 'main' ? 'is-my-vote' : ''}">
                 <span class="mobile-lane-vote-label">${uiIcon('crown')} King's Road · ${mainVoteCount}</span>
                 ${renderLaneVoters(votersMain, false)}
               </div>`
          : `<div class="mobile-lane-head is-main">
               <span class="mobile-lane-title">${uiIcon('crown')} King's Road</span>
               <span class="mobile-lane-meta">${mainLen} ${mainLen === 1 ? 'stop' : 'stops'} →</span>
             </div>`;

        const shortLaneHeaderHtml = isVoting
          ? canClickSignpost
            ? `<button type="button" class="mobile-lane-vote-btn is-dread ${myVote === 'shortcut' ? 'is-my-vote' : ''}" data-action="vote" data-path="shortcut" title="Tap to vote Dreadwood (${shortVoteCount} encounter${shortVoteCount === 1 ? '' : 's'})">
                 <span class="mobile-lane-vote-label">${uiIcon('dreadwood')} ${myVote === 'shortcut' ? 'Voted Dreadwood' : 'Vote Dreadwood'} · ${shortVoteCount}</span>
                 ${renderLaneVoters(votersShort, true)}
               </button>`
            : `<div class="mobile-lane-vote-btn is-dread is-static ${myVote === 'shortcut' ? 'is-my-vote' : ''}">
                 <span class="mobile-lane-vote-label">${uiIcon('dreadwood')} Dreadwood · ${shortVoteCount}</span>
                 ${renderLaneVoters(votersShort, true)}
               </div>`
          : `<div class="mobile-lane-head is-dread">
               <span class="mobile-lane-title">${uiIcon('dreadwood')} Dreadwood</span>
               <span class="mobile-lane-meta">${shortLen} ${shortLen === 1 ? 'stop' : 'stops'} →</span>
             </div>`;

        const gateLaneHtml =
          gateLen > 0
            ? `
              <div class="mobile-route-lane lane-gate ${isTravel && !isGateTravel ? 'is-dimmed' : ''}">
                <div class="mobile-lane-head is-gate">
                  <span class="mobile-lane-title">⛩ Gatehouse · Always First</span>
                  <span class="mobile-lane-meta">Forks below ▾</span>
                </div>
                <div class="mobile-lane-cards cols-gate">
                  ${gateAnchorsHtml}
                  <div class="mobile-gate-note">Resolved under King's Road rules <strong>before</strong> voting at the fork.</div>
                </div>
              </div>
            `
            : '';

        return `
          <div class="scenic-slots-layer">
            ${gateLaneHtml}
            <div class="mobile-lanes-converge">
              <div class="mobile-lanes-stack">
                <div class="mobile-route-lane lane-main ${isShortTravel ? 'is-dimmed' : ''}">
                  ${mainLaneHeaderHtml}
                  <div class="mobile-lane-cards cols-${mainLen}">
                    ${mainAnchorsHtml}
                  </div>
                </div>
                <div class="mobile-route-lane lane-dread ${isMainTravel ? 'is-dimmed' : ''}">
                  ${shortLaneHeaderHtml}
                  <div class="mobile-lane-cards cols-${shortLen}">
                    ${shortAnchorsHtml}
                  </div>
                </div>
              </div>
              <div class="mobile-dest-col">
                <div class="mobile-dest-converge-label" aria-hidden="true">Converges</div>
                <div class="scenic-slot-anchor anchor-dest ${!destSlot ? 'is-dimmed' : ''}" style="--slot-rot:-0.7deg">
                  ${renderSingleMapSlot({
                    slot: destSlot,
                    pathKey: isTravel && !isGateTravel ? 'active' : 'dest',
                    slotIdx: Math.max(0, destIdx),
                    slotTitle: !destSlot && s.pathDeck.length === 0 ? 'Deck Empty' : 'Destination',
                    numeral: !destSlot && s.pathDeck.length === 0 ? '—' : '✦',
                    isFaceUpRule: Boolean(destSlot),
                    canDropHere: false,
                    isCurrentStep: isTravel && !isGateTravel && destActiveIdx >= 0 && s.pathProgress === destActiveIdx,
                    isDestinationSlot: true,
                    flipKeyPrefix: isTravel && !isGateTravel ? 'active' : 'dest',
                  })}
                  <span class="scenic-dest-ribbon">${!destSlot && s.pathDeck.length === 0 ? 'No Dest' : 'Destination'}</span>
                </div>
              </div>
            </div>
          </div>
        `;
      })()}

      <!-- On-board Campfire Camp (bottom-left clearing) & Escaped Bosses (bottom-right chasm) -->
      ${renderScenicBoardZones()}
    </div>
  `;
}

function renderScenicBoardZones() {
  const s = ui.state;
  const camp = getDisplayedCamp(s);
  const outsideBattle = s.status === 'playing' && s.phase !== 'battle';
  const pegsMarkup = '<span class="scenic-peg tl"></span><span class="scenic-peg tr"></span><span class="scenic-peg bl"></span><span class="scenic-peg br"></span>';
  return `
    <div class="scenic-board-zones">
      <div class="scenic-ember-wash" aria-hidden="true"></div>
      ${s.escapedBosses.length > 0 ? '<div class="scenic-rift-wash" aria-hidden="true"></div>' : ''}
      <div class="scenic-landmark-zone scenic-camp-zone camp-zone-box" ${outsideBattle ? 'data-drop-zone="camp"' : ''} title="Camp — Reveal at 4: 0 Witches = WIN · 2+ Witches = LOSE · 1 Witch = Discard all">
        <button type="button" class="scenic-zone-head" data-action="open-camp" title="Inspect Camp (${camp.length}/4 Maidens)">
          ${uiIcon('campfire', 'scenic-zone-ico')}
          <span class="scenic-zone-name">Camp</span>
          <span class="scenic-label-sep" aria-hidden="true"></span>
          <span class="scenic-zone-count">${camp.length} / 4</span>
        </button>
        <div class="scenic-camp-slots">
          ${[0, 1, 2, 3]
            .map(i => {
              const m = camp[i];
              if (!m) {
                return `<div class="camp-slot scenic-mini-slot" data-camp-slot="${i}">${pegsMarkup}<span class="scenic-slot-num">${['I', 'II', 'III', 'IV'][i]}</span></div>`;
              }
              if ((m.faceUpInCamp || isGodmodeOn()) && !m.hidden) {
                const borderCol = m.isWitch ? '#d95353' : m.faceUpInCamp ? '#6cc291' : 'var(--amber-god)';
                const campFlipInfo = getActiveFlipInfo(ui.recentFlips?.campSlots, `${i}:${m.uid || m.name}`);
                return `
                  <div class="camp-slot scenic-mini-slot has-card ${campFlipInfo ? 'card-just-flipped' : ''}" data-camp-slot="${i}" style="border-style:solid;border-color:${borderCol}${campFlipInfo ? `;animation-duration:${campFlipInfo.durationMs}ms;animation-delay:${campFlipInfo.delayMs}ms` : ''}">
                    ${renderGameCard(m, 'maiden', {
                      mode: 'mini',
                      attrs: `data-action="inspect-camp" data-index="${i}" title="Inspect ${esc(m.name)}"`,
                      ribbonText: !m.faceUpInCamp && isGodmodeOn() ? 'PEEK' : '',
                      ribbonTone: 'god',
                    })}
                  </div>
                `;
              }
              return `
                <div class="camp-slot scenic-mini-slot has-card" data-camp-slot="${i}" data-action="open-camp" style="border-style:solid;cursor:pointer" title="Face-Down Maiden in Camp (click to view Camp)">
                  <img class="slot-card-img" src="${artUrl(BACKS.maiden)}" alt="Face-down Maiden in Camp" />
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="scenic-landmark-zone scenic-boss-zone boss-zone-box" title="The Convergence — If 3 Bosses are discarded unchecked, they converge and the party loses">
        <div class="scenic-zone-head is-boss">
          ${uiIcon('dreadwood', 'scenic-zone-ico')}
          <span class="scenic-zone-name">Convergence</span>
          <span class="scenic-label-sep" aria-hidden="true"></span>
          <span class="scenic-zone-count is-boss">${s.escapedBosses.length} / 3</span>
        </div>
        <div class="scenic-boss-slots">
          ${[0, 1, 2]
            .map(i => {
              const b = s.escapedBosses[i];
              if (!b) return `<div class="boss-slot scenic-mini-slot" data-convergence-slot="${i}">${pegsMarkup}<span class="wax-seal-empty">${['I', 'II', 'III'][i]}</span></div>`;
              return `
                <div class="boss-slot scenic-mini-slot has-card is-escaped" data-convergence-slot="${i}" style="border-style:solid;border-color:#d95b5b">
                  ${renderGameCard(b, 'enemy', {
                    mode: 'mini',
                    attrs: `data-action="inspect-boss" data-index="${i}" title="Inspect ${esc(b.name)}"`,
                  })}
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}

function renderConvergingMap() {
  return renderScenicPathBoard({ isTravel: false });
}

function renderActiveTravelTrack() {
  const s = ui.state;
  const slots = s.activePath || [];
  if (slots.length > 0 && slots.length <= 4) {
    return renderScenicPathBoard({ isTravel: true });
  }
  const totalSteps = Math.max(1, slots.length);
  const routeLabel = getRouteLabel(s.chosenPath);
  const discardedLabel = s.chosenPath === 'main' ? 'Dreadwood' : "King's Road";

  return `
    <div class="path-track chosen-path pathing-expanded ${s.chosenPath === 'shortcut' ? 'is-shortcut-travel' : ''}">
      <div class="path-track-header">
        <div class="path-track-title">
          ${esc(routeLabel.toUpperCase())} → DESTINATION
          <span class="branch-subtitle">Active Route · ${esc(discardedLabel)} Discarded</span>
        </div>
        <span class="tag tag-leader">🏮 Step ${Math.min(totalSteps, s.pathProgress + 1)} / ${totalSteps}</span>
      </div>
      <div class="path-slots ${slots.length <= 2 ? 'slots-2' : 'slots-4'}">
        ${slots
          .map((slot, idx) =>
            renderSingleMapSlot({
              slot,
              pathKey: 'active',
              slotIdx: idx,
              slotTitle: getActivePathSlotLabel(s, idx),
              isFaceUpRule: idx === 0 || idx === slots.length - 1,
              canDropHere: false,
              isCurrentStep: s.pathProgress === idx,
              isDestinationSlot: idx === slots.length - 1,
              flipKeyPrefix: 'active',
            })
          )
          .join('')}
      </div>
    </div>
  `;
}

function buildDeckStackShadow(count, maxCount) {
  if (count <= 0) return 'inset 0 2px 6px rgba(0,0,0,0.45)';
  const layers = Math.max(1, Math.min(7, Math.ceil((count / maxCount) * 7)));
  const shadows = [];
  for (let i = 1; i <= layers; i++) {
    const col = i % 2 === 0 ? '#a9977a' : '#74634c';
    shadows.push(`0 ${(i * 1.35).toFixed(1)}px 0 ${col}`);
  }
  shadows.push(`0 ${(layers * 1.35 + 6).toFixed(1)}px 14px rgba(0,0,0,0.62)`);
  return shadows.join(', ');
}

function renderDeckPiles() {
  const s = ui.state;
  const specs = [
    {
      key: 'path',
      label: 'Path',
      deck: s.pathDeck,
      discard: s.pathDiscard,
      max: 48,
      back: s.pathDeck[s.pathDeck.length - 1]?.isBoss ? BACKS.boss : BACKS.path,
      kind: null,
      tilt: '2.5deg',
    },
    {
      key: 'maiden',
      label: 'Maidens',
      deck: s.maidenDeck,
      displayCount: getDisplayedMaidenDeckCount(s),
      discard: s.maidenDiscard,
      max: 15,
      back: BACKS.maiden,
      kind: 'maiden',
      tilt: '-2.5deg',
    },
    {
      key: 'treasure',
      label: 'Treasures',
      deck: s.treasureDeck,
      discard: s.treasureDiscard,
      max: 26,
      back: BACKS.treasure,
      kind: 'treasure',
      tilt: '2deg',
    },
  ];

  return `
    <div class="deck-rail">
      <div class="mat-rail-title">DECKS &amp; DISCARDS</div>
      ${specs
        .map(sp => {
          const count = sp.displayCount ?? sp.deck.length;
          const layers = count <= 0 ? 0 : Math.max(1, Math.min(7, Math.ceil((count / sp.max) * 7)));
          const liftY = (-layers * 0.65).toFixed(1);
          const shadow = buildDeckStackShadow(count, sp.max);
          const topDisc = sp.discard.length > 0 ? sp.discard[sp.discard.length - 1] : null;
          const discKind = sp.kind || topDisc?.cardType || 'event';
          return `
            <div class="deck-station">
              <div class="deck-stack-wrap" title="${sp.label} Deck: ${count} remaining">
                <div class="physical-deck-card ${count === 0 ? 'is-empty' : ''}"
                     data-deck-pile="${sp.key}"
                     style="box-shadow:${shadow};transform:translateY(${liftY}px)">
                  ${
                    count > 0
                      ? `<img src="${artUrl(sp.back)}" alt="${sp.label} Deck" draggable="false" />`
                      : `<span class="deck-empty-lbl">Empty</span>`
                  }
                  <span class="deck-count-pill">${count}</span>
                </div>
                <span class="deck-pile-lbl">${sp.label}</span>
              </div>
              <button type="button" class="discard-stack-wrap" data-action="open-discard" data-deck="${sp.key}"
                      title="${sp.label} Discard (${sp.discard.length} ${sp.discard.length === 1 ? 'card' : 'cards'}) — click to browse">
                <div class="physical-discard-slot">
                  ${
                    topDisc
                      ? `<div class="discard-top-card" style="transform:rotate(${sp.tilt})">
                           ${renderGameCard(topDisc, discKind, { mode: 'mini' })}
                           <span class="discard-count-pill">${sp.discard.length}</span>
                         </div>`
                      : `<span class="deck-empty-lbl">0</span>`
                  }
                </div>
                <span class="deck-pile-lbl">Discard</span>
              </button>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderSideZones() {
  const s = ui.state;
  const outsideBattle = s.status === 'playing' && s.phase !== 'battle';
  const camp = getDisplayedCamp(s);
  return `
    <div class="side-zones">
      <div class="zone-box camp-zone-box" ${outsideBattle ? 'data-drop-zone="camp"' : ''}>
        <div class="zone-title">
          <span>CAMP</span>
          <span>${camp.length} / 4</span>
        </div>
        <div class="zone-hint">Reveal at 4: 0 Witches = WIN · 2+ Witches = LOSE · 1 Witch = Discard all.</div>
        <div class="camp-grid">
          ${[0, 1, 2, 3]
            .map(i => {
              const m = camp[i];
              if (!m) return `<div class="camp-slot" data-camp-slot="${i}">Slot ${i + 1}</div>`;
              if ((m.faceUpInCamp || isGodmodeOn()) && !m.hidden) {
                const borderCol = m.isWitch ? '#d95353' : m.faceUpInCamp ? '#6cc291' : 'var(--amber-god)';
                const campFlipInfo = getActiveFlipInfo(ui.recentFlips?.campSlots, `${i}:${m.uid || m.name}`);
                return `
                  <div class="camp-slot ${campFlipInfo ? 'card-just-flipped' : ''}" data-camp-slot="${i}" style="border-style:solid;border-color:${borderCol}${campFlipInfo ? `;animation-duration:${campFlipInfo.durationMs}ms;animation-delay:${campFlipInfo.delayMs}ms` : ''}">
                    ${renderGameCard(m, 'maiden', {
                      mode: 'mini',
                      attrs: `data-action="inspect-camp" data-index="${i}" title="Inspect ${esc(m.name)}"`,
                      ribbonText: !m.faceUpInCamp && isGodmodeOn() ? 'GOD PEEK' : '',
                      ribbonTone: 'god',
                    })}
                  </div>
                `;
              }
              return `
                <div class="camp-slot" data-camp-slot="${i}" style="border-style:solid">
                  <img class="slot-card-img" src="${artUrl(BACKS.maiden)}" alt="Face-down Maiden in Camp" />
                  <div class="slot-card-overlay">Face-Down</div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="zone-box boss-zone-box">
        <div class="zone-title">
          <span>THE CONVERGENCE</span>
          <span style="color:#f4a2a2">${s.escapedBosses.length} / 3</span>
        </div>
        <div class="zone-hint">If 3 Bosses converge, you lose.</div>
        <div class="boss-grid">
          ${[0, 1, 2]
            .map(i => {
              const b = s.escapedBosses[i];
              if (!b) return `<div class="boss-slot" data-convergence-slot="${i}"><span class="wax-seal-empty">${['I', 'II', 'III'][i]}</span></div>`;
              return `
                <div class="boss-slot is-escaped" data-convergence-slot="${i}" style="border-style:solid;border-color:#d95b5b">
                  ${renderGameCard(b, 'enemy', {
                    mode: 'mini',
                    attrs: `data-action="inspect-boss" data-index="${i}" title="Inspect ${esc(b.name)}"`,
                  })}
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}

function renderBattleArena() {
  const s = ui.state;
  const b = s.battle;
  const myIdx = ui.mySeatIndex;
  const enemy = b.enemy;
  const shownEnemyHp = getDisplayedEnemyHp();
  const hpPct = Math.max(0, Math.min(100, (shownEnemyHp / Math.max(1, b.enemyMaxHp)) * 100));
  const leader = s.players[s.leaderIndex];
  const attackerIdx = b.attackerOrder[b.attackerPos];
  const isMyDangerRoll = b.substep === 'roll_danger' && leader.index === myIdx && !leader.isBot;
  const isMyAttackPrep = b.substep === 'attacker_prep' && attackerIdx === myIdx && !s.players[myIdx].isBot;
  const isMyPostRoll = b.substep === 'post_roll' && b.lastRoll?.playerIndex === myIdx && !s.players[myIdx].isBot;

  const me = s.players[myIdx];
  const myLoadedDie = me.treasureHand.find(t => t.id === 'loaded_die');
  const myBarmaid = me.maidenHand.find(m => m.id === 'barmaid');
  const outcome = b.substep === 'post_roll' ? previewRollOutcome(s) : null;

  return `
    <div class="battle-arena">
      <div class="enemy-stage">
        <div class="enemy-card-frame has-live-card" data-action="inspect-battle-enemy" title="Click to inspect full Enemy rules">
          ${renderGameCard(enemy, 'enemy', {
            mode: 'full',
            liveHp: shownEnemyHp,
            maxHp: b.enemyMaxHp,
            liveDanger: b.danger,
            activeAlignmentMode: b.alignmentMode,
          })}
        </div>
        <div class="enemy-hp-bar-wrap">
          <div class="enemy-hp-fill" style="width:${hpPct}%"></div>
          <div class="enemy-hp-label">${shownEnemyHp} / ${b.enemyMaxHp} HP</div>
        </div>
        ${
          s.players.length === 2 && enemy.duoScaled
            ? `<div class="duo-enemy-scale-badge" title="2-Adventurer Duo scaling: printed ${enemy.baseHp} HP / Danger ${enemy.baseDanger} scaled to ${enemy.hp} HP / Danger ${enemy.danger}">${uiIcon('sword')} Duo Scaled · ${enemy.hp} HP / Danger ${b.danger} <span class="duo-base-ref">(4P: ${enemy.baseHp}/${enemy.baseDanger})</span></div>`
            : ''
        }
        <div class="enemy-rules-box">
          <div><strong>Rewards:</strong> ${enemy.maidens} ${enemy.maidens === 1 ? 'Maiden' : 'Maidens'} · ${enemy.treasures} ${enemy.treasures === 1 ? 'Treasure' : 'Treasures'}</div>
          ${enemy.lightEffect && b.alignmentMode === 'light' ? `<div style="color:#f4d98a;margin-top:3px"><strong>Light Active:</strong> ${esc(enemy.lightEffect)}</div>` : ''}
          ${enemy.darkEffect && b.alignmentMode === 'dark' ? `<div style="color:#f09c9c;margin-top:3px"><strong>Dark Active:</strong> ${esc(enemy.darkEffect)}</div>` : ''}
          ${enemy.special ? `<div style="margin-top:3px">${esc(enemy.special)}</div>` : ''}
        </div>
        ${
          s.camp.length > 0
            ? `<button type="button" class="enemy-rules-box" data-action="open-camp" style="text-align:left;cursor:pointer;width:100%;margin-top:4px;border-color:rgba(108,194,145,0.45)" title="Click to inspect Camp">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                  <strong>Camp (${s.camp.length}/4)</strong>
                  <span style="font-size:10px;color:var(--brass)">View 👁</span>
                </div>
                <div style="margin-top:2px;font-size:10.5px;color:var(--text-muted)">
                  ${s.camp
                    .map((m, idx) =>
                      (m.faceUpInCamp || isGodmodeOn()) && !m.hidden
                        ? `<span style="color:${m.isWitch ? '#f08b8b' : '#8ee0b1'};font-weight:600">${idx + 1}: ${esc(m.name)}${m.isWitch ? ' [WITCH]' : ''}</span>`
                        : `<span>${idx + 1}: Face-Down</span>`
                    )
                    .join(' · ')}
                </div>
              </button>`
            : ''
        }
      </div>

      <div class="battle-controls-col">
        <div class="battle-section">
          <div class="battle-section-title">
            <span>Pending Injuries &amp; Turn Order</span>
            <span class="pending-assign-status" style="font-family:Inter,sans-serif;font-size:10.5px;color:var(--text-muted)">
              ${ui.diceAnim.injuryAnim ? 'Assigning clockwise...' : `Clockwise from ${esc(leader.name)}`}
            </span>
          </div>
          <div class="pending-strip">
            ${s.players
              .map(pl => {
                const doneThisRound = Boolean(b.resolvedThisRound?.[pl.index]);
                const initX = b.initialInjuries?.[pl.index] || 0;
                const pendingInFlight = isPendingChipAnimatingFor(pl.index);
                const curX = getDisplayedPendingInjury(pl.index);
                const showDone = doneThisRound && !pendingInFlight;
                return `
                <div class="pending-chip ${b.substep !== 'roll_danger' && attackerIdx === pl.index ? 'is-attacker' : ''} ${curX > 0 ? 'has-injury' : ''}"
                     data-pending-player="${pl.index}">
                  <span>${esc(pl.name)}${pl.knockedOut ? ' (KO)' : ''}</span>
                  <span class="pending-x" style="${showDone ? 'color:#8ee0b1;font-weight:600' : pendingInFlight && curX === 0 ? 'color:#8ee0b1' : ''}">${
                  showDone ? `✓${initX > 0 ? ` (${initX}✕)` : ''}` : `${curX}✕`
                }</span>
                </div>
              `;
              })
              .join('')}
          </div>
        </div>

        ${(() => {
          const showDangerInTray =
            b.substep === 'roll_danger' ||
            (b.substep === 'attacker_prep' &&
              !b.lastRoll &&
              (Boolean(ui.diceAnim.active.danger) ||
                Boolean(ui.diceAnim.dragonBreathAnim) ||
                Boolean(ui.diceAnim.dangerSpecialAnim) ||
                Boolean(ui.diceAnim.injuryAnim) ||
                performance.now() < (ui.diceAnim.dangerHoldUntilMs || 0)));
          const redDbl = b.redDice.filter(d => d.face === 'injury2').length;
          const redInj = b.redDice.reduce((acc, d) => acc + (d.face === 'injury2' ? 2 : d.face === 'injury' ? 1 : 0), 0);
          const redBlk = b.redDice.filter(d => d.face === 'blank').length;
          const activeAttacker = s.players[attackerIdx];
          const trayTitle = showDangerInTray
            ? `Enemy Danger Roll (${b.danger} Red ${b.danger === 1 ? 'Die' : 'Dice'})`
            : b.substep === 'post_roll' && b.lastRoll
            ? `${b.lastRoll.playerIndex === myIdx ? 'Your' : `${esc(s.players[b.lastRoll.playerIndex]?.name || 'Party')}'s`} Attack Roll`
            : activeAttacker
            ? `${activeAttacker.index === myIdx ? 'Your' : `${esc(activeAttacker.name)}'s`} Attack Turn`
            : 'Battle Dice Tray';
          const dangerSummaryBadge =
            !showDangerInTray && b.redDice.length > 0
              ? `<span class="danger-summary-pill" title="Enemy Danger Roll this round">Danger: ${redInj}✕${redDbl > 0 ? ` (${redDbl}×2)` : ''} · ${redBlk} Blank${redBlk === 1 ? '' : 's'}</span>`
              : '';

          const dangerRollPromptActive = showDangerInTray && b.redDice.length === 0 && isMyDangerRoll;
          const attackRollPromptActive = !showDangerInTray && !b.lastRoll && isMyAttackPrep;
          const isTrayClickableRoll = dangerRollPromptActive || attackRollPromptActive;
          const forcedExtra = isMyPostRoll ? getForcedExtraRollInfo(s) : null;
          const canClickBoxConfirm = !showDangerInTray && Boolean(b.lastRoll) && isMyPostRoll && ui.loadedDieSelectedIndex === null;
          const confirmPending = canClickBoxConfirm && Boolean(ui.diceAnim.active.attack);
          const myPool = attackRollPromptActive ? getPlayerAttackDicePool(s, myIdx) : null;
          const promptAttackColors = (() => {
            if (!myPool) return ['black', 'black'];
            const order = ['purple', 'blue', 'amber', 'red', 'black'];
            const distinct = order.filter(c => (myPool[c] || 0) > 0);
            if (distinct.length >= 2) return [distinct[0], distinct[1]];
            if (distinct.length === 1) return [distinct[0], distinct[0]];
            return ['black', 'black'];
          })();

          const myPendingNow = getPlayerPendingInjuries(s, myIdx);
          const canUseIgnoreInjury =
            !showDangerInTray &&
            (isMyAttackPrep || isMyPostRoll) &&
            (me.classId === 'rogue' || me.equipment?.id === 'invisibility_cloak') &&
            me.alignment > 1 &&
            myPendingNow > 0;
          const ignoreInjuryLabel =
            me.classId === 'rogue'
              ? `🗡 Rogue (Spend 1 Grace → Ignore ALL ${myPendingNow}✕)`
              : `🧥 Invisibility Cloak (Spend 1 Grace → Ignore ${Math.min(2, myPendingNow)}✕)`;

          return `
            <div class="battle-section unified-dice-tray-section ${showDangerInTray ? 'is-danger-mode' : 'is-attack-mode'}">
              <div class="battle-section-title">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <span>${trayTitle}</span>
                  ${dangerSummaryBadge}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  ${
                    isMyAttackPrep
                      ? `
                        ${me.equipment?.id === 'lighteater' && me.alignment > 1 && !me.nextAttackBonusDice?.lighteaterUsed ? `<button class="btn btn-xs" data-action="use-lighteater" title="Requires ≥1 Grace: Spend 1 Grace to add 3 Purple dice to this attack">Lighteater (Spend 1 Grace → +3 Purple)</button>` : ''}
                        ${me.equipment?.id === 'mahagins_staff' && me.alignment > 1 && !me.nextAttackBonusDice?.mahaginsStaffUsed ? `<button class="btn btn-xs btn-arcane" data-action="use-mahagins-staff" title="Requires ≥1 Grace: Spend 1 Grace to add 2 Blue dice to this attack">Mahagin's Staff (Spend 1 Grace → +2 Blue)</button>` : ''}
                      `
                      : ''
                  }
                  ${
                    canUseIgnoreInjury
                      ? `<button class="btn btn-sm btn-rogue-dodge" data-action="use-ignore-injury" title="Spend 1 Grace to ignore pending injuries before resolving">${ignoreInjuryLabel}</button>`
                      : ''
                  }
                  ${
                    !showDangerInTray && (isMyAttackPrep || isMyPostRoll) && me.classId === 'red_mage' && me.alignment > 1
                      ? `<button class="btn btn-xs" data-action="open-red-mage-heal">Graceweaver Heal (Spend 1 Grace → +2 HP)</button>`
                      : ''
                  }
                  ${
                    isMyPostRoll && myLoadedDie
                      ? `<button class="btn btn-sm btn-primary" data-action="open-loaded-die-modal" data-uid="${esc(myLoadedDie.uid)}">🎲 Use Loaded Die</button>`
                      : ''
                  }
                  ${
                    isMyPostRoll && myBarmaid
                      ? `<button class="btn btn-sm" data-action="play-maiden-barmaid" data-uid="${esc(myBarmaid.uid)}">Play Barmaid (+2 Hits)</button>`
                      : ''
                  }
                </div>
              </div>

              <div ${
                canClickBoxConfirm
                  ? `id="btn-resolve-attack" data-action="resolve-attack" role="button" tabindex="0" title="${esc(
                      forcedExtra ? forcedExtra.buttonTitle : 'Click dice box to confirm and resolve this attack roll'
                    )}"`
                  : ''
              }
                   class="wooden-felt-tray ${isTrayClickableRoll ? 'is-roll-ready' : ''} ${
                canClickBoxConfirm ? `is-confirm-ready ${confirmPending ? 'is-confirm-pending' : ''} ${forcedExtra ? 'is-forced-extra' : ''}` : ''
              }">
                ${
                  dangerRollPromptActive
                    ? `
                      <div id="btn-roll-danger"
                           class="dice-tray tray-roll-prompt is-danger-prompt"
                           data-dice-tray="danger"
                           data-roll-prompt="danger"
                           data-prompt-colors="red,red"
                           data-action="roll-danger"
                           role="button"
                           tabindex="0"
                           aria-label="Roll ${b.danger} Red Danger Dice">
                        <div class="roll-prompt-stage" aria-hidden="true">
                          ${['red', 'red']
                            .map(
                              (col, i) => `
                            <div class="die-cube roll-prompt-fallback-die" style="--die-bg:${DICE_DEFS[col].color};--die-fg:${DICE_DEFS[col].textColor};--prompt-rot:${i === 0 ? '-11deg' : '12deg'}">
                              <div class="die-3d-shadow"></div>
                              <div class="die-3d-rotor">${render3dDieFacesHtml(col, i === 0 ? 'injury2' : 'injury')}</div>
                            </div>`
                            )
                            .join('')}
                        </div>
                        <div class="roll-prompt-cta">
                          <span class="roll-prompt-pill is-danger">Roll ${b.danger} Red ${b.danger === 1 ? 'Die' : 'Dice'}</span>
                          <span class="roll-prompt-sub">Click dice box to roll</span>
                        </div>
                      </div>
                    `
                    : showDangerInTray
                    ? `
                      <div class="dice-tray ${b.redDice.length > 0 ? 'is-dice-box' : ''}" data-dice-tray="danger">
                        ${
                          b.redDice.length === 0
                            ? `<span class="tray-empty-hint">Waiting for ${esc(leader.name)} to roll ${b.danger} Red Danger dice...</span>`
                            : b.redDice
                                .map((d, idx) => {
                                  const rs = getDieRenderState('danger', idx, d, b.dangerRollId);
                                  return `
                                    <div class="die-cube ${rs.extraClass}" data-die-idx="${idx}"
                                         style="--die-bg:${DICE_DEFS.red.color};--die-fg:${DICE_DEFS.red.textColor}${rs.extraStyle ? `;${rs.extraStyle}` : ''}">
                                      <div class="die-3d-shadow"${rs.shadowStyle ? ` style="${rs.shadowStyle}"` : ''}></div>
                                      <div class="die-3d-rotor"${rs.rotorStyle ? ` style="${rs.rotorStyle}"` : ''}>
                                        ${render3dDieFacesHtml('red', rs.face, { rerolled: Boolean(d.rerolled) })}
                                      </div>
                                    </div>
                                  `;
                                })
                                .join('')
                        }
                      </div>
                    `
                    : b.lastRoll
                    ? `
                      <div class="dice-tray is-dice-box" data-dice-tray="attack">
                        ${b.lastRoll.dice
                          .map((d, idx) => {
                            const def = DICE_DEFS[d.color];
                            const canMod = isMyPostRoll && Boolean(myLoadedDie);
                            const rs = getDieRenderState('attack', idx, d, b.lastRoll.rollId);
                            return `
                              <div class="die-cube ${canMod ? 'clickable' : ''} ${d.modified ? 'modified' : ''} ${rs.extraClass}"
                                   data-die-idx="${idx}"
                                   style="--die-bg:${def.color};--die-fg:${def.textColor}${rs.extraStyle ? `;${rs.extraStyle}` : ''}"
                                   ${canMod ? `data-action="select-loaded-die" data-index="${idx}" title="Click to modify with Loaded Die"` : ''}>
                                <div class="die-3d-shadow"${rs.shadowStyle ? ` style="${rs.shadowStyle}"` : ''}></div>
                                <div class="die-3d-rotor"${rs.rotorStyle ? ` style="${rs.rotorStyle}"` : ''}>
                                  ${render3dDieFacesHtml(d.color, rs.face, {
                                    rerolled: Boolean(d.rerolled),
                                    bonusFromBlueMage: Boolean(d.bonusFromBlueMage),
                                  })}
                                </div>
                              </div>
                            `;
                          })
                          .join('')}
                      </div>
                      ${
                        canClickBoxConfirm
                          ? `
                            <div class="tray-confirm-bar">
                              <span>${forcedExtra ? esc(forcedExtra.buttonLabel) : 'Click Dice Box to Confirm &amp; Resolve ✓'}</span>
                              ${myLoadedDie ? `<span class="tray-confirm-sub">· Click a die for Loaded Die</span>` : ''}
                            </div>
                          `
                          : ''
                      }
                    `
                    : attackRollPromptActive
                    ? `
                      <div id="btn-roll-attack"
                           class="dice-tray tray-roll-prompt is-attack-prompt"
                           data-dice-tray="attack"
                           data-roll-prompt="attack"
                           data-prompt-colors="${promptAttackColors.join(',')}"
                           data-action="roll-attack"
                           role="button"
                           tabindex="0"
                           aria-label="Roll Your Attack Dice">
                        <div class="roll-prompt-stage" aria-hidden="true">
                          ${promptAttackColors
                            .map((col, i) => {
                              const def = DICE_DEFS[col] || DICE_DEFS.black;
                              const f = getPromptShowcaseFace(col, i);
                              return `
                            <div class="die-cube roll-prompt-fallback-die" style="--die-bg:${def.color};--die-fg:${def.textColor};--prompt-rot:${i === 0 ? '-11deg' : '12deg'}">
                              <div class="die-3d-shadow"></div>
                              <div class="die-3d-rotor">${render3dDieFacesHtml(col, f)}</div>
                            </div>`;
                            })
                            .join('')}
                        </div>
                        <div class="roll-prompt-cta">
                          <span class="roll-prompt-pill is-attack">Roll Your Attack Dice</span>
                          <div class="tray-pool-ready tray-pool-compact">${renderDicePoolChips(myPool)}</div>
                        </div>
                      </div>
                    `
                    : `
                      <div class="dice-tray tray-prep-state" data-dice-tray="attack">
                        <div class="tray-pool-ready">
                          ${
                            activeAttacker
                              ? `<span>${activeAttacker.index === myIdx ? 'Your' : `${esc(activeAttacker.name)}'s`} dice pool:</span> ${renderDicePoolChips(getPlayerAttackDicePool(s, activeAttacker.index))}`
                              : `<span class="tray-empty-hint">Waiting for party...</span>`
                          }
                        </div>
                      </div>
                    `
                }
              </div>

              ${(() => {
                if (!showDangerInTray && b.lastRoll && isMyPostRoll && myLoadedDie && ui.loadedDieSelectedIndex !== null) {
                  const selDie = b.lastRoll.dice[ui.loadedDieSelectedIndex];
                  const legalFaces = [...new Set(DICE_DEFS[selDie?.color]?.faces || ['hit', 'block', 'blank'])];
                  const faceMeta = {
                    hit: { cls: 'btn-primary', label: 'Set to HIT ⚔' },
                    block: { cls: 'btn-emerald', label: 'Set to BLOCK 🛡' },
                    blank: { cls: '', label: 'Set to BLANK ·' },
                    injury: { cls: 'btn-danger', label: 'Set to 1× CLAW' },
                    injury2: { cls: 'btn-danger', label: 'Set to 2× CLAW' },
                  };
                  return `
                    <div style="margin-top:8px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                      <span style="font-size:11px;color:var(--brass-bright)">Use Loaded Die on ${esc(DICE_DEFS[selDie?.color]?.name || '')} die #${ui.loadedDieSelectedIndex + 1}:</span>
                      ${legalFaces
                        .map(f => {
                          const m = faceMeta[f] || { cls: '', label: f };
                          return `<button class="btn btn-xs ${m.cls}" data-action="apply-loaded-die" data-face="${f}">${m.label}</button>`;
                        })
                        .join('')}
                      <button class="btn btn-xs" data-action="cancel-loaded-die">Cancel</button>
                    </div>
                  `;
                }
                if (!showDangerInTray && b.lastRoll && isMyPostRoll && myLoadedDie) {
                  return `<div style="margin-top:6px;font-size:11px;color:var(--brass)">Tip: You hold Loaded Die — click any rolled die above to change its face!</div>`;
                }
                return '';
              })()}
              ${
                !showDangerInTray && b.lastRoll && outcome
                  ? `
                    <div class="outcome-preview ${ui.diceAnim.active.attack ? 'is-rolling-pending' : ''}">
                      <div class="outcome-rolling-msg">🎲 Rolling attack dice...</div>
                      <div class="outcome-details">
                        <div>
                          <strong>Damage to ${esc(enemy.name)}:</strong> ${outcome.totalDamage}
                          (${outcome.hitDamage} from hits${outcome.classBonusDamage ? ` + ${outcome.classBonusDamage} class special` : ''})
                          &nbsp;|&nbsp;
                          <strong>Defense:</strong> ${outcome.effectiveBlocks} ${outcome.effectiveBlocks === 1 ? 'Block' : 'Blocks'} vs ${outcome.pendingInj}✕${outcome.redInjuries > 0 ? ` <span style="color:#ff9494">(incl. +${outcome.redInjuries} Red ✕)</span>` : ''}
                          → <strong style="color:${outcome.selfDamage > 0 ? '#ff9494' : '#8ee0b1'}">${outcome.selfDamage > 0 ? `Takes ${outcome.selfDamage} HP dmg` : '0 damage taken'}</strong>
                        </div>
                        ${outcome.triggers.map(t => `<div style="color:var(--brass-bright);font-size:11px">✦ ${esc(t.text)}</div>`).join('')}
                        ${
                          isMyPostRoll && canUseIgnoreInjury && outcome.selfDamage > 0
                            ? `
                              <div class="outcome-dodge-row">
                                <span class="outcome-dodge-hint">Before resolving, you can dodge ${me.classId === 'rogue' ? 'all' : `up to ${Math.min(2, myPendingNow)}`} pending ${myPendingNow === 1 ? 'injury' : 'injuries'}:</span>
                                <button class="btn btn-sm btn-rogue-dodge" data-action="use-ignore-injury">${ignoreInjuryLabel}</button>
                              </div>
                            `
                            : ''
                        }
                      </div>
                    </div>
                  `
                  : ''
              }
            </div>
          `;
        })()}
      </div>
    </div>
  `;
}

function renderDiceEventToast() {
  const ev = ui.diceAnim.eventToast;
  if (!ev || !ev.dice || ev.dice.length === 0) return '';
  const isRolling = Boolean(ui.diceAnim.active.event);
  const isEntering = ui.diceAnim.renderedEventToastRollId !== ev.rollId;
  return `
    <div class="dice-event-toast ${isRolling ? 'is-rolling-pending' : ''}${isEntering ? ' is-entering' : ''}">
      <div class="dice-tray" data-dice-tray="event">
        ${ev.dice
          .map((d, idx) => {
            const def = DICE_DEFS[d.color] || DICE_DEFS.red;
            const rs = getDieRenderState('event', idx, d);
            return `
              <div class="die-cube ${rs.extraClass}" data-die-idx="${idx}"
                   style="--die-bg:${def.color};--die-fg:${def.textColor}${rs.extraStyle ? `;${rs.extraStyle}` : ''}">
                <div class="die-3d-shadow"${rs.shadowStyle ? ` style="${rs.shadowStyle}"` : ''}></div>
                <div class="die-3d-rotor"${rs.rotorStyle ? ` style="${rs.rotorStyle}"` : ''}>
                  ${render3dDieFacesHtml(d.color, rs.face)}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
      <div class="dice-event-toast-body">
        <div class="dice-event-toast-title">🎲 ${esc(ev.title)} · ${esc(ev.actorName)}</div>
        <div class="dice-event-toast-result">${isRolling ? 'Rolling die...' : esc(ev.resultText)}</div>
      </div>
      <button class="btn btn-xs" data-action="dismiss-dice-toast" title="Dismiss">✕</button>
    </div>
  `;
}

function renderMobilePlacePopover(s, me, isMyPlacement) {
  if (!isMyPlacement || !ui.mobileSelectedPathUid) return '';
  const selCard = me.pathHand.find(c => c.uid === ui.mobileSelectedPathUid);
  if (!selCard) return '';
  const iAmLeader = s.leaderIndex === me.index;
  const slots = [];
  const torchPrefix = iAmLeader ? `${renderTorchbearerIcon('is-sm')} ` : '';
  const mainLen = (s.mainRoad || []).length;
  const shortLen = (s.shortcut || []).length;
  (s.gateRoad || []).forEach((sl, idx) => {
    if (sl === null) {
      slots.push({ pathKey: 'gate', slotIdx: idx, label: `${torchPrefix}⛩ Gatehouse`, tone: 'gate' });
    }
  });
  (s.mainRoad || []).forEach((sl, idx) => {
    if (sl === null) {
      slots.push({
        pathKey: 'main',
        slotIdx: idx,
        label: `${torchPrefix}${mainLen > 1 ? `King's Rd ${idx + 1}` : "King's Rd"}`,
        tone: 'gold',
      });
    }
  });
  (s.shortcut || []).forEach((sl, idx) => {
    if (sl === null) {
      const base = shortLen > 1 ? `Dreadwood ${idx + 1}` : 'Dreadwood';
      slots.push({
        pathKey: 'shortcut',
        slotIdx: idx,
        label: iAmLeader ? `${torchPrefix}${base}` : `💀 ${base}`,
        tone: 'danger',
      });
    }
  });

  const restrictedSlots = slots;

  return `
    <div class="mobile-place-popover" role="dialog" aria-label="Place ${esc(selCard.name)}">
      <div class="mobile-place-pop-head">
        <span>Place <strong>${esc(selCard.name)}</strong>${selCard.isBoss ? ' <em class="boss-tag-inline">(BOSS)</em>' : ''}:</span>
        <button type="button" class="btn btn-xs" data-action="cancel-mobile-place" aria-label="Cancel">✕</button>
      </div>
      <div class="mobile-place-pop-actions">
        ${
          restrictedSlots.length > 0
            ? restrictedSlots
                .map(
                  sl => `<button type="button" class="mobile-place-slot-btn is-${sl.tone}" data-action="mobile-place-now" data-uid="${esc(selCard.uid)}" data-path="${sl.pathKey}" data-slot="${sl.slotIdx}">${sl.label}</button>`
                )
                .join('')
            : `<span style="font-size:11px;color:var(--crimson-bright);padding:4px 6px">Only playable in the Dreadwood</span>`
        }
        <button type="button" class="mobile-place-slot-btn is-inspect" data-action="inspect-my-card" data-kind="${selCard.cardType}" data-uid="${esc(selCard.uid)}">Inspect</button>
      </div>
    </div>
  `;
}

function renderMobileHeroDrawer(s, me, myCls, myPool, canUseBg, canUseIgnoreInjuryDock, myRealPendingX) {
  const md = ui.magicDrawer;
  const flip = md?.classFlip || null;
  const showFlip = Boolean(flip && flip.fromClassId && flip.toClassId && CLASS_BY_ID[flip.fromClassId] && CLASS_BY_ID[flip.toClassId]);
  const fromCls = showFlip ? CLASS_BY_ID[flip.fromClassId] : null;
  const toCls = showFlip ? CLASS_BY_ID[flip.toClassId] : null;
  const isEquipArrived = Boolean(md?.justEquippedUid && me.equipment?.uid === md.justEquippedUid);

  const classSlotHtml = showFlip
    ? `
      <div class="mobile-hero-slot">
        <div class="mobile-hero-slot-label">Class · Flip!</div>
        <div class="magic-class-flip-scene">
          <div id="mobile-hero-class-flip" class="magic-class-flip-inner ${flip.flipped ? 'is-flipped' : ''}">
            <div class="magic-class-flip-face is-front" data-action="inspect-seat-slot" data-player="${me.index}" data-slot="class">
              ${renderGameCard(fromCls, 'class', { mode: 'compact' })}
            </div>
            <div class="magic-class-flip-face is-back" data-action="inspect-seat-slot" data-player="${me.index}" data-slot="class">
              ${renderGameCard(toCls, 'class', { mode: 'compact' })}
            </div>
          </div>
        </div>
      </div>`
    : myCls
      ? `
        <div class="mobile-hero-slot">
          <div class="mobile-hero-slot-label">Class</div>
          <div class="mobile-hero-card-wrap has-live-card" data-action="inspect-seat-slot" data-player="${me.index}" data-slot="class" title="${esc(myCls.name)}">
            ${renderGameCard(myCls, 'class', { mode: 'compact' })}
          </div>
        </div>`
      : `
        <div class="mobile-hero-slot">
          <div class="mobile-hero-slot-label">Class</div>
          <div class="mobile-hero-empty-slot"><span>⚔</span><span>No Class</span></div>
        </div>`;

  const equipSlotHtml = me.equipment
    ? `
      <div class="mobile-hero-slot">
        <div class="mobile-hero-slot-label">Equipment</div>
        <div class="mobile-hero-card-wrap has-live-card ${isEquipArrived ? 'draw-card-arrived draw-arrived-treasure' : ''}" data-action="inspect-seat-slot" data-player="${me.index}" data-slot="equipment" title="${esc(me.equipment.name)}">
          ${renderGameCard(me.equipment, 'treasure', { mode: 'compact' })}
        </div>
      </div>`
    : `
      <div class="mobile-hero-slot">
        <div class="mobile-hero-slot-label">Equipment</div>
        <div class="mobile-hero-empty-slot"><span>🛡</span><span>No Gear</span></div>
      </div>`;

  const bgSlotHtml = `
    <div class="mobile-hero-slot">
      <div class="mobile-hero-slot-label">Background</div>
      <div class="mobile-hero-card-wrap has-live-card ${me.background.used ? 'is-used-bg' : ''}" data-action="inspect-seat-slot" data-player="${me.index}" data-slot="background" title="${esc(me.background.name)}">
        ${renderGameCard(me.background, 'background', { mode: 'compact' })}
      </div>
    </div>`;

  const diceChips = ['black', 'purple', 'amber', 'blue', 'red']
    .filter(c => (myPool[c] || 0) > 0)
    .map(c => `<span class="mobile-hero-die-chip die-${c}">${myPool[c]}${c[0].toUpperCase()}</span>`)
    .join('');

  const quickActions = [
    canUseBg
      ? `<button type="button" class="btn btn-xs btn-primary" data-action="use-background">✦ Use ${esc(me.background.name)}</button>`
      : '',
    canUseIgnoreInjuryDock
      ? `<button type="button" class="btn btn-xs btn-rogue-dodge" data-action="use-ignore-injury">${me.classId === 'rogue' ? `🗡 Dodge ${myRealPendingX}✕` : `🧥 Ignore ${Math.min(2, myRealPendingX)}✕`}</button>`
      : '',
    me.classId === 'dark_acolyte' && me.maidenHand.length > 0 && s.status === 'playing'
      ? `<button type="button" class="btn btn-xs btn-danger" data-action="dark-acolyte-ascend">Sacrifice Maiden → Dark Knight</button>`
      : '',
    me.classId === 'red_mage' && me.alignment > 1 && s.status === 'playing'
      ? `<button type="button" class="btn btn-xs btn-emerald" data-action="open-red-mage-heal">Spend 1 Grace → Heal 2 HP</button>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const graceIdx = Math.max(0, Math.min(2, (me.alignment || 2) - 1));
  return `
    <div class="mobile-hero-drawer">
      <div class="mobile-hero-cards-grid">
        ${classSlotHtml}
        ${equipSlotHtml}
        ${bgSlotHtml}
      </div>
      <div class="mobile-hero-meta-row">
        <div class="mobile-hero-grace-track" title="Grace Track (0-2)">
          <span class="mh-grace-step ${graceIdx === 0 ? 'is-now is-dark' : ''}">💀0</span>
          <span class="mh-grace-step ${graceIdx === 1 ? 'is-now' : ''}">✦1</span>
          <span class="mh-grace-step ${graceIdx === 2 ? 'is-now is-light' : ''}">☀2</span>
        </div>
        <div class="mobile-hero-dice-row" title="Attack Dice Pool">${diceChips}</div>
      </div>
      ${quickActions ? `<div class="mobile-hero-actions">${quickActions}</div>` : ''}
    </div>
  `;
}

function renderPlayerDock() {
  const s = ui.state;
  const myIdx = ui.mySeatIndex;
  const me = s.players[myIdx];
  const isMyPlacement = s.phase === 'placement' && s.activePlayerIndex === myIdx && !me.isBot;
  const isBattle = s.phase === 'battle' && Boolean(s.battle);
  const outsideBattle = s.status === 'playing' && !isBattle;
  const isCouncilTurn = isMyCouncilPrompt(s);
  const councilSel = isCouncilTurn ? getCouncilSelectedCard(s) : null;
  const canUseBg =
    !me.background.used &&
    s.status === 'playing' &&
    (me.background.timing === 'anytime' || (me.background.timing === 'battle' && isBattle));
  const myShownHp = getDisplayedPlayerHp(me.index);
  const myPendingX = isBattle ? getDisplayedPendingInjury(me.index) : 0;
  const myRealPendingX = isBattle ? getPlayerPendingInjuries(s, me.index) : 0;
  const canUseIgnoreInjuryDock =
    isBattle &&
    s.battle.substep !== 'roll_danger' &&
    (me.classId === 'rogue' || me.equipment?.id === 'invisibility_cloak') &&
    me.alignment > 1 &&
    myRealPendingX > 0;
  const myPool = getPlayerAttackDicePool(s, me.index);
  const myCls = getClassDef(me);

  const md = ui.magicDrawer;
  const now = Date.now();
  const activeHandTab = ui.mobileHandTab || 'path';
  const drawerOpen = Boolean(md?.open);
  const drawerTab = md?.tab || 'path';
  const drawerAnimCls =
    md?.animState === 'opening'
      ? 'is-drawer-opening'
      : md?.animState === 'swapping'
        ? 'is-drawer-swapping'
        : md?.animState === 'tucking'
          ? 'is-drawer-tucking'
          : '';
  const glowTab = md && now < (md.glowUntil || 0) ? md.glowTab : null;
  const activeBadge = md && md.badge && now < (md.badge.until || 0) ? md.badge : null;
  const renderHandleBadge = tab =>
    activeBadge && activeBadge.tab === tab
      ? `<span class="magic-handle-badge">${esc(activeBadge.text)}</span>`
      : '';

  const drawerCaptionTitle =
    drawerTab === 'hero'
      ? `⚔ Your Hero Board · ${me.alignment === 3 ? '☀ 2 Grace' : me.alignment === 1 ? '💀 0 Grace' : '✦ 1 Grace'}`
      : drawerTab === 'path'
        ? isMyPlacement
          ? '🗺 Your Turn — Drag a card up to any road slot!'
          : `🗺 Path Hand (${me.pathHand.length}/3)`
        : drawerTab === 'maiden'
          ? `♥ Companion & Maiden Hand`
          : `💰 Treasure Hand (${me.treasureHand.length}/2)`;

  const mobileStepBotActor =
    mp.mode !== 'guest' && ui.botSpeed === 'step' ? getNextBotActor(s) : null;
  const mobileStepBotPlayer = mobileStepBotActor ? s.players[mobileStepBotActor.playerIndex] : null;
  const mobileStepBotLabel = mobileStepBotPlayer
    ? s.phase === 'voting'
      ? `Next Bot Vote: ${mobileStepBotPlayer.name}`
      : s.pendingPrompt
        ? `Step ${mobileStepBotPlayer.name} (Choice)`
        : `Step Bot: ${mobileStepBotPlayer.name}`
    : '';

  return `
    ${drawerOpen && md.manual ? `<div class="magic-drawer-backdrop" data-action="close-mobile-drawer"></div>` : ''}
    <section class="player-dock is-magic-drawer ${drawerOpen ? 'is-drawer-open' : 'is-drawer-closed'} ${drawerAnimCls} mobile-dtab-${drawerTab} ${isCouncilTurn ? 'is-council-picking' : ''} ${isBattle ? `is-battle-dock mobile-btab-${ui.mobileBattleTab}` : `mobile-htab-${activeHandTab}`} ${s.phase === 'voting' ? 'is-voting-dock' : ''}">
      ${renderMobilePlacePopover(s, me, isMyPlacement)}

      ${
        mobileStepBotPlayer
          ? `<div class="mobile-step-bot-bar">
              <button type="button" class="btn btn-primary mobile-step-bot-btn" data-action="step-bot">
                <span>${esc(mobileStepBotLabel)}</span>
                ${uiIcon('play')}
              </button>
            </div>`
          : ''
      }

      <!-- 4 Magic Drawer Handles along the top lip (mobile <= 900px only) -->
      <div class="magic-drawer-handles" role="tablist" aria-label="Character Drawer">
        <button type="button" class="magic-handle handle-hero ${drawerOpen && drawerTab === 'hero' ? 'is-active' : ''} ${glowTab === 'hero' ? 'is-glowing' : ''} ${myCls || me.equipment ? 'has-cards' : ''}" data-action="toggle-mobile-drawer" data-tab="hero" aria-selected="${drawerOpen && drawerTab === 'hero' ? 'true' : 'false'}">
          <span class="magic-handle-bar"></span>
          <span class="magic-handle-label">⚔ Hero</span>
          ${renderHandleBadge('hero')}
        </button>
        <button type="button" class="magic-handle handle-path ${drawerOpen && drawerTab === 'path' ? 'is-active' : ''} ${glowTab === 'path' || isMyPlacement ? 'is-glowing' : ''} ${me.pathHand.length > 0 ? 'has-cards' : ''}" data-action="toggle-mobile-drawer" data-tab="path" aria-selected="${drawerOpen && drawerTab === 'path' ? 'true' : 'false'}">
          <span class="magic-handle-bar"></span>
          <span class="magic-handle-label">🗺 Path <em>${me.pathHand.length}</em></span>
          ${renderHandleBadge('path')}
        </button>
        <button type="button" class="magic-handle handle-maiden ${drawerOpen && drawerTab === 'maiden' ? 'is-active' : ''} ${glowTab === 'maiden' ? 'is-glowing' : ''} ${me.maidenHand.length > 0 || me.companion ? 'has-cards' : ''}" data-action="toggle-mobile-drawer" data-tab="maiden" aria-selected="${drawerOpen && drawerTab === 'maiden' ? 'true' : 'false'}">
          <span class="magic-handle-bar"></span>
          <span class="magic-handle-label">♥ Maiden <em>${me.maidenHand.length + (me.companion ? 1 : 0)}</em></span>
          ${renderHandleBadge('maiden')}
        </button>
        <button type="button" class="magic-handle handle-treasure ${drawerOpen && drawerTab === 'treasure' ? 'is-active' : ''} ${glowTab === 'treasure' ? 'is-glowing' : ''} ${me.treasureHand.length > 0 ? 'has-cards' : ''}" data-action="toggle-mobile-drawer" data-tab="treasure" aria-selected="${drawerOpen && drawerTab === 'treasure' ? 'true' : 'false'}">
          <span class="magic-handle-bar"></span>
          <span class="magic-handle-label">💰 Loot <em>${me.treasureHand.length}</em></span>
          ${renderHandleBadge('treasure')}
        </button>
      </div>

      <div class="desktop-self-mat-wrap">
        ${renderCharacterMat(me, false)}
        <div class="self-skill-actions" style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
          ${
            canUseBg
              ? `<button class="btn btn-xs btn-primary" data-action="use-background">Use ${esc(me.background.name)} BG</button>`
              : ''
          }
          ${
            canUseIgnoreInjuryDock
              ? `<button class="btn btn-xs btn-rogue-dodge" data-action="use-ignore-injury">${me.classId === 'rogue' ? `🗡 Rogue: Spend 1 Grace → Ignore ALL ${myRealPendingX}✕` : `🧥 Invisibility Cloak: Spend 1 Grace → Ignore ${Math.min(2, myRealPendingX)}✕`}</button>`
              : ''
          }
          ${
            me.classId === 'dark_acolyte' && me.maidenHand.length > 0
              ? `<button class="btn btn-xs btn-danger" data-action="dark-acolyte-ascend">Dark Acolyte: Sacrifice Maiden → Lose All Grace &amp; Dark Knight</button>`
              : ''
          }
          ${
            me.classId === 'red_mage' && me.alignment > 1
              ? `<button class="btn btn-xs" data-action="open-red-mage-heal">Graceweaver: Spend 1 Grace → Heal 2 HP</button>`
              : ''
          }
        </div>
      </div>

      <div class="magic-drawer-body">
        <div class="magic-drawer-caption">
          <span class="magic-drawer-caption-text">${esc(drawerCaptionTitle)}</span>
          <button type="button" class="magic-drawer-tuck-btn" data-action="close-mobile-drawer">Tuck ▾</button>
        </div>
        ${renderMobileHeroDrawer(s, me, myCls, myPool, canUseBg, canUseIgnoreInjuryDock, myRealPendingX)}

      <div class="hand-groups">
        <div class="hand-group hand-group-path">
          <div class="hand-group-label">Path Hand (${me.pathHand.length}/3)</div>
          <div class="hand-cards-row fanned-row" data-hand-row="path">
            ${
              me.pathHand.length === 0
                ? `<div style="font-size:11px;color:var(--text-dim);padding:12px 6px">No Path cards</div>`
                : me.pathHand
                    .map((c, idx) => {
                      const mid = (me.pathHand.length - 1) / 2;
                      const fanRot = ((idx - mid) * 2.4).toFixed(1);
                      const fanY = (Math.abs(idx - mid) * 2.5).toFixed(1);
                      const isDraggingThis = Boolean(ui.dragState?.active && ui.dragState.uid === c.uid);
                      const isMobileSelected = Boolean(isMyPlacement && ui.mobileSelectedPathUid === c.uid);
                      const isCouncilPicked = Boolean(councilSel && councilSel.kind === 'path' && councilSel.uid === c.uid);
                      return `
                        <div class="hand-card fanned-card ${isMyPlacement ? 'draggable-path-card' : ''} ${isDraggingThis ? 'dragging-source' : ''} ${isMobileSelected ? 'selected' : ''} ${isCouncilTurn ? 'council-selectable' : ''} ${isCouncilPicked ? 'council-selected' : ''}"
                             data-hand-uid="${esc(c.uid)}"
                             style="--fan-rot:${fanRot}deg;--fan-y:${fanY}px"
                             ${isMyPlacement ? `data-drag-kind="path" data-drag-uid="${esc(c.uid)}" data-drag-path-uid="${esc(c.uid)}"` : ''}>
                          <div class="hand-card-thumb has-live-card" data-action="${isMyPlacement ? 'path-card-tap' : 'inspect-my-card'}" data-kind="${c.cardType}" data-uid="${esc(c.uid)}" title="${esc(c.name)}">
                            ${renderGameCard(c, c.cardType, { mode: 'compact' })}
                          </div>
                          <div class="hand-card-body">
                            <div class="hand-card-actions">
                              <button class="btn btn-xs" data-action="inspect-my-card" data-kind="${c.cardType}" data-uid="${esc(c.uid)}">Inspect</button>
                              ${
                                isCouncilTurn
                                  ? `<button class="btn btn-xs ${isCouncilPicked ? 'btn-primary' : 'btn-emerald'}" data-action="council-select-card" data-kind="path" data-uid="${esc(c.uid)}">${isCouncilPicked ? '✓ Picked' : '⚖️ Pick'}</button>`
                                  : isMyPlacement
                                  ? `<button class="btn btn-xs ${isMobileSelected ? 'btn-primary' : 'btn-emerald'} mobile-place-btn" data-action="select-mobile-path" data-uid="${esc(c.uid)}">${isMobileSelected ? 'Picked ✓' : 'Place'}</button><span class="drag-hint-pill" title="Click and drag to an open Path slot">✥ Drag</span>`
                                  : ''
                              }
                            </div>
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>

        <div class="hand-group hand-group-maiden">
          <div class="hand-group-label">Maiden (${me.maidenHand.length}/1)</div>
          <div class="hand-cards-row fanned-row" data-hand-row="maiden">
            ${
              me.companion
                ? `<div class="hand-card fanned-card mobile-companion-card" data-companion-uid="${esc(me.companion.uid)}">
                     <div class="hand-card-thumb has-live-card" data-action="inspect-seat-slot" data-player="${me.index}" data-slot="companion" title="${esc(me.companion.name)} (Active Companion)">
                       ${renderGameCard(me.companion, 'maiden', { mode: 'compact' })}
                     </div>
                     <div class="hand-card-body">
                       <div class="hand-card-actions">
                         <button type="button" class="mobile-companion-pill" data-action="inspect-seat-slot" data-player="${me.index}" data-slot="companion">${me.companionLocked ? '💍 BOUND' : '♥ COMPANION'}</button>
                       </div>
                     </div>
                   </div>`
                : ''
            }
            ${
              me.maidenHand.length === 0
                ? `<div class="${me.companion ? 'mobile-hide-when-companion' : ''}" style="font-size:11px;color:var(--text-dim);padding:12px 6px">No Maiden</div>`
                : me.maidenHand
                    .map((m, idx) => {
                      const mid = (me.maidenHand.length - 1) / 2;
                      const fanRot = ((idx - mid) * 2.5).toFixed(1);
                      const fanY = (Math.abs(idx - mid) * 2.5).toFixed(1);
                      const canInstantPlay =
                        s.status === 'playing' && m.canPlay && (m.id === 'selfless_heroine' ? isBattle : true);
                      const isDraggingThis = Boolean(ui.dragState?.active && ui.dragState.uid === m.uid);
                      const isCouncilPicked = Boolean(councilSel && councilSel.kind === 'maiden' && councilSel.uid === m.uid);
                      const maidenActionsHtml = isCouncilTurn
                        ? `<button class="btn btn-xs" data-action="inspect-my-card" data-kind="maiden" data-uid="${esc(m.uid)}">Inspect</button>
                           <button class="btn btn-xs ${isCouncilPicked ? 'btn-primary' : 'btn-emerald'}" data-action="council-select-card" data-kind="maiden" data-uid="${esc(m.uid)}">${isCouncilPicked ? '✓ Picked' : '⚖️ Pick'}</button>`
                        : [
                            outsideBattle
                              ? `<button class="btn btn-xs btn-emerald" data-action="maiden-rescue" data-uid="${esc(m.uid)}" title="Place face-down in Camp (or drag to Camp)">To Camp</button>`
                              : '',
                            outsideBattle && m.canCompanion && !me.companion
                              ? `<button class="btn btn-xs" data-action="maiden-comp" data-uid="${esc(m.uid)}" title="Set as Companion (or drag to Companion socket)">Set Companion</button>`
                              : '',
                            canInstantPlay ? `<button class="btn btn-xs btn-primary" data-action="maiden-play" data-uid="${esc(m.uid)}">Play</button>` : '',
                            s.status === 'playing' && me.classId === 'dark_acolyte'
                              ? `<button class="btn btn-xs btn-danger" data-action="dark-acolyte-ascend" data-uid="${esc(m.uid)}" title="Dark Acolyte: Discard this Maiden to lose all Grace and flip into Dark Knight">Sacrifice</button>`
                              : '',
                          ]
                            .filter(Boolean)
                            .join('');
                      return `
                        <div class="hand-card fanned-card ${m.isWitch ? 'witch-card' : ''} ${outsideBattle && !isCouncilTurn ? 'draggable-hand-card' : ''} ${isDraggingThis ? 'dragging-source' : ''} ${isCouncilTurn ? 'council-selectable' : ''} ${isCouncilPicked ? 'council-selected' : ''}"
                             data-hand-uid="${esc(m.uid)}"
                             style="--fan-rot:${fanRot}deg;--fan-y:${fanY}px"
                             ${outsideBattle && !isCouncilTurn ? `data-drag-kind="maiden" data-drag-uid="${esc(m.uid)}" title="Drag to Camp or Companion socket"` : ''}>
                          <div class="hand-card-thumb has-live-card" data-action="inspect-my-card" data-kind="maiden" data-uid="${esc(m.uid)}" title="${esc(m.name)}">
                            ${renderGameCard(m, 'maiden', { mode: 'compact' })}
                          </div>
                          ${
                            maidenActionsHtml
                              ? `<div class="hand-card-body"><div class="hand-card-actions">${maidenActionsHtml}</div></div>`
                              : ''
                          }
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>

        <div class="hand-group hand-group-treasure">
          <div class="hand-group-label">Treasures (${me.treasureHand.length}/2)</div>
          <div class="hand-cards-row fanned-row" data-hand-row="treasure">
            ${
              me.treasureHand.length === 0
                ? `<div style="font-size:11px;color:var(--text-dim);padding:12px 6px">No Treasures</div>`
                : me.treasureHand
                    .map((t, idx) => {
                      const mid = (me.treasureHand.length - 1) / 2;
                      const fanRot = ((idx - mid) * 2.4).toFixed(1);
                      const fanY = (Math.abs(idx - mid) * 2.5).toFixed(1);
                      const canEquip = t.type === 'Equipment' && outsideBattle;
                      const canDragPotion = s.status === 'playing' && t.id === 'potion';
                      const dragKind = !isCouncilTurn ? (canEquip ? 'equip' : canDragPotion ? 'potion' : null) : null;
                      const isDraggingThis = Boolean(ui.dragState?.active && ui.dragState.uid === t.uid);
                      const isCouncilPicked = Boolean(councilSel && councilSel.kind === 'treasure' && councilSel.uid === t.uid);
                      const isMyBattlePostRoll =
                        isBattle &&
                        s.battle?.substep === 'post_roll' &&
                        s.battle?.lastRoll?.playerIndex === myIdx &&
                        Boolean(s.battle?.lastRoll?.dice?.length) &&
                        !me.isBot;
                      const canUse =
                        s.status === 'playing' &&
                        t.type === 'Consumable' &&
                        !t.unplayable &&
                        (t.id === 'potion' ||
                          t.id === 'bottled_favor' ||
                          (t.id === 'wedding_ring' && Boolean(me.companion) && !me.companionLocked) ||
                          (t.id === 'seekers_lantern' && !isBattle && s.camp.some(c => c && !c.faceUpInCamp)) ||
                          (t.id === 'loaded_die' && isMyBattlePostRoll) ||
                          (isBattle && ['rage_potion', 'trick_room', 'smoke_bomb'].includes(t.id)));
                      const treasureActionsHtml = isCouncilTurn
                        ? `<button class="btn btn-xs" data-action="inspect-my-card" data-kind="treasure" data-uid="${esc(t.uid)}">Inspect</button>
                           <button class="btn btn-xs ${isCouncilPicked ? 'btn-primary' : 'btn-emerald'}" data-action="council-select-card" data-kind="treasure" data-uid="${esc(t.uid)}">${isCouncilPicked ? '✓ Picked' : '⚖️ Pick'}</button>`
                        : [
                            canEquip ? `<button class="btn btn-xs btn-primary" data-action="equip-treasure" data-uid="${esc(t.uid)}">Equip</button>` : '',
                            canUse ? `<button class="btn btn-xs btn-emerald" data-action="use-treasure" data-uid="${esc(t.uid)}">Use</button>` : '',
                          ]
                            .filter(Boolean)
                            .join('');
                      return `
                        <div class="hand-card fanned-card ${dragKind ? 'draggable-hand-card' : ''} ${isDraggingThis ? 'dragging-source' : ''} ${isCouncilTurn ? 'council-selectable' : ''} ${isCouncilPicked ? 'council-selected' : ''}"
                             data-hand-uid="${esc(t.uid)}"
                             style="--fan-rot:${fanRot}deg;--fan-y:${fanY}px"
                             ${dragKind ? `data-drag-kind="${dragKind}" data-drag-uid="${esc(t.uid)}" title="${dragKind === 'equip' ? 'Drag to your Equip socket' : 'Drag onto any player to heal'}"` : ''}>
                          <div class="hand-card-thumb has-live-card" data-action="inspect-my-card" data-kind="treasure" data-uid="${esc(t.uid)}" title="${esc(t.name)}">
                            ${renderGameCard(t, 'treasure', { mode: 'compact' })}
                          </div>
                          ${
                            treasureActionsHtml
                              ? `<div class="hand-card-body"><div class="hand-card-actions">${treasureActionsHtml}</div></div>`
                              : ''
                          }
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>
      </div>
      </div>

      <!-- Permanent Slim Mobile Hero Footer (shown <= 900px; tapping avatar toggles Hero drawer) -->
      <div class="mobile-self-bar" data-mobile-seat="${me.index}">
        <button type="button" class="mobile-self-id" data-action="toggle-mobile-drawer" data-tab="hero" title="Tap to open or tuck your Hero Board">
          <img class="mobile-self-avatar" src="${artUrl(me.portrait)}" alt="${esc(me.name)}" />
          <div class="mobile-self-meta">
            <div class="mobile-self-name-row">
              <strong>YOU</strong>
              ${s.leaderIndex === me.index ? `<span class="mobile-self-leader">${renderTorchbearerIcon('is-sm')}</span>` : ''}
              <span class="mobile-self-hp" data-mobile-hp="${me.index}">${'♥'.repeat(Math.max(0, myShownHp))}</span>
              <span class="mobile-self-status" title="Grace (${Math.max(0, me.alignment - 1)}/2)">${me.alignment === 3 ? '☀2' : me.alignment === 1 ? '💀0' : '✦1'}</span>
            </div>
            <div class="mobile-self-sub">
              ${esc(myCls ? myCls.name : me.background.name)}${me.equipment ? ` · ${esc(me.equipment.name)}` : ''} · <span>${Object.values(myPool).reduce((a, c) => a + c, 0)}d</span>
            </div>
          </div>
        </button>
        <div class="mobile-self-controls">
          <span class="mobile-ally-badge mobile-self-claw-badge ${myPendingX >= myShownHp ? 'is-lethal' : 'is-claws'}" data-mobile-self-threat="${me.index}" style="${isBattle && myPendingX > 0 ? '' : 'display:none'}">🩸 ${myPendingX}</span>
          ${
            canUseIgnoreInjuryDock
              ? `<button type="button" class="btn btn-xs btn-rogue-dodge" data-action="use-ignore-injury">${me.classId === 'rogue' ? `🗡 Dodge ${myRealPendingX}✕` : `🧥 -${Math.min(2, myRealPendingX)}✕`}</button>`
              : ''
          }
          ${
            canUseBg
              ? `<button type="button" class="btn btn-xs btn-primary mobile-self-bg-btn" data-action="use-background">✦ ${esc(me.background.name)}</button>`
              : ''
          }
        </div>
      </div>
    </section>
  `;
}

function renderLogSidebar() {
  const s = ui.state;
  const latest = s.log[0];
  return `
    ${ui.mobileLogOpen ? `<div class="mobile-drawer-backdrop" data-action="close-mobile-log"></div>` : ''}
    <button type="button" class="journal-edge-tab ${ui.mobileLogOpen ? 'is-open' : ''}" data-action="toggle-mobile-log" title="${latest ? esc(latest.text) : 'Open Chronicle Journal & Table Chat'}">
      📜 CHRONICLE
    </button>
    <aside class="log-sidebar ${ui.mobileLogOpen ? 'mobile-open' : ''}">
      <div class="log-header">
        <h2>📜 CHRONICLE</h2>
        <div style="display:flex;align-items:center;gap:6px">
          <span style="font-size:10.5px;color:${isGodmodeOn() ? 'var(--amber-god)' : 'var(--text-dim)'}">
            ${isGodmodeOn() ? 'AI Trace ON' : mp.mode !== 'solo' ? `Room ${esc(mp.roomCode)}` : 'Expedition Journal'}
          </span>
          <button class="btn btn-xs" data-action="close-mobile-log" aria-label="Close Chronicle">✕</button>
        </div>
      </div>
      <div class="log-list">
        ${s.log
          .map(
            entry => `
            <div class="log-entry kind-${entry.kind}">
              <div><span style="color:var(--text-dim);font-size:10px">R${entry.turn}</span> ${esc(entry.text)}</div>
              ${isGodmodeOn() && entry.aiReason ? `<div class="ai-reason-box"><strong>AI Reason:</strong> ${esc(entry.aiReason)}</div>` : ''}
            </div>
          `
          )
          .join('')}
      </div>
      <form id="chat-form" class="chat-form">
        <input id="chat-input" class="chat-input" type="text" maxlength="160" placeholder="Table chat..." autocomplete="off" />
        <button type="submit" class="btn btn-xs btn-primary">Send</button>
      </form>
    </aside>
  `;
}

function renderBgPickerGrid() {
  return `
    <h3 style="font-size:13px;color:var(--brass-bright);margin-top:4px">Choose Your Background (+1 Black Die + Once-Per-Game Ability)</h3>
    <div class="bg-picker-grid">
      ${BACKGROUNDS.map(
        bg => `
        <button class="bg-option ${ui.setupBgId === bg.id ? 'selected' : ''}" data-action="pick-setup-bg" data-id="${bg.id}">
          <div class="bg-option-card">${renderGameCard(bg, 'background', { mode: 'mini' })}</div>
          <div>
            <h4>${esc(bg.name)}</h4>
            <p>${esc(bg.ability)}</p>
          </div>
        </button>
      `
      ).join('')}
    </div>
  `;
}

function renderLobbyRoster() {
  return `
    <div class="mp-roster-grid">
      ${mp.lobbySeats
        .map(seat => {
          const bgName = seat.bgId ? BACKGROUNDS.find(b => b.id === seat.bgId)?.name || '' : 'Random BG';
          const isMe = mp.mode !== 'solo' && seat.index === mp.mySeatIndex;
          return `
            <div class="mp-seat-card ${seat.mode === 'human' ? 'is-human' : ''}">
              <div>
                <div style="font-weight:700;font-size:12.5px">
                  Seat ${seat.index + 1}: ${esc(seat.name)}${isMe ? ' (You)' : ''}${seat.isHost ? ' 👑' : ''}
                </div>
                <div style="font-size:11px;color:var(--text-muted)">
                  ${seat.mode === 'human' ? (seat.connected ? `🟢 Connected · ${esc(bgName)}` : '🔴 Disconnected') : '🤖 AI Bot Fill-In'}
                </div>
              </div>
              ${
                mp.mode === 'host' && seat.index > 0 && seat.mode === 'human'
                  ? `<button class="btn btn-xs" data-action="host-kick-seat" data-seat="${seat.index}">Make Bot</button>`
                  : ''
              }
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderModals() {
  const s = ui.state;
  const myIdx = ui.mySeatIndex;

  if (ui.wpFinishAnim || ui.wpFinishPending) {
    // Overlay is mounted persistently in #wp-finish-root outside #app so render() cannot restart/loop it
    return '';
  }

  // 0a. Pre-Lobby Storybook Gate (First-Time Welcome Landing)
  if (ui.activeModal === 'welcome') {
    return `
      <div class="modal-backdrop is-setup-lobby">
        <div class="welcome-gate-card">
          <div class="welcome-gate-top">
            <span class="welcome-gate-badge">Co-op Hidden-Hand Board Game · 1–4 Players</span>
            <button type="button" class="welcome-skip-link" data-action="enter-lobby">Skip to Lobby →</button>
          </div>

          <div class="welcome-hero">
            <div class="welcome-eyebrow">Welcome, Adventurer</div>
            <h1 class="welcome-title">TREASURES &amp; MAIDENS</h1>
            <p class="welcome-lore">
              “Beware the winding road, and beware the briar shortcut more. In these woods, not every maiden asks to be saved—and every step you spurn feeds the dark.”
            </p>
            <p class="welcome-hook">
              Build the road together <strong>without speaking what’s in your hand</strong>.
              Slay a <strong style="color:#f49386">Boss</strong> or rescue <strong style="color:#9ee6be">4 Maidens</strong> into Camp—before 3 Bosses converge or 2 Witches infiltrate Camp.
            </p>
          </div>

          <div class="welcome-pillars">
            <div class="welcome-pillar">
              <div class="welcome-pillar-art-stack" aria-hidden="true">
                <img class="stack-path" src="${artUrl(BACKS.path)}" alt="" />
                <img class="stack-boss" src="${artUrl(BACKS.boss)}" alt="" />
              </div>
              <div>
                <div class="welcome-pillar-title">1. Map in Secret</div>
                <div class="welcome-pillar-text">Place Path cards onto King's Road &amp; Dreadwood. <strong style="color:#f7a294">Crimson Boss backs</strong> warn everyone at the table.</div>
              </div>
            </div>

            <div class="welcome-pillar">
              <img class="welcome-pillar-thumb" src="${artUrl('assets/tabletop/playmat_map.webp?v=2')}" alt="" />
              <div>
                <div class="welcome-pillar-title">2. Point to Vote</div>
                <div class="welcome-pillar-text">Choose <strong style="color:#ffe2a2">King's Road</strong> or <strong style="color:#c898ff">Dreadwood</strong>. The unchosen route is discarded immediately.</div>
              </div>
            </div>

            <div class="welcome-pillar">
              <div class="welcome-pillar-dice" aria-hidden="true">
                <div class="welcome-pillar-dice-row">
                  <span class="welcome-mini-die is-red">${DIE_DOUBLE_CLAW_SVG}</span>
                  <span class="welcome-mini-die is-black">${uiIcon('shield')}</span>
                </div>
              </div>
              <div>
                <div class="welcome-pillar-title">3. Battle &amp; Camp</div>
                <div class="welcome-pillar-text">Block Red Claw dice with Shields, grow stronger with gear, and beware Witches hiding in Camp.</div>
              </div>
            </div>
          </div>

          <div class="welcome-gate-footer">
            <button id="btn-open-feedback" type="button" class="btn welcome-cta-secondary" data-action="open-feedback" data-from="welcome">${uiIcon('feedback')} Feedback</button>
            <button id="btn-open-primer" type="button" class="btn welcome-cta-secondary" data-action="open-primer" data-from="welcome">How to Play</button>
            <button id="btn-enter-lobby" type="button" class="btn btn-primary welcome-cta-primary" data-action="enter-lobby">Enter the Lobby →</button>
          </div>
        </div>
      </div>
    `;
  }

  // 0b. 4-Slide Illustrated Storybook Primer
  if (ui.activeModal === 'primer') {
    const slide = Math.max(0, Math.min(3, ui.primerSlide || 0));
    const votePrev = ui.primerVotePreview === 'short' ? 'short' : 'main';
    const stPrev = ui.primerStatusPreview || 'neutral';
    const stepLabels = ['1. Goal', '2. Map & Vote', '3. Dice & Battle', '4. Status & Camp'];

    const statusCopy = {
      blessed: `<strong>${uiIcon('blessed')} 2 Grace (Flipped Card):</strong> Rolls <strong>+1 Amber die</strong> on attacks (2 Hits, 2 Shields, 2 Blanks).`,
      neutral: '<strong>✦ 1 Grace (Start):</strong> Grace card covers the empty slot (no bonus die; may pay <strong>Spend 1 Grace</strong> costs).',
      cursed: `<strong>${uiIcon('cursed')} 0 Grace (Empty Slot):</strong> Exposes <strong>+1 Red die</strong> on attacks (any Claws rolled hit yourself, blockable by Shields). Cannot pay Spend 1 Grace costs.`,
    };

    let slideBody = '';
    if (slide === 0) {
      slideBody = `
        <div class="primer-two-col">
          <div class="primer-panel is-win">
            <div class="primer-panel-head">Two Ways to Win Together</div>
            <div class="primer-row-card is-win-bg">
              <img src="${cleanArtUrl('assets/art/enemies/eternal_demon.webp')}" alt="Abyssal Fiend" />
              <div>
                <div class="primer-row-title">Slay Any 1 Boss</div>
                <div class="primer-row-desc">Gear up with Classes, Equipment, and Companions, then defeat Infinite Purity, Abyssal Fiend, or Gilded Tyrant to shatter The Convergence.</div>
              </div>
            </div>
            <div class="primer-row-card is-win-bg">
              <img src="${cleanArtUrl('assets/art/maidens/fair_maiden.webp')}" alt="Fair Maiden" />
              <div>
                <div class="primer-row-title">Rescue 4 Maidens</div>
                <div class="primer-row-desc">Tuck Maidens face down into Camp outside Battle. At 4 cards, reveal all—0 Witches wins immediately!</div>
              </div>
            </div>
          </div>

          <div class="primer-panel is-lose">
            <div class="primer-panel-head">Two Ways the Party Loses</div>
            <div class="primer-row-card is-lose-bg">
              <img src="${artUrl(BACKS.boss)}" alt="Boss Card Back" />
              <div>
                <div class="primer-row-title">3 Bosses Converge</div>
                <div class="primer-row-desc">Any time a Boss is discarded unchecked—on an unchosen route, on a player KO, or in a wiped fight—it joins The Convergence. At 3 Bosses, the Realm falls.</div>
              </div>
            </div>
            <div class="primer-row-card is-lose-bg">
              <img src="${cleanArtUrl('assets/art/maidens/wicked_witch.webp')}" alt="Wicked Witch" />
              <div>
                <div class="primer-row-title">2+ Witches in Camp</div>
                <div class="primer-row-desc">When Camp hits 4 cards: 1 Witch wipes Camp clean, while 2 or more Witches lose the game on the spot.</div>
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (slide === 1) {
      slideBody = `
        <div class="primer-map-head">
          <div>
            <div class="primer-row-title" style="font-family:'Cinzel',Georgia,serif;font-size:15px">Build Two Routes in Secret — Then Point to Vote</div>
            <div class="primer-row-desc">Each round starts by flipping the top Path card face up onto <strong>Destination</strong>. The Torchbearer places <strong>1 card face up</strong> on any road slot, and Players 2–4 each hide 1 card on any remaining slot. <strong>Boss card backs are always crimson.</strong></div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn-xs ${votePrev === 'main' ? 'btn-emerald' : ''}" data-action="primer-vote-preview" data-route="main">Preview: King's Road</button>
            <button type="button" class="btn btn-xs ${votePrev === 'short' ? 'btn-danger' : ''}" data-action="primer-vote-preview" data-route="short">Preview: Dreadwood</button>
          </div>
        </div>

        <div class="primer-panel">
          <div class="primer-map-grid">
            <div class="primer-slot ${votePrev === 'short' ? 'is-dimmed' : ''}">
              <div class="primer-slot-label">King's Road 1 (Torchbearer)</div>
              <img src="${cleanArtUrl('assets/art/events/chapel.webp')}" alt="Chapel" />
              <div class="primer-slot-sub">Chapel · Gear/Heal</div>
            </div>
            <div class="primer-slot ${votePrev === 'short' ? 'is-dimmed' : ''}">
              <div class="primer-slot-label" style="color:#b8c7be">King's Road 2 (Hidden)</div>
              <img src="${artUrl(BACKS.path)}" alt="Path Card Back" />
              <div class="primer-slot-sub">Placed by Rowan</div>
            </div>
            <div class="primer-slot ${votePrev === 'short' ? 'is-dimmed' : ''}">
              <div class="primer-slot-label" style="color:#b8c7be">King's Road 3 (Hidden)</div>
              <img src="${artUrl(BACKS.path)}" alt="Path Card Back" />
              <div class="primer-slot-sub">Placed by Elara</div>
            </div>
            <div class="primer-slot is-dest">
              <div class="primer-slot-label" style="color:#ffe29a">Destination ★</div>
              <img src="${cleanArtUrl('assets/art/enemies/bandit.webp')}" alt="Bandit" />
              <div class="primer-slot-sub" style="font-weight:700;color:#f5e3c4">Always Kept!</div>
            </div>

            <div class="primer-shortcut-row ${votePrev === 'main' ? 'is-dimmed' : ''}">
              <img src="${artUrl(BACKS.boss)}" alt="Crimson Boss Card Back" />
              <div>
                <div style="font-size:12px;font-weight:700;color:#ffb8ad">${uiIcon('dreadwood')} Dreadwood (1 Hidden Card) — CRIMSON BOSS BACK!</div>
                <div class="primer-row-desc">Thorne placed a Boss here! Everyone sees the crimson back (but not which Boss it is).</div>
              </div>
            </div>
          </div>

          <div class="primer-vote-caption ${votePrev === 'main' ? 'is-main' : 'is-short'}">
            ${
              votePrev === 'main'
                ? "<strong>King's Road chosen:</strong> You play Chapel → Road 2 → Road 3 → Bandit. The unchosen <strong>Dreadwood Boss joins The Convergence</strong>!"
                : "<strong>Dreadwood chosen:</strong> King's Road is discarded, and you march straight into the <strong>face-down Boss</strong> (great when geared up—dangerous early!)."
            }
          </div>
        </div>
      `;
    } else if (slide === 2) {
      slideBody = `
        <div class="primer-two-col">
          <div class="primer-panel">
            <div class="primer-panel-head" style="color:#f49b8f">1. Enemy Danger Roll (Red Dice)</div>
            <div class="primer-row-desc">
              Each combat round, the Torchbearer rolls Red Dice equal to the enemy’s Danger. Rolled Claw dice are assigned clockwise—<strong>Double Claws first</strong> (Tanks intercept 1 Double Claw first!).
            </div>
            <div class="primer-red-strip">
              <div>
                <div class="primer-die-face is-red-dbl">${DIE_DOUBLE_CLAW_SVG}</div>
                <div style="font-size:11px;font-weight:700;color:#ffd8b8">1× Double Claw</div>
                <div style="font-size:10.5px;color:#c79a92">2 Pending Injuries</div>
              </div>
              <div>
                <div class="primer-die-face is-red-sgl">${DIE_CLAW_SVG}</div>
                <div style="font-size:11px;font-weight:700;color:#ffd8b8">2× Single Claw</div>
                <div style="font-size:10.5px;color:#c79a92">1 Pending Injury</div>
              </div>
              <div>
                <div class="primer-die-face is-red-blk">·</div>
                <div style="font-size:11px;font-weight:700;color:#ffd8b8">3× Blank</div>
              </div>
            </div>
          </div>

          <div class="primer-panel">
            <div class="primer-panel-head" style="color:#9be4bb">2. Your Attack Roll (Click the Dice Box)</div>
            <div class="primer-row-desc">
              Going clockwise, each player clicks the dice box to roll dice from their Character Board (Background + Class + Equipment + Companion + Status).
            </div>
            <div class="primer-attack-row">
              <span class="primer-attack-icon" style="background:#23262c;color:#ffe29a">⚔</span>
              <div><strong>Swords (Hits)</strong> reduce Enemy HP. Drop it to 0 to win the fight immediately!</div>
            </div>
            <div class="primer-attack-row">
              <span class="primer-attack-icon" style="background:#1d5e3d;color:#ffffff">🛡</span>
              <div><strong>Shields (Blocks)</strong> cancel Pending Claws assigned to you. Unblocked Claws cost HP.</div>
            </div>
            <div class="primer-attack-row" style="border-color:rgba(116,170,248,0.34)">
              <span class="primer-attack-icon" style="background:#1c4b8f;color:#b9dcff">·</span>
              <div><strong>Blanks</strong> won’t do anything until you get the right Class!</div>
            </div>
          </div>
        </div>
      `;
    } else {
      slideBody = `
        <div class="primer-panel">
          <div class="primer-status-bar">
            <div class="primer-panel-head">3-State Status — Click a State to Preview</div>
            <div class="primer-status-pills">
              <button type="button" class="primer-status-btn ${stPrev === 'blessed' ? 'is-active-blessed' : ''}" data-action="primer-status-preview" data-status="blessed">☀ 2 Grace</button>
              <button type="button" class="primer-status-btn ${stPrev === 'neutral' ? 'is-active-neutral' : ''}" data-action="primer-status-preview" data-status="neutral">✦ 1 Grace</button>
              <button type="button" class="primer-status-btn ${stPrev === 'cursed' ? 'is-active-cursed' : ''}" data-action="primer-status-preview" data-status="cursed">💀 0 Grace</button>
            </div>
          </div>
          <div class="primer-status-box">${statusCopy[stPrev] || statusCopy.neutral}</div>
        </div>

        <div class="primer-panel">
          <div class="primer-camp-strip">
            <div class="primer-camp-thumbs">
              <img src="${cleanArtUrl('assets/art/maidens/fair_maiden.webp')}" alt="Fair Maiden" />
              <img src="${cleanArtUrl('assets/art/maidens/wicked_witch.webp')}" alt="Wicked Witch" style="border-color:rgba(192,132,252,0.72)" />
            </div>
            <div>
              <div class="primer-panel-head" style="margin-bottom:4px">Maidens, Witches &amp; Camp</div>
              <div class="primer-row-desc" style="font-size:12.5px">
                Hold up to <strong>1 Maiden</strong> at a time. Outside Battle, set her as a <strong>Companion</strong> (adds attack dice) or tuck her face down into <strong>Camp</strong>. Beware: Witches look identical face down—use <strong>Peek</strong> &amp; <strong>Purge</strong> at Chapel or Fortuneteller before Camp fills to 4!
              </div>
            </div>
          </div>
        </div>
      `;
    }

    const backLabel = slide === 0 ? (ui.primerReturnTo === 'setup' ? '← Back to Lobby' : '← Back to Gate') : '← Back';

    return `
      <div class="modal-backdrop is-setup-lobby">
        <div class="primer-card">
          <div class="primer-header">
            <div class="primer-brand">TREASURES &amp; MAIDENS <span style="font-family:'Inter',sans-serif;font-weight:500;color:#b89f7d;font-size:12px">· How to Play</span></div>
            <div class="primer-steps">
              ${stepLabels
                .map(
                  (lbl, i) =>
                    `<button type="button" class="primer-step-pill ${i === slide ? 'is-active' : ''}" data-action="primer-goto" data-slide="${i}">${lbl}</button>`
                )
                .join('')}
            </div>
            <button type="button" class="welcome-skip-link" data-action="enter-lobby">Skip to Lobby</button>
          </div>

          <div class="primer-body">${slideBody}</div>

          <div class="primer-footer">
            <button id="btn-primer-back" type="button" class="btn btn-sm" data-action="primer-back">${backLabel}</button>
            <span class="primer-counter">Slide ${slide + 1} of 4</span>
            <button id="btn-primer-next" type="button" class="btn btn-primary btn-sm" data-action="primer-next">
              ${slide === 3 ? 'Ready — Enter Lobby →' : 'Next →'}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // 1. Setup & Online Multiplayer Lobby Modal
  if (ui.activeModal === 'setup') {
    const tab = ui.setupTab;
    const isHostingLive = mp.mode === 'host' && mp.roomCode;
    const isJoinedLive = mp.mode === 'guest' && (mp.status === 'lobby' || mp.status === 'playing');
    const statusClass =
      mp.status === 'error' || mp.status === 'disconnected'
        ? 'status-error'
        : mp.status === 'lobby' || mp.status === 'playing'
        ? 'status-ok'
        : '';

    let bodyHtml = '';
    let footerHtml = '';

    const activePartyCount =
      tab === 'host' && isHostingLive ? mp.lobbySeats.length : ui.setupPlayerCount;
    const renderPartySizePicker = (disabled = false) => `
      <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--text-muted);margin-bottom:6px">Party Size</div>
      <div class="party-size-picker">
        <button type="button" class="party-size-card ${activePartyCount === 4 ? 'is-selected' : ''}" data-action="pick-party-size" data-count="4" ${disabled ? 'disabled' : ''}>
          <div class="party-size-head">
            <span class="party-size-title">4 Adventurers</span>
            <span class="party-size-badge">Classic</span>
          </div>
          <span class="party-size-desc">Full 4-hero expedition (1 road card each per Mapping phase; standard enemy HP &amp; Danger).</span>
        </button>
        <button type="button" class="party-size-card ${activePartyCount === 2 ? 'is-selected' : ''}" data-action="pick-party-size" data-count="2" ${disabled ? 'disabled' : ''}>
          <div class="party-size-head">
            <span class="party-size-title">2 Adventurers</span>
            <span class="party-size-badge">Duo · Scaled</span>
          </div>
          <span class="party-size-desc">True 2-hero mode: enemies scaled down for 2 heroes, and each adventurer places 2 road cards per Mapping phase.</span>
        </button>
      </div>
    `;

    if (tab === 'solo') {
      bodyHtml = `
        <p style="color:var(--text-muted)">
          ${
            ui.setupPlayerCount === 2
              ? 'Play a tight <strong>True 2-Adventurer</strong> expedition alongside 1 AI partner (<strong>Rowan</strong>) with enemies scaled for 2 heroes.'
              : 'Play cooperatively with 3 fair-knowledge AI teammates (<strong>Rowan</strong>, <strong>Elara</strong>, and <strong>Thorne</strong>).'
          }
          Defeat a <strong>Boss</strong> or rescue <strong>4 non-Witch Maidens</strong> in Camp to win. If <strong>3 Bosses converge</strong> or <strong>2+ Witches</strong> are revealed in Camp, you lose.
        </p>
        ${renderPartySizePicker(false)}
        ${renderBgPickerGrid()}
        <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding:10px 12px;background:#1b1612;border:1px solid var(--border-subtle);border-radius:8px">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
            <input id="chk-setup-godmode" type="checkbox" ${ui.godmode ? 'checked' : ''} />
            <span><strong>Start with Godmode ON</strong> (see all bots' hands, hidden cards &amp; AI reasoning)</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px">
            <span>Bot Speed:</span>
            <select id="sel-setup-speed" class="speed-select">
              <option value="normal" ${ui.botSpeed === 'normal' ? 'selected' : ''}>Normal (watch turns flow)</option>
              <option value="step" ${ui.botSpeed === 'step' ? 'selected' : ''}>Step-by-Step (manual audit)</option>
              <option value="fast" ${ui.botSpeed === 'fast' ? 'selected' : ''}>Fast</option>
            </select>
          </label>
        </div>
      `;
      footerHtml = `
        ${mp.inGame ? `<button class="btn btn-sm" data-action="close-modal">Return to Game</button>` : ''}
        <button id="btn-start-expedition" class="btn btn-primary" data-action="start-game">Begin Solo Expedition ▶</button>
      `;
    } else if (tab === 'host') {
      const inviteUrl = isHostingLive ? mp.getInviteUrl() : '';
      bodyHtml = `
        <p style="color:var(--text-muted)">
          Host a peer-to-peer online table for <strong>1–4 friends</strong> — no accounts or server needed! Any unfilled seats are automatically played by cooperative AI Bots.
        </p>
        ${mp.statusText ? `<div class="mp-status-bar ${statusClass}">${esc(mp.statusText)}</div>` : ''}
        ${
          isHostingLive
            ? `
              <div class="mp-room-banner">
                <div>
                  <div style="font-size:10px;text-transform:uppercase;color:var(--text-muted);letter-spacing:0.08em">Room Code</div>
                  <div class="mp-room-code">${esc(mp.roomCode)}</div>
                </div>
                <div class="mp-invite-row">
                  <input class="mp-invite-input" type="text" readonly value="${esc(inviteUrl)}" />
                  <button id="btn-copy-invite" class="btn btn-sm btn-emerald" data-action="copy-invite">
                    ${ui.copyToast ? 'Copied ✓' : 'Copy Invite Link'}
                  </button>
                </div>
              </div>
              ${!mp.inGame ? renderPartySizePicker(false) : ''}
              <h3 style="font-size:12.5px;color:var(--brass-bright);margin:4px 0 6px">Table Seats (${mp.lobbySeats.length} Adventurers · Friends join automatically via link)</h3>
              ${renderLobbyRoster()}
            `
            : `
              ${renderPartySizePicker(false)}
              <div class="mp-form-row">
                <div class="mp-field">
                  <label for="inp-host-name">Your Display Name</label>
                  <input id="inp-host-name" class="mp-input" type="text" maxlength="18" value="${esc(ui.playerName)}" placeholder="Your name" />
                </div>
              </div>
              ${renderBgPickerGrid()}
              <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding:8px 12px;background:#1b1612;border:1px solid var(--border-subtle);border-radius:8px">
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12px">
                  <input id="chk-host-godmode" type="checkbox" ${ui.allowHostGodmode ? 'checked' : ''} />
                  <span>Allow Host Godmode (Playtest debug only — keep OFF for fair games!)</span>
                </label>
              </div>
            `
        }
      `;
      footerHtml = isHostingLive
        ? `
          <button class="btn btn-sm" data-action="leave-online-room">Close Room</button>
          ${mp.inGame ? `<button class="btn btn-sm" data-action="close-modal">Return to Game</button>` : ''}
          <button id="btn-launch-online" class="btn btn-primary" data-action="host-start-online">${mp.inGame ? 'Restart Online Game ▶' : 'Start Online Game ▶'}</button>
        `
        : `
          <button id="btn-create-room" class="btn btn-primary" data-action="host-create-room">Create Online Room ▶</button>
        `;
    } else {
      bodyHtml = `
        <p style="color:var(--text-muted)">
          Enter your friend's <strong>Room Code</strong> (or open their invite link) to join their Treasures and Maidens table with your own private hand.
        </p>
        ${mp.statusText ? `<div class="mp-status-bar ${statusClass}">${esc(mp.statusText)}</div>` : ''}
        ${
          isJoinedLive
            ? `
              <h3 style="font-size:12.5px;color:var(--brass-bright);margin:4px 0 6px">Connected to Room ${esc(mp.roomCode)} — Waiting for Host to start...</h3>
              ${renderLobbyRoster()}
            `
            : `
              <div class="mp-form-row">
                <div class="mp-field">
                  <label for="inp-join-code">Room Code</label>
                  <input id="inp-join-code" class="mp-input" type="text" maxlength="10" style="text-transform:uppercase;letter-spacing:0.12em" value="${esc(ui.joinRoomCode)}" placeholder="e.g. K7M9P" />
                </div>
                <div class="mp-field">
                  <label for="inp-join-name">Your Display Name</label>
                  <input id="inp-join-name" class="mp-input" type="text" maxlength="18" value="${esc(ui.playerName)}" placeholder="Your name" />
                </div>
              </div>
              ${renderBgPickerGrid()}
            `
        }
      `;
      footerHtml = isJoinedLive
        ? `
          <button class="btn btn-sm" data-action="leave-online-room">Leave Room</button>
          ${mp.inGame ? `<button class="btn btn-primary" data-action="close-modal">Return to Game</button>` : ''}
        `
        : `
          <button id="btn-join-room" class="btn btn-primary" data-action="guest-join-room">Join Room ▶</button>
        `;
    }

    return `
      <div class="modal-backdrop is-setup-lobby">
        <div class="modal-card is-setup-lobby-card" style="max-width:860px">
          <div class="modal-header">
            <h2>TREASURES AND MAIDENS — Tabletop Lobby</h2>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-xs" data-action="open-primer" data-from="setup">📖 How to Play</button>
              <span class="phase-badge">Online Co-op + AI Bots</span>
            </div>
          </div>
          <div class="modal-body">
            <div class="mode-tabs">
              <button class="mode-tab ${tab === 'solo' ? 'active' : ''}" data-action="switch-setup-tab" data-tab="solo">🤖 Solo vs. AI Bots</button>
              <button class="mode-tab ${tab === 'host' ? 'active' : ''}" data-action="switch-setup-tab" data-tab="host">👑 Host Online Room</button>
              <button class="mode-tab ${tab === 'join' ? 'active' : ''}" data-action="switch-setup-tab" data-tab="join">🌐 Join Friend's Room</button>
            </div>
            ${bodyHtml}
          </div>
          <div class="modal-footer" style="display:flex;gap:8px;justify-content:flex-end">
            ${footerHtml}
          </div>
        </div>
      </div>
    `;
  }

  // 1b. Newly Revealed Card Notice (Astrologist / Fortuneteller / Premonition — visible even during Battle!)
  if (ui.revealedCardNotice && ui.revealedCardNotice.card) {
    const rev = ui.revealedCardNotice;
    const c = rev.card;
    const isMaiden = rev.kind === 'maiden';
    const statusBadge = isMaiden
      ? c.isWitch
        ? `<div class="rule-block" style="border-color:#d95353;background:rgba(180,45,45,0.22)"><strong style="color:#ff9c9c">⚠ WITCH UNCOVERED!</strong><div style="margin-top:3px;font-size:12px">This Camp card is a Witch — if Camp fills to 4 with 2+ Witches you lose, or 1 Witch wipes Camp. Consider purging it at Chapel!</div></div>`
        : `<div class="rule-block" style="border-color:#6cc291;background:rgba(50,145,95,0.18)"><strong style="color:#8ee0b1">♥ SAFE MAIDEN!</strong><div style="margin-top:3px;font-size:12px">This Camp card is a safe Maiden (0 Witches toward Camp failure).</div></div>`
      : `<div class="rule-block"><strong style="color:var(--brass-bright)">✦ Card Turned Face Up</strong><div style="margin-top:3px;font-size:12px">${esc(rev.location)} is now visible to the whole party!</div></div>`;
    return `
      <div class="modal-backdrop" data-action="dismiss-reveal">
        <div class="modal-card" style="max-width:680px">
          <div class="modal-header">
            <h2>✦ ${esc(rev.source)} Revealed ${esc(rev.location)}</h2>
            <button class="btn btn-sm" data-action="dismiss-reveal">Close ✕</button>
          </div>
          <div class="modal-body">
            <div class="prompt-layout">
              <div class="prompt-card-live">
                ${renderGameCard(c, rev.kind, { mode: 'full' })}
              </div>
              <div>
                <h3 style="margin:0 0 8px;color:var(--brass-bright)">${esc(c.name)}</h3>
                ${statusBadge}
                ${c.playEffect ? `<div class="rule-block"><div class="rule-block-label">Play Effect</div><div>${formatCardRulesHtml(c.playEffect)}</div></div>` : ''}
                ${c.companionEffect ? `<div class="rule-block"><div class="rule-block-label">Companion</div><div>${formatCardRulesHtml(c.companionEffect)}</div></div>` : ''}
                ${c.effect ? `<div class="rule-block"><div class="rule-block-label">Effect</div><div>${formatCardRulesHtml(c.effect)}</div></div>` : ''}
                ${c.lightEffect ? `<div class="rule-block"><div class="rule-block-label" style="color:#f5cc70">👑 King's Road</div><div>${formatCardRulesHtml(c.lightEffect)}</div></div>` : ''}
                ${c.darkEffect ? `<div class="rule-block"><div class="rule-block-label" style="color:#f09a8b">💀 Dreadwood</div><div>${formatCardRulesHtml(c.darkEffect)}</div></div>` : ''}
              </div>
            </div>
          </div>
          <div class="modal-footer" style="display:flex;justify-content:flex-end">
            <button class="btn btn-primary" data-action="dismiss-reveal">Continue ✓</button>
          </div>
        </div>
      </div>
    `;
  }

  // 1b-ii. 1-Witch Camp Reveal Modal (Camp reached 4/4 with 1 Witch -> all 4 cards discarded, game continues!)
  if (ui.campWipeNotice && ui.campWipeNotice.cards?.length > 0 && s.status === 'playing') {
    const rev = ui.campWipeNotice;
    const witchCard = rev.cards.find(m => m?.isWitch);
    const witchName = witchCard?.name || 'A Witch';
    const wipeFlipKey = rev.id ? String(rev.id) : rev.cards.map(c => c?.uid || c?.id || '').join('|');
    const shouldFlipWipe = ui.campWipeFlipKey !== wipeFlipKey;
    return `
      <div class="modal-backdrop" data-action="dismiss-camp-wipe">
        <div class="modal-card modal-camp-wipe" style="max-width:780px" data-camp-wipe-flip="${esc(wipeFlipKey)}">
          <div class="modal-header modal-header-wipe">
            <h2>🔥 Camp Revealed (4/4) — 1 Witch Found!</h2>
            <button type="button" class="btn btn-sm" data-action="dismiss-camp-wipe" aria-label="Close">✕</button>
          </div>
          <div class="modal-body">
            <div class="camp-end-grid">
              ${rev.cards
                .map(
                  (m, idx) => `
                  <div class="camp-end-card ${m.isWitch ? 'is-witch' : 'is-safe'} ${shouldFlipWipe ? 'card-just-flipped' : ''}"${shouldFlipWipe ? ` style="animation-delay:${idx * 95}ms"` : ''}>
                    <div class="camp-end-card-inner">
                      ${renderGameCard(m, 'maiden', { mode: 'full' })}
                    </div>
                    <span class="camp-end-badge ${m.isWitch ? 'is-witch' : 'is-safe'}">
                      ${m.isWitch ? '⚠ WITCH!' : '♥ Safe Maiden'}
                    </span>
                  </div>
                `
                )
                .join('')}
            </div>
            <div class="camp-wipe-callout">
              <strong>${esc(witchName)}</strong> infiltrated your Camp! Because <strong>exactly 1 Witch</strong> was uncovered among the 4 cards, you narrowly avoided defeat (2+ Witches loses) — but <strong>all 4 Camp cards have been discarded</strong> and Camp resets to <strong>0/4</strong>.
            </div>
          </div>
          <div class="modal-footer" style="display:flex;justify-content:flex-end">
            <button type="button" class="btn btn-primary" data-action="dismiss-camp-wipe">Continue Expedition ✓</button>
          </div>
        </div>
      </div>
    `;
  }

  // 1b-iii. Local Maiden Received Detail Modal (private to the recipient — shows full card details on receipt!)
  const maidenHoldReady = !isMobileViewport() || Date.now() >= (ui.magicDrawer?.maidenHoldUntil || 0);
  if (
    ui.receivedMaidenNotice &&
    ui.receivedMaidenNotice.card &&
    maidenHoldReady &&
    s.status === 'playing' &&
    !ui.activeModal &&
    !ui.storyScene
  ) {
    const rec = ui.receivedMaidenNotice;
    const me = s.players[myIdx];
    const liveCard = me?.maidenHand?.find(m => m?.uid === rec.uid) || rec.card;
    const c = liveCard;
    const stillInHand = Boolean(me?.maidenHand?.some(m => m?.uid === c.uid));
    const canSetCompNow =
      stillInHand &&
      s.phase !== 'battle' &&
      !s.pendingPrompt &&
      Boolean(c.canCompanion) &&
      !me?.companion;
    const statusBadge = c.isWitch
      ? `<div class="rule-block" style="border-color:#d95353;background:rgba(180,45,45,0.22)"><strong style="color:#ff9c9c">⚠ WITCH CARD (Private to You)</strong><div style="margin-top:3px;font-size:12px">Do not send her into Camp by mistake — 1 Witch wipes Camp at 4/4, and 2+ Witches loses the game. Consider purging her at Chapel or Dark Shrine!</div></div>`
      : `<div class="rule-block" style="border-color:#6cc291;background:rgba(50,145,95,0.18)"><strong style="color:#8ee0b1">♥ SAFE MAIDEN (Added to Your Hand)</strong><div style="margin-top:3px;font-size:12px">Rescue her face-down into Camp toward the 4-Maiden win, keep her in hand for her Play effect, or set her as your Companion outside battle.</div></div>`;
    const companionRestrictionNote =
      !c.canCompanion && !c.companionEffect
        ? `<div class="rule-block"><div class="rule-block-label">Companion</div><div style="font-size:12px;color:var(--text-dim)">Cannot be set as a Companion.</div></div>`
        : '';
    const permanentNote = c.permanentCompanion
      ? `<div style="margin-top:6px;font-size:11.5px;color:#f7c982">⚠ Permanent Companion — cannot be swapped or discarded once set.</div>`
      : '';
    return `
      <div class="modal-backdrop" data-action="dismiss-received-maiden">
        <div class="modal-card" style="max-width:680px">
          <div class="modal-header">
            <h2>${c.isWitch ? '⚠' : '♥'} Maiden Received</h2>
            <button type="button" class="btn btn-sm" data-action="dismiss-received-maiden">Close ✕</button>
          </div>
          <div class="modal-body">
            <div class="prompt-layout">
              <div class="prompt-card-live">
                ${renderGameCard(c, 'maiden', { mode: 'full' })}
              </div>
              <div>
                <h3 style="margin:0 0 8px;color:var(--brass-bright)">${esc(c.name)}</h3>
                ${statusBadge}
                ${c.playEffect ? `<div class="rule-block"><div class="rule-block-label">Play Effect</div><div>${formatCardRulesHtml(c.playEffect)}</div></div>` : ''}
                ${c.companionEffect ? `<div class="rule-block"><div class="rule-block-label">Companion</div><div>${formatCardRulesHtml(c.companionEffect)}</div>${permanentNote}</div>` : companionRestrictionNote}
              </div>
            </div>
          </div>
          <div class="modal-footer" style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
            ${
              canSetCompNow
                ? `<button type="button" class="btn btn-emerald" data-action="received-maiden-companion" data-uid="${esc(c.uid)}">Set as Companion</button>`
                : ''
            }
            <button type="button" class="btn btn-primary" data-action="dismiss-received-maiden">Keep in Hand ✓</button>
          </div>
        </div>
      </div>
    `;
  }

  // 1b. Grand Victory Banner Modal (Boss Slain OR 4 Safe Maidens in Camp!)
  const hasPendingWinScene =
    s.status === 'won' &&
    getStoryQueue(s).some(
      ev => ev && ev.seq > ui.seenStoryEventSeq && (ev.sceneId === 'boss_victory' || ev.sceneId === 'camp_climax')
    );
  if (s.status === 'won' && !ui.victoryBannerDismissed && !ui.activeModal && !ui.storyScene && !hasPendingWinScene) {
    const isCampWin = Boolean(s.lastCampReveal?.endedGame && s.lastCampReveal?.outcome === 'won' && s.lastCampReveal?.cards?.length > 0);
    const boss = s.winningBoss || null;
    const eyebrow = isCampWin ? '✦ 4 Safe Maidens Rescued ✦' : '✦ The Convergence Is Shattered ✦';
    const bossTitle = boss
      ? boss.id === 'infinite_purity'
        ? boss.name
        : `the ${boss.name}`
      : '';
    const subtitle = isCampWin
      ? `All 4 rescued Maidens in Camp are safe (0 Witches)! Peace returns to the Realm in Round ${s.turnNumber}.`
      : boss
        ? `You felled ${bossTitle}, stopping the Convergence and saving the Realm!`
        : s.endReason || `Peace returns to the Realm in Round ${s.turnNumber}!`;

    const statusBadge = al =>
      al >= 3 ? `${uiIcon('blessed')} 2 Grace` : al <= 1 ? `${uiIcon('cursed')} 0 Grace` : '✦ 1 Grace';

    const statsGridHtml = `
      <div class="victory-stats-row">
        <div class="victory-stat-tile">
          <div class="victory-stat-val">${s.turnNumber}</div>
          <div class="victory-stat-lbl">Rounds</div>
        </div>
        <div class="victory-stat-tile">
          <div class="victory-stat-val">${s.camp.length}/4</div>
          <div class="victory-stat-lbl">Camp Maidens</div>
        </div>
        <div class="victory-stat-tile">
          <div class="victory-stat-val">${s.escapedBosses.length}/3</div>
          <div class="victory-stat-lbl">Convergence</div>
        </div>
      </div>
    `;

    const victoryDawnHeroHtml = `
      <div class="victory-dawn-hero">
        <img class="victory-dawn-img" src="${esc(artUrl('assets/art/victory_dawn.webp'))}" alt="Dawn over the Crossroads" />
        <div class="victory-dawn-caption">
          ${uiIcon('sparkles')} <strong>Dawn Breaks Over the Realm</strong> · The shadow lifts from the King's Road
        </div>
      </div>
    `;

    const winEndFlipKey = isCampWin
      ? `won:camp:${s.lastCampReveal.cards.map(c => c?.uid || c?.id || '').join('|')}`
      : boss
        ? `won:boss:${boss.uid || boss.id}`
        : '';
    const shouldFlipWinEnd = Boolean(winEndFlipKey && ui.campEndFlipKey !== winEndFlipKey);

    const centerpieceHtml = isCampWin
      ? `
        ${victoryDawnHeroHtml}
        <div class="camp-end-grid" data-camp-end-flip="${esc(winEndFlipKey)}">
          ${s.lastCampReveal.cards
            .map(
              (m, idx) => `
              <div class="camp-end-card is-safe ${shouldFlipWinEnd ? 'card-just-flipped' : ''}"${shouldFlipWinEnd ? ` style="animation-delay:${idx * 90}ms"` : ''}>
                <div class="camp-end-card-inner">
                  ${renderGameCard(m, 'maiden', { mode: 'full' })}
                </div>
                <span class="camp-end-badge is-safe">${uiIcon('heart')} Safe Maiden</span>
              </div>
            `
            )
            .join('')}
        </div>
        ${statsGridHtml}
      `
      : boss
        ? `
          ${victoryDawnHeroHtml}
          <div class="victory-boss-showcase" data-camp-end-flip="${esc(winEndFlipKey)}">
            <div class="victory-slain-card-wrap ${shouldFlipWinEnd ? 'card-just-flipped' : ''}">
              ${renderGameCard(boss, 'enemy', { mode: 'full', liveHp: 0, maxHp: boss.hp })}
              <span class="victory-slain-seal">✦ Boss Slain ✦</span>
            </div>
            <div class="victory-stats-col">
              ${statsGridHtml}
              <div class="rule-block" style="margin:0">
                <div class="rule-block-label">Chronicle Record</div>
                <div>${esc(s.endReason)}</div>
              </div>
            </div>
          </div>
        `
        : `${victoryDawnHeroHtml}${statsGridHtml}`;

    return `
      <div id="victory-banner-modal" class="modal-backdrop victory-banner-backdrop" data-action="dismiss-victory-banner">
        <div class="modal-card modal-card-wide victory-banner-card">
          <div class="victory-banner-scroll">
            <div class="victory-banner-hero">
              <div class="victory-banner-eyebrow">${esc(eyebrow)}</div>
              <h2 class="victory-banner-title">Victory!</h2>
              <p class="victory-banner-subtitle">${esc(subtitle)}</p>
            </div>
            <div class="victory-banner-body">
              ${centerpieceHtml}
              <div>
                <div class="victory-party-head">${uiIcon('crown')} Victorious Party</div>
                <div class="victory-party-grid">
                  ${s.players
                    .map(pl => {
                      const clsName = pl.classId && CLASS_BY_ID[pl.classId] ? CLASS_BY_ID[pl.classId].name : 'Adventurer';
                      return `
                        <div class="victory-hero-card">
                          <div class="victory-hero-top">
                            <img src="${artUrl(pl.portrait)}" alt="${esc(pl.name)}" />
                            <div>
                              <div class="victory-hero-name">${esc(pl.name)}${pl.index === myIdx ? ' (You)' : ''}</div>
                              <div class="victory-hero-class">${esc(clsName)}</div>
                            </div>
                          </div>
                          <div class="victory-hero-meta">
                            ${uiIcon('heart')} ${pl.hp}/${pl.maxHp} HP · ${statusBadge(pl.alignment)}<br/>
                            ${uiIcon('sword')} ${esc(pl.equipment ? pl.equipment.name : 'No Gear')} · ${uiIcon('maiden')} ${esc(pl.companion ? pl.companion.name : 'No Companion')}
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            </div>
          </div>
          <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm" data-action="open-feedback">${uiIcon('feedback')} Feedback</button>
            <button type="button" class="btn btn-sm" data-action="dismiss-victory-banner">View Final Board</button>
            <button type="button" class="btn btn-primary btn-sm" data-action="open-setup">Play Again ${uiIcon('play')}</button>
          </div>
        </div>
      </div>
    `;
  }

  // 1c. Grand Defeat End Screen Modal (appears right after the 3-boss "AT LAST… WE ARE ONE." scene!)
  if (
    s.status === 'lost' &&
    ui.defeatSceneCompleted &&
    !ui.defeatBannerDismissed &&
    !ui.activeModal &&
    !ui.storyScene
  ) {
    const rev = s.lastCampReveal;
    const isCampLoss = Boolean(rev?.endedGame && rev?.cards?.length > 0);
    const isConvergenceLoss = (s.escapedBosses || []).length >= 3;

    const eyebrow = isCampLoss
      ? `${uiIcon('dreadwood')} Camp Infiltrated · ${rev.witchCount} Witches Revealed`
      : isConvergenceLoss
        ? `${uiIcon('dreadwood')} The Convergence Is Complete · 3/3 Bosses`
        : `${uiIcon('dreadwood')} The Road Runs Dry`;

    const subtitle = isCampLoss
      ? `${rev.witchCount} Witches hid among your 4 Camp Maidens, sabotaging the party from within so the Bosses could converge unchecked.`
      : isConvergenceLoss
        ? 'All three Bosses escaped unchecked and united into one — the old world is washed away.'
        : 'The Path Deck and all Adventurers\' hands ran dry before a Boss could be felled or 4 safe Maidens rescued, leaving The Convergence unopposed.';

    const causeTitle = isCampLoss
      ? 'Why You Lost — Witches in Camp'
      : isConvergenceLoss
        ? 'Why You Lost — 3 Bosses Converged'
        : 'Why You Lost — Out of Path Cards';

    const causeDetail = isCampLoss
      ? `When Camp reached 4 cards, ${rev.witchCount} Witches were revealed (2 or more Witches at 4 Camp cards triggers an immediate Defeat). Use Peek effects (Seeker's Lantern, Premonition, Fortuneteller, Magic Tower, Back Alley) and Purge effects (Chapel, Inquisition) to expose and banish Witches before Camp fills.`
      : isConvergenceLoss
        ? `Whenever a Boss card is discarded unchecked — on an unchosen road, a wiped battle, or a Knocked Out player's hand — it joins The Convergence. Once all 3 Bosses converge, the party loses.`
        : `Every Path card in the deck and in all four hands was spent without felling a Boss or securing 4 safe Maidens in Camp. With no road left to stop them, the Bosses completed The Convergence.`;

    const statusBadge = al =>
      al >= 3 ? `${uiIcon('blessed')} 2 Grace` : al <= 1 ? `${uiIcon('cursed')} 0 Grace` : '✦ 1 Grace';

    const statsGridHtml = `
      <div class="victory-stats-row">
        <div class="victory-stat-tile">
          <div class="victory-stat-val">${s.turnNumber}</div>
          <div class="victory-stat-lbl">Rounds</div>
        </div>
        <div class="victory-stat-tile">
          <div class="victory-stat-val">${s.camp.length}/4</div>
          <div class="victory-stat-lbl">Camp Maidens</div>
        </div>
        <div class="victory-stat-tile">
          <div class="victory-stat-val">${s.escapedBosses.length}/3</div>
          <div class="victory-stat-lbl">Convergence</div>
        </div>
      </div>
    `;

    const bossTrioHtml = `
      <div class="defeat-convergence-hero">
        <img class="defeat-convergence-img" src="${esc(artUrl('assets/art/enemies/convergence_one.webp'))}" alt="The Convergence" />
        <div class="defeat-convergence-caption">
          <strong>The Convergence</strong> · Gilded Tyrant · Infinite Purity · Abyssal Fiend
        </div>
      </div>
    `;

    const lossEndFlipKey = isCampLoss
      ? `lost:camp:${rev.cards.map(c => c?.uid || c?.id || '').join('|')}`
      : '';
    const shouldFlipLossEnd = Boolean(lossEndFlipKey && ui.campEndFlipKey !== lossEndFlipKey);

    const centerpieceHtml = isCampLoss
      ? `
        <div class="camp-end-grid" data-camp-end-flip="${esc(lossEndFlipKey)}">
          ${rev.cards
            .map(
              (m, idx) => `
                <div class="camp-end-card ${m.isWitch ? 'is-witch' : 'is-safe'} ${shouldFlipLossEnd ? 'card-just-flipped' : ''}"${shouldFlipLossEnd ? ` style="animation-delay:${idx * 90}ms"` : ''}>
                  <div class="camp-end-card-inner">
                    ${renderGameCard(m, 'maiden', { mode: 'full' })}
                  </div>
                  <span class="camp-end-badge ${m.isWitch ? 'is-witch' : 'is-safe'}">
                    ${m.isWitch ? `${uiIcon('danger')} WITCH!` : `${uiIcon('heart')} Safe Maiden`}
                  </span>
                </div>
              `
            )
            .join('')}
        </div>
      `
      : bossTrioHtml;

    return `
      <div id="defeat-banner-modal" class="modal-backdrop defeat-banner-backdrop" data-action="dismiss-defeat-banner">
        <div class="modal-card modal-card-wide defeat-banner-card">
          <div class="victory-banner-scroll">
            <div class="defeat-banner-hero">
              <div class="defeat-banner-eyebrow">${eyebrow}</div>
              <h2 class="defeat-banner-title">Defeat</h2>
              <p class="defeat-banner-subtitle">${esc(subtitle)}</p>
            </div>
            <div class="defeat-banner-body">
              ${centerpieceHtml}
              <div class="defeat-cause-box">
                <div class="defeat-cause-label">${esc(causeTitle)}</div>
                <div>${esc(causeDetail)}</div>
              </div>
              ${statsGridHtml}
              <div>
                <div class="victory-party-head">${uiIcon('sword')} Fallen Party</div>
                <div class="victory-party-grid">
                  ${s.players
                    .map(pl => {
                      const clsName = pl.classId && CLASS_BY_ID[pl.classId] ? CLASS_BY_ID[pl.classId].name : 'Adventurer';
                      return `
                        <div class="victory-hero-card">
                          <div class="victory-hero-top">
                            <img src="${artUrl(pl.portrait)}" alt="${esc(pl.name)}" />
                            <div>
                              <div class="victory-hero-name">${esc(pl.name)}${pl.index === myIdx ? ' (You)' : ''}</div>
                              <div class="victory-hero-class">${esc(clsName)}</div>
                            </div>
                          </div>
                          <div class="victory-hero-meta">
                            ${uiIcon('heart')} ${pl.hp}/${pl.maxHp} HP · ${statusBadge(pl.alignment)}<br/>
                            ${uiIcon('sword')} ${esc(pl.equipment ? pl.equipment.name : 'No Gear')} · ${uiIcon('maiden')} ${esc(pl.companion ? pl.companion.name : 'No Companion')}
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            </div>
          </div>
          <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm" data-action="open-feedback">${uiIcon('feedback')} Feedback</button>
            <button type="button" class="btn btn-sm" data-action="dismiss-defeat-banner">View Final Board</button>
            <button type="button" class="btn btn-primary btn-sm" data-action="open-setup">Play Again ${uiIcon('play')}</button>
          </div>
        </div>
      </div>
    `;
  }

  // 1.75. Class-Steal Confirmation Warning Modal
  if (ui.pendingClassStealConfirm) {
    const info = ui.pendingClassStealConfirm;
    const isFlippedFace = info.victimClass && info.victimClass.id !== info.targetClass.id;
    return `
      <div class="modal-backdrop" data-action="cancel-class-steal">
        <div class="modal-card modal-steal-warn" style="max-width:580px">
          <div class="modal-header modal-header-warn">
            <h2>⚠ Steal Class from ${esc(info.victimName)}?</h2>
          </div>
          <div class="modal-body">
            <p class="prompt-subtitle" style="margin-bottom:10px">
              Class cards are <strong>unique double-sided cards</strong>.
              Equipping <strong style="color:var(--brass-bright)">${esc(info.targetClass.name)}</strong> will take
              <strong style="color:#ff9b9b">${esc(info.victimClass?.name || info.targetClass.name)}</strong>${isFlippedFace ? ' (the opposite side of the same card)' : ''} away from
              <strong>${esc(info.victimName)}</strong>, leaving them <strong>Classless</strong>!
            </p>
            <div class="steal-compare-row">
              <div class="steal-compare-col">
                <div class="steal-compare-label is-victim">${esc(info.victimName)} Loses</div>
                <div class="steal-compare-card">
                  ${renderGameCard(info.victimClass || info.targetClass, 'class', { mode: 'full' })}
                </div>
              </div>
              <div class="steal-compare-arrow">➜</div>
              <div class="steal-compare-col">
                <div class="steal-compare-label is-gain">You Equip</div>
                <div class="steal-compare-card">
                  ${renderGameCard(info.targetClass, 'class', { mode: 'full' })}
                </div>
              </div>
            </div>
          </div>
          <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="btn btn-sm" data-action="cancel-class-steal">Cancel</button>
            <button type="button" class="btn btn-sm btn-danger" data-action="confirm-class-steal">Steal Class Anyway</button>
          </div>
        </div>
      </div>
    `;
  }

  // 1.8. Card Inspector Modal (renders above event prompts & modals so preview cards can be inspected cleanly)
  if (ui.inspectedCard) {
    const { card, kind } = ui.inspectedCard;
    const blocks = [];
    if (kind === 'enemy') {
      blocks.push(['Stats (Spreadsheet)', `HP: ${card.hp} · Danger: ${card.danger} Red ${card.danger === 1 ? 'Die' : 'Dice'} · Maidens: ${card.maidens} · Treasures: ${card.treasures}`]);
      if (card.lightEffect) blocks.push(["👑 King's Road", card.lightEffect]);
      if (card.darkEffect) blocks.push(['💀 Dreadwood', card.darkEffect]);
      if (card.special) blocks.push(['Special Rules', card.special]);
    } else if (kind === 'event') {
      if (card.lightEffect) blocks.push(["👑 King's Road", card.lightEffect]);
      if (card.darkEffect) blocks.push(['💀 Dreadwood', card.darkEffect]);
      if (card.effect) blocks.push(['Event Effect', card.effect]);
    } else if (kind === 'maiden') {
      blocks.push(['Type', card.isWitch ? 'WITCH (Dangerous in Camp!)' : 'Maiden (Safe for Camp)']);
      blocks.push(['Instant Play Effect', card.playEffect]);
      blocks.push(['Companion Effect', card.companionEffect]);
    } else if (kind === 'treasure') {
      blocks.push(['Type', card.type]);
      if (card.effect) blocks.push(['Effect', card.effect]);
    } else if (kind === 'class') {
      const other = CLASS_BY_ID[card.flipTo];
      blocks.push(['Effect 1', card.effect1]);
      if (card.effect2) blocks.push(['Effect 2', card.effect2]);
      if (card.condition) blocks.push(['Flip Condition', card.condition]);
      if (other) blocks.push(['Opposite Side', `${other.name}: ${other.effect1} ${other.effect2}`]);
    } else if (kind === 'background') {
      blocks.push(['Base Bonus', '+1 Black die to all attack rolls.']);
      blocks.push(['Once-Per-Game Ability', card.ability]);
    }

    return `
      <div class="modal-backdrop" data-action="close-inspector">
        <div class="modal-card" style="max-width:680px">
          <div class="modal-header">
            <h2>${esc(card.name)}</h2>
            <button class="btn btn-sm" data-action="close-inspector">Close ✕</button>
          </div>
          <div class="modal-body">
            <div class="inspector-grid">
              <div class="inspector-card-live">
                ${renderGameCard(card, kind, { mode: 'full' })}
              </div>
              <div>
                <div style="font-size:11px;color:var(--brass);margin-bottom:8px;font-weight:600">
                  Authoritative Rules (Master Spreadsheet)
                </div>
                ${blocks
                  .map(
                    ([label, val]) => `
                    <div class="rule-block">
                      <div class="rule-block-label">${esc(label)}</div>
                      <div class="pm-band-dark" style="background:transparent;border:none;padding:0;color:var(--text-main)">${formatCardRulesHtml(val)}</div>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // 2. Human Pending Prompt (Event / Alignment / Reward choice — ONLY for the seat being prompted!)
  if (s.pendingPrompt && s.pendingPrompt.playerIndex === myIdx && !s.players[myIdx].isBot && s.pendingPrompt.options?.length > 0) {
    // Let a newly revealed Path card finish its 3D flip on the board before the modal backdrop covers it
    if (isPromptHeldForFlip()) {
      return '';
    }
    // Council resolves directly on the live tabletop without blocking the board
    if (isMyCouncilPrompt(s)) {
      return '';
    }

    const pr = s.pendingPrompt;
    const me = s.players[myIdx];

    if (ui.peekBoardFromPrompt) {
      return `
        <div class="prompt-peek-dock">
          <span class="prompt-peek-text"><strong>${esc(pr.title)}</strong> · Inspecting board</span>
          <button id="btn-resume-prompt" type="button" class="btn btn-primary btn-sm" data-action="toggle-prompt-peek">Resume Choice ▴</button>
        </div>
      `;
    }

    const resolvePromptCard = opt => {
      if (!opt || !opt.id) return null;
      // Traveling Merchant wares
      if (pr.eventId === 'traveling_merchant_light' && opt.id.startsWith('buy_')) {
        const idx = Number(opt.id.slice(4));
        const card = pr.extra?.peeked?.[idx];
        if (card && !card.hidden) {
          return { card, kind: 'treasure', badge: 'Buy · 1 Treasure' };
        }
      }
      // Class Trainer choices (Barracks, Chapel, Magic Tower, Dark Shrine, Back Alley)
      if (opt.id.startsWith('class_')) {
        const [base, suffix] = opt.id.split('__');
        const cid = base.slice('class_'.length);
        const clsCard = CLASS_BY_ID[cid];
        if (clsCard) {
          let badge = 'Equip Class';
          if (pr.eventId === 'barracks' || pr.eventId === 'back_alley') badge = 'Equip · Free';
          else if (pr.eventId === 'chapel' || pr.eventId === 'magic_tower') badge = '1 Treasure';
          else if (pr.eventId === 'dark_shrine') {
            badge = cid === 'knight' ? '2 Grace · Free' : suffix === 'comp' ? 'Sacrifice Companion · Lose All Grace' : 'Sacrifice Maiden · Lose All Grace';
          }
          const myClsDef = me.classId ? CLASS_BY_ID[me.classId] : null;
          const currentClassKind =
            me.classId === cid
              ? 'exact'
              : myClsDef && clsCard.pairKey && myClsDef.pairKey === clsCard.pairKey
                ? 'flip'
                : null;
          if (currentClassKind === 'exact') {
            badge = 'Already Equipped';
          } else if (currentClassKind === 'flip') {
            badge = `Flip to ${clsCard.name}`;
          }
          const stealInfo = findClassStealVictim(s, myIdx, opt.id);
          const stealWarn = stealInfo
            ? `⚠ Steals from ${stealInfo.victimName} (${stealInfo.victimClass?.name || clsCard.name})`
            : null;
          return { card: clsCard, kind: 'class', badge, stealWarn, currentClassKind };
        }
      }
      // Chapel purge held Maiden or revealed Camp Maiden
      if (pr.eventId === 'chapel' && opt.id === 'purge_maiden' && me.maidenHand[0] && !me.maidenHand[0].hidden) {
        return { card: me.maidenHand[0], kind: 'maiden', badge: 'Purge Hand · 1 Treasure' };
      }
      if (pr.eventId === 'chapel' && opt.id.startsWith('purge_camp_')) {
        const idx = Number(opt.id.slice('purge_camp_'.length));
        const m = s.camp[idx];
        if (m && m.faceUpInCamp && !m.hidden) {
          return { card: m, kind: 'maiden', badge: `Purge Camp #${idx + 1} · 1 Tr` };
        }
      }
      if (pr.eventId === 'inquisition_purge' && opt.id.startsWith('camp_')) {
        const idx = Number(opt.id.slice('camp_'.length));
        const m = s.camp[idx];
        if (m && m.faceUpInCamp && !m.hidden) {
          return {
            card: m,
            kind: 'maiden',
            badge: m.isWitch ? `Camp #${idx + 1} · ⚠ WITCH (+1 Grace)` : `Camp #${idx + 1} · Innocent (-1 Grace)`,
          };
        }
      }
      // Gift item pick
      if (pr.eventId === 'gift_pick_item' || pr.eventId === 'gift_direct') {
        if (opt.id === 'equip' && me.equipment && !me.equipment.hidden) {
          return { card: me.equipment, kind: 'treasure', badge: 'Give Equipped' };
        }
        if (opt.id.startsWith('hand_')) {
          const uid = opt.id.slice('hand_'.length);
          const item = me.treasureHand.find(t => t.uid === uid);
          if (item && !item.hidden) {
            return { card: item, kind: 'treasure', badge: 'Give from Hand' };
          }
        }
      }
      return null;
    };

    const cardChoices = [];
    const textChoices = [];
    ui.promptCardInspectMap = {};
    if (pr.card) {
      ui.promptCardInspectMap.__event__ = { card: pr.card, kind: pr.card?.cardType || 'event' };
    }
    for (const o of pr.options) {
      const resolved = resolvePromptCard(o);
      if (resolved) {
        ui.promptCardInspectMap[o.id] = { card: resolved.card, kind: resolved.kind };
        cardChoices.push({ opt: o, ...resolved });
      } else {
        textChoices.push(o);
      }
    }

    const hasCardChoices = cardChoices.length > 0;
    const isWideCardPicker = cardChoices.length >= 3;
    const payableTreasures = getPayableTreasures(me);
    const hasShopPayOptions = pr.options.some(o => o.requiresTreasurePay) && payableTreasures.length > 0;
    const validSelectedPay =
      hasShopPayOptions && ui.selectedShopPaymentUid
        ? payableTreasures.find(t => t.uid === ui.selectedShopPaymentUid) || null
        : null;
    const activePayment = hasShopPayOptions
      ? payableTreasures.length === 1
        ? payableTreasures[0]
        : validSelectedPay
      : null;

    const shopPayTrayHtml = hasShopPayOptions
      ? `
        <div class="shop-pay-tray ${ui.shopNeedsPaymentPick ? 'needs-pick' : ''}" data-shop-pay-tray="1">
          <div class="shop-pay-tray-head">
            <span class="shop-pay-tray-title">🪙 Your Treasures to Pay</span>
            <span class="shop-pay-tray-hint">
              ${
                ui.shopNeedsPaymentPick
                  ? 'Drag a Treasure onto the item or class you want — or click one below to choose it first!'
                  : activePayment && payableTreasures.length > 1
                    ? `Drag onto any option above, or click a button to pay with ${esc(activePayment.name)}`
                    : 'Drag a Treasure onto an item or class above to buy it'
              }
            </span>
          </div>
          <div class="shop-pay-cards">
            ${me.treasureHand
              .map(t => {
                const isPayable = !t.cannotPay && !t.cannotSpend;
                const isSelected = Boolean(isPayable && activePayment && activePayment.uid === t.uid && payableTreasures.length > 1);
                const isDraggingThis = Boolean(ui.dragState?.active && ui.dragState.dragKind === 'shop_pay' && ui.dragState.uid === t.uid);
                const pillText = !isPayable
                  ? '🚫 Cannot Pay'
                  : isSelected
                    ? '✓ Selected · Drag'
                    : '✋ Drag to Pay';
                return `
                  <div class="shop-pay-card ${isPayable ? 'is-payable' : 'is-unpayable'} ${isSelected ? 'is-selected' : ''} ${isDraggingThis ? 'dragging-source' : ''}"
                       ${isPayable ? `data-drag-kind="shop_pay" data-drag-uid="${esc(t.uid)}" data-action="select-shop-payment" data-uid="${esc(t.uid)}"` : ''}
                       title="${esc(isPayable ? `Drag ${t.name} onto an item or class above (or click to select)` : `${t.name} cannot be spent as Treasure`)}">
                    <div class="shop-pay-card-art">
                      ${renderGameCard(t, 'treasure', { mode: 'compact' })}
                    </div>
                    <span class="shop-pay-card-pill">${pillText}</span>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      : '';

    const paidTextChoices = hasShopPayOptions ? textChoices.filter(o => o.requiresTreasurePay) : [];
    const otherTextChoices = hasShopPayOptions ? textChoices.filter(o => !o.requiresTreasurePay) : textChoices;
    const renderTextOptionBtn = o => {
      const isPayDrop = Boolean(o.requiresTreasurePay && hasShopPayOptions);
      return `
        <button class="prompt-option-btn" data-action="resolve-prompt" data-option="${esc(o.id)}" ${isPayDrop ? `data-shop-drop-option="${esc(o.id)}"` : ''}>
          <strong>${esc(o.label)}</strong>
          <span>${esc(isPayDrop && activePayment && payableTreasures.length > 1 ? `Pays ${activePayment.name} · ${o.desc}` : o.desc)}</span>
        </button>
      `;
    };

    return `
      <div class="modal-backdrop">
        <div class="modal-card ${hasCardChoices || hasShopPayOptions ? 'modal-card-wide' : ''}">
          <div class="modal-header">
            <h2>${esc(pr.title)}</h2>
            <button id="btn-peek-board" type="button" class="btn btn-xs modal-peek-btn" data-action="toggle-prompt-peek" title="Temporarily hide this window to inspect the board">👁 Peek Board</button>
          </div>
          <div class="modal-body">
            <div class="prompt-layout ${isWideCardPicker ? 'prompt-layout-stacked' : ''}">
              ${
                pr.card
                  ? `<div class="prompt-card-live is-clickable-inspect ${isWideCardPicker ? 'prompt-card-mini-header' : ''}" data-action="inspect-prompt-card" data-option="__event__" title="Click to inspect ${esc(pr.card.name)}">
                      ${renderGameCard(pr.card, pr.card?.cardType, { mode: isWideCardPicker ? 'compact' : 'full' })}
                    </div>`
                  : ''
              }
              <div class="prompt-choice-col">
                <p class="prompt-subtitle">${esc(pr.subtitle)}</p>
                ${
                  hasCardChoices
                    ? `<div class="prompt-card-grid">
                        ${cardChoices
                          .map(({ opt, card, kind, badge, stealWarn, currentClassKind }) => {
                            const isPayDrop = Boolean(opt.requiresTreasurePay && hasShopPayOptions);
                            const dropBannerText =
                              kind === 'class'
                                ? 'Drop to Train!'
                                : kind === 'maiden'
                                  ? 'Drop to Purge!'
                                  : 'Drop to Buy!';
                            const tagLabel =
                              currentClassKind === 'exact'
                                ? '✓ Already Equipped'
                                : isPayDrop && activePayment && payableTreasures.length > 1
                                  ? `Pay ${activePayment.name}`
                                  : badge;
                            const currentClassRibbon =
                              currentClassKind === 'exact'
                                ? '<span class="current-class-ribbon">✓ Current Class</span>'
                                : currentClassKind === 'flip'
                                  ? '<span class="current-class-ribbon is-flip-side">↻ Flip Side of Your Class</span>'
                                  : '';
                            return `
                              <div class="prompt-card-choice is-split-choice ${stealWarn ? 'is-steal-warning' : ''} ${currentClassKind ? 'is-current-class' : ''}"
                                   ${isPayDrop ? `data-shop-drop-option="${esc(opt.id)}"` : ''}>
                                ${stealWarn ? `<span class="steal-warn-ribbon">${esc(stealWarn)}</span>` : ''}
                                ${currentClassRibbon}
                                ${isPayDrop ? `<div class="shop-drop-banner">${esc(dropBannerText)}</div>` : ''}
                                <button type="button" class="prompt-card-inspect-btn" data-action="inspect-prompt-card" data-option="${esc(opt.id)}" title="Click to inspect ${esc(card.name)}">
                                  <div class="prompt-card-choice-inner">
                                    ${renderGameCard(card, kind, { mode: 'full' })}
                                  </div>
                                  <span class="prompt-card-inspect-hint">🔍 Inspect</span>
                                </button>
                                <button type="button" class="prompt-card-action-tag ${stealWarn ? 'is-warn' : ''} ${currentClassKind === 'exact' ? 'is-current' : ''}" data-action="resolve-prompt" data-option="${esc(opt.id)}" title="${esc(stealWarn ? `${stealWarn} — ${opt.desc}` : currentClassKind === 'exact' ? `You already have ${card.name} equipped — ${opt.desc}` : `${opt.label} — ${opt.desc}`)}">${esc(tagLabel)}</button>
                              </div>
                            `;
                          })
                          .join('')}
                      </div>`
                    : ''
                }
                ${
                  paidTextChoices.length > 0
                    ? `<div class="prompt-options ${hasCardChoices ? 'prompt-options-secondary' : ''}">
                        ${paidTextChoices.map(renderTextOptionBtn).join('')}
                      </div>`
                    : ''
                }
                ${shopPayTrayHtml}
                ${
                  otherTextChoices.length > 0
                    ? `<div class="prompt-options ${hasCardChoices || hasShopPayOptions ? 'prompt-options-secondary' : ''}">
                        ${otherTextChoices.map(renderTextOptionBtn).join('')}
                      </div>`
                    : ''
                }
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // 3. Background Confirm / Heal Target / Smoke Bomb / Astrologist / Evasive Modals
  if (ui.activeModal === 'bg_confirm') {
    const me = s.players[myIdx];
    const bg = me?.background;
    if (!bg) return '';
    const isHeroic = bg.id === 'heroic';
    const isAntihero = bg.id === 'antihero';
    const isFirebrand = bg.id === 'firebrand';
    const curGrace = Math.max(0, Math.min(2, me.alignment - 1));
    const nextGrace = Math.min(2, curGrace + 2);
    const heroicAtMax = isHeroic && me.alignment >= 3;
    const isPostRollBattle = s.phase === 'battle' && s.battle?.substep === 'post_roll' && s.battle?.lastRoll?.playerIndex === myIdx;

    let previewLine = bg.ability;
    let extraNote = '';
    if (isHeroic) {
      if (heroicAtMax) {
        previewLine = 'You are already at Max Grace (2/2)! Save Heroic for when you drop to 0 or 1 Grace.';
      } else {
        previewLine = `Grace: ${curGrace}/2 → ${nextGrace}/2 (Max Grace — grants +1 Amber die on future rolls).`;
        if (curGrace === 1) {
          extraNote = 'Note: Grace caps at 2/2, so activating from 1 Grace raises you to 2/2 (+1 net).';
        }
        if (isPostRollBattle) {
          extraNote = `${extraNote ? `${extraNote} ` : ''}You already rolled this turn — the +1 Amber die applies to your next roll.`;
        }
      }
    } else if (isAntihero) {
      previewLine = '+3 Purple dice added to your next attack roll.';
    } else if (isFirebrand) {
      previewLine = '+3 Amber dice added to your next attack roll.';
    }

    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card" style="max-width:430px">
          <div class="modal-header"><h2>✦ ${esc(bg.name)} Background</h2></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:10px">
            <div style="font-size:13px;color:var(--text-dim)">${esc(bg.ability)}</div>
            <div style="padding:10px 12px;border-radius:8px;background:rgba(240,204,128,0.10);border:1px solid rgba(240,204,128,0.34);font-size:13px;color:#fae9c2;line-height:1.4">
              <strong>${esc(previewLine)}</strong>
              ${extraNote ? `<div style="margin-top:6px;font-size:11.5px;color:var(--text-dim)">${esc(extraNote)}</div>` : ''}
            </div>
          </div>
          <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="btn btn-sm" data-action="close-modal">Cancel</button>
            ${
              !heroicAtMax && !bg.used
                ? `<button type="button" class="btn btn-sm btn-primary" data-action="confirm-instant-background">Use ${esc(bg.name)} (Once/Game)</button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
  }

  if (ui.activeModal === 'heal_target') {
    const { source, uid } = ui.pendingItemAction || {};
    const isBless = false;
    const modalTitle =
      source === 'red_mage'
        ? 'Graceweaver — Choose Player to Heal (+2 HP)'
        : 'Choose Player to Heal';
    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card" style="max-width:460px">
          <div class="modal-header"><h2>${esc(modalTitle)}</h2></div>
          <div class="modal-body">
            <div class="prompt-options">
              ${s.players
                .map(pl => {
                  const sub =
                    source === 'red_mage'
                      ? 'Spend 1 Grace → Restore 2 HP'
                      : 'Restore HP';
                  return `
                  <button class="prompt-option-btn" data-action="confirm-heal-target" data-target="${pl.index}" data-source="${esc(source)}" data-uid="${esc(uid || '')}">
                    <strong>${esc(pl.name)} (${isBless ? statusLabel(pl.alignment) : `${pl.hp}/${pl.maxHp} HP`})</strong>
                    <span>${esc(sub)}</span>
                  </button>
                `;
                })
                .join('')}
            </div>
          </div>
          <div class="modal-footer"><button class="btn btn-sm" data-action="close-modal">Cancel</button></div>
        </div>
      </div>
    `;
  }

  if (ui.activeModal === 'smoke_bomb') {
    const { uid } = ui.pendingItemAction || {};
    const order = s.players.map((_, off) => s.players[(s.leaderIndex + off) % s.players.length]);
    const maidenRecip = order.filter(pl => pl.maidenHand.length < 1).sort((a, b) => a.maidenHand.length - b.maidenHand.length)[0] || null;
    const treasureRecip = order
      .map(pl => ({ pl, cnt: pl.index === myIdx ? Math.max(0, pl.treasureHand.length - 1) : pl.treasureHand.length }))
      .filter(x => x.cnt < 2)
      .sort((a, b) => a.cnt - b.cnt)[0]?.pl || null;
    const maidenDeckEmpty = (s.maidenDeck?.length || 0) === 0;
    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card" style="max-width:440px">
          <div class="modal-header"><h2>Smoke Bomb — Choose Reward</h2></div>
          <div class="modal-body">
            <div class="prompt-options">
              <button class="prompt-option-btn" data-action="confirm-smoke-bomb" data-reward="maiden" data-uid="${esc(uid)}" ${maidenDeckEmpty ? 'disabled' : ''}>
                <strong>Reward 1 Maiden${maidenDeckEmpty ? ' (Empty)' : ''}</strong>
                <span>${
                  maidenDeckEmpty
                    ? 'Maiden Deck is empty — no Maidens remain to draw.'
                    : maidenRecip
                      ? `End encounter — ${esc(maidenRecip.name)} receives 1 Maiden.`
                      : 'End encounter — ⚠ All Maiden hands are full (1/1); Maiden goes face down into Camp.'
                }</span>
              </button>
              <button class="prompt-option-btn" data-action="confirm-smoke-bomb" data-reward="treasure" data-uid="${esc(uid)}">
                <strong>Reward 1 Treasure</strong>
                <span>${
                  treasureRecip
                    ? `End encounter — ${esc(treasureRecip.name)} receives 1 Treasure.`
                    : 'End encounter — all Treasure hands are full; Treasure is discarded.'
                }</span>
              </button>
            </div>
          </div>
          <div class="modal-footer"><button class="btn btn-sm" data-action="close-modal">Cancel</button></div>
        </div>
      </div>
    `;
  }

  if (ui.activeModal === 'loaded_die') {
    const dice = s.battle?.lastRoll?.dice || [];
    const selIdx =
      ui.loadedDieSelectedIndex !== null && dice[ui.loadedDieSelectedIndex] ? ui.loadedDieSelectedIndex : 0;
    const selDie = dice[selIdx];
    const legalFaces = [...new Set(DICE_DEFS[selDie?.color]?.faces || ['hit', 'block', 'blank'])];
    const faceLabel = {
      hit: '⚔ HIT',
      block: '🛡 BLOCK',
      blank: '· BLANK',
      injury: '✕ 1× CLAW',
      injury2: '✕✕ 2× CLAW',
    };
    const faceMeta = {
      hit: { cls: 'btn-primary', label: 'Set to HIT ⚔' },
      block: { cls: 'btn-emerald', label: 'Set to BLOCK 🛡' },
      blank: { cls: '', label: 'Set to BLANK ·' },
      injury: { cls: 'btn-danger', label: 'Set to 1× CLAW' },
      injury2: { cls: 'btn-danger', label: 'Set to 2× CLAW' },
    };
    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card" style="max-width:480px">
          <div class="modal-header">
            <h2>🎲 Loaded Die — Change 1 Rolled Die</h2>
            <button class="btn btn-sm" data-action="close-modal">Cancel</button>
          </div>
          <div class="modal-body">
            <p style="font-size:12px;color:var(--text-muted);margin:0 0 10px">1. Choose a rolled die:</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
              ${dice
                .map((d, idx) => {
                  const def = DICE_DEFS[d.color] || DICE_DEFS.black;
                  const isSel = idx === selIdx;
                  return `
                    <button type="button"
                            class="btn btn-sm"
                            data-action="pick-loaded-die-modal"
                            data-index="${idx}"
                            style="background:${def.color};color:${def.textColor};border:2px solid ${isSel ? '#ffe28a' : 'rgba(255,255,255,0.22)'};box-shadow:${isSel ? '0 0 0 2px rgba(255,226,138,0.45),0 4px 12px rgba(0,0,0,0.5)' : 'none'}">
                      #${idx + 1} ${esc(def.name)} · ${esc(faceLabel[d.face] || d.face)}
                    </button>
                  `;
                })
                .join('')}
            </div>
            ${
              selDie
                ? `
                  <p style="font-size:12px;color:var(--text-muted);margin:0 0 8px">2. Set <strong>#${selIdx + 1} ${esc(DICE_DEFS[selDie.color]?.name || '')}</strong> die to:</p>
                  <div style="display:flex;gap:8px;flex-wrap:wrap">
                    ${legalFaces
                      .map(f => {
                        const m = faceMeta[f] || { cls: '', label: f };
                        return `<button type="button" class="btn btn-sm ${m.cls}" data-action="apply-loaded-die" data-index="${selIdx}" data-face="${f}">${m.label}</button>`;
                      })
                      .join('')}
                  </div>
                `
                : `<p style="font-size:12px;color:var(--crimson-bright)">No rolled dice available to modify.</p>`
            }
          </div>
          <div class="modal-footer"><button class="btn btn-sm" data-action="close-modal">Cancel</button></div>
        </div>
      </div>
    `;
  }

  if (ui.activeModal === 'astrologist') {
    const me = s.players[myIdx];
    const items = [
      ...me.maidenHand.map(c => ({ handType: 'maiden', kind: 'maiden', card: c, uid: c.uid, tag: 'Maiden' })),
      ...me.treasureHand.map(c => ({ handType: 'treasure', kind: 'treasure', card: c, uid: c.uid, tag: 'Treasure' })),
      ...me.pathHand.map(c => ({ handType: 'path', kind: c.cardType || 'event', card: c, uid: c.uid, tag: 'Path' })),
    ];
    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card ${items.length > 0 ? 'modal-card-wide' : ''}" style="${items.length === 0 ? 'max-width:480px' : ''}">
          <div class="modal-header"><h2>Astrologist — Purge 1 Card &amp; Peek 1</h2></div>
          <div class="modal-body">
            <p class="prompt-subtitle">Click a card from your hand to <strong>Purge</strong> (discard ignoring all penalties), then <strong>Peek</strong> 1 face-down card on the Path or in Camp.</p>
            ${
              items.length > 0
                ? `<div class="prompt-card-grid">
                    ${items
                      .map(
                        it => `
                        <button type="button" class="prompt-card-choice" data-action="confirm-astrologist" data-handtype="${it.handType}" data-uid="${esc(it.uid)}" title="Purge ${esc(it.card.name)} (ignoring penalties)">
                          <div class="prompt-card-choice-inner">
                            ${renderGameCard(it.card, it.kind, { mode: 'full' })}
                          </div>
                          <span class="prompt-card-action-tag">Purge ${esc(it.tag)}</span>
                        </button>
                      `
                      )
                      .join('')}
                  </div>`
                : `<div class="prompt-options">
                    <button class="prompt-option-btn" data-action="confirm-astrologist" data-handtype="none" data-uid="">
                      <strong>Skip Purge (Hand Empty) → Peek 1 Card</strong>
                      <span>Turn 1 face-down card on the Path or in Camp face up.</span>
                    </button>
                  </div>`
            }
          </div>
          <div class="modal-footer"><button class="btn btn-sm" data-action="close-modal">Cancel</button></div>
        </div>
      </div>
    `;
  }

  if (ui.activeModal === 'evasive') {
    const me = s.players[myIdx];
    const pending = s.phase === 'battle' && s.battle ? s.battle.pendingInjuries[myIdx] || 0 : 0;
    const selected = ui.evasiveSelected || [];
    const items = [
      ...me.maidenHand.map(c => ({ key: `maiden:${c.uid}`, kind: 'maiden', card: c, tag: 'Maiden' })),
      ...me.treasureHand.map(c => ({ key: `treasure:${c.uid}`, kind: 'treasure', card: c, tag: 'Treasure' })),
      ...me.pathHand.map(c => ({ key: `path:${c.uid}`, kind: c.cardType || 'event', card: c, tag: 'Path' })),
    ];
    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card ${items.length > 0 ? 'modal-card-wide' : ''}" style="${items.length === 0 ? 'max-width:480px' : ''}">
          <div class="modal-header"><h2>Evasive Background</h2></div>
          <div class="modal-body">
            <p class="prompt-subtitle">
              ${pending > 0 ? `Ignores all <strong>${pending} Pending Injur${pending === 1 ? 'y' : 'ies'}</strong> assigned to you this round!` : 'No Pending Injuries right now.'}
              Optionally click any cards below to mark them for discard:
            </p>
            ${
              items.length > 0
                ? `<div class="prompt-card-grid">
                    ${items
                      .map(it => {
                        const isOn = selected.includes(it.key);
                        return `
                          <button type="button" class="prompt-card-choice ${isOn ? 'is-marked-discard' : ''}" data-action="toggle-evasive-card" data-key="${esc(it.key)}">
                            <div class="prompt-card-choice-inner">
                              ${renderGameCard(it.card, it.kind, { mode: 'full' })}
                            </div>
                            <span class="prompt-card-action-tag ${isOn ? 'is-danger' : ''}">${isOn ? '✕ Discard' : `Keep ${it.tag}`}</span>
                          </button>
                        `;
                      })
                      .join('')}
                  </div>`
                : `<p style="font-size:12px;color:var(--text-dim)">No cards in hand to discard.</p>`
            }
          </div>
          <div class="modal-footer" style="display:flex;gap:8px;justify-content:flex-end">
            <button class="btn btn-sm" data-action="close-modal">Cancel</button>
            <button class="btn btn-sm btn-primary" data-action="confirm-evasive">
              Activate Evasive${selected.length > 0 ? ` (Discard ${selected.length})` : ' (Keep Hand)'}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // 3b. Seeker's Lantern Camp Slot Picker Modal
  if (ui.activeModal === 'lantern_target' && ui.pendingItemAction) {
    const uid = ui.pendingItemAction.uid;
    const hiddenSlots = [];
    s.camp.forEach((m, ci) => {
      if (m && !m.faceUpInCamp) hiddenSlots.push({ idx: ci, card: m });
    });
    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card" style="max-width:460px">
          <div class="modal-header">
            <h2>${uiIcon('lantern')} Seeker's Lantern — Choose Camp Card</h2>
            <button class="btn btn-sm" data-action="close-modal">Cancel ✕</button>
          </div>
          <div class="modal-body">
            <p style="font-size:12.5px;color:var(--text-muted);margin-bottom:12px">
              Select a face-down Camp card to illuminate and reveal face up to all players.
            </p>
            <div class="prompt-options">
              ${hiddenSlots
                .map(
                  sl => `
                  <button class="prompt-opt-btn" data-action="confirm-lantern-target" data-uid="${esc(uid)}" data-slot="${sl.idx}">
                    <strong>${uiIcon('camp')} Camp Slot #${sl.idx + 1} (Face-Down)</strong>
                    <span class="prompt-opt-desc">Shine Seeker's Lantern to reveal this Maiden or Witch to the party.</span>
                  </button>
                `
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // 4. Full Tabbed Card Codex Modal
  if (ui.activeModal === 'codex') {
    const tab = ui.codexTab || 'classes';
    const tabs = [
      { id: 'classes', label: `Classes (${CLASS_PAIRS.length})` },
      { id: 'enemies', label: `Enemies (${ENEMY_DEFS.length})` },
      { id: 'events', label: `Events (${EVENT_DEFS.length})` },
      { id: 'treasures', label: `Treasures (${TREASURE_DEFS.length})` },
      { id: 'maidens', label: `Maidens (${MAIDEN_DEFS.length})` },
    ];

    let tabSubtitle = '';
    let tabBodyHtml = '';
    if (tab === 'classes') {
      tabSubtitle = `${CLASS_PAIRS.length} unique double-sided Class cards (${CLASS_PAIRS.length * 2} faces). If another player gains a Class you hold, the card moves to them.`;
      tabBodyHtml = `
        <div class="codex-grid">
          ${CLASS_PAIRS.map(pair => {
            const owner = s.players.find(pl => pl.classId === pair.front.id || pl.classId === pair.back.id);
            return `
              <div class="codex-pair">
                ${[pair.front, pair.back]
                  .map(
                    face => `
                    <div class="codex-face" data-action="inspect-class-id" data-id="${face.id}">
                      <div class="codex-face-card">${renderGameCard(face, 'class', { mode: 'full' })}</div>
                      <strong>${esc(face.name)} ${owner && owner.classId === face.id ? `<span class="tag tag-leader">${esc(owner.name)}</span>` : ''}</strong>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      const catalogMap = {
        enemies: {
          defs: ENEMY_DEFS,
          kind: 'enemy',
          sub: `${ENEMY_DEFS.length} Enemy types (3 Triad Bosses + ${ENEMY_DEFS.length - 3} Road Foes). Click any card to inspect.`,
        },
        events: {
          defs: EVENT_DEFS,
          kind: 'event',
          sub: `${EVENT_DEFS.length} Event encounters across King's Road & Dreadwood. Click any card to inspect.`,
        },
        treasures: {
          defs: TREASURE_DEFS,
          kind: 'treasure',
          sub: `${TREASURE_DEFS.length} Treasures (${TREASURE_DEFS.filter(t => t.type === 'Equipment').length} Equipment · ${TREASURE_DEFS.filter(t => t.type === 'Consumable').length} Consumables). Click any card to inspect.`,
        },
        maidens: {
          defs: MAIDEN_DEFS,
          kind: 'maiden',
          sub: `${MAIDEN_DEFS.length} Maidens (${MAIDEN_DEFS.filter(m => !m.isWitch).length} Companions · ${MAIDEN_DEFS.filter(m => m.isWitch).length} Witches). Maiden Deck does not cycle.`,
        },
      };
      const entry = catalogMap[tab] || catalogMap.enemies;
      tabSubtitle = entry.sub;
      tabBodyHtml = `
        <div class="codex-deck-grid">
          ${entry.defs
            .map(
              def => `
              <div class="codex-card-tile" data-action="inspect-codex-card" data-kind="${entry.kind}" data-id="${esc(def.id)}">
                <div class="codex-face-card">${renderGameCard(def, entry.kind, { mode: 'full' })}</div>
                <div class="codex-card-caption">
                  <strong>${esc(def.name)}</strong>
                  ${(def.copies || 1) > 1 ? `<span class="codex-copy-pill">×${def.copies}</span>` : ''}
                  ${def.isBoss ? `<span class="codex-copy-pill is-boss">BOSS</span>` : ''}
                  ${def.isWitch ? `<span class="codex-copy-pill is-witch">WITCH</span>` : ''}
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      `;
    }

    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card codex-modal-card" style="max-width:980px">
          <div class="modal-header">
            <h2>${uiIcon('book')} Card Codex</h2>
            <button class="btn btn-sm" data-action="close-modal">Close ✕</button>
          </div>
          <div class="codex-tabs-bar">
            ${tabs
              .map(
                t => `
                <button type="button" class="codex-tab-btn ${tab === t.id ? 'is-active' : ''}" data-action="switch-codex-tab" data-tab="${t.id}">
                  ${esc(t.label)}
                </button>
              `
              )
              .join('')}
          </div>
          <div class="modal-body">
            <p style="color:var(--text-muted);margin-bottom:12px">${esc(tabSubtitle)}</p>
            ${tabBodyHtml}
          </div>
        </div>
      </div>
    `;
  }

  // 5b. Playtest Feedback Modal
  if (ui.activeModal === 'feedback') {
    const fd = ui.feedbackDraft;
    const ctx = buildGameFeedbackContext(
      ui.feedbackReturnTo === 'welcome' || ui.feedbackReturnTo === 'setup' ? null : s,
      mp.mode === 'solo' ? 'local' : mp.mode
    );
    const standaloneUrl = buildStandaloneFeedbackUrl(ctx);
    const configured = isFeedbackEndpointConfigured();
    const ctxPills = [
      `Mode: ${ctx.mode}`,
      ctx.roundPhase !== 'N/A' ? ctx.roundPhase : null,
      ctx.outcome !== 'N/A' ? ctx.outcome : null,
      ctx.playmat !== 'N/A' ? `Mat: ${ctx.playmat}` : null,
      ctx.device,
      `Build ${ctx.build}`,
    ].filter(Boolean);
    const statusKind =
      fd.statusKind || (!configured ? 'warn' : '');
    const statusMsg =
      fd.statusMsg ||
      (!configured
        ? 'Google Sheet webhook URL is not linked yet — once deployed, submissions save automatically. You can still use "Copy Report" now.'
        : '');
    return `
      <div id="feedback-modal" class="modal-backdrop" data-action="close-modal">
        <div class="modal-card fb-modal-card">
          <div class="modal-header">
            <h2>${uiIcon('feedback')} Send Playtest Feedback</h2>
            <button type="button" class="btn btn-sm" data-action="close-modal">Close ✕</button>
          </div>
          <div class="modal-body fb-modal-body">
            <p class="fb-modal-lead">
              Spot a bug, balance quirk, confusing rule, or mobile layout issue? Your note goes straight to the playtest sheet.
            </p>

            <div class="fb-modal-field">
              <label>Category</label>
              <div class="fb-modal-chips" role="radiogroup" aria-label="Feedback category">
                ${FEEDBACK_CATEGORIES.map(
                  c =>
                    `<button type="button" class="fb-modal-chip ${fd.category === c.id ? 'is-active' : ''}" data-action="fb-select-cat" data-cat="${esc(c.id)}" role="radio" aria-checked="${fd.category === c.id}">${esc(c.label)}</button>`
                ).join('')}
              </div>
            </div>

            <div class="fb-modal-row">
              <div class="fb-modal-field">
                <label for="fb-modal-tester">Your Name (optional)</label>
                <input id="fb-modal-tester" class="fb-modal-input" type="text" maxlength="60" placeholder="e.g. Alex" value="${esc(fd.tester || '')}" />
              </div>
              ${
                fd.category === 'Bug'
                  ? ''
                  : `<div class="fb-modal-field">
                      <label>Rating (optional)</label>
                      <div class="fb-modal-stars" role="group" aria-label="Rating out of 5">
                        ${[1, 2, 3, 4, 5]
                          .map(
                            n =>
                              `<button type="button" class="fb-modal-star ${n <= (fd.rating || 0) ? 'is-lit' : ''}" data-action="fb-select-star" data-star="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`
                          )
                          .join('')}
                      </div>
                    </div>`
              }
            </div>

            <div class="fb-modal-field">
              <label for="fb-modal-text">What happened or stood out?</label>
              <textarea id="fb-modal-text" class="fb-modal-textarea" maxlength="1000" placeholder="Describe what felt off, confusing, too strong/weak, or broken...">${esc(fd.text || '')}</textarea>
            </div>

            <div class="fb-modal-ctx">
              <div class="fb-modal-ctx-toggle">
                <label>
                  <input id="fb-modal-include-ctx" type="checkbox" ${fd.includeContext !== false ? 'checked' : ''} />
                  Attach match &amp; device context
                </label>
                <a class="fb-modal-ext-link" href="${esc(standaloneUrl)}" target="_blank" rel="noopener">Open standalone page ↗</a>
              </div>
              <div class="fb-modal-ctx-pills" style="opacity:${fd.includeContext !== false ? '1' : '0.35'}">
                ${ctxPills.map(p => `<span class="fb-modal-ctx-pill">${esc(p)}</span>`).join('')}
              </div>
            </div>

            ${
              statusMsg
                ? `<div class="fb-modal-status is-${esc(statusKind || 'warn')}" role="status" aria-live="polite">${esc(statusMsg)}</div>`
                : ''
            }
          </div>
          <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm" data-action="fb-copy" ${fd.sending ? 'disabled' : ''}>Copy Report</button>
            <button type="button" class="btn btn-primary btn-sm" data-action="fb-submit" ${fd.sending ? 'disabled' : ''}>${fd.sending ? 'Sending…' : 'Send Feedback'}</button>
          </div>
        </div>
      </div>
    `;
  }

  // 6. Quick Rules Modal
  if (ui.activeModal === 'rules') {
    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card" style="max-width:740px">
          <div class="modal-header">
            <h2>Treasures and Maidens — Quick Rules Reference</h2>
            <button class="btn btn-sm" data-action="close-modal">Close ✕</button>
          </div>
          <div class="modal-body">
            <div class="rule-block">
              <div class="rule-block-label">Win &amp; Lose Conditions</div>
              <div><strong>WIN:</strong> Defeat any Boss (Infinite Purity, Abyssal Fiend, Gilded Tyrant) to shatter The Convergence OR reveal 4 Maidens in Camp with 0 Witches.</div>
              <div style="margin-top:4px"><strong>LOSE:</strong> 3 Bosses join The Convergence OR 2+ Witches are revealed in Camp.</div>
            </div>
            <div class="rule-block">
              <div class="rule-block-label">Setup, Hand Limits &amp; Recovery</div>
              <div>Each Adventurer starts with <strong>4 HP</strong>, <strong>1 Grace</strong>, 1 Background, <strong>3 Path cards</strong>, and <strong>1 Treasure</strong> card. Camp starts empty — as soon as the first Mapping phase finishes, <strong>1 Maiden</strong> is drawn face down into Camp. Hand limits are strictly <strong>3 Path</strong>, <strong>2 Treasure</strong>, and <strong>1 Maiden</strong>. Neither the <strong>Path Deck</strong> nor the <strong>Maiden Deck</strong> reshuffles when empty (only the <strong>Treasure Deck</strong> cycles). If Knocked Out (0 HP), you discard your hand &amp; Companion and recover to <strong>2 HP</strong> once out of Battle.</div>
            </div>
            <div class="rule-block">
              <div class="rule-block-label">Grace Track (0 · 1 · 2 Grace)</div>
              <div><strong>☀ 2 Grace (Flipped Grace Card):</strong> Rolls <strong>+1 Amber die</strong> on attacks. May pay <strong>Spend 1 Grace</strong> costs.</div>
              <div style="margin-top:4px"><strong>✦ 1 Grace (Grace Card):</strong> Starting state — covers the empty slot (no bonus die; may pay <strong>Spend 1 Grace</strong> costs).</div>
              <div style="margin-top:4px"><strong>💀 0 Grace (Empty Slot):</strong> Exposes <strong>+1 Red die</strong> on attacks. Each Claw rolled on your Red attack die adds Pending Injuries to yourself (<strong>1</strong> for Single Claw, <strong>2</strong> for Double Claw; blockable by Shields; does <em>not</em> count toward enemy red-blank triggers). You cannot pay a <strong>Spend 1 Grace</strong> cost at 0 Grace.</div>
            </div>
            <div class="rule-block">
              <div class="rule-block-label">Keywords (Index)</div>
              <div><strong>Gain / Lose Grace:</strong> Adjust your Grace between 0, 1, and 2. <strong>Lose 1 Grace</strong> and <strong>Lose all Grace</strong> work from any Grace state (usable even at 0 Grace).</div>
              <div style="margin-top:4px"><strong>Spend 1 Grace:</strong> Optional cost requiring at least 1 Grace (cannot be paid at 0 Grace).</div>
              <div style="margin-top:4px"><strong>Peek:</strong> Turn a face-down card on the current Path or in Camp face up so all players can see it.</div>
              <div style="margin-top:4px"><strong>Purge:</strong> Discard a card (from hand or Camp), ignoring any discard penalty it has.</div>
              <div style="margin-top:4px"><strong>Pay:</strong> Discard 1 Treasure card from your hand.</div>
            </div>
            <div class="rule-block">
              <div class="rule-block-label">3-Phase Turn Loop (Mapping → Travel → Battle)</div>
              <div><strong>1. Mapping:</strong> At the start of each round, flip the top card of the Path Deck face up onto <strong>Destination</strong>. Then each player takes 1 turn going clockwise starting with the Torchbearer (all players draw back up to 3 Path cards at the start of Mapping — cards are not redrawn immediately upon placement). On the Torchbearer's turn, place <strong>1 Path card face up</strong> onto <strong>any open road space</strong> (<strong>King's Road 1–3</strong> or <strong>Dreadwood</strong>). Each remaining player places <strong>1 Path card face down</strong> into any remaining open road space. <strong>Boss cards have a distinct crimson card back</strong>, so everyone can see when a Boss is held, on top of the Path deck, or placed face down.</div>
              <div style="margin-top:4px"><strong>2. Travel:</strong> All players vote by pointing to <strong>👑 King's Road</strong> (4 encounters) or <strong>💀 Dreadwood</strong> (2 encounters); the Torchbearer breaks ties. The unchosen route is discarded immediately (Bosses join The Convergence), while the <strong>Destination</strong> is always kept and resolved last. The Torchbearer flips and resolves each encounter in order, using the voted road's matching colored banner (<strong>👑</strong> on King's Road, <strong>💀</strong> on Dreadwood). When the Destination is resolved, pass the Torch clockwise for the next Round!</div>
              <div style="margin-top:4px"><strong>3. Battle:</strong> The Torchbearer rolls Red Danger dice equal to Danger Value. Assign rolled Claw <strong>dice</strong> clockwise (Double Claws first, then Single Claws): Tanks (Soldier, Knight, Paladin, Shield) each claim 1 Double Claw die first (clockwise from the Torchbearer, max 1 per player, skipping their first normal pass). Then remaining Claw dice go clockwise from the Torchbearer. Attacks resolve clockwise; Hits reduce Enemy HP (0 = victory!) and Shields block Pending Injuries (including Claws from your own Red attack dice).</div>
            </div>
            <div class="rule-block">
              <div class="rule-block-label">Dice Faces (Master Spreadsheet)</div>
              <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-top:4px">
                <div><strong>Red (Danger):</strong> 1× Double Claw (2), 2× Single Claw (1), 3× Blank</div>
                <div><strong>Black:</strong> 3× Hit, 1× Block, 2× Blank</div>
                <div><strong>Blue:</strong> 2× Hit, 4× Blank (triggers spells!)</div>
                <div><strong>Amber:</strong> 2× Hit, 2× Block, 2× Blank</div>
                <div><strong>Purple:</strong> 4× Hit, 2× Blank</div>
              </div>
            </div>
            <div class="rule-block">
              <div class="rule-block-label">Godmode Controls</div>
              <div>Press <strong>G</strong> or click <strong>Godmode</strong> in the top bar anytime to reveal all bots' hands, peek at face-down Path &amp; Camp cards, and view every bot's <strong>AI Reason</strong> in the Chronicle. Switch Bots to <strong>Step-by-Step</strong> (press <strong>Space</strong> to advance) to audit bots one move at a time.</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.activeModal === 'camp_viewer') {
    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card" style="max-width:760px">
          <div class="modal-header">
            <h2>Camp (${s.camp.length} / 4 Maidens)</h2>
            <button class="btn btn-sm" data-action="close-modal">Close ✕</button>
          </div>
          <div class="modal-body">
            <p style="color:var(--text-muted);margin:0 0 12px">Reveal at 4 cards: 0 Witches = WIN · 2+ Witches = LOSE · 1 Witch = Discard all 4.</p>
            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px">
              ${[0, 1, 2, 3]
                .map(i => {
                  const m = s.camp[i];
                  if (!m) {
                    return `<div class="camp-slot" style="min-height:210px;flex-direction:column;gap:4px"><span>Slot ${i + 1}</span><span style="font-size:10px;opacity:0.65">Empty</span></div>`;
                  }
                  if ((m.faceUpInCamp || isGodmodeOn()) && !m.hidden) {
                    const borderCol = m.isWitch ? '#d95353' : m.faceUpInCamp ? '#6cc291' : 'var(--amber-god)';
                    return `
                      <div style="display:flex;flex-direction:column;gap:4px">
                        <div class="camp-slot" style="min-height:210px;border-style:solid;border-color:${borderCol}">
                          ${renderGameCard(m, 'maiden', {
                            mode: 'full',
                            attrs: `data-action="inspect-camp" data-index="${i}" title="Inspect ${esc(m.name)}"`,
                            ribbonText: !m.faceUpInCamp && isGodmodeOn() ? 'GOD PEEK' : m.isWitch ? 'WITCH' : 'SAFE',
                            ribbonTone: !m.faceUpInCamp && isGodmodeOn() ? 'god' : 'self',
                          })}
                        </div>
                        <div style="text-align:center;font-size:11px;color:${m.isWitch ? '#f08b8b' : '#8ee0b1'};font-weight:600">
                          Slot ${i + 1}: ${esc(m.name)}
                        </div>
                      </div>
                    `;
                  }
                  return `
                    <div style="display:flex;flex-direction:column;gap:4px">
                      <div class="camp-slot" style="min-height:210px;border-style:solid">
                        <img class="slot-card-img" src="${artUrl(BACKS.maiden)}" alt="Face-down Maiden in Camp" />
                        <div class="slot-card-overlay">Face-Down</div>
                      </div>
                      <div style="text-align:center;font-size:11px;color:var(--text-muted)">Slot ${i + 1}: Face-Down</div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.activeModal === 'discard_viewer') {
    const kind = ui.discardViewerKind || 'path';
    const pileMap = {
      path: { title: 'Path Discard Pile', cards: s.pathDiscard, deckCount: s.pathDeck.length, cardKind: null },
      maiden: { title: 'Maiden Discard Pile', cards: s.maidenDiscard, deckCount: s.maidenDeck.length, cardKind: 'maiden' },
      treasure: { title: 'Treasure Discard Pile', cards: s.treasureDiscard, deckCount: s.treasureDeck.length, cardKind: 'treasure' },
    };
    const info = pileMap[kind] || pileMap.path;
    const newestFirst = [...info.cards].reverse();
    return `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-card" style="max-width:840px">
          <div class="modal-header">
            <h2>${info.title} (${info.cards.length} discarded · ${info.deckCount} left in deck)</h2>
            <button class="btn btn-sm" data-action="close-modal">Close ✕</button>
          </div>
          <div class="modal-body">
            ${
              newestFirst.length === 0
                ? `<p style="color:var(--text-muted);text-align:center;padding:24px 0">No cards have been discarded from this deck yet.</p>`
                : `<div class="discard-viewer-grid">
                    ${newestFirst
                      .map((c, revIdx) => {
                        const origIdx = info.cards.length - 1 - revIdx;
                        const ck = info.cardKind || c.cardType || 'event';
                        return `
                          <div class="discard-viewer-item">
                            ${renderGameCard(c, ck, {
                              mode: 'full',
                              attrs: `data-action="inspect-discard-card" data-deck="${kind}" data-index="${origIdx}" title="Inspect ${esc(c.name)}"`,
                            })}
                          </div>
                        `;
                      })
                      .join('')}
                  </div>`
            }
          </div>
        </div>
      </div>
    `;
  }

  return '';
}

function render() {
  captureBattleAnimRects();
  syncDiceAnimationsBeforeRender();
  syncRevealedCardBeforeRender();
  syncCampWipeBeforeRender();
  syncCardFlipsBeforeRender();
  syncMapPlacementsBeforeRender();
  syncCardDrawsBeforeRender();
  syncMagicDrawerBeforeRender();
  syncEventFxBeforeRender();
  syncRoundStartBeforeRender();
  syncTravelAnimBeforeRender();
  syncConvergenceAnimBeforeRender();
  syncWarriorPrincessFinishAnim(ui.state);
  syncStoryEventBeforeRender();
  syncAudioFromState();
  syncMusicPhase();
  const s = ui.state;
  if (s.phase !== 'battle' || !s.battle) {
    ui.mobileBattleTab = 'skills';
    ui.lastBattleKey = '';
  } else {
    const battleKey = `${s.turnNumber || 0}:${s.battle.enemy?.uid || s.battle.enemy?.id || ''}`;
    if (battleKey !== ui.lastBattleKey) {
      ui.lastBattleKey = battleKey;
      ui.mobileBattleTab = 'skills';
    }
  }
  const promptKey = s.pendingPrompt
    ? `${s.pendingPrompt.type || ''}:${s.pendingPrompt.eventId || ''}:${s.pendingPrompt.playerIndex}:${s.pendingPrompt.title || ''}:${s.pendingPrompt.options?.length || 0}`
    : '';
  if (promptKey !== ui.lastPromptKey) {
    ui.lastPromptKey = promptKey;
    ui.peekBoardFromPrompt = false;
    ui.councilSelection = null;
    ui.selectedShopPaymentUid = null;
    ui.shopNeedsPaymentPick = false;
  }
  if (
    ui.pendingClassStealConfirm &&
    (!s.pendingPrompt || s.pendingPrompt.playerIndex !== ui.mySeatIndex)
  ) {
    ui.pendingClassStealConfirm = null;
  }
  const isPathingSingle = s.phase === 'pathing' && Boolean(s.chosenPath);
  const activeLen = (s.activePath || []).length;
  const usesScenicBoard = !isPathingSingle || (activeLen > 0 && activeLen <= 4);
  const centerContent =
    s.phase === 'battle' && s.battle
      ? renderBattleArena()
      : `
        <div class="paths-layout ${isPathingSingle ? 'is-pathing' : ''} ${usesScenicBoard ? '' : 'has-side-zones'}">
          ${renderDeckPiles()}
          <div class="paths-column ${isPathingSingle ? 'is-pathing' : ''}">
            ${isPathingSingle ? renderActiveTravelTrack() : renderConvergingMap()}
          </div>
          ${usesScenicBoard ? '' : renderSideZones()}
        </div>
      `;

  // Render all other seats clockwise from the local player's seat (1 ally in Duo, 3 allies in Classic)
  const seatCount = s.players.length;
  const topSeatsHtml = Array.from({ length: Math.max(0, seatCount - 1) }, (_, idx) => idx + 1)
    .map(off => renderCharacterMat(s.players[(ui.mySeatIndex + off) % seatCount], true))
    .join('');

  const prevModal = ui._lastRenderedModal;
  const prevModalBodyScroll = appEl.querySelector('.modal-body')?.scrollTop || 0;
  const prevVictoryScroll = appEl.querySelector('.victory-banner-scroll')?.scrollTop || 0;
  ui._lastRenderedModal = ui.activeModal || null;

  appEl.innerHTML = `
    ${renderTopBar()}
    ${renderPauseRibbon()}
    <main class="workspace" data-phase="${s.phase}">
      <div class="tabletop ${s.phase === 'battle' && ui.mobileBattleTab === 'cards' ? 'is-mobile-battle-cards' : ''}">
        ${renderMobileAllyStrip()}
        ${renderMobileActionTicker()}
        <section class="bots-row ${seatCount === 2 ? 'is-duo' : ''}">
          ${topSeatsHtml}
        </section>
        <section class="center-board playmat-felt">
          ${renderActionBanner()}
          ${renderDiceEventToast()}
          ${centerContent}
          ${renderEventSpotlight()}
        </section>
        ${renderPlayerDock()}
      </div>
      ${renderLogSidebar()}
    </main>
    ${renderModals()}
    ${renderMobileSheets()}
  `;

  if (prevModal === ui._lastRenderedModal) {
    if (prevModalBodyScroll > 0) {
      const nextBody = appEl.querySelector('.modal-body');
      if (nextBody) nextBody.scrollTop = prevModalBodyScroll;
    }
    if (prevVictoryScroll > 0) {
      const nextVictory = appEl.querySelector('.victory-banner-scroll');
      if (nextVictory) nextVictory.scrollTop = prevVictoryScroll;
    }
  }
  appEl.querySelectorAll('[data-chatter-seq]').forEach(el => {
    const seq = Number(el.dataset.chatterSeq);
    if (Number.isFinite(seq) && seq > 0) ui.seenChatterSeqs.add(seq);
  });
  const campWipeFlipEl = appEl.querySelector('[data-camp-wipe-flip]');
  if (campWipeFlipEl?.dataset?.campWipeFlip) {
    ui.campWipeFlipKey = campWipeFlipEl.dataset.campWipeFlip;
  }
  const campEndFlipEl = appEl.querySelector('[data-camp-end-flip]');
  if (campEndFlipEl?.dataset?.campEndFlip) {
    ui.campEndFlipKey = campEndFlipEl.dataset.campEndFlip;
  }
  if (ui.seenChatterSeqs.size > 120) {
    const trimmed = Array.from(ui.seenChatterSeqs).slice(-60);
    ui.seenChatterSeqs = new Set(trimmed);
  }
  scheduleBotChatterCleanup(s);

  // Bind non-click controls
  const speedEl = document.getElementById('select-bot-speed');
  if (speedEl) {
    speedEl.onchange = e => {
      ui.botSpeed = e.target.value;
      render();
      scheduleBotIfNeeded();
    };
  }
  const setupSpeed = document.getElementById('sel-setup-speed');
  if (setupSpeed) {
    setupSpeed.onchange = e => {
      ui.botSpeed = e.target.value;
    };
  }
  const setupGod = document.getElementById('chk-setup-godmode');
  if (setupGod) {
    setupGod.onchange = e => {
      ui.godmode = e.target.checked;
    };
  }
  const hostGod = document.getElementById('chk-host-godmode');
  if (hostGod) {
    hostGod.onchange = e => {
      ui.allowHostGodmode = e.target.checked;
      if (mp.mode === 'host') mp.updateHostProfile({ allowHostGodmode: ui.allowHostGodmode });
    };
  }
  const hostNameEl = document.getElementById('inp-host-name');
  if (hostNameEl) {
    hostNameEl.oninput = e => {
      ui.playerName = e.target.value;
    };
  }
  const joinNameEl = document.getElementById('inp-join-name');
  if (joinNameEl) {
    joinNameEl.oninput = e => {
      ui.playerName = e.target.value;
    };
  }
  const joinCodeEl = document.getElementById('inp-join-code');
  if (joinCodeEl) {
    joinCodeEl.oninput = e => {
      ui.joinRoomCode = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    };
  }
  const fbTesterEl = document.getElementById('fb-modal-tester');
  if (fbTesterEl) {
    fbTesterEl.oninput = e => {
      ui.feedbackDraft.tester = e.target.value;
    };
  }
  const fbTextEl = document.getElementById('fb-modal-text');
  if (fbTextEl) {
    fbTextEl.oninput = e => {
      ui.feedbackDraft.text = e.target.value;
    };
  }
  const fbCtxEl = document.getElementById('fb-modal-include-ctx');
  if (fbCtxEl) {
    fbCtxEl.onchange = e => {
      ui.feedbackDraft.includeContext = e.target.checked;
      render();
    };
  }
  const chatForm = document.getElementById('chat-form');
  if (chatForm) {
    chatForm.onsubmit = e => {
      e.preventDefault();
      const inp = document.getElementById('chat-input');
      const text = inp ? inp.value.trim() : '';
      if (text) {
        dispatchAction('chat', { text });
        if (inp) inp.value = '';
      }
    };
  }

  if (ui.diceAnim.eventToast && appEl.querySelector('.dice-event-toast')) {
    ui.diceAnim.renderedEventToastRollId = ui.diceAnim.eventToast.rollId;
  }

  const spotEl = document.getElementById('event-spotlight');
  if (spotEl && ui.eventFx?.spotlight) {
    const activeSeq = ui.eventFx.spotlight.seq;
    ui.eventFx.renderedSpotlightSeq = activeSeq;
    const pauseSpotlightForHover = () => {
      ui.eventFx.spotlightPaused = true;
      spotEl.classList.add('is-paused');
      if (ui.eventFx.spotlightTimer) {
        clearTimeout(ui.eventFx.spotlightTimer);
        ui.eventFx.spotlightTimer = null;
      }
      if (ui.eventFx.spotlightEndsAt > 0) {
        ui.eventFx.spotlightRemainingMs = Math.max(450, ui.eventFx.spotlightEndsAt - Date.now());
        ui.eventFx.spotlightEndsAt = 0;
      }
    };
    const resumeSpotlightFromHover = () => {
      if (ui.paused) return;
      if (!ui.eventFx.spotlight || ui.eventFx.spotlight.seq !== activeSeq) return;
      ui.eventFx.spotlightPaused = false;
      spotEl.classList.remove('is-paused');
      const rem = Math.max(450, ui.eventFx.spotlightRemainingMs || 900);
      ui.eventFx.holdUntil = Math.max(ui.eventFx.holdUntil || 0, Date.now() + rem + 60);
      startEventSpotlightTimer(activeSeq, rem);
    };
    spotEl.onmouseenter = pauseSpotlightForHover;
    spotEl.onmouseleave = resumeSpotlightFromHover;
    if (!ui.paused) {
      const isHovered = typeof spotEl.matches === 'function' && spotEl.matches(':hover');
      if (ui.eventFx.spotlightPaused && !isHovered) {
        resumeSpotlightFromHover();
      } else if (!ui.eventFx.spotlightPaused && isHovered) {
        pauseSpotlightForHover();
      }
    }
  } else if (!spotEl && ui.eventFx?.spotlight && ui.eventFx.spotlightPaused && !ui.paused) {
    // Spotlight was hidden while hover-paused (e.g. by a modal/prompt): resume timer so it never sticks paused
    ui.eventFx.spotlightPaused = false;
    const rem = Math.max(450, ui.eventFx.spotlightRemainingMs || 900);
    startEventSpotlightTimer(ui.eventFx.spotlight.seq, rem);
  }

  if (ui.dragState?.active) {
    ui.dragState.hoveredSlot = null;
    ensureDefaultSelection();
    if (ui.dragState?.active) {
      setHoveredDropSlot(findDropSlotAt(ui.dragState.lastX, ui.dragState.lastY));
    }
  }

  const launchedMapPlace = launchPendingMapPlaceAnims();
  launchPendingDrawAnims(launchedMapPlace ? 220 : 0);
  launchPendingAllyBadges();
  launchRoundStartAnims();
  launchPendingConvergenceAnims();
  launchPendingEventFloaters();
  syncScenicSignpostAnchors();
  syncWebGLDiceBoxFrame();
  if (appEl.querySelector('.wooden-felt-tray .dice-tray.tray-roll-prompt')) {
    ensureDiceAnimLoop();
  }
}

const PLAYMAT_MAP_ASPECT = 16 / 9;

// Exact normalized (0..1, 0..1) fork anchors & road centerlines traced on each 16:9 storybook playmat
const PLAYMAT_GEOMETRY = {
  crossroads: {
    fork: [0.186, 0.506],
    gatePts: null,
    mainPts: [
      [0.194, 0.494],
      [0.242, 0.432],
      [0.306, 0.364],
      [0.368, 0.315],
      [0.428, 0.314],
      [0.490, 0.354],
      [0.558, 0.370],
      [0.630, 0.330],
      [0.692, 0.308],
      [0.748, 0.366],
      [0.806, 0.430],
    ],
    shortPts: [
      [0.196, 0.520],
      [0.246, 0.586],
      [0.312, 0.652],
      [0.382, 0.658],
      [0.440, 0.684],
      [0.482, 0.752],
      [0.556, 0.782],
      [0.636, 0.758],
      [0.712, 0.702],
      [0.760, 0.622],
      [0.816, 0.554],
    ],
  },
  twin_trails: {
    fork: [0.155, 0.500],
    gatePts: null,
    mainPts: [
      [0.165, 0.482],
      [0.228, 0.392],
      [0.325, 0.322],
      [0.425, 0.285],
      [0.520, 0.248],
      [0.655, 0.252],
      [0.758, 0.312],
      [0.818, 0.422],
    ],
    shortPts: [
      [0.165, 0.524],
      [0.230, 0.625],
      [0.330, 0.692],
      [0.425, 0.715],
      [0.535, 0.712],
      [0.655, 0.680],
      [0.768, 0.590],
      [0.820, 0.478],
    ],
  },
  bramble_gauntlet: {
    fork: [0.172, 0.488],
    gatePts: null,
    mainPts: [
      [0.184, 0.468],
      [0.265, 0.402],
      [0.365, 0.312],
      [0.500, 0.285],
      [0.625, 0.242],
      [0.725, 0.268],
      [0.812, 0.340],
    ],
    shortPts: [
      [0.186, 0.518],
      [0.260, 0.602],
      [0.375, 0.648],
      [0.460, 0.725],
      [0.530, 0.780],
      [0.625, 0.720],
      [0.642, 0.585],
      [0.735, 0.525],
      [0.818, 0.425],
    ],
  },
  gatehouse: {
    fork: [0.305, 0.535],
    gatePts: [
      [0.020, 0.340],
      [0.095, 0.385],
      [0.185, 0.435],
      [0.255, 0.500],
      [0.305, 0.535],
    ],
    mainPts: [
      [0.305, 0.535],
      [0.365, 0.405],
      [0.460, 0.295],
      [0.565, 0.255],
      [0.655, 0.250],
      [0.735, 0.315],
      [0.815, 0.385],
    ],
    shortPts: [
      [0.305, 0.535],
      [0.385, 0.695],
      [0.475, 0.795],
      [0.575, 0.740],
      [0.675, 0.625],
      [0.735, 0.545],
      [0.815, 0.435],
    ],
  },
};

function pointsToSmoothSvgPath(pts) {
  if (!pts || pts.length < 2) return '';
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

function findClosestPathDist(pathEl, totalLen, boardRect, selector) {
  if (!pathEl || totalLen <= 0 || !selector) return 0;
  if (selector === '.anchor-dest') return totalLen;
  const anchorEl = pathEl.closest('.scenic-path-board')?.querySelector(selector);
  if (!anchorEl) return totalLen * 0.5;
  const r = anchorEl.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return totalLen * 0.5;
  const cx = r.left - boardRect.left + r.width * 0.5;
  const cy = r.top - boardRect.top + r.height * 0.5;
  let bestDist = 0;
  let bestD2 = Infinity;
  const samples = 64;
  for (let i = 0; i <= samples; i++) {
    const d = (i / samples) * totalLen;
    const pt = pathEl.getPointAtLength(d);
    const dx = pt.x - cx;
    const dy = pt.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestDist = d;
    }
  }
  return bestDist;
}

function syncPartyTravelOnBoard(board, svg, travelMainD, travelShortD, gateD = '') {
  const s = ui.state;
  const ta = ui.travelAnim;
  if (!s || s.phase !== 'pathing' || !s.chosenPath) return;

  const isGate = s.chosenPath === 'gate';
  const isShort = s.chosenPath === 'shortcut';
  const activeD = isGate && gateD ? gateD : isShort ? travelShortD : travelMainD;
  const litPath = svg?.querySelector('.scenic-trail-lit');
  const maskPath = svg?.querySelector('.scenic-trail-mask-path');
  const marchLayer = board.querySelector('.scenic-party-march');
  if (!litPath || !maskPath || !marchLayer) return;

  litPath.setAttribute('d', activeD);
  maskPath.setAttribute('d', activeD);

  let totalLen = 0;
  try {
    totalLen = litPath.getTotalLength();
  } catch (_) {
    totalLen = 0;
  }
  if (!totalLen || totalLen < 10) return;

  const boardRect = board.getBoundingClientRect();
  const slots = s.activePath || [];
  const curSlot = slots[s.pathProgress] || null;
  const prevSlot = s.pathProgress > 0 ? slots[s.pathProgress - 1] : null;
  const gateAlreadyCleared = !isGate && (s.gateRoad || []).some(sl => sl && sl.resolved);
  const toSel = ta?.toSlotSelector || getSlotAnchorSelector(curSlot, isShort) || '.anchor-dest';
  const fromSel =
    isPartyTraveling() && ta?.fromSlotSelector !== undefined
      ? ta.fromSlotSelector
      : prevSlot
      ? getSlotAnchorSelector(prevSlot, isShort)
      : gateAlreadyCleared
      ? '.anchor-g1'
      : null;

  const toDist = findClosestPathDist(litPath, totalLen, boardRect, toSel);
  const fromDist = fromSel ? findClosestPathDist(litPath, totalLen, boardRect, fromSel) : 0;
  const pawns = Array.from(marchLayer.querySelectorAll('.march-pawn'));

  const applyFrame = (headDist) => {
    const clampedHead = Math.max(0, Math.min(totalLen, headDist));
    maskPath.style.strokeDasharray = `${totalLen.toFixed(1)}`;
    maskPath.style.strokeDashoffset = `${Math.max(0, totalLen - clampedHead).toFixed(1)}`;

    const spacing = Math.max(18, Math.min(23, totalLen * 0.038));
    const leadPos = Math.max(0, clampedHead - 8);

    const nextCoords = [];
    pawns.forEach((pawn, idx) => {
      const d = Math.max(0, Math.min(totalLen, leadPos - idx * spacing));
      const pt = litPath.getPointAtLength(d);
      pawn.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`;
      pawn.style.opacity = '1';
      nextCoords[idx] = { x: pt.x, y: pt.y };
    });
    if (ta) {
      ta.lastCoordsKey = `${s.turnNumber}:${s.chosenPath}`;
      ta.lastPawnCoords = nextCoords;
    }
  };

  if (ta.rafId) {
    cancelAnimationFrame(ta.rafId);
    ta.rafId = null;
  }

  if (!isPartyTraveling() || !ta.durationMs) {
    applyFrame(toDist, false);
    return;
  }

  const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const footstepMarks = [0.14, 0.38, 0.62, 0.84];

  const tick = () => {
    if (!board.isConnected || !isPartyTraveling()) {
      ta.rafId = null;
      if (board.isConnected) applyFrame(toDist, false);
      return;
    }
    const rawP = Math.max(0, Math.min(1, (Date.now() - ta.startedAt) / Math.max(1, ta.durationMs)));
    const eased = easeInOut(rawP);
    const headDist = fromDist + (toDist - fromDist) * eased;
    applyFrame(headDist, true);

    for (let i = 0; i < footstepMarks.length; i++) {
      if (rawP >= footstepMarks[i] && ta.lastFootstepIdx < i) {
        ta.lastFootstepIdx = i;
        try {
          sfx.partyMarchStep(i, isShort);
        } catch (_) {}
      }
    }

    if (rawP < 1) {
      ta.rafId = requestAnimationFrame(tick);
    } else {
      ta.rafId = null;
    }
  };

  tick();
}

function syncScenicSignpostAnchors() {
  if (typeof document === 'undefined') return;
  const boards = document.querySelectorAll('.scenic-path-board');
  for (const board of boards) {
    const W = board.clientWidth;
    const H = board.clientHeight;
    if (!W || !H) continue;
    const matId = board.dataset.playmat || 'crossroads';
    const geo = PLAYMAT_GEOMETRY[matId] || PLAYMAT_GEOMETRY.crossroads;
    let renderedW, renderedH, offsetX, offsetY;
    if (W / H >= PLAYMAT_MAP_ASPECT) {
      renderedW = W;
      renderedH = W / PLAYMAT_MAP_ASPECT;
      offsetX = 0;
      offsetY = (H - renderedH) / 2;
    } else {
      renderedH = H;
      renderedW = H * PLAYMAT_MAP_ASPECT;
      offsetX = (W - renderedW) / 2;
      offsetY = 0;
    }
    const mapPt = ([u, v]) => [offsetX + u * renderedW, offsetY + v * renderedH];
    const [fx, fy] = mapPt(geo.fork);
    const baseScale = Math.max(0.74, Math.min(1.08, Math.min(W / 1200, H / 360)));
    const scale = matId === 'gatehouse' ? baseScale * 0.88 : baseScale;
    board.style.setProperty('--fork-x', `${fx.toFixed(1)}px`);
    board.style.setProperty('--fork-y', `${fy.toFixed(1)}px`);
    board.style.setProperty('--fork-scale', scale.toFixed(3));

    const svg = board.querySelector('.scenic-roads-svg');
    if (svg) {
      // Match SVG coordinate space 1:1 with board CSS pixels so dashes stay crisp & trails hug the painted roads
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const mainD = pointsToSmoothSvgPath(geo.mainPts.map(mapPt));
      const shortD = pointsToSmoothSvgPath(geo.shortPts.map(mapPt));
      const gateD = geo.gatePts ? pointsToSmoothSvgPath(geo.gatePts.map(mapPt)) : '';
      const gatePath = svg.querySelector('.trail-gate');
      const mainPath = svg.querySelector('.trail-main');
      const shortPath = svg.querySelector('.trail-shortcut');
      if (gatePath && gateD) gatePath.setAttribute('d', gateD);
      if (mainPath) mainPath.setAttribute('d', mainD);
      if (shortPath) shortPath.setAttribute('d', shortD);

      const travelMainD = geo.gatePts
        ? pointsToSmoothSvgPath([...geo.gatePts, ...geo.mainPts.slice(1)].map(mapPt))
        : mainD;
      const travelShortD = geo.gatePts
        ? pointsToSmoothSvgPath([...geo.gatePts, ...geo.shortPts.slice(1)].map(mapPt))
        : shortD;
      syncPartyTravelOnBoard(board, svg, travelMainD, travelShortD, gateD);
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('resize', () => {
    syncScenicSignpostAnchors();
    syncWebGLDiceBoxFrame();
  });
  appEl.addEventListener('pointerover', e => {
    if (e.target.closest('.die-cube.is-box-die.clickable, .tray-roll-prompt')) syncWebGLDiceBoxFrame();
  });
  appEl.addEventListener('pointerout', e => {
    if (e.target.closest('.die-cube.is-box-die.clickable, .tray-roll-prompt')) syncWebGLDiceBoxFrame();
  });
  appEl.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const promptEl = e.target.closest?.('.tray-roll-prompt[data-action], .wooden-felt-tray.is-confirm-ready[data-action]');
    if (!promptEl) return;
    e.preventDefault();
    promptEl.click();
  });
}

// ---------- INTERACTION HANDLER ----------

appEl.addEventListener('click', e => {
  if (Date.now() < ui.suppressClickUntil) return;
  sfx.unlock();
  music.unlock();
  const target = e.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  const s = ui.state;
  const myIdx = ui.mySeatIndex;
  const me = s.players[myIdx];

  // Auto-dismiss mobile sheet when jumping from inside a sheet into a full modal or inspector
  if (
    ui.mobileSheet &&
    ['open-setup', 'open-codex', 'open-rules', 'open-discard', 'inspect-seat-slot', 'inspect-camp-card', 'inspect-my-card', 'inspect-escaped-boss', 'toggle-mobile-log', 'resolve-prompt'].includes(
      action
    )
  ) {
    ui.mobileSheet = null;
  }

  switch (action) {
    case 'open-mobile-sheet': {
      const kind = target.dataset.sheet;
      const pIdx = target.dataset.player !== undefined ? Number(target.dataset.player) : undefined;
      if (ui.mobileSheet && ui.mobileSheet.kind === kind && ui.mobileSheet.playerIndex === pIdx) {
        ui.mobileSheet = null;
      } else {
        ui.mobileSheet = { kind, playerIndex: pIdx };
        ui.mobileLogOpen = false;
      }
      sfx.uiClick();
      render();
      break;
    }

    case 'close-mobile-sheet':
      if (target.classList.contains('mobile-sheet-backdrop') && e.target !== target) break;
      if (ui.mobileSheet) {
        ui.mobileSheet = null;
        sfx.uiClick();
        render();
      }
      break;

    case 'mobile-cycle-bot-speed': {
      const order = ['fast', 'normal', 'step'];
      const next = order[(order.indexOf(ui.botSpeed) + 1) % order.length];
      ui.botSpeed = next;
      sfx.uiClick();
      render();
      scheduleBotIfNeeded();
      break;
    }

    case 'inspect-escaped-boss': {
      const idx = Number(target.dataset.idx);
      const boss = s.escapedBosses[idx];
      if (boss) {
        ui.inspectedCard = { card: boss, kind: 'enemy' };
        render();
      }
      break;
    }

    case 'toggle-mobile-drawer': {
      const tab = target.dataset.tab;
      if (tab === 'hero' || tab === 'path' || tab === 'maiden' || tab === 'treasure') {
        sfx.uiClick();
        if (ui.magicDrawer?.open && ui.magicDrawer.tab === tab && ui.magicDrawer.animState !== 'tucking') {
          closeMobileMagicDrawer({ manual: true });
        } else {
          if (tab !== 'path') ui.mobileSelectedPathUid = null;
          openMobileMagicDrawer(tab, { manual: true });
          render();
        }
      }
      break;
    }

    case 'close-mobile-drawer': {
      if (ui.magicDrawer?.open) {
        sfx.uiClick();
        closeMobileMagicDrawer({ manual: true });
      }
      break;
    }

    case 'switch-mobile-battle-tab': {
      ui.mobileBattleTab = target.dataset.tab === 'cards' ? 'cards' : 'skills';
      sfx.uiClick();
      render();
      break;
    }

    case 'switch-mobile-hand-tab': {
      const tab = target.dataset.tab;
      if (tab === 'path' || tab === 'maiden' || tab === 'treasure') {
        ui.mobileHandTab = tab;
        if (tab !== 'path') ui.mobileSelectedPathUid = null;
        sfx.uiClick();
        render();
      }
      break;
    }

    case 'toggle-mobile-log':
      ui.mobileLogOpen = !ui.mobileLogOpen;
      render();
      break;

    case 'switch-playmat': {
      const nextMatId = target.dataset.playmat;
      if (nextMatId && PLAYMAT_BY_ID[nextMatId]) {
        sfx.uiClick();
        dispatchAction('switch-playmat', { playmatId: nextMatId });
      }
      break;
    }

    case 'close-mobile-log':
      if (ui.mobileLogOpen) {
        ui.mobileLogOpen = false;
        render();
      }
      break;

    case 'path-card-tap': {
      const uid = target.dataset.uid;
      const kind = target.dataset.kind;
      if (typeof window !== 'undefined' && window.innerWidth <= 900 && isMyPlacementTurn()) {
        ui.mobileSelectedPathUid = ui.mobileSelectedPathUid === uid ? null : uid;
        sfx.uiClick();
        render();
      } else {
        const card = me.pathHand.find(c => c.uid === uid);
        if (card && !card.hidden) {
          ui.inspectedCard = { card, kind };
          render();
        }
      }
      break;
    }

    case 'select-mobile-path': {
      if (!isMyPlacementTurn()) break;
      const uid = target.dataset.uid;
      ui.mobileSelectedPathUid = ui.mobileSelectedPathUid === uid ? null : uid;
      sfx.uiClick();
      render();
      break;
    }

    case 'cancel-mobile-place':
      ui.mobileSelectedPathUid = null;
      render();
      break;

    case 'mobile-place-now': {
      if (!isMyPlacementTurn()) break;
      const uid = target.dataset.uid;
      const pathKey = target.dataset.path;
      const slotIdx = Number(target.dataset.slot);
      ui.mobileSelectedPathUid = null;
      if (uid && pathKey && Number.isInteger(slotIdx)) {
        if (isMobileViewport() && ui.magicDrawer?.open) {
          closeMobileMagicDrawer({ immediate: true, render: false });
        }
        dispatchAction('place-path-card', { uid, pathKey, slotIdx });
      }
      break;
    }

    case 'tap-place-slot': {
      if (!isMyPlacementTurn() || !ui.mobileSelectedPathUid) break;
      const uid = ui.mobileSelectedPathUid;
      const pathKey = target.dataset.path;
      const slotIdx = Number(target.dataset.slot);
      ui.mobileSelectedPathUid = null;
      if (pathKey && Number.isInteger(slotIdx)) {
        if (isMobileViewport() && ui.magicDrawer?.open) {
          closeMobileMagicDrawer({ immediate: true, render: false });
        }
        dispatchAction('place-path-card', { uid, pathKey, slotIdx });
      }
      break;
    }

    case 'toggle-pause':
      if (ui.state?.status === 'playing') {
        setGamePaused(!ui.paused);
      }
      break;

    case 'toggle-music':
      music.toggleMute();
      render();
      break;

    case 'toggle-sfx':
      sfx.toggleMute();
      render();
      break;

    case 'toggle-fullscreen':
      toggleFullscreen();
      if (ui.mobileSheet?.kind === 'menu') ui.mobileSheet = null;
      render();
      break;

    case 'toggle-godmode':
      if (!canUseGodmode()) break;
      ui.godmode = !ui.godmode;
      render();
      break;

    case 'reset-wp-test':
      resetDiceAnim();
      ui.activeModal = null;
      ui.inspectedCard = null;
      ui.storyScene = null;
      ui.state = createWarriorPrincessTestGame({ enemyId: initialTestEnemy, road: initialTestRoad });
      ensureDefaultSelection();
      render();
      break;

    case 'step-bot':
      if (mp.mode === 'guest') break;
      stepBotAI(s);
      ensureDefaultSelection();
      if (mp.mode === 'host') mp.broadcastGameState(s);
      render();
      scheduleBotIfNeeded();
      break;

    case 'open-setup':
      ui.activeModal = 'setup';
      ui.inspectedCard = null;
      render();
      break;

    case 'switch-setup-tab':
      ui.setupTab = target.dataset.tab;
      render();
      break;

    case 'pick-setup-bg':
      ui.setupBgId = target.dataset.id;
      if (mp.mode === 'host' && !mp.inGame) mp.updateHostProfile({ bgId: ui.setupBgId });
      else if (mp.mode === 'guest' && !mp.inGame) mp.updateGuestProfile({ bgId: ui.setupBgId });
      render();
      break;

    case 'pick-party-size': {
      const count = Number(target.dataset.count) === 2 ? 2 : 4;
      ui.setupPlayerCount = count;
      if (mp.mode === 'host' && !mp.inGame) {
        mp.setPartySize(count);
      }
      render();
      break;
    }

    case 'start-game':
      mp.reset();
      resetDiceAnim();
      ui.mySeatIndex = 0;
      ui.seenStoryEventSeq = 0;
      ui.state = createInitialGame({
        humanBackgroundId: ui.setupBgId,
        playerCount: ui.setupPlayerCount,
      });
      ui.activeModal = null;
      ui.inspectedCard = null;
      ui.loadedDieSelectedIndex = null;
      ensureDefaultSelection();
      openStoryScene('convergence_prologue');
      render();
      break;

    case 'host-create-room': {
      const nameInput = document.getElementById('inp-host-name');
      if (nameInput) ui.playerName = nameInput.value.trim() || 'Host';
      mp.startHost({
        hostName: ui.playerName || 'Host',
        hostBgId: ui.setupBgId,
        allowHostGodmode: ui.allowHostGodmode,
        playerCount: ui.setupPlayerCount,
      });
      ui.mySeatIndex = 0;
      render();
      break;
    }

    case 'copy-invite': {
      const url = mp.getInviteUrl();
      if (url) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).catch(() => {});
        } else {
          const ta = document.createElement('textarea');
          ta.value = url;
          document.body.appendChild(ta);
          ta.select();
          try {
            document.execCommand('copy');
          } catch {}
          document.body.removeChild(ta);
        }
        ui.copyToast = true;
        render();
        setTimeout(() => {
          ui.copyToast = false;
          render();
        }, 1800);
      }
      break;
    }

    case 'host-kick-seat':
      if (mp.mode === 'host') {
        mp.kickOrBotSeat(Number(target.dataset.seat));
        render();
      }
      break;

    case 'host-start-online': {
      if (mp.mode !== 'host') break;
      resetDiceAnim();
      const seatModes = mp.lobbySeats.map(st => st.mode);
      const seatNames = mp.lobbySeats.map(st => st.name);
      const seatBackgroundIds = mp.lobbySeats.map(st => st.bgId);
      ui.mySeatIndex = 0;
      ui.seenStoryEventSeq = 0;
      if (!mp.allowHostGodmode) ui.godmode = false;
      ui.state = createInitialGame({
        playerCount: seatModes.length,
        seatModes,
        seatNames,
        seatBackgroundIds,
      });
      ui.activeModal = null;
      ui.inspectedCard = null;
      ui.loadedDieSelectedIndex = null;
      ensureDefaultSelection();
      mp.broadcastGameState(ui.state);
      openStoryScene('convergence_prologue');
      render();
      break;
    }

    case 'guest-join-room': {
      const codeInput = document.getElementById('inp-join-code');
      const nameInput = document.getElementById('inp-join-name');
      if (codeInput) ui.joinRoomCode = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (nameInput) ui.playerName = nameInput.value.trim() || 'Friend';
      mp.joinRoom({
        roomCode: ui.joinRoomCode,
        playerName: ui.playerName || 'Friend',
        bgId: ui.setupBgId,
      });
      render();
      break;
    }

    case 'leave-online-room':
      mp.reset();
      resetDiceAnim();
      ui.mySeatIndex = 0;
      ui.godmode = false;
      render();
      break;

    case 'dismiss-dice-toast':
      if (ui.diceAnim.eventToastTimer) {
        clearTimeout(ui.diceAnim.eventToastTimer);
        ui.diceAnim.eventToastTimer = null;
      }
      ui.diceAnim.eventToast = null;
      delete ui.diceAnim.active.event;
      render();
      break;

    case 'open-camp':
      pauseBotTimer();
      ui.activeModal = 'camp_viewer';
      render();
      break;

    case 'open-discard':
      pauseBotTimer();
      ui.discardViewerKind = target.dataset.deck || 'path';
      ui.activeModal = 'discard_viewer';
      render();
      break;

    case 'inspect-discard-card': {
      const deck = target.dataset.deck;
      const idx = Number(target.dataset.index);
      const pile = deck === 'maiden' ? s.maidenDiscard : deck === 'treasure' ? s.treasureDiscard : s.pathDiscard;
      const c = pile?.[idx];
      if (c) {
        ui.inspectedCard = { card: c, kind: deck === 'maiden' ? 'maiden' : deck === 'treasure' ? 'treasure' : c.cardType || 'event' };
        render();
      }
      break;
    }

    case 'dismiss-reveal':
      if (target.classList.contains('modal-backdrop') && e.target !== target) break;
      ui.revealedCardNotice = null;
      render();
      scheduleBotIfNeeded();
      break;

    case 'dismiss-wp-finish':
      dismissWarriorPrincessFinishAnim();
      break;

    case 'dismiss-camp-wipe':
      if (target.classList.contains('modal-backdrop') && e.target !== target) break;
      ui.campWipeNotice = null;
      render();
      scheduleBotIfNeeded();
      break;

    case 'dismiss-received-maiden':
      if (target.classList.contains('modal-backdrop') && e.target !== target) break;
      ui.receivedMaidenNotice = ui.receivedMaidenQueue.shift() || null;
      if (ui.magicDrawer) ui.magicDrawer.maidenHoldUntil = 0;
      render();
      if (!ui.receivedMaidenNotice && isMobileViewport() && ui.magicDrawer?.open && !ui.magicDrawer.manual) {
        setTimeout(() => {
          if (!ui.receivedMaidenNotice && ui.magicDrawer?.open && !ui.magicDrawer.manual) {
            closeMobileMagicDrawer({ auto: true });
          }
        }, 420);
      }
      scheduleBotIfNeeded();
      break;

    case 'received-maiden-companion': {
      const uid = target.dataset.uid;
      ui.receivedMaidenNotice = ui.receivedMaidenQueue.shift() || null;
      if (ui.magicDrawer) ui.magicDrawer.maidenHoldUntil = 0;
      if (uid) {
        dispatchAction('set-companion', { uid });
        if (!ui.receivedMaidenNotice && isMobileViewport() && ui.magicDrawer?.open && !ui.magicDrawer.manual) {
          setTimeout(() => {
            if (!ui.receivedMaidenNotice && ui.magicDrawer?.open && !ui.magicDrawer.manual) {
              closeMobileMagicDrawer({ auto: true });
            }
          }, 720);
        }
      } else {
        render();
        scheduleBotIfNeeded();
      }
      break;
    }

    case 'dismiss-camp-end':
      if (target.classList.contains('modal-backdrop') && e.target !== target) break;
      ui.campEndDismissed = true;
      render();
      break;

    case 'reopen-camp-end':
      ui.campEndDismissed = false;
      render();
      break;

    case 'dismiss-victory-banner':
      if (target.classList.contains('modal-backdrop') && e.target !== target) break;
      ui.victoryBannerDismissed = true;
      render();
      break;

    case 'reopen-victory-banner':
      ui.victoryBannerDismissed = false;
      render();
      break;

    case 'dismiss-defeat-banner':
      if (target.classList.contains('modal-backdrop') && e.target !== target) break;
      ui.defeatBannerDismissed = true;
      render();
      break;

    case 'reopen-defeat-banner':
      ui.defeatSceneCompleted = true;
      ui.defeatBannerDismissed = false;
      render();
      break;

    case 'open-codex':
      ui.activeModal = 'codex';
      render();
      break;

    case 'open-rules':
      ui.activeModal = 'rules';
      render();
      break;

    case 'open-feedback': {
      const from = target.dataset.from || (ui.activeModal === 'welcome' || ui.activeModal === 'setup' ? ui.activeModal : null);
      ui.feedbackReturnTo = from;
      ui.mobileSheet = null;
      ui.feedbackDraft.statusKind = '';
      ui.feedbackDraft.statusMsg = '';
      ui.feedbackDraft.sending = false;
      if (!ui.feedbackDraft.tester) ui.feedbackDraft.tester = getSavedTesterName();
      ui.activeModal = 'feedback';
      render();
      break;
    }

    case 'fb-select-cat':
      ui.feedbackDraft.category = target.dataset.cat || 'General';
      if (ui.feedbackDraft.category === 'Bug') {
        ui.feedbackDraft.rating = 0;
      }
      render();
      break;

    case 'fb-select-star': {
      const n = Number(target.dataset.star || 0);
      ui.feedbackDraft.rating = ui.feedbackDraft.rating === n ? 0 : n;
      render();
      break;
    }

    case 'fb-copy': {
      const fd = ui.feedbackDraft;
      const text = String(fd.text || '').trim();
      if (!text) {
        fd.statusKind = 'err';
        fd.statusMsg = 'Write a short note first so there is something to copy.';
        render();
        break;
      }
      const ctx = buildGameFeedbackContext(
        ui.feedbackReturnTo === 'welcome' || ui.feedbackReturnTo === 'setup' ? null : s,
        mp.mode === 'solo' ? 'local' : mp.mode
      );
      const report = formatFeedbackText({
        tester: fd.tester,
        category: fd.category,
        rating: fd.rating || '',
        feedback: text,
        includeContext: fd.includeContext !== false,
        ...ctx,
      });
      if (navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(report)
          .then(() => {
            ui.feedbackDraft.statusKind = 'ok';
            ui.feedbackDraft.statusMsg = 'Copied formatted playtest report to your clipboard!';
            render();
          })
          .catch(() => {
            window.prompt('Copy your playtest report:', report);
          });
      } else {
        window.prompt('Copy your playtest report:', report);
      }
      break;
    }

    case 'fb-submit': {
      const fd = ui.feedbackDraft;
      if (fd.sending) break;
      const ctx = buildGameFeedbackContext(
        ui.feedbackReturnTo === 'welcome' || ui.feedbackReturnTo === 'setup' ? null : s,
        mp.mode === 'solo' ? 'local' : mp.mode
      );
      fd.sending = true;
      fd.statusKind = '';
      fd.statusMsg = '';
      render();
      submitFeedback({
        tester: fd.tester,
        category: fd.category,
        rating: fd.rating || '',
        feedback: fd.text,
        includeContext: fd.includeContext !== false,
        ...ctx,
      }).then(res => {
        fd.sending = false;
        if (res.ok) {
          fd.text = '';
          fd.rating = 0;
          fd.statusKind = 'ok';
          fd.statusMsg = 'Thank you! Your playtest feedback has been sent to the sheet.';
        } else if (res.unconfigured) {
          fd.statusKind = 'warn';
          fd.statusMsg = res.error;
        } else {
          fd.statusKind = 'err';
          fd.statusMsg = res.error || 'Could not send feedback.';
        }
        render();
      });
      break;
    }

    case 'enter-lobby':
      ui.activeModal = 'setup';
      render();
      break;

    case 'open-primer':
      ui.primerReturnTo = target.dataset.from || 'welcome';
      ui.primerSlide = 0;
      ui.activeModal = 'primer';
      render();
      break;

    case 'primer-back':
      if ((ui.primerSlide || 0) > 0) {
        ui.primerSlide = ui.primerSlide - 1;
      } else {
        ui.activeModal = ui.primerReturnTo || 'welcome';
      }
      render();
      break;

    case 'primer-next':
      if ((ui.primerSlide || 0) < 3) {
        ui.primerSlide = (ui.primerSlide || 0) + 1;
      } else {
        ui.activeModal = 'setup';
      }
      render();
      break;

    case 'primer-goto':
      ui.primerSlide = Math.max(0, Math.min(3, Number(target.dataset.slide || 0)));
      render();
      break;

    case 'primer-vote-preview':
      ui.primerVotePreview = target.dataset.route === 'short' ? 'short' : 'main';
      render();
      break;

    case 'primer-status-preview':
      ui.primerStatusPreview = target.dataset.status || 'neutral';
      render();
      break;

    case 'close-modal':
      if (target.classList.contains('modal-backdrop') && e.target !== target) break;
      if (ui.activeModal === 'loaded_die') ui.loadedDieSelectedIndex = null;
      if (ui.activeModal === 'feedback') {
        ui.activeModal = ui.feedbackReturnTo || null;
        ui.feedbackReturnTo = null;
      } else {
        ui.activeModal = null;
      }
      ui.pendingItemAction = null;
      render();
      scheduleBotIfNeeded();
      break;

    case 'close-inspector':
      if (target.classList.contains('modal-backdrop') && e.target !== target) break;
      ui.inspectedCard = null;
      render();
      break;

    case 'vote':
      dispatchAction('cast-vote', { pathKey: target.dataset.path });
      break;

    case 'reveal-path':
      if (isPartyTraveling()) break;
      clearEventSpotlight();
      dispatchAction('reveal-path');
      break;

    case 'inspect-prompt-card': {
      const optKey = target.dataset.option;
      const entry = optKey ? ui.promptCardInspectMap?.[optKey] : null;
      if (entry?.card) {
        ui.inspectedCard = { card: entry.card, kind: entry.kind };
        render();
      }
      break;
    }

    case 'council-select-card': {
      const kind = target.dataset.kind;
      const uid = target.dataset.uid;
      if (!kind || !uid) break;
      if (ui.councilSelection && ui.councilSelection.kind === kind && ui.councilSelection.uid === uid) {
        ui.councilSelection = null;
      } else {
        ui.councilSelection = { kind, uid };
      }
      render();
      break;
    }

    case 'council-clear-card':
      ui.councilSelection = null;
      render();
      break;

    case 'inspect-council-card':
      if (s.pendingPrompt?.card) {
        ui.inspectedCard = { card: s.pendingPrompt.card, kind: s.pendingPrompt.card.cardType || 'event' };
        render();
      }
      break;

    case 'toggle-prompt-peek':
      ui.peekBoardFromPrompt = !ui.peekBoardFromPrompt;
      render();
      break;

    case 'dismiss-event-spotlight':
      clearEventSpotlight();
      render();
      scheduleBotIfNeeded();
      break;

    case 'inspect-spotlight-card':
      if (ui.eventFx?.spotlight?.card) {
        ui.inspectedCard = { card: ui.eventFx.spotlight.card, kind: 'event' };
        clearEventSpotlight();
        render();
      }
      break;

    case 'select-shop-payment': {
      const uid = target.dataset.uid;
      if (!uid) break;
      const payable = getPayableTreasures(me);
      if (!payable.some(t => t.uid === uid)) break;
      ui.selectedShopPaymentUid = ui.selectedShopPaymentUid === uid ? null : uid;
      ui.shopNeedsPaymentPick = false;
      render();
      break;
    }

    case 'resolve-prompt': {
      const optionId = target.dataset.option;
      const opt = s.pendingPrompt?.options?.find(o => o.id === optionId) || null;
      let paymentUid = null;
      if (opt?.requiresTreasurePay && s.pendingPrompt?.playerIndex === myIdx) {
        const payable = getPayableTreasures(me);
        if (payable.length === 1) {
          paymentUid = payable[0].uid;
        } else if (payable.length > 1) {
          const picked = payable.find(t => t.uid === ui.selectedShopPaymentUid);
          if (!picked) {
            ui.shopNeedsPaymentPick = true;
            render();
            break;
          }
          paymentUid = picked.uid;
        }
      }
      const stealInfo = findClassStealVictim(s, myIdx, optionId);
      if (stealInfo && s.pendingPrompt && s.pendingPrompt.playerIndex === myIdx) {
        pauseBotTimer();
        ui.pendingClassStealConfirm = { ...stealInfo, paymentUid };
        render();
        break;
      }
      ui.councilSelection = null;
      ui.peekBoardFromPrompt = false;
      ui.selectedShopPaymentUid = null;
      ui.shopNeedsPaymentPick = false;
      if (paymentUid) sfx.shopBuy();
      dispatchAction('resolve-prompt', { optionId, paymentUid });
      break;
    }

    case 'cancel-class-steal':
      if (target.classList.contains('modal-backdrop') && e.target !== target) break;
      ui.pendingClassStealConfirm = null;
      render();
      scheduleBotIfNeeded();
      break;

    case 'confirm-class-steal': {
      const info = ui.pendingClassStealConfirm;
      ui.pendingClassStealConfirm = null;
      ui.selectedShopPaymentUid = null;
      ui.shopNeedsPaymentPick = false;
      if (info?.optionId) {
        if (info.paymentUid) sfx.shopBuy();
        dispatchAction('resolve-prompt', { optionId: info.optionId, paymentUid: info.paymentUid ?? null });
      } else {
        render();
      }
      break;
    }

    case 'switch-codex-tab': {
      const nextTab = target.dataset.tab;
      if (['classes', 'enemies', 'events', 'treasures', 'maidens'].includes(nextTab)) {
        ui.codexTab = nextTab;
        sfx.uiClick();
        render();
      }
      break;
    }

    case 'inspect-codex-card': {
      const kind = target.dataset.kind;
      const id = target.dataset.id;
      const pool =
        kind === 'enemy'
          ? ENEMY_DEFS
          : kind === 'event'
          ? EVENT_DEFS
          : kind === 'treasure'
          ? TREASURE_DEFS
          : kind === 'maiden'
          ? MAIDEN_DEFS
          : [];
      const card = pool.find(c => c.id === id);
      if (card) {
        ui.inspectedCard = { card, kind };
        render();
      }
      break;
    }

    case 'equip-treasure':
      dispatchAction('equip-treasure', { uid: target.dataset.uid });
      break;

    case 'use-treasure': {
      const uid = target.dataset.uid;
      const item = me.treasureHand.find(t => t.uid === uid);
      if (!item) break;
      if (item.id === 'potion') {
        pauseBotTimer();
        ui.pendingItemAction = { source: 'potion', uid };
        ui.activeModal = 'heal_target';
        render();
      } else if (item.id === 'smoke_bomb') {
        pauseBotTimer();
        ui.pendingItemAction = { uid };
        ui.activeModal = 'smoke_bomb';
        render();
      } else if (item.id === 'seekers_lantern') {
        const hiddenSlots = [];
        s.camp.forEach((m, ci) => {
          if (m && !m.faceUpInCamp) hiddenSlots.push(ci);
        });
        if (hiddenSlots.length === 0) break;
        if (hiddenSlots.length === 1) {
          dispatchAction('use-treasure', { uid, targetArg: hiddenSlots[0] });
        } else {
          pauseBotTimer();
          ui.pendingItemAction = { uid };
          ui.activeModal = 'lantern_target';
          render();
        }
      } else if (item.id === 'loaded_die') {
        pauseBotTimer();
        ui.pendingItemAction = { uid };
        if (ui.loadedDieSelectedIndex === null) ui.loadedDieSelectedIndex = 0;
        ui.activeModal = 'loaded_die';
        render();
      } else {
        dispatchAction('use-treasure', { uid });
      }
      break;
    }

    case 'confirm-lantern-target': {
      const uid = target.dataset.uid;
      const slotIdx = Number(target.dataset.slot);
      ui.activeModal = null;
      ui.pendingItemAction = null;
      dispatchAction('use-treasure', { uid, targetArg: slotIdx });
      if (mp.mode === 'guest') render();
      break;
    }

    case 'confirm-heal-target': {
      const tIdx = Number(target.dataset.target);
      const source = target.dataset.source;
      const uid = target.dataset.uid;
      ui.activeModal = null;
      ui.pendingItemAction = null;
      if (source === 'potion') dispatchAction('use-treasure', { uid, targetArg: tIdx });
      else if (source === 'wizard') dispatchAction('use-background', { targetArg: tIdx });
      else if (source === 'red_mage') dispatchAction('red-mage-heal', { targetIdx: tIdx });
      if (mp.mode === 'guest') render();
      break;
    }

    case 'confirm-smoke-bomb':
      ui.activeModal = null;
      dispatchAction('use-treasure', { uid: target.dataset.uid, targetArg: target.dataset.reward });
      if (mp.mode === 'guest') render();
      break;

    case 'maiden-rescue':
      dispatchAction('rescue-maiden', { uid: target.dataset.uid });
      break;

    case 'maiden-comp':
      dispatchAction('set-companion', { uid: target.dataset.uid });
      break;

    case 'maiden-play':
      dispatchAction('play-maiden', { uid: target.dataset.uid });
      break;

    case 'play-maiden-barmaid':
      dispatchAction('play-maiden', { uid: target.dataset.uid });
      break;

    case 'use-background':
      if (me.background.id === 'wizard') {
        pauseBotTimer();
        ui.pendingItemAction = { source: 'wizard' };
        ui.activeModal = 'heal_target';
        render();
      } else if (me.background.id === 'astrologist') {
        pauseBotTimer();
        ui.activeModal = 'astrologist';
        render();
      } else if (me.background.id === 'evasive') {
        pauseBotTimer();
        ui.evasiveSelected = [];
        ui.activeModal = 'evasive';
        render();
      } else {
        pauseBotTimer();
        ui.activeModal = 'bg_confirm';
        render();
      }
      break;

    case 'confirm-instant-background': {
      const bgId = me.background?.id;
      ui.activeModal = null;
      if (dispatchAction('use-background')) {
        if (bgId === 'heroic') {
          ui.eventFx?.pendingFloaters?.push({ targetType: 'seat', seatIndex: myIdx, text: '☀ Grace → 2/2', tone: 'gold' });
          launchPendingEventFloaters();
        } else if (bgId === 'antihero') {
          ui.eventFx?.pendingFloaters?.push({ targetType: 'seat', seatIndex: myIdx, text: '+3 Purple Dice', tone: 'gold' });
          launchPendingEventFloaters();
        } else if (bgId === 'firebrand') {
          ui.eventFx?.pendingFloaters?.push({ targetType: 'seat', seatIndex: myIdx, text: '+3 Amber Dice', tone: 'gold' });
          launchPendingEventFloaters();
        }
      } else {
        render();
        scheduleBotIfNeeded();
      }
      break;
    }

    case 'toggle-evasive-card': {
      const k = target.dataset.key;
      const cur = ui.evasiveSelected || [];
      ui.evasiveSelected = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k];
      render();
      break;
    }

    case 'confirm-evasive': {
      const list = (ui.evasiveSelected || []).map(k => {
        const idx = k.indexOf(':');
        return { handType: k.slice(0, idx), uid: k.slice(idx + 1) };
      });
      ui.activeModal = null;
      ui.evasiveSelected = [];
      dispatchAction('use-background', { targetArg: { discardList: list } });
      if (mp.mode === 'guest') render();
      break;
    }

    case 'confirm-astrologist':
      ui.activeModal = null;
      dispatchAction('use-background', {
        targetArg: { handType: target.dataset.handtype, uid: target.dataset.uid },
      });
      if (mp.mode === 'guest') render();
      break;

    case 'dark-acolyte-ascend': {
      const maidenUid = target.dataset.uid || me.maidenHand[0]?.uid;
      if (maidenUid) {
        dispatchAction('dark-acolyte-ascend', { uid: maidenUid });
      }
      break;
    }

    case 'open-red-mage-heal':
      pauseBotTimer();
      ui.pendingItemAction = { source: 'red_mage' };
      ui.activeModal = 'heal_target';
      render();
      break;

    case 'use-lighteater':
      dispatchAction('lighteater');
      break;

    case 'use-mahagins-staff':
      dispatchAction('mahagins-staff');
      break;

    case 'use-ignore-injury':
      sfx.evadeDodge();
      dispatchAction('ignore-injury');
      break;

    case 'roll-danger':
      dispatchAction('roll-danger');
      break;

    case 'roll-attack':
      ui.loadedDieSelectedIndex = null;
      dispatchAction('roll-attack');
      break;

    case 'open-loaded-die-modal': {
      const ld = me.treasureHand.find(t => t.uid === target.dataset.uid) || me.treasureHand.find(t => t.id === 'loaded_die');
      if (ld && s.battle?.lastRoll?.dice?.length) {
        pauseBotTimer();
        ui.pendingItemAction = { uid: ld.uid };
        if (ui.loadedDieSelectedIndex === null) ui.loadedDieSelectedIndex = 0;
        ui.activeModal = 'loaded_die';
        render();
      }
      break;
    }

    case 'pick-loaded-die-modal':
      ui.loadedDieSelectedIndex = Number(target.dataset.index);
      render();
      break;

    case 'select-loaded-die':
      ui.loadedDieSelectedIndex = Number(target.dataset.index);
      render();
      break;

    case 'cancel-loaded-die':
      ui.loadedDieSelectedIndex = null;
      render();
      break;

    case 'apply-loaded-die': {
      const ld =
        me.treasureHand.find(t => t.uid === ui.pendingItemAction?.uid) ||
        me.treasureHand.find(t => t.id === 'loaded_die');
      const dieIndex =
        target.dataset.index !== undefined ? Number(target.dataset.index) : ui.loadedDieSelectedIndex;
      if (ld && dieIndex !== null && !Number.isNaN(dieIndex)) {
        ui.loadedDieSelectedIndex = null;
        ui.pendingItemAction = null;
        if (ui.activeModal === 'loaded_die') ui.activeModal = null;
        dispatchAction('use-treasure', {
          uid: ld.uid,
          targetArg: { dieIndex, newFace: target.dataset.face },
        });
      }
      break;
    }

    case 'resolve-attack':
      if (ui.diceAnim.active.attack) return;
      ui.loadedDieSelectedIndex = null;
      dispatchAction('confirm-roll');
      break;

    // Inspection actions (strictly respect hidden cards!)
    case 'inspect-my-card': {
      const kind = target.dataset.kind;
      const uid = target.dataset.uid;
      const card =
        me.pathHand.find(c => c.uid === uid) ||
        me.maidenHand.find(c => c.uid === uid) ||
        me.treasureHand.find(c => c.uid === uid);
      if (card && !card.hidden) {
        ui.inspectedCard = { card, kind };
        render();
      }
      break;
    }

    case 'inspect-bot-card': {
      if (!isGodmodeOn()) break;
      const pl = s.players[Number(target.dataset.player)];
      const kind = target.dataset.kind;
      const uid = target.dataset.uid;
      const card =
        pl.pathHand.find(c => c.uid === uid) ||
        pl.maidenHand.find(c => c.uid === uid) ||
        pl.treasureHand.find(c => c.uid === uid);
      if (card && !card.hidden) {
        ui.inspectedCard = { card, kind };
        render();
      }
      break;
    }

    case 'inspect-seat-slot': {
      const pl = s.players[Number(target.dataset.player)];
      const slot = target.dataset.slot;
      if (slot === 'background') ui.inspectedCard = { card: pl.background, kind: 'background' };
      else if (slot === 'class' && pl.classId) ui.inspectedCard = { card: CLASS_BY_ID[pl.classId], kind: 'class' };
      else if (slot === 'equipment' && pl.equipment) ui.inspectedCard = { card: pl.equipment, kind: 'treasure' };
      else if (slot === 'companion' && pl.companion) ui.inspectedCard = { card: pl.companion, kind: 'maiden' };
      render();
      break;
    }

    case 'inspect-board-card': {
      const pathKey = target.dataset.path;
      const slotIdx = Number(target.dataset.slot);
      let slotObj = null;
      if (pathKey === 'active') slotObj = s.activePath?.[slotIdx];
      else if (pathKey === 'gate') slotObj = s.gateRoad?.[slotIdx];
      else if (pathKey === 'main') slotObj = s.mainRoad?.[slotIdx];
      else if (pathKey === 'shortcut') slotObj = s.shortcut?.[slotIdx];
      else if (pathKey === 'dest') slotObj = s.destination;
      const card = slotObj?.card;
      const canSee = isGodmodeOn() || slotObj?.faceUp || slotObj?.placedBy === myIdx;
      if (card && !card.hidden && canSee) {
        ui.inspectedCard = { card, kind: card.cardType };
        render();
      }
      break;
    }

    case 'inspect-battle-enemy':
      if (s.battle?.enemy) {
        ui.inspectedCard = { card: s.battle.enemy, kind: 'enemy' };
        render();
      }
      break;

    case 'inspect-camp': {
      const m = s.camp[Number(target.dataset.index)];
      if (m && !m.hidden && (isGodmodeOn() || m.faceUpInCamp)) {
        ui.inspectedCard = { card: m, kind: 'maiden' };
        render();
      }
      break;
    }

    case 'inspect-boss': {
      const b = s.escapedBosses[Number(target.dataset.index)];
      if (b) {
        ui.inspectedCard = { card: b, kind: 'enemy' };
        render();
      }
      break;
    }

    case 'inspect-class-id': {
      const c = CLASS_BY_ID[target.dataset.id];
      if (c) {
        ui.activeModal = null;
        ui.inspectedCard = { card: c, kind: 'class' };
        render();
      }
      break;
    }
  }
});

// Pointer-based click-and-drag for Path placement, Maiden Camp/Companion, Equipment, and Potion heal
const DRAG_THRESHOLD_PX = 6;

appEl.addEventListener('dragstart', e => {
  if (e.target.closest('[data-drag-kind]')) {
    e.preventDefault();
  }
});

appEl.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.target.closest('button')) return;
  const cardEl = e.target.closest('[data-drag-kind][data-drag-uid]');
  if (!cardEl) return;

  const dragKind = cardEl.dataset.dragKind;
  const uid = cardEl.dataset.dragUid;
  const s = ui.state;
  const me = s.players[ui.mySeatIndex];
  if (!me || s.status !== 'playing') return;

  let card = null;
  let renderKind = null;
  if (dragKind === 'path') {
    if (!isMyPlacementTurn()) return;
    card = me.pathHand.find(c => c.uid === uid);
    renderKind = card?.cardType;
  } else if (dragKind === 'maiden') {
    if (s.phase === 'battle') return;
    card = me.maidenHand.find(c => c.uid === uid);
    renderKind = 'maiden';
  } else if (dragKind === 'equip') {
    if (s.phase === 'battle') return;
    card = me.treasureHand.find(c => c.uid === uid && c.type === 'Equipment');
    renderKind = 'treasure';
  } else if (dragKind === 'potion') {
    card = me.treasureHand.find(c => c.uid === uid && c.id === 'potion');
    renderKind = 'treasure';
  } else if (dragKind === 'shop_pay') {
    if (!s.pendingPrompt || s.pendingPrompt.playerIndex !== ui.mySeatIndex) return;
    card = getPayableTreasures(me).find(c => c.uid === uid) || null;
    renderKind = 'treasure';
  }
  if (!card) return;

  if (ui.dragState) cancelPathDrag();

  const rect = cardEl.getBoundingClientRect();
  const isTouch = e.pointerType === 'touch';
  ui.dragState = {
    dragKind,
    renderKind,
    uid,
    card,
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    lastX: e.clientX,
    lastY: e.clientY,
    offsetX: isTouch ? Math.round(rect.width / 2) : Math.max(16, Math.min(rect.width - 16, e.clientX - rect.left)),
    offsetY: isTouch ? Math.round(rect.height + 12) : Math.max(16, Math.min(rect.height - 16, e.clientY - rect.top)),
    active: false,
    ghostEl: null,
    hoveredSlot: null,
  };
});

window.addEventListener('pointermove', e => {
  const d = ui.dragState;
  if (!d || e.pointerId !== d.pointerId) return;
  d.lastX = e.clientX;
  d.lastY = e.clientY;

  if (!d.active) {
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_THRESHOLD_PX) return;
    if (d.dragKind === 'path' && !isMyPlacementTurn()) {
      cancelPathDrag();
      return;
    }
    d.active = true;
    ui.mobileSelectedPathUid = null;
    sfx.unlock();
    music.unlock();
    sfx.cardPickup();
    d.ghostEl = createDragGhost(d.card, d.renderKind);
    document.body.appendChild(d.ghostEl);
    document.body.classList.add('is-dragging-path-card');
    const src = Array.from(appEl.querySelectorAll('[data-drag-uid]')).find(
      el => el.dataset.dragUid === d.uid && el.dataset.dragKind === d.dragKind
    );
    if (src) src.classList.add('dragging-source');
    setDragTargetHighlights(d.dragKind, d.card, true);
    window.getSelection?.()?.removeAllRanges?.();
  }

  e.preventDefault();
  positionDragGhost(d.ghostEl, e.clientX, e.clientY, d.offsetX, d.offsetY);
  if (isMobileViewport() && d.dragKind === 'path' && d.startY - e.clientY > 24) {
    const dock = appEl.querySelector('.player-dock.is-magic-drawer.is-drawer-open');
    if (dock && !dock.classList.contains('is-drag-tucked')) {
      dock.classList.add('is-drag-tucked');
    }
  }
  setHoveredDropSlot(findDropSlotAt(e.clientX, e.clientY));
});

window.addEventListener('pointerup', e => {
  const d = ui.dragState;
  if (!d || e.pointerId !== d.pointerId) return;

  if (!d.active) {
    ui.dragState = null;
    return;
  }

  const dropSlot = findDropSlotAt(e.clientX, e.clientY);
  const { dragKind, uid } = d;
  const pathKey = dropSlot?.dataset.dropPath || null;
  const slotIdx = dropSlot && dropSlot.dataset.dropSlot != null ? Number(dropSlot.dataset.dropSlot) : null;
  const dropZone = dropSlot?.dataset.dropZone || null;
  const shopDropOption = dropSlot?.dataset.shopDropOption || null;

  ui.suppressClickUntil = Date.now() + 250;
  cancelPathDrag();

  if (dragKind === 'path' && pathKey && Number.isInteger(slotIdx)) {
    ui.lastDragDropPoint = { x: e.clientX, y: e.clientY, at: Date.now() };
    if (isMobileViewport() && ui.magicDrawer?.open) {
      closeMobileMagicDrawer({ immediate: true, render: false });
    }
    dispatchAction('place-path-card', { uid, pathKey, slotIdx });
  } else if (dragKind === 'maiden' && dropZone === 'camp') {
    dispatchAction('rescue-maiden', { uid });
  } else if (dragKind === 'maiden' && dropZone === 'companion') {
    dispatchAction('set-companion', { uid });
  } else if (dragKind === 'equip' && dropZone === 'equip') {
    dispatchAction('equip-treasure', { uid });
  } else if (dragKind === 'potion' && dropZone?.startsWith('heal-')) {
    const tIdx = Number(dropZone.split('-')[1]);
    if (Number.isInteger(tIdx)) {
      dispatchAction('use-treasure', { uid, targetArg: tIdx });
    }
  } else if (dragKind === 'shop_pay' && shopDropOption) {
    const s = ui.state;
    const myIdx = ui.mySeatIndex;
    const stealInfo = findClassStealVictim(s, myIdx, shopDropOption);
    if (stealInfo && s.pendingPrompt && s.pendingPrompt.playerIndex === myIdx) {
      pauseBotTimer();
      ui.pendingClassStealConfirm = { ...stealInfo, paymentUid: uid };
      render();
      return;
    }
    ui.councilSelection = null;
    ui.peekBoardFromPrompt = false;
    ui.selectedShopPaymentUid = null;
    ui.shopNeedsPaymentPick = false;
    dispatchAction('resolve-prompt', { optionId: shopDropOption, paymentUid: uid });
  }
});

window.addEventListener('pointercancel', e => {
  if (ui.dragState && e.pointerId === ui.dragState.pointerId) {
    cancelPathDrag();
  }
});

window.addEventListener('blur', () => {
  if (ui.dragState) cancelPathDrag();
});

// Keyboard shortcuts: [G] toggles Godmode, [M] toggles SFX, [N] toggles Music, [Space] steps bot in Step mode, [Esc] closes inspector/modals
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
  if (ui.storyScene) {
    if (e.key === 'Escape') {
      e.preventDefault();
      sfx.storyCue('advance');
      closeStoryScene();
      return;
    }
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
      e.preventDefault();
      advanceStoryScene();
      return;
    }
  }
  if (e.key === 'p' || e.key === 'P') {
    if (ui.state?.status === 'playing' && !isPreGameOverlayOpen()) {
      e.preventDefault();
      setGamePaused(!ui.paused);
    }
  } else if (e.key === 'n' || e.key === 'N') {
    music.toggleMute();
    render();
  } else if (e.key === 'm' || e.key === 'M') {
    sfx.toggleMute();
    render();
  } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (isFullscreenSupported()) {
      e.preventDefault();
      toggleFullscreen();
    }
  } else if (e.key === 'g' || e.key === 'G') {
    if (!canUseGodmode()) return;
    ui.godmode = !ui.godmode;
    render();
  } else if (e.key === ' ' && mp.mode !== 'guest' && ui.botSpeed === 'step' && !isBotPausedByUI()) {
    if (getNextBotActor(ui.state)) {
      e.preventDefault();
      sfx.unlock();
      music.unlock();
      stepBotAI(ui.state);
      ensureDefaultSelection();
      if (mp.mode === 'host') mp.broadcastGameState(ui.state);
      render();
    }
  } else if (e.key === 'Escape') {
    if (ui.dragState) {
      cancelPathDrag();
    } else if (ui.revealedCardNotice) {
      ui.revealedCardNotice = null;
      render();
      scheduleBotIfNeeded();
    } else if (ui.campWipeNotice) {
      ui.campWipeNotice = null;
      render();
      scheduleBotIfNeeded();
    } else if (ui.receivedMaidenNotice) {
      ui.receivedMaidenNotice = ui.receivedMaidenQueue.shift() || null;
      render();
      scheduleBotIfNeeded();
    } else if (ui.mobileLogOpen) {
      ui.mobileLogOpen = false;
      render();
    } else if (ui.inspectedCard) {
      ui.inspectedCard = null;
      render();
    } else if (ui.activeModal && ui.activeModal !== 'setup') {
      ui.activeModal = null;
      ui.pendingItemAction = null;
      render();
      scheduleBotIfNeeded();
    }
  }
});

document.addEventListener('fullscreenchange', () => render());
document.addEventListener('webkitfullscreenchange', () => render());

render();
