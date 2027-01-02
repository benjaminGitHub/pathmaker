// Shared Playtest Feedback transport for in-game modal & standalone feedback.html

export const FEEDBACK_BUILD_VERSION = (() => {
  try {
    const v = new URL(import.meta.url).searchParams.get('v');
    if (v && /^[a-zA-Z0-9._-]+$/.test(v)) return v;
  } catch (_) {}
  return '20270101e';
})();

// Deployed Google Apps Script Web App URL for Treasures and Maidens — Playtest Feedback Sheet:
export const FEEDBACK_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbz2XcwWG0xxymqdCVPcHx0qD9e-RZwMAbntVf_-oftkuocS1Yo9Xp7PPwqool17pxAm/exec';

export const FEEDBACK_MAX_CHARS = 1000;

export function sanitizeFeedbackField(val, maxLen = FEEDBACK_MAX_CHARS) {
  const cleaned = String(val == null ? '' : val)
    .replace(/[\u{E0000}-\u{E007F}]/gu, '')
    .replace(/[\u00AD\u034F\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim();
  const truncated = cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
  return /^[=+\-@\t\r]/.test(truncated) ? `'${truncated}` : truncated;
}

export const FEEDBACK_CATEGORIES = [
  { id: 'Bug', label: 'Bug' },
  { id: 'Balance', label: 'Balance' },
  { id: 'UX / Mobile', label: 'Mobile / UX' },
  { id: 'Rules / Clarity', label: 'Rules / Clarity' },
  { id: 'Idea / Polish', label: 'Idea / Polish' },
  { id: 'General', label: 'General' },
];

const TESTER_STORAGE_KEY = 'pathmaker_feedback_tester';
const ENDPOINT_OVERRIDE_KEY = 'pathmaker_feedback_endpoint';

export function getSavedTesterName() {
  try {
    return localStorage.getItem(TESTER_STORAGE_KEY) || '';
  } catch (_) {
    return '';
  }
}

export function saveTesterName(name) {
  try {
    const clean = sanitizeFeedbackField(name, 60).replace(/^'/, '');
    if (clean) localStorage.setItem(TESTER_STORAGE_KEY, clean);
  } catch (_) {}
}

export function getFeedbackEndpoint() {
  if (FEEDBACK_ENDPOINT && FEEDBACK_ENDPOINT.trim()) return FEEDBACK_ENDPOINT.trim();
  try {
    const params = new URLSearchParams(window.location.search);
    const q = (params.get('endpoint') || '').trim();
    if (q && /^https:\/\/script\.google\.com\/macros\/s\//.test(q)) {
      localStorage.setItem(ENDPOINT_OVERRIDE_KEY, q);
      return q;
    }
    const saved = (localStorage.getItem(ENDPOINT_OVERRIDE_KEY) || '').trim();
    if (saved) return saved;
  } catch (_) {}
  return '';
}

export function isFeedbackEndpointConfigured() {
  return Boolean(getFeedbackEndpoint());
}

export function detectDeviceSummary() {
  try {
    const w = window.innerWidth || 0;
    const h = window.innerHeight || 0;
    const isTouch = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
    const kind = w <= 900 || (isTouch && w <= 1024) ? 'Mobile' : 'Desktop';
    return `${kind} (${w}×${h})`;
  } catch (_) {
    return 'Unknown';
  }
}

export function buildGameFeedbackContext(state, mpMode = 'local') {
  const device = detectDeviceSummary();
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (!state) {
    return {
      mode: 'Standalone',
      roundPhase: 'N/A',
      outcome: 'N/A',
      playmat: 'N/A',
      device,
      build: FEEDBACK_BUILD_VERSION,
      userAgent,
    };
  }

  const count = state.players?.length || 4;
  const humans = (state.players || []).filter(p => !p.isBot).length;
  const netTag = mpMode === 'host' ? 'Online Host' : mpMode === 'client' ? 'Online Guest' : humans > 1 ? 'Hotseat' : 'Solo';
  const mode = `${count === 2 ? '2P Duo' : `${count}P`} · ${netTag}`;

  const phaseLabels = {
    placement: 'Mapping',
    voting: 'Travel Vote',
    pathing: 'Travel',
    battle: 'Battle',
  };
  const phaseName = phaseLabels[state.phase] || state.phase || 'Active';
  const roundPhase = `Round ${state.turnNumber || 1} · ${phaseName}`;

  let outcome = 'In Progress';
  if (state.status === 'won') {
    const isCampWin = Boolean(state.lastCampReveal?.endedGame && state.lastCampReveal?.outcome === 'won');
    outcome = isCampWin
      ? 'Won (4 Camp Maidens)'
      : state.winningBoss?.name
        ? `Won (Slain ${state.winningBoss.name})`
        : 'Won';
  } else if (state.status === 'lost') {
    const isCampLoss = Boolean(state.lastCampReveal?.endedGame);
    const isConv = (state.escapedBosses || []).length >= 3;
    outcome = isCampLoss
      ? `Lost (${state.lastCampReveal?.witchCount || 2}+ Camp Witches)`
      : isConv
        ? 'Lost (3/3 Convergence)'
        : 'Lost (Deck Exhausted)';
  }

  const matNames = {
    crossroads: 'Crossroads (1A)',
    twin_trails: 'Twin Trails (1B)',
    bramble_gauntlet: 'Bramble Gauntlet (2A)',
    gatehouse: 'The Gatehouse (2B)',
  };
  const playmat = matNames[state.playmatId] || state.playmatId || 'Crossroads';

  return {
    mode,
    roundPhase,
    outcome,
    playmat,
    device,
    build: FEEDBACK_BUILD_VERSION,
    userAgent,
  };
}

export function buildStandaloneFeedbackUrl(ctx = {}) {
  const params = new URLSearchParams();
  if (ctx.mode) params.set('mode', ctx.mode);
  if (ctx.roundPhase) params.set('roundPhase', ctx.roundPhase);
  if (ctx.outcome) params.set('outcome', ctx.outcome);
  if (ctx.playmat) params.set('playmat', ctx.playmat);
  if (ctx.build) params.set('build', ctx.build);
  const qs = params.toString();
  return qs ? `feedback.html?${qs}` : 'feedback.html';
}

export function formatFeedbackText(payload) {
  const cleanMsg = sanitizeFeedbackField(payload.feedback, FEEDBACK_MAX_CHARS);
  const cleanTester = payload.tester ? sanitizeFeedbackField(payload.tester, 60) : '';
  const lines = [
    `[Treasures and Maidens · ${payload.category || 'General'}${payload.rating ? ` · ${payload.rating}/5` : ''}]`,
    cleanTester ? `From: ${cleanTester}` : null,
    `Feedback: ${cleanMsg}`,
    payload.includeContext === false
      ? null
      : `Context: ${payload.mode || 'Standalone'} | ${payload.roundPhase || 'N/A'} | ${payload.outcome || 'N/A'} | Mat: ${payload.playmat || 'N/A'} | ${payload.device || detectDeviceSummary()} | Build ${payload.build || FEEDBACK_BUILD_VERSION}`,
  ].filter(Boolean);
  return lines.join('\n');
}

export async function submitFeedback(payload) {
  const text = sanitizeFeedbackField(payload?.feedback || '', FEEDBACK_MAX_CHARS);
  if (!text) {
    return { ok: false, error: 'Please write a quick note before sending.' };
  }

  const tester = sanitizeFeedbackField(payload?.tester || '', 60);
  if (tester) saveTesterName(tester);

  const includeContext = payload?.includeContext !== false;
  const body = {
    tester: tester || 'Anonymous',
    category: sanitizeFeedbackField(payload?.category || 'General', 40),
    rating: payload?.rating || '',
    feedback: text,
    mode: includeContext ? sanitizeFeedbackField(payload?.mode || 'Standalone', 60) : '',
    device: includeContext ? sanitizeFeedbackField(payload?.device || detectDeviceSummary(), 80) : '',
    roundPhase: includeContext ? sanitizeFeedbackField(payload?.roundPhase || '', 80) : '',
    outcome: includeContext ? sanitizeFeedbackField(payload?.outcome || '', 120) : '',
    playmat: includeContext ? sanitizeFeedbackField(payload?.playmat || '', 60) : '',
    build: sanitizeFeedbackField(payload?.build || FEEDBACK_BUILD_VERSION, 40),
    userAgent: includeContext
      ? sanitizeFeedbackField(payload?.userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : ''), 240)
      : '',
  };

  const formattedText = formatFeedbackText({ ...body, includeContext });
  const endpoint = getFeedbackEndpoint();
  if (!endpoint) {
    return {
      ok: false,
      unconfigured: true,
      formattedText,
      error: 'The feedback Google Sheet webhook URL is not connected yet — copy your report below or ask the host to connect it.',
    };
  }

  try {
    // Google Apps Script Web Apps redirect on POST (302); text/plain + no-cors avoids CORS preflight failures on GitHub Pages.
    await fetch(endpoint, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    });
    return { ok: true, formattedText };
  } catch (err) {
    return {
      ok: false,
      formattedText,
      error: `Could not reach the feedback sheet (${err?.message || 'network error'}). You can copy your report below instead.`,
    };
  }
}
