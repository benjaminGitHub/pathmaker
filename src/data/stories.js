// Reusable narrative cutscenes (Pyre-inspired shadow vignette + parchment banner)

export const STORY_LORE = {
  Convergence:
    'When all three hidden Bosses slip past the party untouched, their union completes and the realm falls.',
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
        text: '“Keep your talk of a new age. Once the three of us converge, our power will be absolute — and I\'ll rule whatever is left.”',
      },
      {
        speaker: 'fiend',
        speakerName: '???',
        pos: 'right',
        borderColor: '#913825',
        timbre: 'fiend',
        text: '“Always thinking small. When the {Convergence} is complete, the old world is washed away… and a new one begins.”',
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
