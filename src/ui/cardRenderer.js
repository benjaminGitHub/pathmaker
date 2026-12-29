// Pathmaker — Live Data-Driven Grimoire-Tarot Card Renderer
// Renders all 6 deck types directly from src/data/cards.js over clean borderless artwork.
// Visual style: Direction A (Dark Illuminated Grimoire frame & brass/obsidian header)
//             + Direction C (Ornate Tarot corner filigree, 3D colored dice crests, tapered parchment scroll banner).

import { ART_BUNDLE } from '../data/artBundle.js';
import { BACKS } from '../data/cards.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Resolve bundled borderless artwork data URI (with legacy assets/<cat>/ fallback).
 * e.g. 'assets/art/enemies/bandit.webp' -> ART_BUNDLE['assets/art/enemies/bandit.webp']
 */
export function cleanArtUrl(path) {
  if (!path) return ART_BUNDLE[BACKS.path] || BACKS.path;
  if (path.startsWith('assets/') && !path.startsWith('assets/art/') && !path.startsWith('assets/backs/') && !path.startsWith('assets/players/') && !path.startsWith('assets/icons/')) {
    const cleanPath = 'assets/art/' + path.slice('assets/'.length);
    if (ART_BUNDLE[cleanPath]) return ART_BUNDLE[cleanPath];
  }
  return ART_BUNDLE[path] || path;
}

const DIE_PALETTE = {
  red: { top: '#e24c4c', mid: '#b92626', dark: '#781313', rim: '#f8a5a5', ink: '#fff7f7', pip: '✕' },
  black: { top: '#4b464d', mid: '#262328', dark: '#110f12', rim: '#a89f96', ink: '#f6efe2', pip: '⚔' },
  blue: { top: '#4a8cd4', mid: '#265c9b', dark: '#15345c', rim: '#a9d0fb', ink: '#f0f7ff', pip: '✦' },
  amber: { top: '#b8843b', mid: '#946525', dark: '#614013', rim: '#e6c184', ink: '#fff5df', pip: '🛡' },
  purple: { top: '#9c5ac7', mid: '#68328c', dark: '#3c1854', rim: '#ddb5f7', ink: '#faf2ff', pip: '✦' },
};

/**
 * Render a beveled 3D Tarot-style colored die SVG (Direction C signature icon).
 * @param {'red'|'black'|'blue'|'amber'|'purple'} color
 * @param {object} [opts]
 * @param {boolean} [opts.blank] - renders blank/hollow die face
 * @param {boolean} [opts.inline] - smaller inline icon for rules text
 * @param {boolean} [opts.danger] - red danger skull/cross icon styling
 */
export function renderDieSvg(color, opts = {}) {
  const c = DIE_PALETTE[color] || DIE_PALETTE.black;
  const cls = opts.inline ? 'pm-die-svg pm-die-inline' : 'pm-die-svg';
  const blank = Boolean(opts.blank);

  // Inner symbol on the beveled die face
  let inner = '';
  if (blank) {
    // Hollow dashed diamond / empty ring for "Blank"
    inner = `<rect x="7.5" y="7.5" width="9" height="9" rx="2.2" fill="none" stroke="${c.ink}" stroke-opacity="0.72" stroke-width="1.4" stroke-dasharray="2.2 1.6"/>`;
  } else if (color === 'red' || opts.danger) {
    // Bold 3-talon beast claw emblem on the Red Danger die
    inner = `
      <path d="M6.9 6.2 C5.8 9.9, 6.5 13.7, 8.2 17.4 C8.6 14.0, 9.0 10.9, 9.8 7.6 Z" fill="${c.ink}"/>
      <path d="M10.9 5.3 C10.3 9.6, 10.7 14.0, 12.2 18.9 C13.1 14.3, 13.6 10.2, 13.9 5.9 Z" fill="${c.ink}"/>
      <path d="M15.0 6.5 C15.1 10.2, 15.7 13.7, 15.5 17.1 C17.1 13.7, 17.9 10.2, 17.6 7.3 Z" fill="${c.ink}"/>
    `;
  } else if (color === 'amber') {
    // Aged Amber shield emblem
    inner = `<path d="M12 6.6L16.4 8.4v3.4c0 2.7-1.8 4.6-4.4 5.6-2.6-1-4.4-2.9-4.4-5.6V8.4L12 6.6z" fill="${c.ink}" fill-opacity="0.92"/>`;
  } else if (color === 'purple') {
    // Arcana diamond spark
    inner = `<path d="M12 6.2L15.8 12 12 17.8 8.2 12z" fill="${c.ink}" fill-opacity="0.95"/>`;
  } else if (color === 'blue') {
    // Four-point arcane star
    inner = `<path d="M12 6.2l1.5 4.3 4.3 1.5-4.3 1.5L12 17.8l-1.5-4.3L6.2 12l4.3-1.5z" fill="${c.ink}" fill-opacity="0.95"/>`;
  } else {
    // Black die sword/cross-pip
    inner = `<path d="M12 6.5l1.6 4.4L17 12l-3.4 1.1L12 17.5l-1.6-4.4L7 12l3.4-1.1z" fill="${c.ink}" fill-opacity="0.92"/>`;
  }

  return `
    <svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1.5" y="1.5" width="21" height="21" rx="5.2" fill="${c.dark}" stroke="${c.rim}" stroke-width="1.35"/>
      <rect x="2.5" y="2.2" width="19" height="18.2" rx="4.2" fill="${c.mid}"/>
      <path d="M5.5 3.4h13c1.2 0 2.1.9 2.1 2.1v2.2c-4.2-1.4-13-1.4-17.2 0V5.5c0-1.2.9-2.1 2.1-2.1z" fill="${c.top}" fill-opacity="0.72"/>
      ${inner}
    </svg>
  `;
}

