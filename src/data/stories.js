// Reusable narrative cutscenes (Pyre-inspired vignette + parchment banner)

export const STORY_LORE = {
  Convergence:
    'When all three hidden Bosses slip past the party untouched, their union completes and the realm falls.',
  maidens:
    'Rescued Maidens wait in Camp — fill Camp with 4 safe Maidens to win, but beware Witches hidden among them!',
  "King's Road":
    'The upper route on the map — generally steadier footing, triggering King\'s Road (Crown) effects.',
  Dreadwood:
    'The shadowed lower route on the map — harsher risks and Dreadwood (Skull) effects, sometimes guarding rich rewards.',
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

  companion_mapping_r1: {
    id: 'companion_mapping_r1',
    mode: 'spotlight',
    settingLabel: 'At the Crossroads',
    backdrop: 'assets/tabletop/playmat_map.webp?v=2',
    emberPalette: 'warm',
    variants: {
      // --- ROWAN (Gruff, seasoned frontier scout) ---
      rowan_king_want: {
        callout: "🗺️ Placed a card on King's Road",
        cast: [{ id: 'rowan', img: 'assets/players/p2.webp', pos: 'right', aura: 'pine' }],
        beats: [
          {
            speaker: 'rowan',
            speakerName: 'Rowan',
            pos: 'right',
            borderColor: '#6d9164',
            timbre: 'companion_rowan',
            text: "“I've scouted ahead along the {King's Road}. Ground looks solid — our passage should be safe.”",
          },
        ],
      },
      rowan_king_avoid: {
        callout: "🗺️ Placed a card on King's Road",
        cast: [{ id: 'rowan', img: 'assets/players/p2_pensive.webp', pos: 'right', aura: 'pine' }],
        beats: [
          {
            speaker: 'rowan',
            speakerName: 'Rowan',
            pos: 'right',
            borderColor: '#8d7448',
            timbre: 'companion_rowan',
            text: "“Fresh tracks on the {King's Road}… and none of them friendly. We'd best steer clear of it if we can.”",
          },
        ],
      },
      rowan_danger_want: {
        callout: '🗺️ Placed a card in the Dreadwood',
        cast: [{ id: 'rowan', img: 'assets/players/p2.webp', pos: 'right', aura: 'pine' }],
        beats: [
          {
            speaker: 'rowan',
            speakerName: 'Rowan',
            pos: 'right',
            borderColor: '#6d9164',
            timbre: 'companion_rowan',
            text: '“Caught sight of something worthwhile off the beaten path. Cutting through the {Dreadwood} might be worth the detour.”',
          },
        ],
      },
      rowan_danger_avoid: {
        callout: '🗺️ Placed a card in the Dreadwood',
        cast: [{ id: 'rowan', img: 'assets/players/p2_pensive.webp', pos: 'right', aura: 'pine' }],
        beats: [
          {
            speaker: 'rowan',
            speakerName: 'Rowan',
            pos: 'right',
            borderColor: '#8d7448',
            timbre: 'companion_rowan',
            text: "“I've seen enough ambushes to know bad woods. Stick to the {King's Road} if we want to make it there in one piece.”",
          },
        ],
      },

      // --- ELARA (Poised, observant, well-connected strategist) ---
      elara_king_want: {
        callout: "🗺️ Placed a card on King's Road",
        cast: [{ id: 'elara', img: 'assets/players/p3.webp', pos: 'right', aura: 'burgundy' }],
        beats: [
          {
            speaker: 'elara',
            speakerName: 'Elara',
            pos: 'right',
            borderColor: '#b36b6b',
            timbre: 'companion_elara',
            text: "“Word from the roadside inns is promising — the {King's Road} should serve us well today.”",
          },
        ],
      },
      elara_king_avoid: {
        callout: "🗺️ Placed a card on King's Road",
        cast: [{ id: 'elara', img: 'assets/players/p3_pensive.webp', pos: 'right', aura: 'burgundy' }],
        beats: [
          {
            speaker: 'elara',
            speakerName: 'Elara',
            pos: 'right',
            borderColor: '#9c5b5b',
            timbre: 'companion_elara',
            text: "“My sources whisper of trouble along the {King's Road}. If we have a choice, we should avoid it.”",
          },
        ],
      },
      elara_danger_want: {
        callout: '🗺️ Placed a card in the Dreadwood',
        cast: [{ id: 'elara', img: 'assets/players/p3.webp', pos: 'right', aura: 'burgundy' }],
        beats: [
          {
            speaker: 'elara',
            speakerName: 'Elara',
            pos: 'right',
            borderColor: '#b36b6b',
            timbre: 'companion_elara',
            text: '“Rumor has it something rather worthwhile lies off the beaten path. Venturing into the {Dreadwood} could pay off.”',
          },
        ],
      },
      elara_danger_avoid: {
        callout: '🗺️ Placed a card in the Dreadwood',
        cast: [{ id: 'elara', img: 'assets/players/p3_pensive.webp', pos: 'right', aura: 'burgundy' }],
        beats: [
          {
            speaker: 'elara',
            speakerName: 'Elara',
            pos: 'right',
            borderColor: '#9c5b5b',
            timbre: 'companion_elara',
            text: "“Nothing waits inside the {Dreadwood} but needless risk. Let's keep to the {King's Road} and reach our destination safely.”",
          },
        ],
      },

      // --- THORNE (Brash, cheeky, thrill-seeking opportunist) ---
      thorne_king_want: {
        callout: "🗺️ Placed a card on King's Road",
        cast: [{ id: 'thorne', img: 'assets/players/p4.webp', pos: 'right', aura: 'slate' }],
        beats: [
          {
            speaker: 'thorne',
            speakerName: 'Thorne',
            pos: 'right',
            borderColor: '#6b8fae',
            timbre: 'companion_thorne',
            text: "“Heh, good news — the {King's Road} is wide open and looking sweet. Let's march!”",
          },
        ],
      },
      thorne_king_avoid: {
        callout: "🗺️ Placed a card on King's Road",
        cast: [{ id: 'thorne', img: 'assets/players/p4_pensive.webp', pos: 'right', aura: 'slate' }],
        beats: [
          {
            speaker: 'thorne',
            speakerName: 'Thorne',
            pos: 'right',
            borderColor: '#6b7e94',
            timbre: 'companion_thorne',
            text: "“Uh… don't look at me, but the {King's Road} just got ugly. Trust me — take the other way.”",
          },
        ],
      },
      thorne_danger_want: {
        callout: '🗺️ Placed a card in the Dreadwood',
        cast: [{ id: 'thorne', img: 'assets/players/p4.webp', pos: 'right', aura: 'slate' }],
        beats: [
          {
            speaker: 'thorne',
            speakerName: 'Thorne',
            pos: 'right',
            borderColor: '#6b8fae',
            timbre: 'companion_thorne',
            text: "“Now we're talking! Word is there's a real prize tucked away in the {Dreadwood} — what do you say we risk it?”",
          },
        ],
      },
      thorne_danger_avoid: {
        callout: '🗺️ Placed a card in the Dreadwood',
        cast: [{ id: 'thorne', img: 'assets/players/p4_pensive.webp', pos: 'right', aura: 'slate' }],
        beats: [
          {
            speaker: 'thorne',
            speakerName: 'Thorne',
            pos: 'right',
            borderColor: '#6b7e94',
            timbre: 'companion_thorne',
            text: "“Even I'm not crazy enough to step into the {Dreadwood} right now. Stick to the {King's Road} and save our hides.”",
          },
        ],
      },
    },
  },

  witches_abduction: {
    id: 'witches_abduction',
    mode: 'spotlight',
    settingLabel: 'Edge of the Camp',
    backdrop: 'assets/tabletop/lobby_crossroads.webp',
    emberPalette: 'witch',
    callout: '🔥 1 Maiden card placed face down into Camp',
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

  warrior_princess: {
    id: 'warrior_princess',
    mode: 'spotlight',
    settingLabel: 'Warrior Princess',
    backdrop: 'assets/tabletop/playmat_map.webp?v=2',
    emberPalette: 'warm',
    variants: {
      bless: {
        settingLabel: "On the King's Road",
        callout: '☀ Warrior Princess grants her Blessing',
        cast: [
          {
            id: 'warrior_princess',
            img: 'assets/art/enemies/warrior_princess.webp',
            pos: 'right',
            aura: 'gold',
          },
        ],
        beats: [
          {
            speaker: 'warrior_princess',
            speakerName: 'Warrior Princess',
            pos: 'right',
            borderColor: '#c9a048',
            timbre: 'warrior_princess',
            text: '“Good luck on your journey, and safe travels.”',
          },
        ],
      },
      join: {
        settingLabel: 'A Worthy Ally',
        callout: '⚔️ Warrior Princess joins as Companion (+1 Black, +1 Blue)',
        cast: [
          {
            id: 'warrior_princess',
            img: 'assets/art/enemies/warrior_princess.webp',
            pos: 'right',
            aura: 'gold',
          },
        ],
        beats: [
          {
            speaker: 'warrior_princess',
            speakerName: 'Warrior Princess',
            pos: 'right',
            borderColor: '#d4aa4c',
            timbre: 'warrior_princess',
            text: "“Your strength is admirable. I'll fight alongside you!”",
          },
        ],
      },
      ko_leave: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Warrior Princess leaves the party',
        cast: [
          {
            id: 'warrior_princess_pensive',
            img: 'assets/art/enemies/warrior_princess_pensive.webp',
            pos: 'right',
            aura: 'slate',
          },
        ],
        beats: [
          {
            speaker: 'warrior_princess_pensive',
            speakerName: 'Warrior Princess',
            pos: 'right',
            borderColor: '#8d7a64',
            timbre: 'warrior_princess_sad',
            text: "“I can't go on any farther, I'm sorry…”",
          },
        ],
      },
    },
  },

  convergence_defeat: {
    id: 'convergence_defeat',
    mode: 'unison',
    settingLabel: 'The Convergence',
    backdrop: 'assets/tabletop/lobby_crossroads.webp',
    emberPalette: 'convergence',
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
        speaker: 'all',
        speakerName: 'The Convergence',
        pos: 'center',
        borderColor: '#d95448',
        timbre: 'convergence_unison',
        text: '“NOW WE ARE ONE!”',
      },
    ],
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
    settingLabel: variant.settingLabel ?? base.settingLabel ?? '',
    callout: variant.callout ?? base.callout ?? '',
    cast: variant.cast,
    beats: variant.beats,
  };
}
