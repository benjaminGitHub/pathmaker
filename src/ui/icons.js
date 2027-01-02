// Pathmaker — Storybook Tactics Inline SVG Icon Library
// Replaces raw OS-dependent Unicode emojis across HUD badges, banners, spotlights, and controls.

const ICON_PATHS = {
  blessed: `
    <circle cx="12" cy="12" r="4.6" fill="#ffd978" stroke="#4a2e08" stroke-width="1.3"/>
    <path d="M12 2.2v3M12 18.8v3M2.2 12h3M18.8 12h3M5.1 5.1l2.2 2.2M16.7 16.7l2.2 2.2M18.9 5.1l-2.2 2.2M7.3 16.7l-2.2 2.2"
          stroke="#ffe599" stroke-width="2" stroke-linecap="round"/>
  `,
  cursed: `
    <path d="M12 3.2c-4.3 0-7.5 3.1-7.5 7 0 2.3 1.1 4.2 2.7 5.3v2.5c0 .9.7 1.6 1.6 1.6h6.4c.9 0 1.6-.7 1.6-1.6v-2.5c1.6-1.1 2.7-3 2.7-5.3 0-3.9-3.2-7-7.5-7z"
          fill="#c495f5" stroke="#2a1142" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="9.2" cy="10.6" r="1.7" fill="#210b36"/>
    <circle cx="14.8" cy="10.6" r="1.7" fill="#210b36"/>
    <path d="M11.1 14.3l.9-1.5.9 1.5h-1.8zM9.6 17.2v2.1M12 17.2v2.1M14.4 17.2v2.1"
          stroke="#210b36" stroke-width="1.3" stroke-linecap="round"/>
  `,
  heart: `
    <path d="M12 20.8C11.4 20.3 3.2 14.7 3.2 8.9 3.2 5.7 5.6 3.3 8.6 3.3c1.7 0 2.9.9 3.4 1.9.5-1 1.7-1.9 3.4-1.9 3 0 5.4 2.4 5.4 5.6 0 5.8-8.2 11.4-8.8 11.9z"
          fill="#e24b52" stroke="#f5ce7d" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M7.3 6.7c-1 .4-1.7 1.3-1.8 2.4" stroke="#ffd4d6" stroke-width="1.4" stroke-linecap="round" fill="none"/>
  `,
  broken_heart: `
    <path d="M12 20.8C11.4 20.3 3.2 14.7 3.2 8.9 3.2 5.7 5.6 3.3 8.6 3.3c1.7 0 2.9.9 3.4 1.9.5-1 1.7-1.9 3.4-1.9 3 0 5.4 2.4 5.4 5.6 0 5.8-8.2 11.4-8.8 11.9z"
          fill="#9d2f3b" stroke="#f0a8a8" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M12.3 5.2l-2 4.3 2.7 1.8-2.2 4.9" stroke="#22090c" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  `,
  sword: `
    <path d="M18.6 3.6l1.8 1.8-9.2 9.2 1.8 1.8-1.4 1.4-2.1-2.1-3.4 3.4-1.6-1.6 3.4-3.4-2.1-2.1 1.4-1.4 1.8 1.8 9.6-8.8z"
          fill="#f2d692" stroke="#36230d" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M5.4 3.6L3.6 5.4l5.2 5.2 1.8-1.8-5.2-5.2zM14.8 13l-1.8 1.8 4.4 4.4 1.8-1.8-4.4-4.4z"
          fill="#d9c6a1" stroke="#36230d" stroke-width="1.2" stroke-linejoin="round"/>
  `,
  shield: `
    <path d="M12 2.8l7.6 3v5.7c0 4.8-3.1 8.1-7.6 9.8-4.5-1.7-7.6-5-7.6-9.8V5.8l7.6-3z"
          fill="#cfa04d" stroke="#2d1c08" stroke-width="1.45" stroke-linejoin="round"/>
    <path d="M12 5.4l5.2 2v4c0 3.4-2.1 5.7-5.2 7-3.1-1.3-5.2-3.6-5.2-7v-4l5.2-2z"
          fill="#5c3c16" stroke="#f6dfa0" stroke-width="1" stroke-linejoin="round"/>
    <path d="M12 5.5v12.8" stroke="#f6dfa0" stroke-width="1.15" opacity="0.7"/>
  `,
  treasure: `
    <rect x="3.2" y="7.5" width="17.6" height="12" rx="2.4" fill="#9a5c24" stroke="#f2cc7c" stroke-width="1.4"/>
    <path d="M3.2 11.4h17.6M7.2 7.5v12M16.8 7.5v12" stroke="#f2cc7c" stroke-width="1.4"/>
    <path d="M5.2 7.5c0-2.1 1.7-3.5 6.8-3.5s6.8 1.4 6.8 3.5" fill="#b8732f" stroke="#f2cc7c" stroke-width="1.4"/>
    <rect x="10.2" y="10.1" width="3.6" height="4.2" rx="0.9" fill="#ffe18c" stroke="#422508" stroke-width="1.1"/>
  `,
  maiden: `
    <path d="M12 4.2c2.2 0 4 1.6 4.3 3.7 1.8.4 3.1 2 3.1 3.9 0 2.2-1.8 4-4 4-.5 0-1-.1-1.4-.3-.6.9-1.3 1.4-2 1.4s-1.4-.5-2-1.4c-.4.2-.9.3-1.4.3-2.2 0-4-1.8-4-4 0-1.9 1.3-3.5 3.1-3.9.3-2.1 2.1-3.7 4.3-3.7z"
          fill="#e66b88" stroke="#4a1120" stroke-width="1.35" stroke-linejoin="round"/>
    <circle cx="12" cy="10.6" r="2.2" fill="#ffd2dc" stroke="#6c1c30" stroke-width="1"/>
    <path d="M12 16.9v4.1M12 19.3c-1.8-.3-3-1.1-3.6-2.1M12 19.3c1.8-.3 3-1.1 3.6-2.1"
          stroke="#72c484" stroke-width="1.6" stroke-linecap="round" fill="none"/>
  `,
  danger: `
    <path d="M12 3.2l9.2 16.6c.4.8-.1 1.8-1 1.8H3.8c-.9 0-1.4-1-1-1.8L12 3.2z"
          fill="#d94b43" stroke="#ffd2a8" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M12 9.4v5.2" stroke="#fff4e4" stroke-width="2.1" stroke-linecap="round"/>
    <circle cx="12" cy="17.6" r="1.3" fill="#fff4e4"/>
  `,
  dice: `
    <rect x="3.5" y="3.5" width="17" height="17" rx="3.8" fill="#efe2c4" stroke="#5c421f" stroke-width="1.5"/>
    <circle cx="8.3" cy="8.3" r="1.45" fill="#2c1d0f"/>
    <circle cx="15.7" cy="8.3" r="1.45" fill="#2c1d0f"/>
    <circle cx="12" cy="12" r="1.45" fill="#b4342d"/>
    <circle cx="8.3" cy="15.7" r="1.45" fill="#2c1d0f"/>
    <circle cx="15.7" cy="15.7" r="1.45" fill="#2c1d0f"/>
  `,
  crown: `
    <path d="M3.2 17.5L2.2 7.2l5.2 4.3L12 5l4.6 6.5 5.2-4.3-1 10.3H3.2z"
          fill="#f5cc70" stroke="#3b2308" stroke-width="1.4" stroke-linejoin="round"/>
    <rect x="3.4" y="17.5" width="17.2" height="2.6" rx="1" fill="#d49e3a" stroke="#3b2308" stroke-width="1.2"/>
  `,
  dreadwood: `
    <path d="M12 3.2c-4.2 0-7.2 3-7.2 6.8 0 2.2 1 4 2.5 5.1v2.6c0 .8.6 1.5 1.5 1.5h6.4c.9 0 1.5-.7 1.5-1.5v-2.6c1.5-1.1 2.5-2.9 2.5-5.1 0-3.8-3-6.8-7.2-6.8z"
          fill="#e28c88" stroke="#381014" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="9.4" cy="10.4" r="1.6" fill="#2e0a0e"/>
    <circle cx="14.6" cy="10.4" r="1.6" fill="#2e0a0e"/>
    <path d="M10 16.6v2.2M12 16.6v2.2M14 16.6v2.2" stroke="#2e0a0e" stroke-width="1.3" stroke-linecap="round"/>
  `,
  camp: `
    <path d="M12 3.4L3.8 18.8h16.4L12 3.4z" fill="#6d4c2c" stroke="#e9c47c" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M12 10.2c1.6 1.8 2.6 3.5 2.6 5.2 0 1.6-1.1 2.8-2.6 2.8s-2.6-1.2-2.6-2.8c0-1.7 1-3.4 2.6-5.2z"
          fill="#ffb648" stroke="#5a2308" stroke-width="1"/>
  `,
  campfire: `
    <path d="M12.2 2.8c.8 3.1-1.3 5.2-2.7 7.1-1.5 2-2.1 3.7-2.1 5.4 0 3.2 2.4 5.7 5.5 5.7 3.3 0 5.7-2.6 5.7-6.1 0-3.2-1.8-5.9-3.9-8.1-.2 1.5-.8 2.6-1.8 3.2.5-2.6.2-5.1-.7-7.2z"
          fill="#ffb84d" stroke="#4d2006" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M12.6 12.2c1.2 1.4 1.9 2.7 1.9 4 0 1.4-1 2.4-2.3 2.4s-2.3-1-2.3-2.4c0-1.4.8-2.6 2.7-4z"
          fill="#fff0b3"/>
  `,
  lantern: `
    <path d="M9.5 4.2h5M8.2 7.2h7.6l1 1.6H7.2l1-1.6zM7.6 8.8h8.8l-.8 9.2H8.4l-.8-9.2zM6.8 18h10.4v2H6.8z"
          fill="#cfa04d" stroke="#2c1a08" stroke-width="1.3" stroke-linejoin="round"/>
    <ellipse cx="12" cy="13.4" rx="2.6" ry="3.4" fill="#fff0a8"/>
  `,
  pause: `
    <rect x="6" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor"/>
    <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor"/>
  `,
  play: `
    <path d="M6.8 4.8l12.4 7.2-12.4 7.2V4.8z" fill="currentColor"/>
  `,
  sparkles: `
    <path d="M12 2.4l2.2 6.8 6.8 2.2-6.8 2.2-2.2 6.8-2.2-6.8-6.8-2.2 6.8-2.2L12 2.4z"
          fill="#f8d884" stroke="#4a300a" stroke-width="1.2" stroke-linejoin="round"/>
  `,
  book: `
    <path d="M4.2 5.4c2.4-1.2 5.4-1.2 7.8.4 2.4-1.6 5.4-1.6 7.8-.4v13.2c-2.4-1.2-5.4-1.2-7.8.4-2.4-1.6-5.4-1.6-7.8-.4V5.4z"
          fill="#8c5a2c" stroke="#f0cc80" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M12 5.8v13.2" stroke="#f0cc80" stroke-width="1.3"/>
  `,
  eye: `
    <path d="M2.4 12s3.7-6 9.6-6 9.6 6 9.6 6-3.7 6-9.6 6-9.6-6-9.6-6z"
          fill="rgba(246,214,132,0.22)" stroke="#f5cf78" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="12" cy="12" r="3" fill="#f5cf78" stroke="#382208" stroke-width="1.1"/>
  `,
  feedback: `
    <path d="M4.2 5.2h15.6a1.4 1.4 0 0 1 1.4 1.4v9.4a1.4 1.4 0 0 1-1.4 1.4H10l-4.2 3.2v-3.2H4.2a1.4 1.4 0 0 1-1.4-1.4V6.6a1.4 1.4 0 0 1 1.4-1.4z"
          fill="rgba(218,176,100,0.2)" stroke="#f0cc80" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M7.6 9.6h8.8M7.6 13h5.8" stroke="#f5d996" stroke-width="1.5" stroke-linecap="round"/>
  `,
  fullscreen: `
    <path d="M4.5 9.2V4.5h4.7M19.5 9.2V4.5h-4.7M4.5 14.8v4.7h4.7M19.5 14.8v4.7h-4.7"
          fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  fullscreenExit: `
    <path d="M9.2 4.5v4.7H4.5M14.8 4.5v4.7h4.7M9.2 19.5v-4.7H4.5M14.8 19.5v-4.7h4.7"
          fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  path: `
    <path d="M3.5 6.2l5.6-2.2 5.8 2.2 5.6-2.2v13.8l-5.6 2.2-5.8-2.2-5.6 2.2V6.2z"
          fill="#c9a56e" stroke="#3b2611" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M9.1 4v13.8M14.9 6.2V20" stroke="#5c3c1b" stroke-width="1.2" opacity="0.72"/>
    <path d="M6.4 13.8c1.6-2.8 3.8-1.4 5.6-3.2 1.4-1.4 3.2-.6 5.3-2.2"
          fill="none" stroke="#6b2e1b" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="2.2 2"/>
  `,
};

export function uiIcon(name, extraClass = '') {
  const body = ICON_PATHS[name] || ICON_PATHS.sparkles;
  return `<svg class="ui-ico ui-ico-${name}${extraClass ? ` ${extraClass}` : ''}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}