function renderHeartSvg() {
  return `
    <svg class="pm-crest-svg" viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <radialGradient id="pmRubyHeart" cx="35%" cy="30%" r="72%">
          <stop offset="0%" stop-color="#ff6b6b"/>
          <stop offset="42%" stop-color="#c82127"/>
          <stop offset="100%" stop-color="#6e0b11"/>
        </radialGradient>
      </defs>
      <path d="M12 21.4C11.4 20.9 2.8 15 2.8 8.7 2.8 5.3 5.4 2.8 8.5 2.8c1.8 0 3 .9 3.5 2 .5-1.1 1.7-2 3.5-2 3.1 0 5.7 2.5 5.7 5.9 0 6.3-8.6 12.2-9.2 12.7z"
            fill="url(#pmRubyHeart)" stroke="#f0c774" stroke-width="1.65"/>
      <path d="M12 19.3C9.6 17.5 4.8 13.4 4.8 8.9c0-2.1 1.6-3.9 3.7-3.9 1.4 0 2.5.8 3.5 2.1 1-1.3 2.1-2.1 3.5-2.1 2.1 0 3.7 1.8 3.7 3.9 0 4.5-4.8 8.6-7.2 10.4z"
            fill="none" stroke="rgba(255,212,212,0.28)" stroke-width="0.9"/>
      <path d="M7.1 6.1c-1.2.4-2 1.5-2.1 2.9" stroke="#ffd2d2" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.82"/>
    </svg>
  `;
}

function renderLootMedallion(type, count) {
  const isTreasure = type === 'treasure';
  const iconPath = isTreasure ? 'assets/icons/loot_treasure.webp' : 'assets/icons/loot_maiden.webp';
  const src = ART_BUNDLE[iconPath] || iconPath;
  const label = `${count} ${isTreasure ? 'Treasure' : 'Maiden'}${count === 1 ? '' : 's'}`;
  return `
    <div class="pm-loot-medallion pm-loot-${type}" title="${esc(label)}">
      <div class="pm-loot-frame">
        <img class="pm-loot-img" src="${esc(src)}" alt="" draggable="false" />
      </div>
      <span class="pm-loot-count">×${count}</span>
    </div>
  `;
}

export function renderKingRoadSvg() {
  return `
    <svg class="pm-align-svg pm-road-crown-svg" viewBox="0 0 16 14" aria-hidden="true">
      <path d="M 2 11 L 1 4 L 5 7 L 8 2.2 L 11 7 L 15 4 L 14 11 Z"
            fill="#f5cc70" stroke="#2b1908" stroke-width="1.2" stroke-linejoin="round" />
      <rect x="2" y="11" width="12" height="2" rx="0.6"
            fill="#d9a441" stroke="#2b1908" stroke-width="1" />
    </svg>
  `;
}

export function renderDangerRoadSvg() {
  return `
    <svg class="pm-align-svg pm-road-skull-svg" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M 8 2 C 4.8 2 3 4.2 3 7.2 C 3 9.1 4 10.4 5.2 11.1 L 5.2 13.2 L 10.8 13.2 L 10.8 11.1 C 12 10.4 13 9.1 13 7.2 C 13 4.2 11.2 2 8 2 Z"
            fill="#f3d7cf" stroke="#1e0b0c" stroke-width="1.3" stroke-linejoin="round" />
      <circle cx="6.2" cy="7.3" r="1.15" fill="#2a0d0e" />
      <circle cx="9.8" cy="7.3" r="1.15" fill="#2a0d0e" />
      <line x1="7" y1="11.2" x2="7" y2="13.2" stroke="#1e0b0c" stroke-width="1" />
      <line x1="9" y1="11.2" x2="9" y2="13.2" stroke="#1e0b0c" stroke-width="1" />
    </svg>
  `;
}

