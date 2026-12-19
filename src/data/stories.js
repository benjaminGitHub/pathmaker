// Reusable narrative cutscenes (Pyre-inspired shadow vignette + parchment banner)

export const STORY_LORE = {
  Convergence:
    'When all three hidden Bosses slip past the party untouched, their union completes and the realm falls.',
  'Third Seal':
    'The third and final Boss to reach the Convergence. Defeating even a single Boss before then wins the game.',
};

export const STORY_SCENES = {
  convergence_prologue: {
    id: 'convergence_prologue',
    settingLabel: 'In the Shadows',
    backdrop: 'assets/tabletop/lobby_crossroads.webp',
    cast: [
      {
        id: 'tyrant',
        img: 'assets/art/enemies/unjust_despot.webp',
        pos: 'left',
        aura: 'gold',
        scale: 'side',
      },
      {
        id: 'purity',
        img: 'assets/art/enemies/infinite_purity.webp',
        pos: 'center',
        aura: 'ivory',
        scale: 'center',
      },
      {
        id: 'fiend',
        img: 'assets/art/enemies/eternal_demon.webp',
        pos: 'right',
        aura: 'ember',
        scale: 'side',
      },
    ],
    beats: [
      {
        speaker: 'tyrant',
        speakerName: '???',
        pos: 'left',
        borderColor: '#9c7432',
        timbre: 'tyrant',
        text: '“This tired age rots on the vine. Scatter down the far roads until all three seals align — our {Convergence} will wash the old world away.”',
      },
      {
        speaker: 'fiend',
        speakerName: '???',
        pos: 'right',
        borderColor: '#913825',
        timbre: 'fiend',
        text: '“And from the ruin, a new world rises in our image. Wait in the dark… once the {Third Seal} slips free, nothing left standing will endure.”',
      },
      {
        speaker: 'purity',
        speakerName: '???',
        pos: 'center',
        borderColor: '#afa588',
        timbre: 'purity',
        text: '“...”',
      },
    ],
  },
};
