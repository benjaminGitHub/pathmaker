// Reusable narrative cutscenes (Pyre-inspired vignette + parchment banner)

export const STORY_LORE = {
  Convergence:
    'When all three hidden Bosses slip past the party untouched, their union completes and the realm falls.',
  maidens:
    'Rescued Maidens wait in Camp — fill Camp with 4 safe Maidens to win, but beware Witches hidden among them!',
};

export const STORY_SCENES = {
  convergence_prologue: {
    id: 'convergence_prologue',
    mode: 'shadow_council',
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
        text: '“When the three of us become one, no crown or blade will stand against me. The whole world will kneel!”',
      },
      {
        speaker: 'fiend',
        speakerName: '???',
        pos: 'right',
        borderColor: '#913825',
        timbre: 'fiend',
        text: '“Let fear and rage consume the old world! The {Convergence} brings a new order!”',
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

  witches_abduction: {
    id: 'witches_abduction',
    mode: 'spotlight',
    settingLabel: 'Edge of the Camp',
    backdrop: 'assets/tabletop/lobby_crossroads.webp',
    emberPalette: 'witch',
    variants: {
      wicked_witch: {
        cast: [
          {
            id: 'wicked_witch',
            img: 'assets/art/maidens/wicked_witch.webp',
            pos: 'right',
            aura: 'violet',
          },
        ],
        beats: [
          {
            speaker: 'wicked_witch',
            speakerName: 'Wicked Witch',
            pos: 'right',
            borderColor: '#8d5ca8',
            timbre: 'witch',
            text: '“We must collect {maidens} for our master. Bring every last one into the fold.”',
          },
        ],
      },
      young_witch: {
        cast: [
          {
            id: 'young_witch',
            img: 'assets/art/maidens/young_witch.webp',
            pos: 'right',
            aura: 'violet',
          },
        ],
        beats: [
          {
            speaker: 'young_witch',
            speakerName: 'Young Witch',
            pos: 'right',
            borderColor: '#9d68bd',
            timbre: 'witch',
            text: '“Hmph! I don\'t know why anyone bothers collecting {maidens} when my power is right here for the taking!”',
          },
        ],
      },
      old_witch: {
        cast: [
          {
            id: 'old_witch',
            img: 'assets/art/maidens/old_witch.webp',
            pos: 'right',
            aura: 'emerald',
          },
        ],
        beats: [
          {
            speaker: 'old_witch',
            speakerName: 'Old Witch',
            pos: 'right',
            borderColor: '#5d946c',
            timbre: 'witch',
            text: '“Heheheh… our master demands {maidens}! Fetch them all, quick as you can!”',
          },
        ],
      },
      swamp_witch: {
        cast: [
          {
            id: 'swamp_witch',
            img: 'assets/art/maidens/swamp_witch.webp',
            pos: 'right',
            aura: 'emerald',
          },
        ],
        beats: [
          {
            speaker: 'swamp_witch',
            speakerName: 'Swamp Witch',
            pos: 'right',
            borderColor: '#4c8e68',
            timbre: 'witch',
            text: '“Drag the {maidens} into the mire… our master will not wait much longer.”',
          },
        ],
      },
    },
  },
};

export function resolveStoryScene(sceneId, variantId = null) {
  const base = STORY_SCENES[sceneId];
  if (!base) return null;
  if (!base.variants) return base;
  const keys = Object.keys(base.variants);
  const chosenKey = variantId && base.variants[variantId]
    ? variantId
    : keys[Math.floor(Math.random() * keys.length)];
  const variant = base.variants[chosenKey];
  return {
    ...base,
    variantId: chosenKey,
    cast: variant.cast,
    beats: variant.beats,
  };
}