function renderCategoryGlyph(category) {
  if (category === 'Star') return { glyph: '★', label: 'Star', cls: 'cat-star' };
  if (category === 'Crescent') return { glyph: '☾', label: 'Crescent', cls: 'cat-crescent' };
  if (category === 'Shield') return { glyph: '🛡', label: 'Shield', cls: 'cat-shield' };
  if (category === 'Wand') return { glyph: '✦', label: 'Wand', cls: 'cat-wand' };
  return { glyph: '◆', label: 'Evolved', cls: 'cat-none' };
}

/**
 * Format card rules text with inline colored die SVGs and bold keyword highlights.
 */
export function formatCardRulesHtml(rawText) {
  if (!rawText) return '';
  let html = esc(rawText);

  // Replace colored die blank phrases first (e.g. "2 blue blanks", "an Amber Blank", "Red Blank dice", "black blank")
  html = html.replace(
    /\b(red|black|blue|amber|purple)\s+(blanks?)\b/gi,
    (_, col, word) => {
      const c = col.toLowerCase();
      return `<span class="pm-inline-die-token die-${c}">${renderDieSvg(c, { inline: true, blank: true })}${col} ${word}</span>`;
    }
  );

  // Replace colored die hit phrases (e.g. "blue hits", "black hits", "purple hits")
  html = html.replace(
    /\b(red|black|blue|amber|purple)\s+(hits?)\b/gi,
    (_, col, word) => {
      const c = col.toLowerCase();
      return `<span class="pm-inline-die-token die-${c}">${renderDieSvg(c, { inline: true })}${col} ${word}</span>`;
    }
  );

  // Replace colored die / dice mentions (e.g. "Amber die", "Purple dice", "red die")
  html = html.replace(
    /\b(red|black|blue|amber|purple)\s+(die|dice)\b/gi,
    (_, col, word) => {
      const c = col.toLowerCase();
      return `<span class="pm-inline-die-token die-${c}">${renderDieSvg(c, { inline: true })}${col} ${word}</span>`;
    }
  );

  // Bold key Pathmaker game terms (only outside HTML tags)
  const keywords = [
    'Reward',
    'Pending Injuries',
    'Pending Injury',
    'The Convergence',
    'Convergence',
    'Companion',
    'Equipment',
    'Grace',
    'Camp',
    'K\\.O\\.d',
    'Once per game',
  ];
  const kwRe = new RegExp(`(?![^<]*>)\\b(${keywords.join('|')})\\b`, 'g');
  html = html.replace(kwRe, '<strong>$1</strong>');

  return html;
}

/**
 * Render top-right dice crests from a dice map like { yellow: 2 } or { black: 1, blue: 1 }.
 */
function renderDicePoolCrests(diceMap) {
  if (!diceMap) return '';
  const entries = Object.entries(diceMap).filter(([, n]) => n > 0);
  if (entries.length === 0) return '';
  return entries
    .map(
      ([col, count]) => `
      <div class="pm-crest pm-crest-die die-${col}" title="+${count} ${col} ${count === 1 ? 'die' : 'dice'}">
        ${renderDieSvg(col)}
        <span class="pm-crest-badge">${count > 1 ? `×${count}` : '+1'}</span>
      </div>
    `
    )
    .join('');
}

/**
 * Short 1-line summary for compact hand thumbnails so tiny cards stay super readable.
 */
