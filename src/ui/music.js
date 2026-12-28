// Pathmaker Procedural Phase Music Engine (Web Audio API)
// Distinct medieval fantasy loops per game phase with smooth crossfades, shared reverb bus, and tab-visibility pause.

const STORAGE_KEY = 'pathmaker_music_muted';

// Musical frequencies (Hz) in D Dorian / D Minor / D Phrygian
const N = {
  D2: 73.42,
  E2: 82.41,
  F2: 87.31,
  G2: 98.0,
  A2: 110.0,
  Bb2: 116.54,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  Eb3: 155.56,
  E3: 164.81,
  F3: 174.61,
  Fs3: 185.0,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  Cs4: 277.18,
  D4: 293.66,
  Eb4: 311.13,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  B4: 493.88,
  C5: 523.25,
  Cs5: 554.37,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  Fs5: 739.99,
  G5: 783.99,
  A5: 880.0,
};

// Semitone pitch helper & sparse 16th-note event-map builder for JRPG battle scores
const SEMI = {
  Cb: -1, C: 0, Cs: 1, Db: 1, D: 2, Ds: 3, Eb: 3, E: 4, Fb: 4,
  Es: 5, F: 5, Fs: 6, Gb: 6, G: 7, Gs: 8, Ab: 8, A: 9, As: 10, Bb: 10, B: 11, Bs: 12,
};

