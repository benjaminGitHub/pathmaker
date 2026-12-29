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
        speaker: 'fiend',
        speakerName: '???',
        pos: 'right',
        borderColor: '#913825',
        timbre: 'fiend',
        text: '“At last, the old age draws its final breath. Soon the realm will be scoured clean and—”',
      },
      {
        speaker: 'tyrant',
        speakerName: '???',
        pos: 'left',
        borderColor: '#9c7432',
        timbre: 'tyrant',
        text: "“Spare me the sermon. Once we're joined, no one in this realm can touch me.”",
      },
      {
        speaker: 'fiend',
        speakerName: '???',
        pos: 'right',
        borderColor: '#913825',
        timbre: 'fiend',
        text: "“Then stop thinking so small. The {Convergence} isn't for ruling this world—it's for ending it.”",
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
        callout: '⚔️ Warrior Princess joins {target} as Companion (+1 Black, +1 Blue)',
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

  companion_ko: {
    id: 'companion_ko',
    mode: 'spotlight',
    settingLabel: 'Companion Retreats',
    backdrop: 'assets/tabletop/playmat_map.webp?v=2',
    emberPalette: 'warm',
    variants: {
      lady_of_the_night: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Lady of the Night slips away',
        cast: [
          {
            id: 'lady_of_the_night_pensive',
            img: 'assets/art/maidens/lady_of_the_night_pensive.webp',
            pos: 'right',
            aura: 'burgundy',
          },
        ],
        beats: [
          {
            speaker: 'lady_of_the_night_pensive',
            speakerName: 'Lady of the Night',
            pos: 'right',
            borderColor: '#8d5d6b',
            timbre: 'companion_sad_soft',
            text: "“I'm no stranger to rough company, darling, but tonight's price is too steep. I'm slipping back into the alleys.”",
          },
        ],
      },
      young_witch: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Young Witch abandons the party (Class flipped!)',
        cast: [
          {
            id: 'young_witch_pensive',
            img: 'assets/art/maidens/young_witch_pensive.webp',
            pos: 'right',
            aura: 'violet',
          },
        ],
        beats: [
          {
            speaker: 'young_witch_pensive',
            speakerName: 'Young Witch',
            pos: 'right',
            borderColor: '#7d5aa8',
            timbre: 'witch',
            text: "“Hmph—falling flat on your face already? I'm not sticking around to get dragged down with you. Enjoy the parting hex!”",
          },
        ],
      },
      selfless_heroine: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Selfless Heroine withdraws',
        cast: [
          {
            id: 'selfless_heroine_pensive',
            img: 'assets/art/maidens/selfless_heroine_pensive.webp',
            pos: 'right',
            aura: 'slate',
          },
        ],
        beats: [
          {
            speaker: 'selfless_heroine_pensive',
            speakerName: 'Selfless Heroine',
            pos: 'right',
            borderColor: '#9f9468',
            timbre: 'warrior_princess_sad',
            text: "“Hold on—I tried to shield you, I really did… Forgive me, I can't hold the line any longer.”",
          },
        ],
      },
      barmaid: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Barmaid retreats to safety',
        cast: [
          {
            id: 'barmaid_pensive',
            img: 'assets/art/maidens/barmaid_pensive.webp',
            pos: 'right',
            aura: 'slate',
          },
        ],
        beats: [
          {
            speaker: 'barmaid_pensive',
            speakerName: 'Barmaid',
            pos: 'right',
            borderColor: '#9c7858',
            timbre: 'companion_sad_warm',
            text: "“Oof… I can break up a tavern brawl, sure, but this is way out of my league. Catch me back at the hearth, alright?”",
          },
        ],
      },
      fair_maiden: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Fair Maiden withdraws from the fray',
        cast: [
          {
            id: 'fair_maiden_pensive',
            img: 'assets/art/maidens/fair_maiden_pensive.webp',
            pos: 'right',
            aura: 'slate',
          },
        ],
        beats: [
          {
            speaker: 'fair_maiden_pensive',
            speakerName: 'Fair Maiden',
            pos: 'right',
            borderColor: '#7b997a',
            timbre: 'companion_sad_soft',
            text: "“Oh no… please be safe! I'm so sorry I couldn't be braver for you…”",
          },
        ],
      },
      noblewoman: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Noblewoman withdraws from the party',
        cast: [
          {
            id: 'noblewoman_pensive',
            img: 'assets/art/maidens/noblewoman_pensive.webp',
            pos: 'right',
            aura: 'burgundy',
          },
        ],
        beats: [
          {
            speaker: 'noblewoman_pensive',
            speakerName: 'Noblewoman',
            pos: 'right',
            borderColor: '#9d5d65',
            timbre: 'warrior_princess_sad',
            text: '“This has grown far too perilous. I must withdraw with what dignity remains—do try to survive.”',
          },
        ],
      },
      pretty_boy: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Pretty Boy beats a hasty retreat',
        cast: [
          {
            id: 'pretty_boy_pensive',
            img: 'assets/art/maidens/pretty_boy_pensive.webp',
            pos: 'right',
            aura: 'slate',
          },
        ],
        beats: [
          {
            speaker: 'pretty_boy_pensive',
            speakerName: 'Pretty Boy',
            pos: 'right',
            borderColor: '#5d8a96',
            timbre: 'companion_sad_warm',
            text: "“Ngh—not the face… Look, I'd love to stay and play hero, truly, but I need to retreat before I'm ruined!”",
          },
        ],
      },
      fortuneteller: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Fortuneteller fades from your path',
        cast: [
          {
            id: 'fortuneteller_pensive',
            img: 'assets/art/maidens/fortuneteller_pensive.webp',
            pos: 'right',
            aura: 'violet',
          },
        ],
        beats: [
          {
            speaker: 'fortuneteller_pensive',
            speakerName: 'Fortuneteller',
            pos: 'right',
            borderColor: '#7e659e',
            timbre: 'companion_sad_mystic',
            text: '“The cards warned me our thread would fray here… Farewell, traveler. May gentler omens find you.”',
          },
        ],
      },
      bard: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Bard lowers her lute and departs',
        cast: [
          {
            id: 'bard_pensive',
            img: 'assets/art/maidens/bard_pensive.webp',
            pos: 'right',
            aura: 'pine',
          },
        ],
        beats: [
          {
            speaker: 'bard_pensive',
            speakerName: 'Bard',
            pos: 'right',
            borderColor: '#6d8d68',
            timbre: 'companion_sad_lute',
            text: "“Every ballad has a bitter verse… My strings are spent, friend. I'll sing of your courage from afar.”",
          },
        ],
      },
      runaway_sorceress: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Runaway Sorceress flees once more',
        cast: [
          {
            id: 'runaway_sorceress_pensive',
            img: 'assets/art/maidens/runaway_sorceress_pensive.webp',
            pos: 'right',
            aura: 'violet',
          },
        ],
        beats: [
          {
            speaker: 'runaway_sorceress_pensive',
            speakerName: 'Runaway Sorceress',
            pos: 'right',
            borderColor: '#7b619e',
            timbre: 'companion_sad_mystic',
            text: "“No, no, not again—I promised I wouldn't run, I'm sorry! I have to go before it catches me!”",
          },
        ],
      },
      unfair_maiden: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Unfair Maiden walks out (Class flipped!)',
        cast: [
          {
            id: 'unfair_maiden_pensive',
            img: 'assets/art/maidens/unfair_maiden_pensive.webp',
            pos: 'right',
            aura: 'slate',
          },
        ],
        beats: [
          {
            speaker: 'unfair_maiden_pensive',
            speakerName: 'Unfair Maiden',
            pos: 'right',
            borderColor: '#6d7f96',
            timbre: 'companion_sad_soft',
            text: "“Honestly, how embarrassing. If you can't even stay on your feet, we are quite finished—good riddance.”",
          },
        ],
      },
      wicked_witch: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Wicked Witch retreats into shadow',
        cast: [
          {
            id: 'wicked_witch_pensive',
            img: 'assets/art/maidens/wicked_witch_pensive.webp',
            pos: 'right',
            aura: 'violet',
          },
        ],
        beats: [
          {
            speaker: 'wicked_witch_pensive',
            speakerName: 'Wicked Witch',
            pos: 'right',
            borderColor: '#6b497d',
            timbre: 'witch',
            text: '“Pathetic little mortal… Take a parting sting for wasting my time!”',
          },
        ],
      },
      old_witch: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Old Witch withdraws with a parting hex',
        cast: [
          {
            id: 'old_witch_pensive',
            img: 'assets/art/maidens/old_witch_pensive.webp',
            pos: 'right',
            aura: 'emerald',
          },
        ],
        beats: [
          {
            speaker: 'old_witch_pensive',
            speakerName: 'Old Witch',
            pos: 'right',
            borderColor: '#6c7c57',
            timbre: 'witch',
            text: "“Heh—fallen in the dirt already? I'll leave a little curse for the whole lot of you before I go!”",
          },
        ],
      },
      swamp_witch: {
        settingLabel: 'Fallen in Battle',
        callout: '💔 Swamp Witch melts back into the mire',
        cast: [
          {
            id: 'swamp_witch_pensive',
            img: 'assets/art/maidens/swamp_witch_pensive.webp',
            pos: 'right',
            aura: 'emerald',
          },
        ],
        beats: [
          {
            speaker: 'swamp_witch_pensive',
            speakerName: 'Swamp Witch',
            pos: 'right',
            borderColor: '#4c8e68',
            timbre: 'witch',
            text: '“You collapse so easily… Sink into the mire, then. I return to the fog.”',
          },
        ],
      },
    },
  },

  companion_betrothal: {
    id: 'companion_betrothal',
    mode: 'spotlight',
    settingLabel: 'A Sudden Betrothal',
    backdrop: 'assets/tabletop/playmat_map.webp?v=2',
    emberPalette: 'warm',
    variants: {
      lady_of_the_night: {
        settingLabel: 'A Sudden Betrothal',
        callout: '💍 Lady of the Night joins as Companion (+1 Blue)',
        cast: [
          {
            id: 'lady_of_the_night',
            img: 'assets/art/maidens/lady_of_the_night.webp',
            pos: 'right',
            aura: 'burgundy',
          },
        ],
        beats: [
          {
            speaker: 'lady_of_the_night',
            speakerName: 'Lady of the Night',
            pos: 'right',
            borderColor: '#a65c72',
            timbre: 'companion_elara',
            text: "“Betrothed? Well, that's certainly bolder than most offers I get. Let's see if you're worth the trouble, darling.”",
          },
        ],
      },
      young_witch: {
        settingLabel: 'A Mischievous Betrothal',
        callout: '💍 Young Witch joins as Companion (+1 Purple · Class flipped!)',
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
            borderColor: '#8d5bc7',
            timbre: 'witch',
            text: "“Bound to you by a silly vow? Hmph—fine, I'll lend you my magic, though I'm taking a little creative liberty with your training first.”",
          },
        ],
      },
      selfless_heroine: {
        settingLabel: 'A Sudden Betrothal',
        callout: '💍 Selfless Heroine joins as Companion (+1 Amber)',
        cast: [
          {
            id: 'selfless_heroine',
            img: 'assets/art/maidens/selfless_heroine.webp',
            pos: 'right',
            aura: 'gold',
          },
        ],
        beats: [
          {
            speaker: 'selfless_heroine',
            speakerName: 'Selfless Heroine',
            pos: 'right',
            borderColor: '#c9a44b',
            timbre: 'warrior_princess',
            text: "“A sudden vow, yet fate brought us together for a reason. Stand behind my shield—I won't let you fall.”",
          },
        ],
      },
      mary_sue: {
        settingLabel: 'A Fated Betrothal',
        callout: '💍 Mary Sue joins permanently as Companion (+1 Black · Locked!)',
        cast: [
          {
            id: 'mary_sue',
            img: 'assets/art/maidens/mary_sue.webp',
            pos: 'right',
            aura: 'gold',
          },
        ],
        beats: [
          {
            speaker: 'mary_sue',
            speakerName: 'Mary Sue',
            pos: 'right',
            borderColor: '#dfb44e',
            timbre: 'companion_join_bright',
            text: "“Of course destiny chose us! Don't worry, I'm remarkably good at everything—and I promise I'm never, ever leaving your side!”",
          },
        ],
      },
      barmaid: {
        settingLabel: 'A Sudden Betrothal',
        callout: '💍 Barmaid joins as Companion (+1 Black)',
        cast: [
          {
            id: 'barmaid',
            img: 'assets/art/maidens/barmaid.webp',
            pos: 'right',
            aura: 'ember',
          },
        ],
        beats: [
          {
            speaker: 'barmaid',
            speakerName: 'Barmaid',
            pos: 'right',
            borderColor: '#c4834b',
            timbre: 'companion_join_bright',
            text: "“Wait—we're betrothed now?! Well, you'd better be good company on the road, because I swing a mean skillet when trouble starts.”",
          },
        ],
      },
      fair_maiden: {
        settingLabel: 'A Sudden Betrothal',
        callout: '💍 Fair Maiden joins as Companion (+1 Amber)',
        cast: [
          {
            id: 'fair_maiden',
            img: 'assets/art/maidens/fair_maiden.webp',
            pos: 'right',
            aura: 'pine',
          },
        ],
        beats: [
          {
            speaker: 'fair_maiden',
            speakerName: 'Fair Maiden',
            pos: 'right',
            borderColor: '#7fb57d',
            timbre: 'companion_join_bright',
            text: "“Oh! That is… rather sudden, isn't it? Still, you have a kind face—I'll gladly walk beside you.”",
          },
        ],
      },
      noblewoman: {
        settingLabel: 'A Sudden Betrothal',
        callout: '💍 Noblewoman joins as Companion (+1 Black)',
        cast: [
          {
            id: 'noblewoman',
            img: 'assets/art/maidens/noblewoman.webp',
            pos: 'right',
            aura: 'burgundy',
          },
        ],
        beats: [
          {
            speaker: 'noblewoman',
            speakerName: 'Noblewoman',
            pos: 'right',
            borderColor: '#b85b6a',
            timbre: 'warrior_princess',
            text: '“An unannounced betrothal, and without a single formal steward present? Very well—see that you conduct yourself with honor.”',
          },
        ],
      },
      pretty_boy: {
        settingLabel: 'A Sudden Betrothal',
        callout: '💍 Pretty Boy joins as Companion (+1 Blue)',
        cast: [
          {
            id: 'pretty_boy',
            img: 'assets/art/maidens/pretty_boy.webp',
            pos: 'right',
            aura: 'ivory',
          },
        ],
        beats: [
          {
            speaker: 'pretty_boy',
            speakerName: 'Pretty Boy',
            pos: 'right',
            borderColor: '#66a5b5',
            timbre: 'companion_thorne',
            text: "“A blind betrothal? Lucky you! Try to keep up—I look dreadful when I have to run.”",
          },
        ],
      },
      fortuneteller: {
        settingLabel: 'A Fated Betrothal',
        callout: '💍 Fortuneteller joins as Companion (+1 Blue)',
        cast: [
          {
            id: 'fortuneteller',
            img: 'assets/art/maidens/fortuneteller.webp',
            pos: 'right',
            aura: 'violet',
          },
        ],
        beats: [
          {
            speaker: 'fortuneteller',
            speakerName: 'Fortuneteller',
            pos: 'right',
            borderColor: '#9070ba',
            timbre: 'companion_elara',
            text: '“I drew this card three mornings ago and smiled. Our threads were bound long before we met at the altar.”',
          },
        ],
      },
      bard: {
        settingLabel: 'A Sudden Betrothal',
        callout: '💍 Bard joins as Companion (+1 Blue)',
        cast: [
          {
            id: 'bard',
            img: 'assets/art/maidens/bard.webp',
            pos: 'right',
            aura: 'pine',
          },
        ],
        beats: [
          {
            speaker: 'bard',
            speakerName: 'Bard',
            pos: 'right',
            borderColor: '#76a66e',
            timbre: 'companion_join_lute',
            text: "“A whirlwind vow on a dangerous road? Say no more—I've already got the opening verse in my head!”",
          },
        ],
      },
      runaway_sorceress: {
        settingLabel: 'A Sudden Betrothal',
        callout: '💍 Runaway Sorceress joins as Companion (+1 Purple)',
        cast: [
          {
            id: 'runaway_sorceress',
            img: 'assets/art/maidens/runaway_sorceress.webp',
            pos: 'right',
            aura: 'violet',
          },
        ],
        beats: [
          {
            speaker: 'runaway_sorceress',
            speakerName: 'Runaway Sorceress',
            pos: 'right',
            borderColor: '#8d6cc0',
            timbre: 'companion_elara',
            text: "“Betrothed?! Look, I'm not supposed to stay anywhere for long… b-but if we keep moving, I'll watch your back.”",
          },
        ],
      },
      unfair_maiden: {
        settingLabel: 'An Unfortunate Betrothal',
        callout: '⚠️ Unfair Maiden is force-bound as Companion (0 bonus dice)',
        cast: [
          {
            id: 'unfair_maiden',
            img: 'assets/art/maidens/unfair_maiden.webp',
            pos: 'right',
            aura: 'slate',
          },
        ],
        beats: [
          {
            speaker: 'unfair_maiden',
            speakerName: 'Unfair Maiden',
            pos: 'right',
            borderColor: '#7a8ea8',
            timbre: 'companion_sad_soft',
            text: "“Betrothed to you? Don't expect me to lift a finger in a fight—and Heaven help you if you ever drop me.”",
          },
        ],
      },
      wicked_witch: {
        settingLabel: 'A Cursed Betrothal',
        callout: '⚠️ Wicked Witch is force-bound as Companion (0 bonus dice)',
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
            borderColor: '#7b4c94',
            timbre: 'witch',
            text: "“Oh, how delightful—a mortal tethered to my hip! I shan't help you fight, dear, but I will enjoy watching you bleed.”",
          },
        ],
      },
      old_witch: {
        settingLabel: 'A Cursed Betrothal',
        callout: '⚠️ Old Witch is force-bound as Companion (0 bonus dice)',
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
            borderColor: '#728558',
            timbre: 'witch',
            text: '“Heh heh heh… A blind vow is a binding vow, little fool! Drag me along if you like—just pray you never lose me.”',
          },
        ],
      },
      swamp_witch: {
        settingLabel: 'A Cursed Betrothal',
        callout: '⚠️ Swamp Witch is force-bound as Companion (0 bonus dice)',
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
            text: '“You reached blind into the dark and pulled up the mire. I owe you no aid—only the rot that clings to my heels.”',
          },
        ],
      },
    },
  },

  boss_intro: {
    id: 'boss_intro',
    mode: 'spotlight',
    settingLabel: 'The Triad Revealed',
    backdrop: 'assets/tabletop/lobby_crossroads.webp',
    emberPalette: 'convergence',
    variants: {
      unjust_despot: {
        settingLabel: 'A Tyrant Unmasked',
        callout: 'Boss Battle · Gilded Tyrant steps from the shadows',
        cast: [
          {
            id: 'unjust_despot',
            img: 'assets/art/enemies/unjust_despot.webp',
            pos: 'right',
            aura: 'gold',
          },
        ],
        beats: [
          {
            speaker: 'unjust_despot',
            speakerName: 'Gilded Tyrant',
            pos: 'right',
            borderColor: '#d9a441',
            timbre: 'tyrant',
            text: '“Ah—strays who wandered off the King’s Road. Kneel, empty your pockets, and I may spare your bones.”',
          },
        ],
      },
      eternal_demon: {
        settingLabel: 'The Abyss Awakens',
        callout: 'Boss Battle · Abyssal Fiend steps from the shadows',
        cast: [
          {
            id: 'eternal_demon',
            img: 'assets/art/enemies/eternal_demon.webp',
            pos: 'right',
            aura: 'ember',
          },
        ],
        beats: [
          {
            speaker: 'eternal_demon',
            speakerName: 'Abyssal Fiend',
            pos: 'right',
            borderColor: '#d95448',
            timbre: 'fiend',
            text: '“Fire and ash! You dare step between us and the new order? Burn where you stand!”',
          },
        ],
      },
      infinite_purity: {
        settingLabel: 'The Silent Seraph',
        callout: 'Boss Battle · Infinite Purity descends',
        cast: [
          {
            id: 'infinite_purity',
            img: 'assets/art/enemies/infinite_purity.webp',
            pos: 'right',
            aura: 'silver',
          },
        ],
        beats: [
          {
            speaker: 'infinite_purity',
            speakerName: 'Infinite Purity',
            pos: 'right',
            borderColor: '#c4d2e8',
            timbre: 'purity',
            text: '“…”',
          },
        ],
      },
    },
  },

  convergence_warning: {
    id: 'convergence_warning',
    mode: 'spotlight',
    settingLabel: 'The Triad Draws Near',
    backdrop: 'assets/tabletop/lobby_crossroads.webp',
    emberPalette: 'convergence',
    variants: {
      unjust_despot: {
        callout: '2 / 3 Bosses Converged — One more ends the Realm!',
        cast: [
          {
            id: 'unjust_despot',
            img: 'assets/art/enemies/unjust_despot.webp',
            pos: 'right',
            aura: 'gold',
            shadowed: true,
          },
        ],
        beats: [
          {
            speaker: 'unjust_despot',
            speakerName: 'Gilded Tyrant',
            pos: 'right',
            borderColor: '#d9a441',
            timbre: 'tyrant',
            text: '“Two of us already wait in the dark. One more slip, and everything you hold is mine.”',
          },
        ],
      },
      eternal_demon: {
        callout: '2 / 3 Bosses Converged — One more ends the Realm!',
        cast: [
          {
            id: 'eternal_demon',
            img: 'assets/art/enemies/eternal_demon.webp',
            pos: 'right',
            aura: 'ember',
            shadowed: true,
          },
        ],
        beats: [
          {
            speaker: 'eternal_demon',
            speakerName: 'Abyssal Fiend',
            pos: 'right',
            borderColor: '#d95448',
            timbre: 'fiend',
            text: '“Two already stand united. Let the third join us, and this old world turns to ember!”',
          },
        ],
      },
      infinite_purity: {
        callout: '2 / 3 Bosses Converged — One more ends the Realm!',
        cast: [
          {
            id: 'infinite_purity',
            img: 'assets/art/enemies/infinite_purity.webp',
            pos: 'right',
            aura: 'silver',
            shadowed: true,
          },
        ],
        beats: [
          {
            speaker: 'infinite_purity',
            speakerName: 'Infinite Purity',
            pos: 'right',
            borderColor: '#c4d2e8',
            timbre: 'purity',
            text: '“…”',
          },
        ],
      },
    },
  },

  camp_climax: {
    id: 'camp_climax',
    mode: 'spotlight',
    settingLabel: 'The Camp Revealed',
    backdrop: 'assets/tabletop/lobby_crossroads.webp',
    emberPalette: 'witch',
    variants: {
      wicked_witch: {
        settingLabel: 'Sabotage in Camp!',
        callout: '1 Witch Exposed — All 4 Camp cards scattered!',
        cast: [
          { id: 'wicked_witch', img: 'assets/art/maidens/wicked_witch.webp', pos: 'right', aura: 'amethyst' },
        ],
        beats: [
          {
            speaker: 'wicked_witch',
            speakerName: 'Wicked Witch',
            pos: 'right',
            borderColor: '#9b59d0',
            timbre: 'witch',
            text: '“Ha! You left the fire unguarded, little heroes! Scatter, maidens—our masters are waiting!”',
          },
        ],
      },
      old_witch: {
        settingLabel: 'Sabotage in Camp!',
        callout: '1 Witch Exposed — All 4 Camp cards scattered!',
        cast: [
          { id: 'old_witch', img: 'assets/art/maidens/old_witch.webp', pos: 'right', aura: 'emerald' },
        ],
        beats: [
          {
            speaker: 'old_witch',
            speakerName: 'Old Witch',
            pos: 'right',
            borderColor: '#728558',
            timbre: 'witch',
            text: '“Heh heh heh… Four tents, and you never checked who crept beneath the canvas! Out into the dark!”',
          },
        ],
      },
      swamp_witch: {
        settingLabel: 'Sabotage in Camp!',
        callout: '1 Witch Exposed — All 4 Camp cards scattered!',
        cast: [
          { id: 'swamp_witch', img: 'assets/art/maidens/swamp_witch.webp', pos: 'right', aura: 'emerald' },
        ],
        beats: [
          {
            speaker: 'swamp_witch',
            speakerName: 'Swamp Witch',
            pos: 'right',
            borderColor: '#4c8e68',
            timbre: 'witch',
            text: '“The mist took your camp before you even struck the match. Back into the mire with all of them…”',
          },
        ],
      },
      young_witch: {
        settingLabel: 'Sabotage in Camp!',
        callout: '1 Witch Exposed — All 4 Camp cards scattered!',
        cast: [
          { id: 'young_witch', img: 'assets/art/maidens/young_witch.webp', pos: 'right', aura: 'amethyst' },
        ],
        beats: [
          {
            speaker: 'young_witch',
            speakerName: 'Young Witch',
            pos: 'right',
            borderColor: '#b56fe8',
            timbre: 'witch',
            text: '“Honestly, did you think I’d just sit quietly by your campfire? Keep better watch next time!”',
          },
        ],
      },
      camp_victory: {
        settingLabel: 'Dawn Over the Camp',
        callout: '4 Safe Maidens Rescued — The Ritual is Broken!',
        cast: [
          { id: 'fair_maiden', img: 'assets/art/maidens/fair_maiden.webp', pos: 'left', aura: 'gold' },
          { id: 'selfless_heroine', img: 'assets/art/maidens/selfless_heroine.webp', pos: 'right', aura: 'gold' },
        ],
        beats: [
          {
            speaker: 'fair_maiden',
            speakerName: 'Fair Maiden',
            pos: 'left',
            borderColor: '#e8c468',
            timbre: 'companion_join_bright',
            text: '“Dawn breaks—and every soul in camp is safe! Without their captives, the witches’ ritual is broken forever!”',
          },
        ],
      },
      witch_defeat: {
        settingLabel: 'Coven’s Triumph',
        callout: '2+ Witches Revealed in Camp — The Realm Falls!',
        cast: [
          { id: 'wicked_witch', img: 'assets/art/maidens/wicked_witch.webp', pos: 'left', aura: 'amethyst' },
          { id: 'old_witch', img: 'assets/art/maidens/old_witch.webp', pos: 'right', aura: 'emerald' },
        ],
        beats: [
          {
            speaker: 'wicked_witch',
            speakerName: 'Wicked Witch',
            pos: 'left',
            borderColor: '#9b59d0',
            timbre: 'witch',
            text: '“Two of us inside the firelight—how deliciously careless! The camp is ours, and now our masters rise!”',
          },
        ],
      },
    },
  },

  boss_victory: {
    id: 'boss_victory',
    mode: 'spotlight',
    settingLabel: 'The Convergence Shatters',
    backdrop: 'assets/art/victory_dawn.webp',
    emberPalette: 'gold',
    variants: {
      unjust_despot: {
        callout: 'Gilded Tyrant Felled — The Convergence is Broken!',
        cast: [
          { id: 'unjust_despot', img: 'assets/art/enemies/unjust_despot.webp', pos: 'right', aura: 'gold' },
        ],
        beats: [
          {
            speaker: 'unjust_despot',
            speakerName: 'Gilded Tyrant',
            pos: 'right',
            borderColor: '#d9a441',
            timbre: 'boss_shatter',
            text: '“Impossible… my crown… my gold… How could wanderers shatter what was promised to me?!”',
          },
        ],
      },
      eternal_demon: {
        callout: 'Abyssal Fiend Felled — The Convergence is Broken!',
        cast: [
          { id: 'eternal_demon', img: 'assets/art/enemies/eternal_demon.webp', pos: 'right', aura: 'ember' },
        ],
        beats: [
          {
            speaker: 'eternal_demon',
            speakerName: 'Abyssal Fiend',
            pos: 'right',
            borderColor: '#d95448',
            timbre: 'boss_shatter',
            text: '“Wretched mortals—you cling to a dying world! Fear and rage will still outlive you all!”',
          },
        ],
      },
      infinite_purity: {
        callout: 'Infinite Purity Felled — The Convergence is Broken!',
        cast: [
          { id: 'infinite_purity', img: 'assets/art/enemies/infinite_purity.webp', pos: 'right', aura: 'silver' },
        ],
        beats: [
          {
            speaker: 'infinite_purity',
            speakerName: 'Infinite Purity',
            pos: 'right',
            borderColor: '#c4d2e8',
            timbre: 'boss_shatter',
            text: '“…”',
          },
        ],
      },
    },
  },

  companion_divorce: {
    id: 'companion_divorce',
    mode: 'spotlight',
    settingLabel: 'Parting Ways',
    backdrop: 'assets/tabletop/lobby_crossroads.webp',
    emberPalette: 'gold',
    variants: {
      warrior_princess: {
        callout: 'Warrior Princess leaves your side',
        cast: [{ id: 'warrior_princess_pensive', img: 'assets/art/enemies/warrior_princess_pensive.webp', pos: 'right', aura: 'silver' }],
        beats: [{ speaker: 'warrior_princess_pensive', speakerName: 'Warrior Princess', pos: 'right', borderColor: '#d48272', timbre: 'warrior_princess_sad', text: '“If our roads must part here, so be it. Walk with honor—we will not meet as allies again.”' }],
      },
      fair_maiden: {
        callout: 'Fair Maiden leaves your side',
        cast: [{ id: 'fair_maiden_pensive', img: 'assets/art/maidens/fair_maiden_pensive.webp', pos: 'right', aura: 'silver' }],
        beats: [{ speaker: 'fair_maiden_pensive', speakerName: 'Fair Maiden', pos: 'right', borderColor: '#d8b878', timbre: 'companion_sad_soft', text: '“I thought we’d see the dawn together… Still, I pray your road stays kind.”' }],
      },
      selfless_heroine: {
        callout: 'Selfless Heroine leaves your side',
        cast: [{ id: 'selfless_heroine_pensive', img: 'assets/art/maidens/selfless_heroine_pensive.webp', pos: 'right', aura: 'silver' }],
        beats: [{ speaker: 'selfless_heroine_pensive', speakerName: 'Selfless Heroine', pos: 'right', borderColor: '#d4a96a', timbre: 'warrior_princess_sad', text: '“If my oath is no longer needed here, I will lend my shield to another road. Stay safe.”' }],
      },
      barmaid: {
        callout: 'Barmaid leaves your side',
        cast: [{ id: 'barmaid_pensive', img: 'assets/art/maidens/barmaid_pensive.webp', pos: 'right', aura: 'gold' }],
        beats: [{ speaker: 'barmaid_pensive', speakerName: 'Barmaid', pos: 'right', borderColor: '#c88d55', timbre: 'companion_sad_warm', text: '“Well… can’t say I didn’t see it coming. Look me up at the tavern if you make it back.”' }],
      },
      noblewoman: {
        callout: 'Noblewoman leaves your side',
        cast: [{ id: 'noblewoman_pensive', img: 'assets/art/maidens/noblewoman_pensive.webp', pos: 'right', aura: 'gold' }],
        beats: [{ speaker: 'noblewoman_pensive', speakerName: 'Noblewoman', pos: 'right', borderColor: '#d4b46c', timbre: 'companion_sad_soft', text: '“Then our arrangement is concluded. Do try not to embarrass yourself without my counsel.”' }],
      },
      pretty_boy: {
        callout: 'Pretty Boy leaves your side',
        cast: [{ id: 'pretty_boy_pensive', img: 'assets/art/maidens/pretty_boy_pensive.webp', pos: 'right', aura: 'gold' }],
        beats: [{ speaker: 'pretty_boy_pensive', speakerName: 'Pretty Boy', pos: 'right', borderColor: '#d49d6a', timbre: 'companion_sad_warm', text: '“Breaking my heart out on the open road? Cold… Truly cold. Farewell, then.”' }],
      },
      fortuneteller: {
        callout: 'Fortuneteller leaves your side',
        cast: [{ id: 'fortuneteller_pensive', img: 'assets/art/maidens/fortuneteller_pensive.webp', pos: 'right', aura: 'amethyst' }],
        beats: [{ speaker: 'fortuneteller_pensive', speakerName: 'Fortuneteller', pos: 'right', borderColor: '#9c7cd8', timbre: 'companion_sad_mystic', text: '“The cards warned me this thread would snap. I only hoped they were wrong.”' }],
      },
      bard: {
        callout: 'Bard leaves your side',
        cast: [{ id: 'bard_pensive', img: 'assets/art/maidens/bard_pensive.webp', pos: 'right', aura: 'gold' }],
        beats: [{ speaker: 'bard_pensive', speakerName: 'Bard', pos: 'right', borderColor: '#d6a45c', timbre: 'companion_sad_lute', text: '“Every ballad has a final verse, I suppose… Play the rest of this tune without me.”' }],
      },
      runaway_sorceress: {
        callout: 'Runaway Sorceress leaves your side',
        cast: [{ id: 'runaway_sorceress_pensive', img: 'assets/art/maidens/runaway_sorceress_pensive.webp', pos: 'right', aura: 'amethyst' }],
        beats: [{ speaker: 'runaway_sorceress_pensive', speakerName: 'Runaway Sorceress', pos: 'right', borderColor: '#8d72d4', timbre: 'companion_sad_mystic', text: '“Fine—I’m used to walking alone anyway. Don’t blame me when the magic runs dry.”' }],
      },
      lady_of_the_night: {
        callout: 'Lady of the Night leaves your side',
        cast: [{ id: 'lady_of_the_night_pensive', img: 'assets/art/maidens/lady_of_the_night_pensive.webp', pos: 'right', aura: 'amethyst' }],
        beats: [{ speaker: 'lady_of_the_night_pensive', speakerName: 'Lady of the Night', pos: 'right', borderColor: '#b06490', timbre: 'companion_sad_soft', text: '“No hard feelings, darling. Shadows were never meant to stay past midnight.”' }],
      },
      unfair_maiden: {
        callout: 'Unfair Maiden leaves your side',
        cast: [{ id: 'unfair_maiden_pensive', img: 'assets/art/maidens/unfair_maiden_pensive.webp', pos: 'right', aura: 'emerald' }],
        beats: [{ speaker: 'unfair_maiden_pensive', speakerName: 'Unfair Maiden', pos: 'right', borderColor: '#7a8a68', timbre: 'companion_sad_warm', text: '“You’re cutting me loose? Good riddance—my luck was wasted on this lot anyway!”' }],
      },
      wicked_witch: {
        callout: 'Wicked Witch leaves your side',
        cast: [{ id: 'wicked_witch_pensive', img: 'assets/art/maidens/wicked_witch_pensive.webp', pos: 'right', aura: 'amethyst' }],
        beats: [{ speaker: 'wicked_witch_pensive', speakerName: 'Wicked Witch', pos: 'right', borderColor: '#9b59d0', timbre: 'witch', text: '“Freed from your ridiculous vow at last! Oh, you’ll regret letting me slip back into the woods…”' }],
      },
      old_witch: {
        callout: 'Old Witch leaves your side',
        cast: [{ id: 'old_witch_pensive', img: 'assets/art/maidens/old_witch_pensive.webp', pos: 'right', aura: 'emerald' }],
        beats: [{ speaker: 'old_witch_pensive', speakerName: 'Old Witch', pos: 'right', borderColor: '#728558', timbre: 'witch', text: '“Heh heh… Divorce papers won’t wash my curse off your boots, dearie!”' }],
      },
      swamp_witch: {
        callout: 'Swamp Witch leaves your side',
        cast: [{ id: 'swamp_witch_pensive', img: 'assets/art/maidens/swamp_witch_pensive.webp', pos: 'right', aura: 'emerald' }],
        beats: [{ speaker: 'swamp_witch_pensive', speakerName: 'Swamp Witch', pos: 'right', borderColor: '#4c8e68', timbre: 'witch', text: '“Good. The dry air was suffocating me. Back to the bog I slip…”' }],
      },
      young_witch: {
        callout: 'Young Witch leaves your side',
        cast: [{ id: 'young_witch_pensive', img: 'assets/art/maidens/young_witch_pensive.webp', pos: 'right', aura: 'amethyst' }],
        beats: [{ speaker: 'young_witch_pensive', speakerName: 'Young Witch', pos: 'right', borderColor: '#b56fe8', timbre: 'witch', text: '“Hmph! Your loss, honestly. Let’s see how far you get without my talent!”' }],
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
        id: 'convergence_one',
        img: 'assets/art/enemies/convergence_one.webp',
        pos: 'center',
        aura: 'ember',
        scale: 'center',
      },
    ],
    beats: [
      {
        speaker: 'all',
        speakerName: 'The Convergence',
        pos: 'center',
        borderColor: '#d95448',
        timbre: 'convergence_unison',
        text: '“AT LAST… WE ARE ONE.”',
      },
    ],
  },
};

export function resolveStoryScene(sceneId, variantId = null, vars = null) {
  const base = STORY_SCENES[sceneId];
  if (!base) return null;
  const applyVars = text => {
    if (!text || typeof text !== 'string') return text || '';
    return text
      .replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => (vars && vars[key] != null ? String(vars[key]) : ''))
      .replace(/\s{2,}/g, ' ')
      .trim();
  };
  if (!base.variants) {
    return vars ? { ...base, callout: applyVars(base.callout) } : base;
  }
  const keys = Object.keys(base.variants);
  const chosenKey = variantId && base.variants[variantId]
    ? variantId
    : keys[Math.floor(Math.random() * keys.length)];
  const variant = base.variants[chosenKey];
  return {
    ...base,
    variantId: chosenKey,
    settingLabel: variant.settingLabel ?? base.settingLabel ?? '',
    callout: applyVars(variant.callout ?? base.callout ?? ''),
    cast: variant.cast,
    beats: variant.beats,
  };
}