function getCompactFooterText(card, kind) {
  if (kind === 'enemy') {
    if (card.isBoss) return 'BOSS · Defeat to Win';
    const enemyShortLabels = {
      living_weapon: 'Loot: +1 Black, +1 Blue',
      warrior_princess: 'Skip & +1 Grace · Companion',
      angel: 'All +1 Grace · +4 Tr',
    };
    if (enemyShortLabels[card.id]) return enemyShortLabels[card.id];
    const parts = [];
    if (card.maidens) parts.push(`${card.maidens} Maiden${card.maidens > 1 ? 's' : ''}`);
    if (card.treasures) parts.push(`${card.treasures} Treasure${card.treasures > 1 ? 's' : ''}`);
    if (parts.length) return parts.join(' · ');
    if (card.lightEffect || card.darkEffect) return 'Road Effect';
    return 'Enemy';
  }
  if (kind === 'event') {
    const eventShortLabels = {
      romantic_vista: 'Reward 1 Maiden',
      traveling_merchant: 'Shop 4 · Spend Grace +1 Tr',
      inn: 'Pay 1 Heal · Brawl / Brawler',
      barracks: 'Heal 1 · Archer / +1 Tr',
      sirens_song: 'Face-Up · Lures Path · -1 Grace',
      dark_shrine: '2 Grace→Knight · Sacrifice→Acolyte',
      wingman: 'Deal Maiden to Ally',
      chapel: 'Pay 1: +1 Grace/Class · Purge',
      betrothal: 'Swap Companion',
      premonition: 'Peek 1 Camp Card',
      quiet_graveyard: 'Heal +1 Grace · Discard Loot',
      dark_forest: 'Add Camp Maiden · Shuffle',
      brief_respite: 'All Heal 1 HP',
      magic_tower: 'Mage · Mystic / Camp Peek',
      abandoned_cart: '+1 Tr · -1 HP',
      conscription: 'Soldier · -1 Grace',
      back_alley: 'Rogue+Peek · Gambler+Maiden',
      separation: 'Discard Companion',
      gift: 'Give Treasure · -1 Grace +1 Tr',
      trailblaze: 'Replace Destination',
      council: 'Refresh All Backgrounds',
      inquisition: 'Purge Camp Maiden',
    };
    if (eventShortLabels[card.id]) return eventShortLabels[card.id];
    if (card.lightEffect && card.darkEffect) return '☀ Light / ☾ Dark';
    if (card.darkEffect && !card.effect) return '☾ Dark Event';
    if (card.lightEffect && !card.effect) return '☀ Light Event';
    const first = (card.effect || '').split('.')[0];
    return first.length > 26 ? `${first.slice(0, 24)}…` : first || 'Event';
  }
  if (kind === 'maiden') {
    if (card.isWitch) return '⚠ WITCH · Hazard';
    const diceEntries = Object.entries(card.companionDice || {}).filter(([, n]) => n > 0);
    if (diceEntries.length) {
      const totalDice = diceEntries.reduce((sum, [, n]) => sum + n, 0);
      const dTxt = diceEntries.map(([c, n]) => `+${n} ${c[0].toUpperCase() + c.slice(1)}`).join(', ');
      return `Companion: ${dTxt} ${totalDice === 1 ? 'Die' : 'Dice'}`;
    }
    return 'Safe Maiden';
  }
  if (kind === 'treasure') {
    if (card.cannotSpend) return '+1 Purple · +1 Red';
    const diceEntries = Object.entries(card.dice || {}).filter(([, n]) => n > 0);
    if (diceEntries.length) {
      const totalDice = diceEntries.reduce((sum, [, n]) => sum + n, 0);
      const dTxt = diceEntries.map(([c, n]) => `+${n} ${c[0].toUpperCase() + c.slice(1)}`).join(', ');
      return `${dTxt} ${totalDice === 1 ? 'Die' : 'Dice'}`;
    }
    const shortLabels = {
      potion: 'Full Heal 1 Player',
      smoke_bomb: 'Escape + 1 Reward',
      loaded_die: 'Set Any Rolled Die',
      bottled_favor: 'Gain 2 Grace',
      rage_potion: '+1 Black (Battle)',
      trick_room: 'Clear All Injuries',
      wedding_ring: 'Lock Companion',
      twin_blades: '+1 Dmg / Color',
      gun: 'Black Hits = 2 Dmg',
      lighteater: 'Spend 1 Grace → +3 Purple',
      phantom_kings_crooked_steel: 'Purple Hits = 3 Dmg',
    };
    return shortLabels[card.id] || card.type || 'Treasure';
  }
  if (kind === 'class') {
    return card.condition ? `Flip → ${card.flipTo?.replace(/_/g, ' ') || ''}` : 'Evolved Class';
  }
  if (kind === 'background') {
    return '+1 Black Die · 1×/Game';
  }
  return '';
}

/**
 * Determine effective card kind when caller doesn't explicitly pass one.
 */
function inferKind(card, kind) {
  if (kind) return kind;
  if (card?.cardType) return card.cardType;
  if (card?.hp != null) return 'enemy';
  if (card?.ability) return 'background';
  if (card?.effect1) return 'class';
  if (card?.companionEffect != null || card?.isWitch != null) return 'maiden';
  if (card?.type === 'Equipment' || card?.type === 'Consumable') return 'treasure';
  return 'event';
}

/**
 * Render the ornate tapered parchment scroll rules banner (Direction C signature banner)
 * customized cleanly for each deck type.
 */