function noteHz(note) {
  if (!note || note === '-') return 0;
  const m = /^([A-G][sb]?)(-?\d)$/.exec(note);
  if (!m) return 0;
  const midi = (parseInt(m[2], 10) + 1) * 12 + SEMI[m[1]];
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function buildBattleEvents(barSpecs) {
  const map = new Map();
  for (const [barIdx, events] of barSpecs) {
    for (const ev of events) {
      const [stepInBar, note, dur = 1, vel = 0.85, extra = null] = ev;
      const absStep = barIdx * 16 + stepInBar;
      if (!map.has(absStep)) map.set(absStep, []);
      map.get(absStep).push({ note, dur, vel, extra });
    }
  }
  return map;
}

// King's Road Battle: "Sunlit Steel" (142 BPM, D Minor / F Major, Heroic Lute + Flute & Acoustic Marching Kit)
function makeKingsRoadBattle() {
  const riffBar = (b, alt = false) => [
    b,
    alt
      ? [[0,'D2',1,1],[1,'D2',1,0.7],[2,'F2',1,0.9],[3,'G2',1,0.85],[4,'A2',1,1],[5,'G2',1,0.8],[6,'F2',1,0.85],[7,'E2',1,0.85],[8,'D2',1,1],[9,'F2',1,0.85],[10,'G2',1,0.9],[11,'A2',1,0.95],[12,'C3',1,1],[13,'A2',1,0.85],[14,'G2',1,0.9],[15,'F2',1,0.85]]
      : [[0,'D2',1,1],[1,'D2',1,0.7],[2,'F2',1,0.9],[3,'G2',1,0.85],[4,'A2',1,1],[5,'G2',1,0.8],[6,'F2',1,0.85],[7,'E2',1,0.85],[8,'D2',1,1],[9,'D2',1,0.7],[10,'F2',1,0.9],[11,'G2',1,0.85],[12,'A2',1,1],[13,'G2',1,0.8],[14,'F2',1,0.85],[15,'E2',1,0.85]],
  ];
  const introBass = buildBattleEvents([riffBar(0, false), riffBar(1, true)]);
  const introLead = buildBattleEvents([
    [0, [[0,'D4',2,0.84],[4,'F4',2,0.88],[8,'A4',2,0.92],[12,'C5',2,0.94],[14,'D5',2,0.96]]],
    [1, [[0,'C5',4,0.94],[4,'Bb4',2,0.88],[6,'A4',2,0.88],[8,'G4',4,0.92],[12,'E4',2,0.88],[14,'A4',2,0.94]]],
  ]);
  const introHarm = buildBattleEvents([
    [0, [[0,'D4',2,0.62,'lute'],[4,'F4',2,0.65,'lute'],[8,'A4',2,0.68,'lute'],[12,'C5',2,0.72,'lute']]],
    [1, [[0,'A3',4,0.68,'lute'],[8,'Cs4',4,0.74,'lute'],[12,'E4',4,0.78,'lute']]],
  ]);
  const introDrums = buildBattleEvents([
    [0, [[0,'kick',1,0.95],[2,'hat',1,0.5],[4,'snare',1,0.86],[6,'hat',1,0.5],[8,'kick',1,0.92],[10,'hat',1,0.5],[12,'snare',1,0.88],[14,'kick',1,0.76]]],
    [1, [[0,'kick',1,0.95],[2,'hat',1,0.5],[4,'snare',1,0.86],[6,'kick',1,0.72],[8,'snare',1,0.82],[10,'snare',1,0.84],[12,'snare',1,0.90],[13,'snare',1,0.78],[14,'snare',1,0.90],[15,'snare',1,0.95]]],
  ]);

  const lead = buildBattleEvents([
    [0, [[0,'D4',3,0.96],[3,'E4',1,0.84],[4,'F4',2,0.94],[6,'E4',2,0.88],[8,'D4',2,0.92],[10,'A3',2,0.84],[12,'D4',2,0.92],[14,'F4',2,0.95]]],
    [1, [[0,'E4',6,0.96],[6,'D4',2,0.86],[8,'C4',4,0.92],[12,'G3',2,0.84],[14,'C4',2,0.88]]],
    [2, [[0,'D4',3,0.94],[3,'C4',1,0.84],[4,'Bb3',2,0.9],[6,'D4',2,0.92],[8,'F4',4,0.96],[12,'E4',2,0.9],[14,'D4',2,0.9]]],
    [3, [[0,'Cs4',6,0.96],[6,'D4',2,0.86],[8,'E4',4,0.95],[12,'A3',4,0.88]]],

    [4, [[0,'D4',3,0.98],[3,'E4',1,0.86],[4,'F4',2,0.96],[6,'G4',2,0.96],[8,'A4',4,1.0],[12,'G4',2,0.92],[14,'F4',2,0.92]]],
    [5, [[0,'F4',3,0.96],[3,'E4',1,0.86],[4,'C4',4,0.92],[8,'A3',2,0.86],[10,'C4',2,0.9],[12,'F4',4,0.96]]],
    [6, [[0,'G4',3,0.96],[3,'F4',1,0.88],[4,'D4',2,0.92],[6,'Bb3',2,0.88],[8,'D4',2,0.92],[10,'G4',2,0.96],[12,'F4',2,0.92],[14,'E4',2,0.92]]],
    [7, [[0,'E4',6,0.98],[6,'D4',2,0.88],[8,'Cs4',4,0.95],[12,'E4',4,0.98]]],

    [8, [[0,'F4',6,1.0],[6,'D4',2,0.88],[8,'Bb3',2,0.88],[10,'D4',2,0.92],[12,'F4',4,0.98]]],
    [9, [[0,'G4',6,1.0],[6,'F4',2,0.9],[8,'E4',4,0.95],[12,'C4',4,0.9]]],
    [10, [[0,'A4',6,1.0],[6,'G4',2,0.92],[8,'F4',2,0.94],[10,'E4',2,0.92],[12,'D4',4,0.95]]],
    [11, [[0,'F4',4,0.95],[4,'E4',4,0.92],[8,'D4',6,0.95],[14,'C4',2,0.86]]],

    [12, [[0,'Bb3',3,0.92],[3,'C4',1,0.84],[4,'D4',4,0.96],[8,'G4',4,1.0],[12,'F4',2,0.92],[14,'D4',2,0.9]]],
    [13, [[0,'E4',3,0.95],[3,'F4',1,0.86],[4,'G4',4,0.98],[8,'C4',4,0.9],[12,'E4',2,0.92],[14,'G4',2,0.96]]],
    [14, [[0,'F4',3,0.98],[3,'E4',1,0.88],[4,'D4',2,0.94],[6,'F4',2,0.96],[8,'Bb4',4,1.0],[12,'A4',2,0.95],[14,'G4',2,0.95]]],
    [15, [[0,'A4',6,1.0],[6,'G4',2,0.9],[8,'E4',4,0.95],[12,'Cs4',2,0.9],[14,'E4',2,0.96]]],
  ]);

  const chords = [
    ['D3','F3','A3'], ['C3','E3','G3'], ['Bb2','D3','F3'], ['A2','Cs3','E3'],
    ['D3','F3','A3'], ['C3','F3','A3'], ['Bb2','D3','G3'], ['A2','Cs3','E3'],
    ['Bb2','D3','F3'], ['C3','E3','G3'], ['C3','F3','A3'], ['D3','F3','A3'],
    ['Bb2','D3','G3'], ['C3','E3','G3'], ['Bb2','D3','F3'], ['A2','Cs3','E3'],
  ];
  const harmony = buildBattleEvents(chords.map(([n1, n2, n3], b) => [
    b,
    [
      [0, n1, 1.5, 0.56, 'lute'], [2, n2, 1.5, 0.6, 'lute'], [3, n3, 1, 0.5, 'lute'], [4, n1, 1.5, 0.58, 'lute'],
      [6, n3, 1.5, 0.65, 'lute'], [8, n2, 1.5, 0.55, 'lute'], [10, n3, 1.5, 0.62, 'lute'], [11, n2, 1, 0.5, 'lute'],
      [12, n1, 1.5, 0.6, 'lute'], [14, n3, 2, 0.66, 'lute'],
    ],
  ]));

  const bProg = [
    ['D2','D3','F2','G2','A2'], ['C2','C3','E2','G2','Bb2'], ['Bb1','Bb2','D2','F2','A2'], ['A1','A2','Cs2','E2','G2'],
    ['D2','D3','F2','G2','A2'], ['F2','F3','A2','C3','A2'], ['G2','G3','Bb2','D3','Bb2'], ['A1','A2','Cs2','E2','G2'],
    ['Bb1','Bb2','D2','F2','D2'], ['C2','C3','E2','G2','E2'], ['F2','F3','A2','C3','A2'], ['D2','D3','F2','A2','F2'],
    ['G2','G3','Bb2','D3','Bb2'], ['C2','C3','E2','G2','E2'], ['Bb1','Bb2','D2','F2','G2'], ['A1','A2','Cs2','E2','G2'],
  ];
  const bass = buildBattleEvents(bProg.map(([r, oct, t, f, p], b) => [
    b,
    [
      [0,r,1,1],[1,r,1,0.68],[2,oct,1,0.86],[3,r,1,0.72],
      [4,t,1,0.9],[5,r,1,0.7],[6,f,1,0.9],[7,r,1,0.72],
      [8,r,1,0.96],[9,r,1,0.68],[10,oct,1,0.86],[11,t,1,0.78],
      [12,f,1,0.94],[13,t,1,0.78],[14,p,1,0.9],[15,f,1,0.82],
    ],
  ]));

  const drums = buildBattleEvents(bProg.map(([r], b) => {
    const ev = [
      [0,'kick',1,0.96], [2,'hat',1,0.48], [3,'hat',1,0.32],
      [4,'snare',1,0.9], [6,'hat',1,0.48], [7,'kick',1,0.7],
      [8,'hat',1,0.44], [10,'kick',1,0.88], [11,'hat',1,0.36],
      [12,'snare',1,0.92], [14,'hat',1,0.5], [15,'kick',1,0.74],
    ];
    if (b === 0 || b === 8) ev.push([0,'timp',3,0.85,r]);
    if (b === 7 || b === 15) {
      ev.push([12,'snare',1,0.92],[13,'snare',1,0.76],[14,'snare',1,0.88],[15,'snare',1,0.96]);
    }
    return [b, ev];
  }));

  return {
    kind: 'jrpg_battle',
    bpm: 142,
    leadVoice: 'lute_flute',
    acousticBacking: true,
    busGain: 0.72,
    introSteps: 32,
    loopSteps: 256,
    intro: { lead: introLead, harmony: introHarm, bass: introBass, drums: introDrums },
    loop: { lead, harmony, bass, drums },
  };
}

// Dreadwood Battle: "Iron & Mire" (138 BPM, D Phrygian/Locrian, Dark Lute + Low Cello & Acoustic War Kit)
function makeDreadwoodBattle() {
  const introBass = buildBattleEvents([
    [0, [[0,'D2',2,1],[3,'Eb2',1,0.94],[4,'D2',2,0.96],[6,'Ab1',2,0.96],[8,'D2',2,1],[11,'Eb2',1,0.94],[12,'F2',2,0.96],[14,'Eb2',2,0.94]]],
  ]);
  const introLead = buildBattleEvents([
    [0, [[0,'D4',2,0.92],[3,'Eb4',1,0.88],[4,'D4',2,0.9],[6,'Ab3',2,0.9],[8,'D4',2,0.94],[11,'Eb4',1,0.9],[12,'F4',2,0.94],[14,'Ab4',2,0.96]]],
  ]);
  const introHarm = buildBattleEvents([
    [0, [[0,'D3',2,0.58,'dark_lute'],[0,'A3',2,0.52,'dark_lute'],[6,'Ab2',2,0.54,'dark_lute'],[6,'D3',2,0.5,'dark_lute'],[12,'F3',2,0.56,'dark_lute'],[12,'C4',2,0.5,'dark_lute']]],
  ]);
  const introDrums = buildBattleEvents([
    [0, [[0,'kick',1,0.95],[0,'timp',3,0.92,'D2'],[4,'snare',1,0.9],[6,'kick',1,0.84],[8,'kick',1,0.95],[10,'timp',2,0.88,'Eb2'],[12,'snare',1,0.92],[14,'tom',1,0.86,'F2'],[15,'tom',1,0.92,'D2']]],
  ]);

  const lead = buildBattleEvents([
    [0, [[0,'D4',2,0.98],[3,'Eb4',1,0.9],[4,'D4',2,0.92],[6,'Ab3',2,0.9],[8,'A3',3,0.92],[11,'Bb3',1,0.88],[12,'Eb4',4,0.96]]],
    [1, [[0,'D4',2,0.96],[3,'C4',1,0.88],[4,'Bb3',2,0.9],[6,'Ab3',2,0.9],[8,'G3',4,0.92],[12,'Bb3',2,0.9],[14,'D4',2,0.94]]],
    [2, [[0,'Eb4',2,0.96],[3,'F4',1,0.9],[4,'Eb4',2,0.92],[6,'C4',2,0.88],[8,'G4',4,0.96],[12,'F4',2,0.92],[14,'Eb4',2,0.92]]],
    [3, [[0,'Cs4',4,0.96],[4,'E4',2,0.94],[6,'G4',2,0.96],[8,'Eb4',4,0.96],[12,'Cs4',4,0.98]]],

    [4, [[0,'D4',2,0.98],[3,'Eb4',1,0.92],[4,'F4',2,0.96],[6,'Ab4',2,0.98],[8,'G4',3,0.96],[11,'F4',1,0.9],[12,'Eb4',4,0.94]]],
    [5, [[0,'G4',2,0.98],[3,'F4',1,0.9],[4,'Eb4',2,0.94],[6,'D4',2,0.92],[8,'C4',4,0.94],[12,'Eb4',2,0.92],[14,'G4',2,0.96]]],
    [6, [[0,'Ab4',2,0.98],[3,'G4',1,0.92],[4,'F4',2,0.94],[6,'D4',2,0.92],[8,'F4',4,0.96],[12,'Eb4',2,0.94],[14,'D4',2,0.92]]],
    [7, [[0,'E4',4,0.98],[4,'G4',2,0.96],[6,'Bb4',2,0.98],[8,'A4',4,0.98],[12,'Cs4',4,0.98]]],

    [8, [[0,'G4',6,0.98],[6,'F4',2,0.92],[8,'Eb4',2,0.94],[10,'D4',2,0.92],[12,'Bb3',4,0.92]]],
    [9, [[0,'Eb4',6,0.98],[6,'Db4',2,0.92],[8,'Bb3',4,0.92],[12,'Gb4',4,0.98]]],
    [10, [[0,'F4',4,0.96],[4,'D4',2,0.92],[6,'B3',2,0.92],[8,'Ab4',4,0.98],[12,'F4',4,0.96]]],
    [11, [[0,'E4',4,0.96],[4,'D4',2,0.92],[6,'Cs4',2,0.94],[8,'A3',4,0.92],[12,'E4',4,0.96]]],

    [12, [[0,'Bb4',4,0.98],[4,'Ab4',2,0.94],[6,'F4',2,0.92],[8,'Db4',4,0.94],[12,'F4',2,0.94],[14,'Ab4',2,0.96]]],
    [13, [[0,'A4',4,0.98],[4,'Gb4',2,0.94],[6,'Eb4',2,0.94],[8,'C4',4,0.94],[12,'Eb4',2,0.94],[14,'Gb4',2,0.96]]],
    [14, [[0,'G4',2,0.98],[2,'F4',2,0.94],[4,'Eb4',2,0.94],[6,'D4',2,0.94],[8,'Eb4',2,0.96],[10,'F4',2,0.96],[12,'G4',2,0.98],[14,'Ab4',2,0.98]]],
    [15, [[0,'A4',6,0.98],[6,'G4',2,0.94],[8,'E4',4,0.96],[12,'Eb4',2,0.96],[14,'Cs4',2,0.98]]],
  ]);

  const stabs = [
    ['D3','A3'], ['Bb2','F3'], ['C3','G3'], ['A2','Eb3'],
    ['D3','Ab3'], ['C3','G3'], ['Ab2','D3'], ['A2','E3'],
    ['G2','D3'], ['Eb3','Bb3'], ['Ab2','D3'], ['A2','E3'],
    ['Bb2','F3'], ['C3','Gb3'], ['G2','D3'], ['A2','Eb3'],
  ];
  const harmony = buildBattleEvents(stabs.map(([n1, n2], b) => [
    b,
    [
      [0,n1,2,0.62,'dark_lute'],[0,n2,2,0.58,'dark_lute'],
      [3,n1,1.5,0.54,'dark_lute'],[3,n2,1.5,0.50,'dark_lute'],
      [6,n1,2,0.58,'dark_lute'],[6,n2,2,0.54,'dark_lute'],
      [10,n1,2,0.6,'dark_lute'],[10,n2,2,0.56,'dark_lute'],
      [14,n1,2,0.62,'dark_lute'],[14,n2,2,0.58,'dark_lute'],
    ],
  ]));

  const bProg = [
    ['D2','Eb2','Ab1'], ['Bb1','C2','F1'], ['C2','D2','G1'], ['A1','Bb1','Eb2'],
    ['D2','Eb2','Ab1'], ['C2','D2','G1'], ['Ab1','B1','D2'], ['A1','Bb1','E2'],
    ['G1','Ab1','D2'], ['Eb2','F2','Bb1'], ['Ab1','B1','D2'], ['A1','Bb1','E2'],
    ['Bb1','C2','F1'], ['C2','Db2','Gb1'], ['G1','Ab1','D2'], ['A1','Bb1','Eb2'],
  ];
  const bass = buildBattleEvents(bProg.map(([r, s2, f], b) => [
    b,
    [
      [0,r,2,1],[3,s2,1,0.92],[4,r,2,0.96],[6,f,2,0.94],
      [8,r,2,1],[10,r,1,0.82],[11,s2,1,0.92],[12,f,2,0.96],[14,s2,2,0.94],
    ],
  ]));

  const drums = buildBattleEvents(bProg.map(([r], b) => {
    const ev = [
      [0,'kick',1,0.96],[0,'timp',3,0.9,r],[2,'hat',1,0.44],[3,'kick',1,0.84],
      [4,'snare',1,0.92],[6,'kick',1,0.82],[8,'kick',1,0.96],[10,'hat',1,0.46],
      [11,'kick',1,0.82],[12,'snare',1,0.94],[14,'kick',1,0.82],[15,'snare',1,0.6],
    ];
    if (b === 3 || b === 11) ev.push([12,'snare',1,0.92],[14,'tom',1,0.88,'F2'],[15,'tom',1,0.92,'D2']);
    if (b === 7 || b === 15) ev.push([12,'timp',2,0.92,'A1'],[13,'snare',1,0.84],[14,'timp',2,0.96,'A1'],[15,'snare',1,0.94]);
    return [b, ev];
  }));

  return {
    kind: 'jrpg_battle',
    bpm: 138,
    leadVoice: 'dark_lute_cello',
    acousticBacking: 'dreadwood',
    busGain: 0.72,
    introSteps: 16,
    loopSteps: 256,
    intro: { lead: introLead, harmony: introHarm, bass: introBass, drums: introDrums },
    loop: { lead, harmony, bass, drums },
  };
}

// Boss Battle: "Cathedral of Convergence" (150 BPM, Expanded Final Reckoning w/ Brass, Strings, Organ, Choir, Double-Kick & Anvil)
function makeCathedralBossBattle() {
  const introBrass = buildBattleEvents([
    [0, [[0,'D4',3,1],[3,'Eb4',1,0.95],[4,'F4',2,0.98],[6,'G4',2,1],[8,'Ab4',4,1],[12,'A4',4,1]]],
  ]);
  const introBass = buildBattleEvents([
    [0, [[0,'D2',2,1],[2,'D2',1,0.8],[3,'Eb2',1,0.94],[4,'D2',2,0.98],[6,'Ab1',2,0.98],[8,'A1',2,1],[10,'Bb1',2,0.96],[12,'A1',4,1]]],
  ]);
  const introDrums = buildBattleEvents([
    [0, [[0,'timp',4,1,'D2'],[0,'kick',1,1],[0,'crash',6,0.8],[4,'snare',1,0.96],[6,'timp',2,0.94,'Eb2'],[8,'timp',3,1,'A1'],[8,'anvil',4,0.85],[12,'snare',1,0.98],[13,'snare',1,0.86],[14,'timp',2,1,'A1'],[15,'snare',1,1]]],
  ]);

  const brass = buildBattleEvents([
    [0, [[0,'D4',5,1],[6,'Eb4',2,0.94],[8,'F4',4,1],[12,'D4',4,0.96]]],
    [1, [[0,'G4',5,1],[6,'F4',2,0.94],[8,'Eb4',6,1],[14,'D4',2,0.9]]],
    [2, [[0,'C4',5,0.96],[6,'D4',2,0.92],[8,'Eb4',4,0.98],[12,'F4',4,1]]],
    [3, [[0,'E4',7,1],[8,'A4',4,1],[12,'G4',4,0.98]]],

    [4, [[0,'D4',5,1],[6,'Eb4',2,0.95],[8,'F4',3,1],[11,'G4',1,0.92],[12,'A4',4,1]]],
    [5, [[0,'Bb4',5,1],[6,'A4',2,0.96],[8,'G4',4,1],[12,'Eb4',4,0.96]]],
    [6, [[0,'F4',4,1],[4,'Eb4',2,0.94],[6,'D4',2,0.94],[8,'C4',4,0.96],[12,'Eb4',2,0.96],[14,'G4',2,1]]],
    [7, [[0,'A4',6,1],[6,'G4',2,0.96],[8,'E4',4,0.98],[12,'Cs4',4,1]]],

    [8, [[0,'G4',6,1],[6,'A4',2,0.96],[8,'Bb4',4,1],[12,'G4',4,0.98]]],
    [9, [[0,'A4',6,1],[6,'Gb4',2,0.96],[8,'Eb4',4,0.98],[12,'A4',4,1]]],
    [10, [[0,'Ab4',6,1],[6,'G4',2,0.96],[8,'F4',4,0.98],[12,'C4',4,0.94]]],
    [11, [[0,'E4',4,0.98],[4,'Gs4',4,1],[8,'B4',6,1],[14,'A4',2,0.96]]],

    [12, [[0,'Bb4',4,1],[4,'Ab4',2,0.96],[6,'F4',2,0.96],[8,'Db4',4,0.96],[12,'F4',4,1]]],
    [13, [[0,'Ab4',4,1],[4,'F4',2,0.96],[6,'D4',2,0.96],[8,'B3',4,0.96],[12,'D4',2,0.96],[14,'F4',2,1]]],
    [14, [[0,'G4',4,1],[4,'F4',2,0.96],[6,'Eb4',2,0.96],[8,'G4',4,1],[12,'Bb4',4,1]]],
    [15, [[0,'A4',4,1],[4,'G4',2,0.96],[6,'F4',2,0.96],[8,'E4',4,1],[12,'Eb4',2,0.98],[14,'Cs4',2,1]]],
  ]);

  const strings = buildBattleEvents([
    [0, [[0,'F4',4,0.72],[4,'A4',4,0.78],[8,'D5',4,0.84],[12,'A4',4,0.76]]],
    [1, [[0,'Bb4',4,0.82],[4,'G4',4,0.76],[8,'Bb4',4,0.82],[12,'G4',4,0.78]]],
    [2, [[0,'Eb4',4,0.76],[4,'G4',4,0.80],[8,'C5',4,0.86],[12,'Ab4',4,0.82]]],
    [3, [[0,'Cs5',6,0.88],[6,'Bb4',2,0.82],[8,'A4',4,0.86],[12,'E4',4,0.80]]],
    [4, [[0,'F4',3,0.78],[3,'G4',1,0.76],[4,'A4',4,0.86],[8,'D5',4,0.92],[12,'F5',4,0.94]]],
    [5, [[0,'Eb5',6,0.94],[6,'D5',2,0.88],[8,'Bb4',4,0.88],[12,'G4',4,0.82]]],
    [6, [[0,'Ab4',4,0.84],[4,'G4',4,0.82],[8,'Eb4',4,0.80],[12,'G4',4,0.86]]],
    [7, [[0,'Cs5',4,0.92],[4,'E5',4,0.94],[8,'A4',4,0.88],[12,'G4',4,0.86]]],
    [8, [[0,'Bb4',6,0.90],[6,'C5',2,0.88],[8,'D5',8,0.94]]],
    [9, [[0,'C5',6,0.92],[6,'A4',2,0.86],[8,'Fs4',4,0.86],[12,'C5',4,0.92]]],
    [10, [[0,'C5',6,0.92],[6,'Bb4',2,0.88],[8,'Ab4',4,0.88],[12,'F4',4,0.84]]],
    [11, [[0,'Gs4',4,0.88],[4,'B4',4,0.92],[8,'E5',6,0.96],[14,'D5',2,0.90]]],
    [12, [[0,'Db5',6,0.94],[6,'C5',2,0.88],[8,'Bb4',4,0.90],[12,'Ab4',4,0.88]]],
    [13, [[0,'D5',6,0.94],[6,'B4',2,0.88],[8,'Ab4',4,0.88],[12,'F4',4,0.86]]],
    [14, [[0,'Bb4',4,0.92],[4,'Ab4',4,0.90],[8,'Bb4',4,0.94],[12,'Eb5',4,0.96]]],
    [15, [[0,'Cs5',4,0.96],[4,'Bb4',4,0.92],[8,'A4',4,0.94],[12,'G4',2,0.92],[14,'E4',2,0.94]]],
  ]);

  const arpChords = [
    ['D4','A4','F4','Eb4'], ['Eb4','Bb4','G4','F4'], ['C4','G4','Eb4','F4'], ['A3','E4','Cs4','G4'],
    ['D4','A4','F4','Eb4'], ['Eb4','Bb4','G4','D4'], ['C4','G4','Eb4','Ab4'], ['A3','E4','Cs4','Bb4'],
    ['G3','D4','Bb4','A4'], ['Fs3','C4','A4','Eb4'], ['F3','C4','Ab4','G4'], ['E3','B3','Gs4','D4'],
    ['Bb3','F4','Db4','Ab4'], ['Ab3','D4','B4','F4'], ['Eb4','Bb4','G4','Ab4'], ['A3','E4','Cs4','Bb4'],
  ];
  const harmony = buildBattleEvents(arpChords.map(([a, b, c, d], bar) => [
    bar,
    [
      [0,a,1.2,0.62,'harp'],[2,b,1.2,0.58,'harp'],[4,c,1.2,0.60,'harp'],[6,b,1.2,0.56,'harp'],
      [8,d,1.2,0.64,'harp'],[10,b,1.2,0.58,'harp'],[12,a,1.2,0.62,'harp'],[14,c,1.2,0.60,'harp'],
    ],
  ]));

  const chords = [
    ['D3','F3','A3'], ['Eb3','G3','Bb3'], ['C3','Eb3','G3'], ['A2','Cs3','E3'],
    ['D3','F3','A3'], ['Eb3','G3','Bb3'], ['C3','Eb3','Ab3'], ['A2','Cs3','G3'],
    ['G2','Bb2','D3'], ['Fs2','C3','Eb3'], ['F2','Ab2','C3'], ['E2','Gs2','D3'],
    ['Bb2','Db3','F3'], ['Ab2','D3','F3'], ['Eb3','G3','Bb3'], ['A2','Cs3','G3'],
  ];
  const organ = buildBattleEvents(chords.map((ns, b) => [
    b,
    [...ns.map(n => [0, n, 7, 0.56]), ...ns.map(n => [8, n, 7, 0.60])],
  ]));
  const choir = buildBattleEvents(chords.map((ns, b) => [
    b,
    b % 2 === 0
      ? ns.map(n => [0, n.replace('2','3').replace('3','4'), 6, 0.52])
      : ns.map(n => [8, n.replace('2','3').replace('3','4'), 6, 0.58]),
  ]));

  const bProg = [
    ['D2','Eb2','A1'], ['Eb2','Bb1','G1'], ['C2','G1','Bb1'], ['A1','Bb1','E2'],
    ['D2','Eb2','A1'], ['Eb2','Bb1','G1'], ['C2','G1','Ab1'], ['A1','Bb1','G2'],
    ['G1','A1','D2'], ['Fs1','A1','Eb2'], ['F1','G1','C2'], ['E1','Gs1','B1'],
    ['Bb1','C2','F1'], ['Ab1','B1','D2'], ['Eb2','F2','Bb1'], ['A1','Bb1','E2'],
  ];
  const bass = buildBattleEvents(bProg.map(([r, s2, f], b) => [
    b,
    [
      [0,r,1,1],[1,r,1,0.76],[2,r,1,0.9],[3,r,1,0.74],
      [4,s2,1,0.96],[5,r,1,0.74],[6,r,1,0.9],[7,f,1,0.88],
      [8,r,1,1],[9,r,1,0.76],[10,f,1,0.92],[11,r,1,0.78],
      [12,s2,1,0.96],[13,r,1,0.8],[14,f,1,0.94],[15,s2,1,0.9],
    ],
  ]));

  const drums = buildBattleEvents(bProg.map(([r], b) => {
    const ev = [
      [0,'kick',1,1],[0,'timp',3,0.96,r],[2,'hat',1,0.52],[3,'kick',1,0.82],
      [4,'snare',1,0.98],[6,'timp',2,0.86,r],[7,'kick',1,0.8],
      [8,'kick',1,1],[10,'hat',1,0.54],[11,'kick',1,0.82],
      [12,'snare',1,1],[14,'timp',2,0.92,r],[15,'snare',1,0.72],
    ];
    if (b === 0 || b === 4 || b === 8 || b === 12) ev.push([0,'crash',6,0.76]);
    if (b === 0 || b === 8 || b === 12) ev.push([0,'anvil',4,0.76]);
    if (b === 3 || b === 7 || b === 11 || b === 15) {
      ev.push([12,'timp',2,0.98,'A1'],[13,'snare',1,0.9],[14,'timp',2,1,'A1'],[15,'snare',1,1]);
    }
    return [b, ev];
  }));

  return {
    kind: 'jrpg_battle',
    bpm: 150,
    leadVoice: 'boss_brass',
    doubleKick: true,
    introSteps: 16,
    loopSteps: 256,
    intro: { lead: introBrass, bass: introBass, drums: introDrums },
    loop: { lead: brass, strings, harmony, organ, choir, bass, drums },
  };
}

// Warrior Princess Battle: "Valkyrie's Oath" (140 BPM, F# Minor, Solo Horn + Velvety Cello + Concert Harp + Soft Chamber Choir)
function makeWarriorPrincessBattle() {
  const introLead = buildBattleEvents([
    [0, [[0,'Fs4',4,0.96],[4,'Cs5',4,1.0],[8,'B4',2,0.94],[10,'A4',2,0.92],[12,'Gs4',4,0.96]]],
    [1, [[0,'A4',4,0.96],[4,'B4',4,0.98],[8,'Cs5',6,1.0],[14,'B4',2,0.92]]],
  ]);
  const introHarm = buildBattleEvents([
    [0, [[0,'Fs3',2,0.62,'harp'],[2,'Cs4',2,0.6,'harp'],[4,'Fs4',2,0.64,'harp'],[6,'A4',2,0.66,'harp'],[8,'Gs4',2,0.64,'harp'],[10,'E4',2,0.6,'harp'],[12,'Cs4',2,0.62,'harp'],[14,'Gs4',2,0.64,'harp']]],
    [1, [[0,'D3',2,0.62,'harp'],[2,'A3',2,0.6,'harp'],[4,'E3',2,0.64,'harp'],[6,'B3',2,0.64,'harp'],[8,'Cs3',2,0.66,'harp'],[10,'Gs3',2,0.64,'harp'],[12,'Cs4',2,0.68,'harp'],[14,'Es4',2,0.68,'harp']]],
  ]);
  const introBass = buildBattleEvents([
    [0, [[0,'Fs2',4,1],[4,'Fs2',2,0.84],[6,'A2',2,0.9],[8,'E2',4,0.96],[12,'Cs2',4,0.94]]],
    [1, [[0,'D2',4,0.98],[4,'E2',4,0.98],[8,'Cs2',4,1],[12,'Cs2',2,0.9],[14,'Es2',2,0.96]]],
  ]);
  const introDrums = buildBattleEvents([
    [0, [[0,'timp',4,0.96,'Fs2'],[0,'kick',1,0.94],[4,'snare',1,0.88],[8,'timp',3,0.9,'E2'],[12,'snare',1,0.9]]],
    [1, [[0,'timp',4,0.96,'D2'],[4,'timp',3,0.94,'E2'],[8,'timp',4,0.98,'Cs2'],[12,'snare',1,0.88],[13,'snare',1,0.78],[14,'snare',1,0.9],[15,'snare',1,0.98]]],
  ]);

  const lead = buildBattleEvents([
    [0, [[0,'Fs4',4,0.98],[4,'A4',2,0.94],[6,'B4',2,0.96],[8,'Cs5',4,1.0],[12,'A4',4,0.94]]],
    [1, [[0,'B4',4,0.98],[4,'A4',2,0.92],[6,'Fs4',2,0.92],[8,'D4',4,0.92],[12,'Fs4',2,0.92],[14,'A4',2,0.96]]],
    [2, [[0,'B4',4,0.98],[4,'Cs5',2,0.96],[6,'D5',2,0.98],[8,'Cs5',4,0.98],[12,'B4',2,0.94],[14,'A4',2,0.92]]],
    [3, [[0,'Gs4',6,0.98],[6,'Fs4',2,0.9],[8,'Es4',4,0.94],[12,'Gs4',4,0.96]]],

    [4, [[0,'Fs4',3,0.98],[3,'Gs4',1,0.88],[4,'A4',2,0.96],[6,'B4',2,0.96],[8,'Cs5',4,1.0],[12,'E5',4,1.0]]],
    [5, [[0,'D5',4,1.0],[4,'Cs5',2,0.96],[6,'B4',2,0.94],[8,'Gs4',4,0.96],[12,'B4',4,0.96]]],
    [6, [[0,'A4',4,0.98],[4,'B4',2,0.94],[6,'Cs5',2,0.96],[8,'D5',4,1.0],[12,'Cs5',2,0.96],[14,'B4',2,0.94]]],
    [7, [[0,'Cs5',6,1.0],[6,'B4',2,0.94],[8,'Gs4',4,0.96],[12,'Es4',4,0.96]]],

    [8, [[0,'D5',6,1.0],[6,'Cs5',2,0.94],[8,'A4',4,0.96],[12,'D5',4,1.0]]],
    [9, [[0,'E5',6,1.0],[6,'D5',2,0.94],[8,'B4',4,0.96],[12,'Gs4',4,0.94]]],
    [10, [[0,'Cs5',6,1.0],[6,'B4',2,0.94],[8,'A4',4,0.96],[12,'E4',4,0.92]]],
    [11, [[0,'Fs4',4,0.96],[4,'A4',4,0.98],[8,'Cs5',6,1.0],[14,'B4',2,0.94]]],

    [12, [[0,'D5',4,1.0],[4,'Cs5',2,0.94],[6,'B4',2,0.94],[8,'Fs4',4,0.94],[12,'B4',4,0.98]]],
    [13, [[0,'Cs5',4,1.0],[4,'B4',2,0.94],[6,'A4',2,0.94],[8,'Fs4',4,0.94],[12,'A4',4,0.96]]],
    [14, [[0,'B4',4,0.98],[4,'A4',2,0.94],[6,'Gs4',2,0.94],[8,'Fs4',4,0.94],[12,'Gs4',2,0.94],[14,'A4',2,0.96]]],
    [15, [[0,'Gs4',6,1.0],[6,'Fs4',2,0.92],[8,'Es4',4,0.96],[12,'Cs4',4,0.94]]],
  ]);

  const cello = buildBattleEvents([
    [0, [[0,'A3',4,0.72],[8,'Fs3',4,0.74],[12,'Cs4',4,0.76]]],
    [1, [[0,'Fs3',4,0.72],[8,'A3',4,0.74],[12,'D4',4,0.76]]],
    [2, [[0,'D3',4,0.72],[8,'Fs3',4,0.74],[12,'D4',4,0.76]]],
    [3, [[0,'Cs4',6,0.78],[8,'Gs3',4,0.74],[12,'Cs4',4,0.78]]],
    [4, [[0,'A3',4,0.74],[8,'Fs3',4,0.76],[12,'Cs4',4,0.8]]],
    [5, [[0,'Gs3',4,0.76],[8,'E3',4,0.74],[12,'Gs3',4,0.76]]],
    [6, [[0,'Fs3',4,0.76],[8,'A3',4,0.78],[12,'Fs3',4,0.74]]],
    [7, [[0,'Gs3',6,0.78],[8,'Cs4',4,0.78],[12,'Gs3',4,0.76]]],
    [8, [[0,'Fs3',8,0.8],[8,'A3',8,0.82]]],
    [9, [[0,'Gs3',8,0.82],[8,'B3',8,0.84]]],
    [10, [[0,'E3',8,0.8],[8,'A3',8,0.82]]],
    [11, [[0,'Cs4',8,0.82],[8,'A3',8,0.8]]],
    [12, [[0,'Fs3',8,0.8],[8,'D3',8,0.78]]],
    [13, [[0,'A3',8,0.8],[8,'Fs3',8,0.78]]],
    [14, [[0,'Gs3',8,0.8],[8,'B3',8,0.82]]],
    [15, [[0,'Cs4',8,0.84],[8,'Gs3',8,0.82]]],
  ]);

  const chords = [
    ['Fs3','A3','Cs4'], ['D3','Fs3','A3'], ['B2','D3','Fs3'], ['Cs3','Es3','Gs3'],
    ['Fs3','A3','Cs4'], ['E3','Gs3','B3'], ['D3','Fs3','A3'], ['Cs3','Es3','Gs3'],
    ['D3','Fs3','A3'], ['E3','Gs3','B3'], ['A3','Cs4','E4'], ['Fs3','A3','Cs4'],
    ['B2','D3','Fs3'], ['A2','Cs3','Fs3'], ['Gs2','B2','D3'], ['Cs3','Es3','Gs3'],
  ];
  const harmony = buildBattleEvents(chords.map(([n1, n2, n3], b) => [
    b,
    [
      [0,n1,1.6,0.6,'harp'],[2,n2,1.6,0.58,'harp'],[4,n3,1.6,0.64,'harp'],[6,n2,1.6,0.56,'harp'],
      [8,n1,1.6,0.6,'harp'],[10,n3,1.6,0.62,'harp'],[12,n2,1.6,0.58,'harp'],[14,n3,1.6,0.64,'harp'],
    ],
  ]));

  const choir = buildBattleEvents(chords.slice(8).map((ns, idx) => [
    idx + 8,
    ns.map(n => [0, n.replace('2','3').replace('3','4'), 7, 0.44]),
  ]));

  const bProg = [
    ['Fs2','Cs2','A2'], ['D2','A1','Fs2'], ['B1','Fs2','D2'], ['Cs2','Gs1','Es2'],
    ['Fs2','Cs2','A2'], ['E2','B1','Gs2'], ['D2','A1','Fs2'], ['Cs2','Gs1','B1'],
    ['D2','A1','Fs2'], ['E2','B1','Gs2'], ['A1','E2','Cs2'], ['Fs2','Cs2','A2'],
    ['B1','Fs2','D2'], ['A1','E2','Cs2'], ['Gs1','D2','B1'], ['Cs2','Gs1','Cs2'],
  ];
  const bass = buildBattleEvents(bProg.map(([r, f, t], b) => [
    b,
    [
      [0,r,2,1],[3,r,1,0.78],[4,f,2,0.92],[6,t,2,0.88],
      [8,r,2,0.98],[11,f,1,0.82],[12,t,2,0.94],[14,f,2,0.9],
    ],
  ]));

  const drums = buildBattleEvents(bProg.map(([r], b) => {
    const ev = [
      [0,'kick',1,0.96],[0,'timp',3,0.92,r],[2,'hat',1,0.44],[4,'snare',1,0.9],
      [6,'kick',1,0.78],[8,'kick',1,0.94],[10,'hat',1,0.46],[12,'snare',1,0.92],
      [14,'timp',2,0.84,r],[15,'snare',1,0.66],
    ];
    if (b === 7 || b === 15) {
      ev.push([12,'snare',1,0.92],[13,'snare',1,0.8],[14,'timp',2,0.96,'Cs2'],[15,'snare',1,0.98]);
    }
    return [b, ev];
  }));

  return {
    kind: 'jrpg_battle',
    bpm: 140,
    leadVoice: 'valkyrie_horn',
    acousticBacking: true,
    softChoir: true,
    busGain: 0.72,
    introSteps: 32,
    loopSteps: 256,
    intro: { lead: introLead, harmony: introHarm, bass: introBass, drums: introDrums },
    loop: { lead, cello, harmony, choir, bass, drums },
  };
}

const KINGS_ROAD_BATTLE = makeKingsRoadBattle();
const DREADWOOD_BATTLE = makeDreadwoodBattle();
const WARRIOR_PRINCESS_BATTLE = makeWarriorPrincessBattle();
const CATHEDRAL_BOSS_BATTLE = makeCathedralBossBattle();

// Phase track definitions (16-step or 32-step patterns, 8th-note grid)
const TRACKS = {
  // Cozy tavern hearth & preparation (D Dorian, 78 BPM)
  lobby: {
    bpm: 78,
    steps: 32,
    padChords: {
      0: [N.D2, N.A2, N.F3],
      8: [N.C3, N.G3, N.E3],
      16: [N.G2, N.D3, N.B3],
      24: [N.A2, N.E3, N.C4],
    },
    harp: [
      N.D4, 0, N.A4, 0, N.F4, 0, N.A4, N.E4,
      N.C4, 0, N.G4, 0, N.E4, 0, N.G4, 0,
      N.G3, 0, N.D4, 0, N.B4, 0, N.A4, N.G4,
      N.A3, 0, N.E4, 0, N.C4, 0, N.E4, 0,
    ],
    flute: [
      0, 0, 0, 0, N.A4, 0, 0, N.G4,
      N.E4, 0, 0, 0, 0, 0, N.G4, 0,
      N.B4, 0, 0, N.A4, N.G4, 0, N.F4, 0,
      N.E4, 0, 0, 0, 0, 0, 0, 0,
    ],
    drum: null,
    bass: null,
  },

  // Prologue: Shadow Council — slow, ominous D Phrygian dark drones, abbey bells & spectral choir (58 BPM)
  prologue: {
    bpm: 58,
    steps: 32,
    darkDrone: {
      0: [N.D2, N.A2],
      8: [N.D2, N.Eb3],
      16: [N.D2, N.G2, N.Bb2],
      24: [N.A2, N.Eb3],
    },
    bell: [
      N.D3, 0, 0, 0, 0, 0, 0, 0,
      N.Eb3, 0, 0, 0, 0, 0, N.Bb2, 0,
      N.G3, 0, 0, 0, 0, 0, 0, 0,
      N.A3, 0, 0, 0, N.Eb3, 0, 0, 0,
    ],
    choir: [
      0, 0, N.A4, 0, 0, 0, N.Bb4, 0,
      0, 0, N.A4, 0, 0, 0, 0, 0,
      0, 0, N.G4, 0, 0, 0, N.F4, 0,
      N.E4, 0, 0, 0, N.Cs4, 0, 0, 0,
    ],
    harp: [
      N.D3, 0, 0, N.A3, 0, 0, N.F3, 0,
      N.Eb3, 0, 0, N.Bb3, 0, 0, N.G3, 0,
      N.D3, 0, 0, N.G3, 0, 0, N.Bb3, 0,
      N.A3, 0, 0, N.Eb4, 0, 0, N.Cs4, 0,
    ],
    drum: [
      'timpani', 0, 0, 0, 0, 0, 'soft', 0,
      0, 0, 0, 0, 0, 0, 0, 0,
      'timpani', 0, 0, 0, 0, 0, 'soft', 0,
      'timpani', 0, 0, 0, 'soft', 0, 0, 0,
    ],
  },

  // Placement: Candlelit map plotting — subtle, curious, tactical (D Dorian, 90 BPM)
  placement: {
    bpm: 90,
    steps: 32,
    padChords: {
      0: [N.D2, N.A2],
      16: [N.C3, N.G2],
    },
    harp: [
      N.D4, 0, N.F4, 0, N.A4, 0, N.F4, 0,
      N.E4, 0, N.G4, 0, N.C5, 0, N.G4, 0,
      N.C4, 0, N.E4, 0, N.G4, 0, N.B4, 0,
      N.A3, 0, N.E4, 0, N.G4, 0, N.E4, 0,
    ],
    flute: [
      0, 0, 0, 0, 0, 0, N.A4, 0,
      N.G4, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, N.B4, 0, N.A4, 0,
      N.G4, 0, N.E4, 0, 0, 0, 0, 0,
    ],
    drum: [
      'soft', 0, 0, 0, 0, 0, 'tick', 0,
      'soft', 0, 0, 0, 0, 0, 'tick', 0,
      'soft', 0, 0, 0, 0, 0, 'tick', 0,
      'soft', 0, 0, 0, 'tick', 0, 0, 0,
    ],
    bass: null,
  },

  // Voting: Crossroads Council — deliberate rhythmic tension (D Minor, 102 BPM)
  voting: {
    bpm: 102,
    steps: 16,
    padChords: {
      0: [N.D2, N.A2, N.F3],
      8: [N.Bb2, N.F3, N.D3],
    },
    harp: [
      N.D4, 0, N.A4, 0, N.F4, 0, N.E4, 0,
      N.Bb3, 0, N.F4, 0, N.A4, 0, N.G4, 0,
    ],
    flute: [
      0, 0, 0, 0, N.A4, 0, 0, 0,
      0, 0, 0, 0, N.G4, 0, N.E4, 0,
    ],
    bass: [
      N.D3, 0, N.D3, 0, N.A2, 0, N.A2, 0,
      N.Bb2, 0, N.Bb2, 0, N.A2, 0, N.C3, 0,
    ],
    drum: [
      'dum', 0, 0, 'tick', 'tak', 0, 'dum', 0,
      'dum', 0, 0, 'tick', 'tak', 0, 'tick', 0,
    ],
  },

  // Pathing: Into the Wilds — brisk adventurous march (D Dorian, 112 BPM)
  pathing: {
    bpm: 112,
    steps: 32,
    padChords: {
      0: [N.D2, N.A2, N.D3],
      8: [N.F2, N.C3, N.A3],
      16: [N.G2, N.D3, N.B3],
      24: [N.A2, N.E3, N.C4],
    },
    harp: [
      N.D4, N.A4, N.F4, N.A4, N.D4, N.A4, N.G4, N.F4,
      N.F4, N.C5, N.A4, N.C5, N.F4, N.C5, N.A4, N.G4,
      N.G4, N.D5, N.B4, N.D5, N.G4, N.D5, N.C5, N.B4,
      N.A4, N.E5, N.C5, N.E5, N.A4, N.G4, N.E4, N.G4,
    ],
    flute: [
      N.A4, 0, 0, N.B4, N.C5, 0, N.A4, 0,
      N.A4, 0, N.G4, 0, N.F4, 0, 0, 0,
      N.B4, 0, 0, N.C5, N.D5, 0, N.B4, 0,
      N.A4, 0, 0, 0, 0, 0, 0, 0,
    ],
    bass: [
      N.D3, 0, 0, N.D3, N.A2, 0, 0, 0,
      N.F2, 0, 0, N.F2, N.C3, 0, 0, 0,
      N.G2, 0, 0, N.G2, N.D3, 0, 0, 0,
      N.A2, 0, 0, N.A2, N.E2, 0, N.G2, 0,
    ],
    drum: [
      'dum', 0, 'tick', 0, 'tak', 0, 'dum', 'tick',
      'dum', 0, 'tick', 0, 'tak', 0, 'tick', 0,
      'dum', 0, 'tick', 0, 'tak', 0, 'dum', 'tick',
      'dum', 0, 'tak', 0, 'dum', 'tak', 'tick', 0,
    ],
  },

  // Battle (King's Road): Sunlit Steel — 16-bar heroic JRPG skirmish (142 BPM, Bowed Strings + Lute)
  battle: KINGS_ROAD_BATTLE,
  battle_kings: KINGS_ROAD_BATTLE,

  // Battle (Dreadwood): Iron & Mire — 16-bar bleak grim brawl (138 BPM, Dark Lute + Low Cello)
  battle_dreadwood: DREADWOOD_BATTLE,

  // Battle (Warrior Princess): Valkyrie's Oath — 16-bar chivalric rival duel (140 BPM, F# Minor, Solo Horn + Cello + Harp + Choir)
  battle_warrior_princess: WARRIOR_PRINCESS_BATTLE,

  // Boss Battle: Cathedral of Convergence — 16-bar expanded Final Reckoning (150 BPM, Brass, Strings, Organ, Choir, Anvil)
  boss_battle: CATHEDRAL_BOSS_BATTLE,

  // Victory: Crown of Dawn — radiant D-Major triumphant fanfare (D -> G -> Bm -> A, 116 BPM)
  victory: {
    bpm: 116,
    steps: 32,
    padChords: {
      0: [N.D2, N.A2, N.Fs3],
      8: [N.G2, N.D3, N.B3],
      16: [N.B2, N.Fs3, N.D3],
      24: [N.A2, N.E3, N.Cs4],
    },
    bass: [
      N.D3, 0, 0, N.A2, N.D3, 0, N.Fs3, 0,
      N.G2, 0, 0, N.D3, N.G2, 0, N.B2, 0,
      N.B2, 0, 0, N.Fs3, N.B2, 0, N.D3, 0,
      N.A2, 0, 0, N.E3, N.A2, 0, N.Cs4, N.A2,
    ],
    harp: [
      N.D4, N.Fs4, N.A4, N.D5, N.Fs4, N.A4, N.D5, N.A4,
      N.G4, N.B4, N.D5, N.G5, N.D5, N.B4, N.G4, N.D5,
      N.B4, N.D5, N.Fs5, N.D5, N.B4, N.Fs4, N.D5, N.B4,
      N.A4, N.Cs5, N.E5, N.A5, N.E5, N.Cs5, N.A4, N.E5,
    ],
    brass: [
      N.D4, 0, N.Fs4, 0, N.A4, 0, 0, N.A4,
      N.B4, 0, 0, N.G4, N.D5, 0, 0, 0,
      N.D5, 0, N.B4, 0, N.Fs4, 0, 0, N.B4,
      N.Cs5, 0, N.A4, 0, N.E5, 0, N.Cs5, 0,
    ],
    flute: [
      N.Fs5, 0, 0, N.E5, N.D5, 0, N.A4, 0,
      N.B4, 0, N.D5, 0, N.G5, 0, N.Fs5, N.E5,
      N.Fs5, 0, 0, N.E5, N.D5, 0, N.B4, 0,
      N.Cs5, 0, N.E5, 0, N.A5, 0, N.E5, 0,
    ],
    drum: [
      'timpani', 0, 'tick', 'tak', 'dum', 0, 'tak', 'tick',
      'timpani', 0, 'tick', 'tak', 'dum', 0, 'tick', 0,
      'timpani', 0, 'tick', 'tak', 'dum', 0, 'tak', 'tick',
      'timpani', 'tick', 'dum', 'tak', 'timpani', 'tak', 'dum', 'tak',
    ],
  },

  // Defeat: Ashes of the Crossroads — somber D-minor elegy (Dm -> Bb -> Gm -> A7, 64 BPM)
  defeat: {
    bpm: 64,
    steps: 32,
    darkDrone: {
      0: [N.D2, N.A2],
      8: [N.Bb2 / 2, N.F2],
      16: [N.G2, N.D3],
      24: [N.A2, N.E3],
    },
    padChords: {
      0: [N.D2, N.F2, N.A2],
      8: [N.Bb2 / 2, N.D3, N.F3],
      16: [N.G2, N.Bb2, N.D3],
      24: [N.A2, N.Cs3 || 138.59, N.E3],
    },
    choir: [
      N.D3, 0, 0, 0, 0, 0, 0, 0,
      N.F3, 0, 0, 0, 0, 0, 0, 0,
      N.G3, 0, 0, 0, 0, 0, 0, 0,
      N.E3, 0, 0, 0, N.Cs4, 0, 0, 0,
    ],
    bell: [
      N.D4, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0,
      N.G3, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, N.A3, 0, 0, 0,
    ],
    harp: [
      N.D4, 0, N.A3, 0, N.F4, 0, N.E4, 0,
      N.D4, 0, N.Bb3, 0, N.F4, 0, N.D4, 0,
      N.Bb3, 0, N.G3, 0, N.D4, 0, N.C4, 0,
      N.A3, 0, N.E4, 0, N.Cs4, 0, 0, 0,
    ],
    flute: [
      0, 0, N.A4, 0, 0, N.G4, N.F4, 0,
      N.D4, 0, 0, 0, 0, 0, N.F4, 0,
      N.G4, 0, 0, N.F4, N.E4, 0, N.D4, 0,
      N.E4, 0, 0, 0, 0, 0, 0, 0,
    ],
  },
};

class MusicEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.reverbSend = null;
    this.noiseBuffer = null;
    this.muted = this._loadMuted();
    this.desiredPhase = 'lobby';
    this.activePhase = null;
    this.activeBus = null;
    this.stepIndex = 0;
    this.nextStepTime = 0;
    this.timerId = null;
    this.tabHidden = typeof document !== 'undefined' ? document.hidden : false;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.tabHidden = document.hidden;
        if (this.tabHidden) {
          this._suspendPlayback();
        } else if (!this.muted && this.desiredPhase) {
          this._resumePlayback();
        }
      });
    }
  }

  _loadMuted() {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  isMuted() {
    return this.muted;
  }

  getPhase() {
    return this.activePhase || this.desiredPhase;
  }

  setMuted(next) {
    this.muted = Boolean(next);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
      }
    } catch {}
    if (this.muted) {
      this._suspendPlayback();
    } else {
      this.unlock();
      this._resumePlayback();
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  unlock() {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();

        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 20;
        comp.ratio.value = 5;
        comp.attack.value = 0.008;
        comp.release.value = 0.2;

        this.master = this.ctx.createGain();
        this.master.gain.value = 0.22;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);

        // Warm chamber reverb / subtle echo bus
        const delay = this.ctx.createDelay(0.6);
        delay.delayTime.value = 0.24;
        const fb = this.ctx.createGain();
        fb.gain.value = 0.34;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1350;
        const wet = this.ctx.createGain();
        wet.gain.value = 0.28;

        this.reverbSend = this.ctx.createGain();
        this.reverbSend.gain.value = 1.0;
        this.reverbSend.connect(delay);
        delay.connect(lp);
        lp.connect(fb);
        fb.connect(delay);
        lp.connect(wet);
        wet.connect(this.master);

        // Tight concert-hall convolver reverb for 16th-note JRPG battle tracks
        const revLen = Math.floor(this.ctx.sampleRate * 1.25);
        const revBuf = this.ctx.createBuffer(2, revLen, this.ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const d = revBuf.getChannelData(ch);
          for (let i = 0; i < revLen; i++) {
            d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / revLen, 2.5);
          }
        }
        const conv = this.ctx.createConvolver();
        conv.buffer = revBuf;
        const revLP = this.ctx.createBiquadFilter();
        revLP.type = 'lowpass';
        revLP.frequency.value = 1950;
        const revWet = this.ctx.createGain();
        revWet.gain.value = 0.28;

        this.battleReverbSend = this.ctx.createGain();
        this.battleReverbSend.gain.value = 1.0;
        this.battleReverbSend.connect(conv);
        conv.connect(revLP);
        revLP.connect(revWet);
        revWet.connect(this.master);
      } catch {
        this.ctx = null;
        return null;
      }
    }
    if (this.ctx.state === 'suspended' && !this.tabHidden) {
      this.ctx.resume().then(() => {
        if (!this.muted && !this.tabHidden && this.desiredPhase && !this.timerId) {
          this._startTrack(this.desiredPhase);
        }
      }).catch(() => {});
    }
    if (this.ctx.state === 'running' && !this.tabHidden && this.desiredPhase && !this.timerId) {
      this._startTrack(this.desiredPhase);
    }
    return this.ctx;
  }

  setPhase(phaseName) {
    // phaseName: 'lobby' | 'prologue' | 'placement' | 'voting' | 'pathing' | 'battle_kings' | 'battle_dreadwood' | 'battle_warrior_princess' | 'boss_battle' | 'victory' | 'defeat' | 'silent'
    const normalized = phaseName === 'silent' ? 'silent' : TRACKS[phaseName] ? phaseName : 'lobby';
    this.desiredPhase = normalized;
    if (this.muted || this.tabHidden) return;
    if (!this.ctx || this.ctx.state !== 'running') return;

    if (normalized === 'silent') {
      this._fadeOutActive(0.75);
      return;
    }
    if (this.activePhase === normalized && this.timerId) return;
    this._startTrack(normalized);
  }

  _suspendPlayback() {
    this._fadeOutActive(0.25);
  }

  _resumePlayback() {
    if (this.muted || this.tabHidden) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.desiredPhase && this.desiredPhase !== 'silent') {
      this._startTrack(this.desiredPhase);
    }
  }

  _fadeOutActive(fadeSec = 0.55) {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.activeBus && this.ctx) {
      const oldBus = this.activeBus;
      const t = this.ctx.currentTime;
      try {
        oldBus.gain.cancelScheduledValues(t);
        oldBus.gain.setValueAtTime(Math.max(0.0001, oldBus.gain.value), t);
        oldBus.gain.linearRampToValueAtTime(0.0001, t + fadeSec);
        setTimeout(() => {
          try {
            oldBus.disconnect();
          } catch {}
        }, Math.round((fadeSec + 0.15) * 1000));
      } catch {}
    }
    this.activeBus = null;
    this.activePhase = null;
  }

  _startTrack(phaseName) {
    const track = TRACKS[phaseName];
    if (!track || !this.ctx || this.ctx.state !== 'running') return;

    const prevPhase = this.activePhase;
    const hadActiveTrack = Boolean(prevPhase && this.activeBus);
    const prevWasBattle = Boolean(prevPhase && TRACKS[prevPhase]?.kind === 'jrpg_battle');
    const isBattleScore = track.kind === 'jrpg_battle';
    const isBossTrack = phaseName === 'boss_battle';

    // Smooth crossfade out of previous track before new tempo starts (prevents jarring tempo collision)
    const fadeOut = isBattleScore
      ? (isBossTrack ? 0.45 : 0.38)
      : prevWasBattle
        ? 0.65
        : 0.55;
    this._fadeOutActive(fadeOut);

    // Give battleStart / bossBattleStart / enemyDefeated stings a clean musical breath to bridge the transition
    const entryDelay = !hadActiveTrack
      ? 0.06
      : isBattleScore
        ? (isBossTrack ? 0.58 : 0.34)
        : prevWasBattle
          ? 0.30
          : 0.06;

    const bus = this.ctx.createGain();
    const t0 = this.ctx.currentTime;
    const startAt = t0 + entryDelay;
    // Match perceived loudness of JRPG battle tracks to acoustic pathing/lobby tracks
    const targetGain = isBattleScore ? (track.busGain ?? (isBossTrack ? 0.50 : 0.56)) : 1.0;
    const fadeIn = isBattleScore ? 0.28 : prevWasBattle ? 0.85 : 0.55;

    bus.gain.setValueAtTime(0.0001, t0);
    if (entryDelay > 0.08) {
      bus.gain.setValueAtTime(0.0001, startAt);
    }
    bus.gain.linearRampToValueAtTime(targetGain, startAt + fadeIn);
    bus.connect(this.master);
    if (isBattleScore) {
      if (this.battleReverbSend) bus.connect(this.battleReverbSend);
    } else if (this.reverbSend) {
      bus.connect(this.reverbSend);
    }

    this.activeBus = bus;
    this.activePhase = phaseName;
    this.stepIndex = 0;
    this.nextStepTime = startAt;

    if (isBattleScore) {
      const scheduleBattleAhead = () => {
        if (!this.ctx || this.ctx.state !== 'running' || !this.activeBus || this.activePhase !== phaseName) return;
        const stepDur = 60 / track.bpm / 4; // 16th-note grid
        const lookahead = 0.15;
        while (this.nextStepTime < this.ctx.currentTime + lookahead) {
          this._scheduleJrpgBattleStep(track, this.stepIndex, this.nextStepTime, stepDur, bus);
          this.stepIndex++;
          this.nextStepTime += stepDur;
        }
      };
      scheduleBattleAhead();
      this.timerId = setInterval(scheduleBattleAhead, 30);
      return;
    }

    const scheduleAhead = () => {
      if (!this.ctx || this.ctx.state !== 'running' || !this.activeBus || this.activePhase !== phaseName) return;
      const stepDur = 60 / track.bpm / 2; // 8th-note grid
      const lookahead = 0.18;
      while (this.nextStepTime < this.ctx.currentTime + lookahead) {
        this._scheduleStep(track, this.stepIndex, this.nextStepTime, stepDur, bus);
        this.stepIndex = (this.stepIndex + 1) % track.steps;
        this.nextStepTime += stepDur;
      }
    };

    scheduleAhead();
    this.timerId = setInterval(scheduleAhead, 70);
  }

  _getNoiseBuffer() {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === this.ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(this.ctx.sampleRate * 1.0);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
    return buf;
  }

  _scheduleStep(track, step, t, stepDur, bus) {
    // 1. Warm strings / drone pad on chord-change beats
    if (track.padChords && track.padChords[step]) {
      const chord = track.padChords[step];
      const padDur = stepDur * 8.2;
      for (const freq of chord) {
        this._playPadNote(freq, t, padDur, 0.065, bus);
      }
    }

    // 1b. Deep ominous bowed shadow drone (Prologue)
    if (track.darkDrone && track.darkDrone[step]) {
      const chord = track.darkDrone[step];
      const droneDur = stepDur * 8.4;
      for (const freq of chord) {
        this._playDarkDroneNote(freq, t, droneDur, 0.072, bus);
      }
    }

    // 1c. Distant abbey / funeral bell toll (Prologue)
    const bellFreq = track.bell?.[step];
    if (bellFreq) {
      this._playAbbeyBellNote(bellFreq, t, Math.min(2.8, stepDur * 5.2), 0.13, bus);
    }

    // 1d. Haunting spectral choir / glass harmonic (Prologue)
    const choirFreq = track.choir?.[step];
    if (choirFreq) {
      this._playWhisperChoirNote(choirFreq, t, stepDur * 3.6, 0.078, bus);
    }

    // 2. Plucked lute / harp
    const harpFreq = track.harp?.[step];
    if (harpFreq) {
      const harpGain = track.darkDrone ? 0.095 : 0.15;
      this._playHarpNote(harpFreq, t, Math.min(0.82, stepDur * 2.4), harpGain, bus);
    }

    // 3. Soft wooden flute melody
    const fluteFreq = track.flute?.[step];
    if (fluteFreq) {
      this._playFluteNote(fluteFreq, t, stepDur * 2.6, 0.11, bus);
    }

    // 4. Driving bass (Voting / Pathing / Battle / Boss)
    const bassFreq = track.bass?.[step];
    if (bassFreq) {
      this._playBassNote(bassFreq, t, stepDur * 1.15, 0.17, bus);
    }

    // 5. Combat brass stabs (Battle / Boss)
    const brassFreq = track.brass?.[step];
    if (brassFreq) {
      this._playBrassNote(brassFreq, t, stepDur * 2.1, 0.11, bus);
    }

    // 6. Medieval percussion (frame drum / war timpani)
    const hit = track.drum?.[step];
    if (hit) {
      this._playDrumHit(hit, t, bus);
    }
  }

  _playDarkDroneNote(freq, t, dur, gain, bus) {
    // Detuned dual bowed-contrabass sawtooth + sub-sine through slowly breathing dark lowpass
    const oscA = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq, t);

    const oscB = this.ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(freq * 0.995, t);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq * 0.5, t);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.65, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(2.4, t);
    lp.frequency.setValueAtTime(150, t);
    lp.frequency.linearRampToValueAtTime(340, t + dur * 0.45);
    lp.frequency.exponentialRampToValueAtTime(140, t + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + Math.min(0.65, dur * 0.28));
    env.gain.setValueAtTime(gain * 0.88, t + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    oscA.connect(lp);
    oscB.connect(lp);
    sub.connect(subGain);
    subGain.connect(lp);
    lp.connect(env);
    env.connect(bus);

    oscA.start(t);
    oscB.start(t);
    sub.start(t);
    oscA.stop(t + dur + 0.06);
    oscB.stop(t + dur + 0.06);
    sub.stop(t + dur + 0.06);
  }

  _playAbbeyBellNote(freq, t, dur, gain, bus) {
    // Dark cathedral bell: fundamental + characteristic minor-third partial (1.2x) + metallic overtone (2.4x)
    const partials = [
      { mult: 1.0, vol: 1.0, decay: dur },
      { mult: 1.2, vol: 0.48, decay: dur * 0.72 },
      { mult: 2.0, vol: 0.28, decay: dur * 0.52 },
      { mult: 2.4, vol: 0.16, decay: dur * 0.34 },
    ];
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1650, t);
    lp.frequency.exponentialRampToValueAtTime(420, t + dur);
    lp.connect(bus);

    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * p.mult, t);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(gain * p.vol, t + 0.009);
      env.gain.exponentialRampToValueAtTime(0.0001, t + p.decay);
      osc.connect(env);
      env.connect(lp);
      osc.start(t);
      osc.stop(t + p.decay + 0.04);
    }
  }

  _playWhisperChoirNote(freq, t, dur, gain, bus) {
    // Hollow spectral choir swell with slow eerie vibrato
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);

    const osc5 = this.ctx.createOscillator();
    osc5.type = 'triangle';
    osc5.frequency.setValueAtTime(freq * 1.5, t);
    const g5 = this.ctx.createGain();
    g5.gain.setValueAtTime(0.14, t);

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 3.4;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 3.2;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(1250, t);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + Math.min(0.42, dur * 0.32));
    env.gain.setValueAtTime(gain * 0.78, t + dur * 0.68);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(bp);
    osc5.connect(g5);
    g5.connect(bp);
    bp.connect(env);
    env.connect(bus);

    osc.start(t);
    osc5.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.05);
    osc5.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }

  _playPadNote(freq, t, dur, gain, bus) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(720, t);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + Math.min(0.32, dur * 0.25));
    env.gain.setValueAtTime(gain * 0.85, t + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    lp.connect(env);
    env.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  _playHarpNote(freq, t, dur, gain, bus, bright = 2200) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, t);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.18, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bright, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(380, bright * 0.2818), t + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    osc2.connect(g2);
    g2.connect(lp);
    lp.connect(env);
    env.connect(bus);

    osc.start(t);
    osc2.start(t);
    osc.stop(t + dur + 0.04);
    osc2.stop(t + dur + 0.04);
  }

  _playFluteNote(freq, t, dur, gain, bus) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);

    // Subtle warm vibrato
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 2.6;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.055);
    env.gain.setValueAtTime(gain * 0.82, t + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(env);
    env.connect(bus);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.04);
    lfo.stop(t + dur + 0.04);
  }

  _playBassNote(freq, t, dur, gain, bus) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, t);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    lp.connect(env);
    env.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  _playBrassNote(freq, t, dur, gain, bus) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.linearRampToValueAtTime(1250, t + Math.min(0.08, dur * 0.3));
    lp.frequency.exponentialRampToValueAtTime(540, t + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.035);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    lp.connect(env);
    env.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  _playDrumHit(kind, t, bus) {
    if (kind === 'timpani' || kind === 'dum' || kind === 'soft') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const f0 = kind === 'timpani' ? 128 : kind === 'dum' ? 142 : 118;
      const f1 = kind === 'timpani' ? 48 : 62;
      const dur = kind === 'timpani' ? 0.24 : 0.14;
      const vol = kind === 'timpani' ? 0.24 : kind === 'dum' ? 0.16 : 0.08;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(env);
      env.connect(bus);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } else if (kind === 'tak' || kind === 'tick') {
      const src = this.ctx.createBufferSource();
      src.buffer = this._getNoiseBuffer();

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = kind === 'tak' ? 1450 : 2800;
      bp.Q.value = kind === 'tak' ? 2.2 : 3.5;

      const dur = kind === 'tak' ? 0.06 : 0.032;
      const vol = kind === 'tak' ? 0.12 : 0.055;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(bus);
      src.start(t, Math.random() * 0.1, dur + 0.02);
      src.stop(t + dur + 0.03);
    }
  }

  // ---------- 16TH-NOTE JRPG BATTLE SCORE SCHEDULER & INSTRUMENTS ----------

  _scheduleJrpgBattleStep(track, globalStep, t, stepDur, bus) {
    const introLen = track.introSteps || 0;
    const inIntro = globalStep < introLen;
    const bank = inIntro ? track.intro : track.loop;
    const idx = inIntro ? globalStep : (globalStep - introLen) % track.loopSteps;
    const acoustic = track.acousticBacking || false;

    const leadEvs = bank?.lead?.get(idx);
    if (leadEvs) {
      for (const e of leadEvs) {
        const f = noteHz(e.note);
        if (!f) continue;
        const dur = e.dur * stepDur;
        if (track.leadVoice === 'oboe') this._playHollowOboe(f, t, dur, e.vel, bus);
        else if (track.leadVoice === 'boss_brass') this._playBossBrass(f, t, dur, e.vel, bus);
        else if (track.leadVoice === 'lute_flute') this._playLuteFluteLead(f, t, dur, e.vel, bus);
        else if (track.leadVoice === 'dark_lute_cello') this._playDarkLuteCelloLead(f, t, dur, e.vel, bus);
        else if (track.leadVoice === 'valkyrie_horn') this._playValkyrieHorn(f, t, dur, e.vel, bus);
        else this._playBowedStrings(f, t, dur, e.vel, bus, 0.20);
      }
    }

    if (!inIntro) {
      const strEvs = bank?.strings?.get(idx);
      if (strEvs) {
        for (const e of strEvs) {
          const f = noteHz(e.note);
          if (f) this._playBowedStrings(f, t, e.dur * stepDur, e.vel, bus, 0.14);
        }
      }

      const celEvs = bank?.cello?.get(idx);
      if (celEvs) {
        for (const e of celEvs) {
          const f = noteHz(e.note);
          if (f) this._playVelvetCello(f, t, e.dur * stepDur, e.vel, bus);
        }
      }

      const orgEvs = bank?.organ?.get(idx);
      if (orgEvs) {
        for (const e of orgEvs) {
          const f = noteHz(e.note);
          if (f) this._playPipeOrgan(f, t, e.dur * stepDur, e.vel, bus);
        }
      }

      const choirEvs = bank?.choir?.get(idx);
      if (choirEvs) {
        for (const e of choirEvs) {
          const f = noteHz(e.note);
          if (f) {
            if (track.softChoir) this._playSoftChoir(f, t, e.dur * stepDur, e.vel, bus);
            else this._playChoirStab(f, t, e.dur * stepDur, e.vel, bus);
          }
        }
      }
    }

    const harmEvs = bank?.harmony?.get(idx);
    if (harmEvs) {
      for (const e of harmEvs) {
        const f = noteHz(e.note);
        if (!f) continue;
        if (acoustic && e.extra === 'lute') {
          this._playHarpNote(f, t, Math.max(0.14, e.dur * stepDur * 1.25), 0.15 * e.vel, bus);
        } else if (acoustic && e.extra === 'dark_lute') {
          this._playHarpNote(f, t, Math.max(0.15, e.dur * stepDur * 1.25), 0.14 * e.vel, bus, 1420);
        } else if (acoustic && e.extra === 'harp') {
          this._playHarpNote(f, t, Math.max(0.18, e.dur * stepDur * 1.45), 0.145 * e.vel, bus, 2600);
        } else {
          this._playBattleHarm(f, t, e.dur * stepDur, e.vel, e.extra, bus);
        }
      }
    }

    const bassEvs = bank?.bass?.get(idx);
    if (bassEvs) {
      for (const e of bassEvs) {
        const f = noteHz(e.note);
        if (f) this._playBattleBass(f, t, e.dur * stepDur, e.vel, bus, acoustic);
      }
    }

    const drumEvs = bank?.drums?.get(idx);
    if (drumEvs) {
      for (const e of drumEvs) {
        this._playBattleDrum(e.note, t, e.vel, e.extra, bus, acoustic);
      }
    }

    if (track.doubleKick && !inIntro && idx % 4 === 2) {
      this._playBattleDrum('kick', t, 0.62, null, bus, acoustic);
    }
  }

  _playLuteFluteLead(freq, t, dur, vel, bus) {
    // Crisp plucked lute/mandolin lead with octave shimmer & soft flute sustain (matches Pathing family)
    this._playHarpNote(freq, t, Math.max(0.22, dur * 1.25), 0.30 * vel, bus);
    this._playHarpNote(freq * 2, t, Math.min(0.16, dur * 0.8), 0.08 * vel, bus);
    if (dur >= 0.18) {
      this._playFluteNote(freq, t, dur, 0.13 * vel, bus);
    }
  }

  _playDarkLuteCelloLead(freq, t, dur, vel, bus) {
    // Dark baroque lute pluck + low octave + brooding velvety cello sustain (Dreadwood mirror to King's Road)
    this._playHarpNote(freq, t, Math.max(0.20, dur * 1.15), 0.26 * vel, bus, 1750);
    this._playHarpNote(freq * 0.5, t, Math.min(0.18, dur * 0.9), 0.14 * vel, bus, 980);

    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1150;

    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.setValueAtTime(freq * 0.5, t);
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(freq * 0.5015, t);
    const g2 = ctx.createGain();
    g2.gain.value = 0.28;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * vel, t + 0.036);
    g.gain.setValueAtTime(0.18 * vel, t + Math.max(0.048, dur - 0.03));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.10);

    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    lp.connect(g);
    g.connect(bus);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.12);
    o2.stop(t + dur + 0.12);
  }

  _playValkyrieHorn(freq, t, dur, vel, bus) {
    // Noble commanding solo French horn with subtle airy flute highlight on sustained phrases
    this._playWarmHorn(freq, t, dur, vel * 0.92, bus);
    if (dur >= 0.24) {
      this._playFluteNote(freq, t, dur, 0.08 * vel, bus);
    }
  }

  _playWarmHorn(freq, t, dur, vel, bus) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.1;
    lp.frequency.setValueAtTime(Math.min(720, freq * 1.5), t);
    lp.frequency.linearRampToValueAtTime(Math.min(1850, freq * 3.2), t + Math.min(0.07, dur * 0.28));
    lp.frequency.exponentialRampToValueAtTime(Math.min(1150, freq * 2.1), t + Math.max(0.14, dur));

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, t);
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(freq * 1.0025, t);
    const g2 = ctx.createGain();
    g2.gain.value = 0.65;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.21 * vel, t + 0.032);
    g.gain.setValueAtTime(0.18 * vel, t + Math.max(0.045, dur - 0.035));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.10);

    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    lp.connect(g);
    g.connect(bus);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.12);
    o2.stop(t + dur + 0.12);
  }

  _playVelvetCello(freq, t, dur, vel, bus) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;

    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.setValueAtTime(freq, t);
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(freq * 1.002, t);
    const g2 = ctx.createGain();
    g2.gain.value = 0.28;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.17 * vel, t + 0.048);
    g.gain.setValueAtTime(0.14 * vel, t + Math.max(0.06, dur - 0.04));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);

    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    lp.connect(g);
    g.connect(bus);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.14);
    o2.stop(t + dur + 0.14);
  }

  _playSoftChoir(freq, t, dur, vel, bus) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, t);
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(freq * 1.004, t);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 880;
    bp.Q.value = 2.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.12 * vel, t + 0.08);
    g.gain.setValueAtTime(0.10 * vel, t + Math.max(0.10, dur - 0.06));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.18);

    o1.connect(bp);
    o2.connect(bp);
    bp.connect(g);
    g.connect(bus);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.20);
    o2.stop(t + dur + 0.20);
  }

  _playBowedStrings(freq, t, dur, vel, bus, peak = 0.20) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.0;
    lp.frequency.setValueAtTime(Math.min(2400, freq * 3.9), t);
    lp.frequency.linearRampToValueAtTime(Math.min(2600, freq * 4.4), t + 0.06);
    lp.frequency.exponentialRampToValueAtTime(Math.min(1650, freq * 2.6), t + Math.max(0.14, dur));

    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 520;
    body.gain.value = 3.2;

    const oscs = [-5.5, 0, 6.0].map((cents) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, t);
      o.detune.setValueAtTime(cents, t);
      o.connect(body);
      return o;
    });

    if (dur >= 0.22) {
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 5.6;
      lfoG.gain.setValueAtTime(0.01, t);
      lfoG.gain.linearRampToValueAtTime(freq * 0.007, t + 0.14);
      lfo.connect(lfoG);
      oscs.forEach((o) => lfoG.connect(o.frequency));
      lfo.start(t);
      lfo.stop(t + dur + 0.12);
    }

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak * vel, t + Math.min(0.036, dur * 0.32));
    g.gain.setValueAtTime(peak * 0.85 * vel, t + Math.max(0.045, dur - 0.03));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.11);

    body.connect(lp);
    lp.connect(g);
    g.connect(bus);
    oscs.forEach((o) => {
      o.start(t);
      o.stop(t + dur + 0.13);
    });
  }

  _playHollowOboe(freq, t, dur, vel, bus) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const pk = ctx.createBiquadFilter();
    pk.type = 'peaking';
    pk.frequency.value = 1220;
    pk.Q.value = 2.8;
    pk.gain.value = 7.5;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2500;

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, t);
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.setValueAtTime(freq, t);
    const o2g = ctx.createGain();
    o2g.gain.value = 0.26;

    if (dur >= 0.22) {
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 5.2;
      lfoG.gain.setValueAtTime(0.01, t);
      lfoG.gain.linearRampToValueAtTime(freq * 0.006, t + 0.15);
      lfo.connect(lfoG);
      lfoG.connect(o1.frequency);
      lfoG.connect(o2.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.1);
    }

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.19 * vel, t + 0.022);
    g.gain.setValueAtTime(0.16 * vel, t + Math.max(0.03, dur - 0.025));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);

    o1.connect(pk);
    o2.connect(o2g);
    o2g.connect(pk);
    pk.connect(lp);
    lp.connect(g);
    g.connect(bus);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.1);
    o2.stop(t + dur + 0.1);
  }

  _playBossBrass(freq, t, dur, vel, bus) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.7;
    lp.frequency.setValueAtTime(Math.min(760, freq * 1.6), t);
    lp.frequency.exponentialRampToValueAtTime(Math.min(2600, freq * 4.8), t + 0.042);
    lp.frequency.exponentialRampToValueAtTime(Math.min(1450, freq * 2.6), t + Math.max(0.14, dur));

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, t);
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(freq * 1.004, t);
    const o3 = ctx.createOscillator();
    o3.type = 'sawtooth';
    o3.frequency.setValueAtTime(freq * 0.5, t);
    const o3g = ctx.createGain();
    o3g.gain.value = 0.42;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * vel, t + 0.022);
    g.gain.setValueAtTime(0.18 * vel, t + Math.max(0.04, dur - 0.03));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.09);

    o1.connect(lp);
    o2.connect(lp);
    o3.connect(o3g);
    o3g.connect(lp);
    lp.connect(g);
    g.connect(bus);
    o1.start(t);
    o2.start(t);
    o3.start(t);
    o1.stop(t + dur + 0.11);
    o2.stop(t + dur + 0.11);
    o3.stop(t + dur + 0.11);
  }

  _playPipeOrgan(freq, t, dur, vel, bus) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2100;

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, t);
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.setValueAtTime(freq * 2, t);
    const o3 = ctx.createOscillator();
    o3.type = 'triangle';
    o3.frequency.setValueAtTime(freq * 0.5, t);
    const g2 = ctx.createGain();
    g2.gain.value = 0.28;
    const g3 = ctx.createGain();
    g3.gain.value = 0.50;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.10 * vel, t + 0.015);
    g.gain.setValueAtTime(0.09 * vel, t + Math.max(0.04, dur - 0.04));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.10);

    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    o3.connect(g3);
    g3.connect(lp);
    lp.connect(g);
    g.connect(bus);
    o1.start(t);
    o2.start(t);
    o3.start(t);
    o1.stop(t + dur + 0.12);
    o2.stop(t + dur + 0.12);
    o3.stop(t + dur + 0.12);
  }

  _playChoirStab(freq, t, dur, vel, bus) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, t);
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(freq * 1.005, t);

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.value = 540;
    f1.Q.value = 3.8;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = 1180;
    f2.Q.value = 4.6;

    const mix = ctx.createGain();
    mix.gain.value = 1.45;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.15 * vel, t + 0.045);
    g.gain.setValueAtTime(0.13 * vel, t + Math.max(0.06, dur - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.16);

    o1.connect(f1);
    o2.connect(f1);
    o1.connect(f2);
    o2.connect(f2);
    f1.connect(mix);
    f2.connect(mix);
    mix.connect(g);
    g.connect(bus);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.18);
    o2.stop(t + dur + 0.18);
  }

  _playBattleHarm(freq, t, dur, vel, style, bus) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();

    if (style === 'organ') {
      o1.type = 'square';
      o2.type = 'sawtooth';
      o1.frequency.setValueAtTime(freq, t);
      o2.frequency.setValueAtTime(freq * 0.5, t);
      const o2g = ctx.createGain();
      o2g.gain.value = 0.45;
      lp.frequency.value = 1450;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14 * vel, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.12, dur * 1.1));
      o1.connect(lp);
      o2.connect(o2g);
      o2g.connect(lp);
      lp.connect(g);
      g.connect(bus);
      o1.start(t);
      o2.start(t);
      o1.stop(t + dur + 0.12);
      o2.stop(t + dur + 0.12);
    } else {
      // Plucked lute (King's Road) or harp swirl (Cathedral Boss)
      o1.type = 'triangle';
      o2.type = 'sawtooth';
      o1.frequency.setValueAtTime(freq, t);
      o2.frequency.setValueAtTime(freq, t);
      const o2g = ctx.createGain();
      o2g.gain.value = style === 'harp' ? 0.34 : 0.32;
      lp.frequency.setValueAtTime(Math.min(style === 'harp' ? 3400 : 2800, freq * 5.2), t);
      lp.frequency.exponentialRampToValueAtTime(Math.min(950, freq * 1.8), t + 0.15);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((style === 'harp' ? 0.15 : 0.17) * vel, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.14, dur * 1.25));
      o1.connect(lp);
      o2.connect(o2g);
      o2g.connect(lp);
      lp.connect(g);
      g.connect(bus);
      o1.start(t);
      o2.start(t);
      o1.stop(t + Math.max(0.24, dur * 1.3));
      o2.stop(t + Math.max(0.24, dur * 1.3));
    }
  }

  _playBattleBass(freq, t, dur, vel, bus, acoustic = false) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';

    if (acoustic) {
      const isDread = acoustic === 'dreadwood';
      // Warm plucked acoustic bass / deeper Dreadwood upright cello-bass (zero resonant synth buzz)
      lp.frequency.setValueAtTime(isDread ? 460 : 520, t);
      lp.frequency.exponentialRampToValueAtTime(isDread ? 185 : 210, t + Math.max(isDread ? 0.10 : 0.09, dur));

      const o1 = ctx.createOscillator();
      o1.type = 'triangle';
      o1.frequency.setValueAtTime(freq, t);
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 0.5, t);
      const o2g = ctx.createGain();
      o2g.gain.value = isDread ? 0.60 : 0.55;

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((isDread ? 0.30 : 0.28) * vel, t + (isDread ? 0.007 : 0.006));
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(isDread ? 0.12 : 0.11, dur * (isDread ? 1.08 : 1.05)));

      o1.connect(lp);
      o2.connect(o2g);
      o2g.connect(lp);
      lp.connect(g);
      g.connect(bus);
      o1.start(t);
      o2.start(t);
      o1.stop(t + dur + (isDread ? 0.09 : 0.08));
      o2.stop(t + dur + (isDread ? 0.09 : 0.08));
      return;
    }

    lp.Q.value = 2.2;
    lp.frequency.setValueAtTime(1180, t);
    lp.frequency.exponentialRampToValueAtTime(215, t + Math.max(0.08, dur * 0.88));

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, t);
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(freq * 0.5, t);
    const o2g = ctx.createGain();
    o2g.gain.value = 0.50;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.26 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.09, dur * 0.95));

    o1.connect(lp);
    o2.connect(o2g);
    o2g.connect(lp);
    lp.connect(g);
    g.connect(bus);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.06);
    o2.stop(t + dur + 0.06);
  }

  _playBattleDrum(kind, t, vel, extra, bus, acoustic = false) {
    const ctx = this.ctx;
    const isDread = acoustic === 'dreadwood';
    if (kind === 'kick') {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(isDread ? 116 : acoustic ? 124 : 134, t);
      o.frequency.exponentialRampToValueAtTime(isDread ? 38 : acoustic ? 42 : 36, t + (isDread ? 0.12 : 0.11));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((isDread ? 0.27 : acoustic ? 0.26 : 0.36) * vel, t + (acoustic ? 0.004 : 0.003));
      g.gain.exponentialRampToValueAtTime(0.0001, t + (isDread ? 0.16 : 0.15));
      o.connect(g);
      g.connect(bus);
      o.start(t);
      o.stop(t + (isDread ? 0.18 : 0.17));
    } else if (kind === 'snare') {
      const src = ctx.createBufferSource();
      src.buffer = this._getNoiseBuffer();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = isDread ? 1240 : acoustic ? 1420 : 1640;
      bp.Q.value = isDread ? 1.9 : acoustic ? 1.8 : 1.05;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((isDread ? 0.15 : acoustic ? 0.16 : 0.24) * vel, t + (acoustic ? 0.003 : 0.002));
      g.gain.exponentialRampToValueAtTime(0.0001, t + (isDread ? 0.095 : acoustic ? 0.09 : 0.11));
      src.connect(bp);
      bp.connect(g);
      g.connect(bus);
      src.start(t, Math.random() * 0.3, acoustic ? 0.12 : 0.14);

      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(isDread ? 172 : acoustic ? 185 : 195, t);
      body.frequency.exponentialRampToValueAtTime(isDread ? 98 : acoustic ? 112 : 108, t + (isDread ? 0.06 : acoustic ? 0.055 : 0.06));
      const bg = ctx.createGain();
      bg.gain.setValueAtTime((isDread ? 0.13 : acoustic ? 0.12 : 0.17) * vel, t);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + (isDread ? 0.07 : acoustic ? 0.065 : 0.07));
      body.connect(bg);
      bg.connect(bus);
      body.start(t);
      body.stop(t + (isDread ? 0.085 : 0.08));
    } else if (kind === 'hat') {
      const src = ctx.createBufferSource();
      src.buffer = this._getNoiseBuffer();
      const flt = ctx.createBiquadFilter();
      if (acoustic) {
        flt.type = 'bandpass';
        flt.frequency.value = isDread ? 2850 : 3200;
        flt.Q.value = isDread ? 3.4 : 3.2;
      } else {
        flt.type = 'highpass';
        flt.frequency.value = 6800;
      }
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((isDread ? 0.058 : acoustic ? 0.065 : 0.10) * vel, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (isDread ? 0.036 : acoustic ? 0.035 : 0.045));
      src.connect(flt);
      flt.connect(g);
      g.connect(bus);
      src.start(t, Math.random() * 0.4, acoustic ? 0.05 : 0.06);
    } else if (kind === 'crash') {
      const src = ctx.createBufferSource();
      src.buffer = this._getNoiseBuffer();
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4150;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11 * vel, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.58);
      src.connect(hp);
      hp.connect(g);
      g.connect(bus);
      src.start(t, Math.random() * 0.2, 0.65);
    } else if (kind === 'timp' || kind === 'tom') {
      const f = noteHz(extra || 'D2') || 73.42;
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f * (isDread ? 1.22 : acoustic ? 1.2 : 1.24), t);
      o.frequency.exponentialRampToValueAtTime(f, t + (isDread ? 0.065 : acoustic ? 0.06 : 0.065));
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = isDread ? 340 : acoustic ? 360 : 400;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((isDread ? 0.31 : acoustic ? 0.30 : 0.36) * vel, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'timp' ? (isDread ? 0.36 : acoustic ? 0.34 : 0.36) : (isDread ? 0.17 : 0.16)));
      o.connect(lp);
      lp.connect(g);
      g.connect(bus);
      o.start(t);
      o.stop(t + (isDread ? 0.40 : acoustic ? 0.38 : 0.42));
    } else if (kind === 'anvil') {
      [1340, 2190, 3410, 4980].forEach((f, i) => {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime((0.06 - i * 0.011) * vel, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38 - i * 0.06);
        o.connect(g);
        g.connect(bus);
        o.start(t);
        o.stop(t + 0.42);
      });
    }
  }
}

export const music = new MusicEngine();