function renderParchmentScrollBanner(card, kind, opts = {}) {
  const activeMode = opts.activeAlignmentMode || null; // 'light' | 'dark' | null
  let innerHtml = '';
  let totalChars = 0;

  if (kind === 'enemy') {
    const blocks = [];
    if (card.lightEffect) {
      totalChars += card.lightEffect.length;
      blocks.push(`
        <div class="pm-band pm-band-king ${activeMode === 'light' ? 'is-active-align' : ''}">
          <span class="pm-band-ico">${renderKingRoadSvg()}</span>
          <span class="pm-band-text">${formatCardRulesHtml(card.lightEffect)}</span>
        </div>
      `);
    }
    if (card.darkEffect) {
      totalChars += card.darkEffect.length;
      blocks.push(`
        <div class="pm-band pm-band-danger ${activeMode === 'dark' ? 'is-active-align' : ''}">
          <span class="pm-band-ico">${renderDangerRoadSvg()}</span>
          <span class="pm-band-text">${formatCardRulesHtml(card.darkEffect)}</span>
        </div>
      `);
    }
    if (card.special) {
      totalChars += card.special.length;
      blocks.push(`
        <div class="pm-rule-line ${card.isBoss ? 'is-boss-rule' : ''}">${formatCardRulesHtml(card.special)}</div>
      `);
    }
    if (blocks.length === 0) {
      // Clean loot flavor line for enemies with no special text (e.g. Murder, Inescapable Tower, Golden Mushroom)
      const lootBits = [];
      if (card.maidens) lootBits.push(`<strong>${card.maidens}</strong> Maiden${card.maidens > 1 ? 's' : ''}`);
      if (card.treasures) lootBits.push(`<strong>${card.treasures}</strong> Treasure${card.treasures > 1 ? 's' : ''}`);
      blocks.push(
        `<div class="pm-rule-line pm-rule-center">Defeat to <strong>Reward</strong> ${lootBits.join(' &amp; ') || 'Victory'}.</div>`
      );
      totalChars = 32;
    }
    innerHtml = blocks.join('');
  } else if (kind === 'event') {
    const blocks = [];
    if (card.effect) {
      totalChars += card.effect.length;
      blocks.push(`<div class="pm-rule-line">${formatCardRulesHtml(card.effect)}</div>`);
    }
    if (card.lightEffect) {
      totalChars += card.lightEffect.length;
      blocks.push(`
        <div class="pm-band pm-band-king">
          <span class="pm-band-ico">${renderKingRoadSvg()}</span>
          <span class="pm-band-text">${formatCardRulesHtml(card.lightEffect)}</span>
        </div>
      `);
    }
    if (card.darkEffect) {
      totalChars += card.darkEffect.length;
      blocks.push(`
        <div class="pm-band pm-band-danger">
          <span class="pm-band-ico">${renderDangerRoadSvg()}</span>
          <span class="pm-band-text">${formatCardRulesHtml(card.darkEffect)}</span>
        </div>
      `);
    }
    innerHtml = blocks.join('');
  } else if (kind === 'maiden') {
    const blocks = [];
    if (card.playEffect) {
      totalChars += card.playEffect.length;
      blocks.push(`<div class="pm-rule-line">${formatCardRulesHtml(card.playEffect)}</div>`);
    }
    if (card.companionEffect && card.companionEffect !== 'No benefit.') {
      totalChars += card.companionEffect.length;
      blocks.push(`
        <div class="pm-band pm-band-companion">
          <span class="pm-band-tag">♥</span>
          <span class="pm-band-text">${formatCardRulesHtml(card.companionEffect.replace(/^Companion:\s*/i, ''))}</span>
        </div>
      `);
    } else if (card.isWitch) {
      blocks.push(`
        <div class="pm-band pm-band-witch">
          <span class="pm-band-tag">⚠</span>
          <span class="pm-band-text"><strong>WITCH</strong> — Counts toward Camp failure.</span>
        </div>
      `);
      totalChars += 40;
    }
    innerHtml = blocks.join('');
  } else if (kind === 'treasure') {
    const blocks = [];
    if (card.effect) {
      totalChars += card.effect.length;
      blocks.push(`<div class="pm-rule-line">${formatCardRulesHtml(card.effect)}</div>`);
    }
    innerHtml = blocks.join('');
  } else if (kind === 'class') {
    const blocks = [];
    if (card.condition) {
      totalChars += card.condition.length;
      blocks.push(`
        <div class="pm-band pm-band-flip">
          <span class="pm-band-tag">↻</span>
          <span class="pm-band-text">${formatCardRulesHtml(card.condition)}</span>
        </div>
      `);
    }
    if (card.effect1) {
      totalChars += card.effect1.length;
      blocks.push(`<div class="pm-rule-line">${formatCardRulesHtml(card.effect1)}</div>`);
    }
    if (card.effect2) {
      totalChars += card.effect2.length;
      blocks.push(`<div class="pm-rule-line pm-rule-divider">${formatCardRulesHtml(card.effect2)}</div>`);
    }
    innerHtml = blocks.join('');
  } else if (kind === 'background') {
    totalChars = (card.ability || '').length + 30;
    innerHtml = `
      <div class="pm-rule-line">Add 1 ${renderDieSvg('black', { inline: true })}<strong>Black die</strong> to attack rolls.</div>
      <div class="pm-rule-line pm-rule-divider">${formatCardRulesHtml(card.ability)}</div>
    `;
  }

  const densityCls = totalChars > 145 ? 'is-dense' : totalChars > 95 ? 'is-med' : '';
  const bandCount = (innerHtml.match(/class="pm-band\b/g) || []).length;
  const lineCount = (innerHtml.match(/class="pm-rule-line\b/g) || []).length;
  const scrollTier =
    bandCount >= 2 || totalChars > 115 || (bandCount >= 1 && lineCount >= 1 && totalChars > 72)
      ? 'tall'
      : totalChars > 60 || bandCount >= 1 || lineCount >= 2
        ? 'med'
        : 'sm';
  const compactSummary = getCompactFooterText(card, kind);

  return {
    tier: scrollTier,
    html: `
      <div class="pm-scroll-wrap ${densityCls}">
        <div class="pm-scroll-cap pm-scroll-cap-top" aria-hidden="true"></div>
        <div class="pm-scroll-body">
          <div class="pm-scroll-rules">${innerHtml}</div>
          <div class="pm-scroll-compact-line">${esc(compactSummary)}</div>
        </div>
        <div class="pm-scroll-cap pm-scroll-cap-bot" aria-hidden="true"></div>
      </div>
    `,
  };
}

// Per-card focal framing for full-mode board-game cards so foreground monsters, characters,
// and objects sit cleanly above the bottom descriptive text scroll instead of behind it.
const CARD_ART_FRAMING = {
  // Enemies
  rabbit: { pos: 'center 74%', h: '68%' },
  bandit_gang: { pos: 'center 68%', h: '67%' },
  voracious_wolves: { pos: 'center 88%', h: '76%' },
  black_dragon: { pos: 'center 52%', h: '65%' },
  living_weapon: { pos: 'center 54%', h: '66%' },
  spore_spewer: { pos: 'center 58%', h: '68%' },
  warrior_princess: { pos: 'center 34%', h: '63%' },
  angel: { pos: 'center 34%', h: '64%' },
  bandit: { pos: 'center 56%', h: '76%' },
  golden_mushroom: { pos: 'center 68%', h: '80%' },
  orc: { pos: 'center 42%', h: '74%' },
  red_dragon: { pos: 'center 46%', h: '74%' },
  blue_dragon: { pos: 'center 44%', h: '76%' },
  smarmy_vizir: { pos: 'center 32%', h: '74%' },
  eternal_demon: { pos: 'center 38%', h: '72%' },
  unjust_despot: { pos: 'center 38%', h: '72%' },
  infinite_purity: { pos: 'center 32%', h: '74%' },

  // Events
  brief_respite: { pos: 'center 90%', h: '84%' },
  inquisition: { pos: 'center 82%', h: '74%' },
  dark_shrine: { pos: 'center 74%', h: '63%' },
  dark_forest: { pos: 'center 78%', h: '68%' },
  separation: { pos: 'center 78%', h: '78%' },
  abandoned_cart: { pos: 'center 76%', h: '67%' },
  traveling_merchant: { pos: 'center 66%', h: '67%' },
  quiet_graveyard: { pos: 'center 66%', h: '67%' },
  shore: { pos: 'center 62%', h: '78%' },
  council: { pos: 'center 52%', h: '78%' },
  betrothal: { pos: 'center 46%', h: '78%' },
  premonition: { pos: 'center 56%', h: '78%' },
  trailblaze: { pos: 'center 54%', h: '78%' },

  // Treasures
  smoke_bomb: { pos: 'center 84%', h: '79%' },
  dracips_flute: { pos: 'center 84%', h: '70%' },
  ring_of_protection: { pos: 'center 84%', h: '68%' },
  potion: { pos: 'center 76%', h: '72%' },
  loaded_die: { pos: 'center 76%', h: '70%' },
  trick_room: { pos: 'center 76%', h: '72%' },
  wedding_ring: { pos: 'center 78%', h: '72%' },
  shield: { pos: 'center 74%', h: '74%' },
  rage_potion: { pos: 'center 66%', h: '72%' },
  lighteater: { pos: 'center 64%', h: '72%' },
  phantom_kings_crooked_steel: { pos: 'center 62%', h: '72%' },
  rapier: { pos: 'center 60%', h: '74%' },
  twin_blades: { pos: 'center 68%', h: '72%' },
  forgiving_tablet: { pos: 'center 64%', h: '72%' },
  mimic: { pos: 'center 60%', h: '70%' },
  seekers_lantern: { pos: 'center 56%', h: '70%' },

  // Maidens & Classes with lower subject placement
  old_witch: { pos: 'center 68%', h: '70%' },
  swamp_witch: { pos: 'center 54%', h: '70%' },
  snake_eyes: { pos: 'center 56%', h: '70%' },
  dark_acolyte: { pos: 'center 52%', h: '70%' },
  sniper: { pos: 'center 50%', h: '70%' },
};

/**
 * Render the complete live Grimoire-Tarot HTML/CSS/SVG card!
 *
 * @param {object} card - Card data object from src/data/cards.js (or state instance)
 * @param {string} [kind] - 'enemy'|'event'|'maiden'|'treasure'|'class'|'background'
 * @param {object} [opts]
 * @param {'full'|'compact'|'mini'} [opts.mode='full']
 * @param {string} [opts.extraClass='']
 * @param {string} [opts.attrs=''] - Extra HTML attributes for the outer card element (e.g. data-action="...")
 * @param {number} [opts.liveHp] - Optional live current HP during Battle
 * @param {number} [opts.maxHp] - Optional max HP during Battle
 * @param {number} [opts.liveDanger] - Optional live Danger during Battle
 * @param {'light'|'dark'|null} [opts.activeAlignmentMode] - Highlight active Light/Dark band in Battle
 * @param {string} [opts.ribbonText] - Optional status ribbon (e.g. 'GODMODE PEEK', 'YOUR FACE-DOWN')
 * @param {string} [opts.ribbonTone] - 'god' | 'self' | 'used'
 */
export function renderGameCard(card, kind, opts = {}) {
  const mode = opts.mode || 'full';
  const extraClass = opts.extraClass || '';
  const attrs = opts.attrs || '';

  if (!card || card.hidden) {
    const backKey = card?.isBoss ? BACKS.boss : BACKS[kind] || BACKS.path;
    const backSrc = ART_BUNDLE[backKey] || backKey;
    return `
      <div class="pm-card pm-card-back ${card?.isBoss ? 'pm-card-back-boss' : ''} pm-mode-${mode} ${extraClass}" ${attrs}>
        <img class="pm-back-img" src="${esc(backSrc)}" alt="${card?.isBoss ? 'Face-down Boss card' : 'Face-down card'}" draggable="false" />
      </div>
    `;
  }

  const k = inferKind(card, kind);
  const deckClass =
    k === 'enemy' && card.isBoss
      ? 'pm-deck-boss'
      : k === 'maiden' && card.isWitch
        ? 'pm-deck-witch'
        : `pm-deck-${k}`;

  const artSrc = cleanArtUrl(card.img);
  const nameStr = card.name || '';
  const titleLenCls = nameStr.length > 20 ? 'is-xlong' : nameStr.length > 14 ? 'is-long' : '';

  // Top-Left & Top-Right Metallic Tarot Crests
  let leftCrests = '';
  let rightCrests = '';

  if (k === 'enemy') {
    const hpVal = opts.liveHp != null ? opts.liveHp : card.hp;
    const maxHpVal = opts.maxHp != null ? opts.maxHp : card.hp;
    const isHurt = opts.liveHp != null && opts.liveHp < maxHpVal;
    const dangerVal = opts.liveDanger != null ? opts.liveDanger : card.danger;

    if (card.isBoss) {
      leftCrests = `<div class="pm-seal pm-seal-boss" title="Boss Encounter">♛ BOSS</div>`;
    } else {
      const lootItems = [];
      if (card.treasures > 0) {
        lootItems.push(renderLootMedallion('treasure', card.treasures));
      }
      if (card.maidens > 0) {
        lootItems.push(renderLootMedallion('maiden', card.maidens));
      }
      leftCrests = lootItems.length
        ? `<div class="pm-loot-stack">${lootItems.join('')}</div>`
        : '';
    }

    rightCrests = `
      <div class="pm-stat-stack">
        <div class="pm-crest pm-crest-hp ${isHurt ? 'is-hurt' : ''}" title="HP: ${hpVal}${opts.liveHp != null ? '/' + maxHpVal : ''}">
          ${renderHeartSvg()}
          <span class="pm-crest-num">${hpVal}</span>
        </div>
        <div class="pm-crest pm-crest-danger" title="Danger: ${dangerVal} Red ${dangerVal === 1 ? 'Die' : 'Dice'}">
          ${renderDieSvg('red', { danger: true })}
          <span class="pm-crest-badge">×${dangerVal}</span>
        </div>
      </div>
    `;
  } else if (k === 'event') {
    leftCrests = '';
    if (card.lightEffect || card.darkEffect) {
      const roadPips = [];
      if (card.lightEffect) roadPips.push(`<span class="pm-road-pip is-king" title="King's Road Effect">${renderKingRoadSvg()}</span>`);
      if (card.darkEffect) roadPips.push(`<span class="pm-road-pip is-danger" title="Dreadwood Effect">${renderDangerRoadSvg()}</span>`);
      rightCrests = `<div class="pm-road-duo">${roadPips.join('')}</div>`;
    }
  } else if (k === 'maiden') {
    leftCrests = card.isWitch
      ? `<div class="pm-seal pm-seal-witch">⚠ WITCH</div>`
      : `<div class="pm-seal pm-seal-maiden">♥ MAIDEN</div>`;
    rightCrests = renderDicePoolCrests(card.companionDice);
  } else if (k === 'treasure') {
    const isEquip = card.type === 'Equipment';
    leftCrests =
      mode === 'full'
        ? `<div class="pm-seal ${isEquip ? 'pm-seal-equip' : 'pm-seal-item'}">${isEquip ? '⚔ EQUIP' : '✦ ITEM'}</div>`
        : '';
    const dieCrests = renderDicePoolCrests(card.dice);
    rightCrests = dieCrests ? `<div class="pm-stat-stack">${dieCrests}</div>` : '';
  } else if (k === 'class') {
    leftCrests = '';
    rightCrests = `<div class="pm-stat-stack">${renderDicePoolCrests(card.dice)}</div>`;
  } else if (k === 'background') {
    leftCrests = `<div class="pm-seal pm-seal-bg">✦ ORIGIN</div>`;
    rightCrests = `<div class="pm-stat-stack">${renderDicePoolCrests({ black: 1 })}</div>`;
  }

  const artFilterCss = card.artFilter ? `filter:${esc(card.artFilter)};` : '';
  const framing = mode === 'full' ? CARD_ART_FRAMING[card.id] : null;
  const artPosCss = framing?.pos ? `--pm-art-pos:${esc(framing.pos)};` : '';
  const artHeightCss = framing?.h ? `--pm-art-h:${esc(framing.h)};` : '';
  const imgStyleStr = `${artFilterCss}${artPosCss}${artHeightCss}`;
  const artImgStyle = imgStyleStr ? `style="${imgStyleStr}"` : '';
  const ambientStyle = artFilterCss ? `style="${artFilterCss}"` : '';
  const ribbonHtml = opts.ribbonText
    ? `<div class="pm-status-ribbon tone-${opts.ribbonTone || 'god'}">${esc(opts.ribbonText)}</div>`
    : '';

  // Card previews (compact & mini) omit the summary strip so artwork and crests breathe; full mode renders the rules scroll
  const scrollBanner = mode === 'full' ? renderParchmentScrollBanner(card, k, opts) : null;
  const bottomHtml = scrollBanner ? scrollBanner.html : '';
  const tierCls = scrollBanner ? `pm-scroll-tier-${scrollBanner.tier}` : '';

  return `
    <div class="pm-card ${deckClass} pm-mode-${mode} ${tierCls} ${card.used ? 'is-used' : ''} ${extraClass}" ${attrs}>
      <div class="pm-art-stage">
        <img class="pm-art-ambient" src="${esc(artSrc)}" ${ambientStyle} alt="" aria-hidden="true" draggable="false" />
        <img class="pm-art-img" src="${esc(artSrc)}" ${artImgStyle} alt="${esc(nameStr)}" draggable="false" />
        <div class="pm-art-vignette" aria-hidden="true"></div>
      </div>

      <div class="pm-frame-filigree" aria-hidden="true">
        <span class="pm-corner tl"></span>
        <span class="pm-corner tr"></span>
        <span class="pm-corner bl"></span>
        <span class="pm-corner br"></span>
      </div>

      <div class="pm-header-bar">
        <div class="pm-title ${titleLenCls}">${esc(nameStr)}</div>
      </div>

      ${leftCrests ? `<div class="pm-crest-col pm-crest-left">${leftCrests}</div>` : ''}
      ${rightCrests ? `<div class="pm-crest-col pm-crest-right">${rightCrests}</div>` : ''}

      ${ribbonHtml}
      ${bottomHtml}
    </div>
  `;
}
