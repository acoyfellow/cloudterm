export const FPS = 30;
export const BPM = 130;
export const BEAT = 60 / BPM;
export const DURATION = 35;

export type SceneId = 'neon' | 'knot' | 'filter' | 'race' | 'scores' | 'hell' | 'ascend' | 'terminal';

export interface Scene {
  id: SceneId;
  start: number;
  end: number;
}

export const SCENES: Scene[] = [
  { id: 'neon', start: 0, end: 3 },
  { id: 'knot', start: 3, end: 7 },
  { id: 'filter', start: 7, end: 12 },
  { id: 'race', start: 12, end: 18 },
  { id: 'scores', start: 18, end: 21 },
  { id: 'hell', start: 21, end: 28 },
  { id: 'ascend', start: 28, end: 31.8 },
  { id: 'terminal', start: 31.8, end: 35 },
];

export const NEON_ON: [number, number][] = [
  [0.2, 0.27],
  [0.42, 0.5],
  [0.62, 0.95],
  [1.08, 1.14],
  [1.3, 3.0],
];
export const NEON_SUB_AT = 2.0;

export const ROSTER_REVEAL_AT = 3.3;
export const ROSTER_REVEAL_GAP = 0.2;

export const FILTER_START = 7.4;
export const FILTER_GAP = 0.4;
export const FILTER_VERDICT_AT = 11.4;

export const RACE_LEAD = 0.4;
export const RACE_SECONDS_PER_MS = 0.0022;
export const RACES: { key: 'halfblockMs' | 'shaderMs'; label: string; start: number }[] = [
  { key: 'halfblockMs', label: 'HALF-BLOCK 60HZ', start: 12 },
  { key: 'shaderMs', label: 'MIXED SHADER 60HZ', start: 15 },
];

export const SCORE_HITS = [18.2, 19.1, 20.0];

export const USES: { title: string; line: string }[] = [
  { title: 'AGENT CONSOLES', line: 'agents read the screen as innerText' },
  { title: 'BROWSER SHELLS', line: 'a worker or container pty in a tab' },
  { title: 'CI LOG VIEWERS', line: 'cmd+f, select and copy just work' },
  { title: 'LIVE DOCS', line: 'real terminals inside the page' },
  { title: 'SCREEN READERS', line: 'assistive tech sees real text' },
  { title: 'CSS DASHBOARDS', line: 'style every cell with plain css' },
];
export const USE_START = 21.2;
export const USE_GAP = 1.12;

export const HEAVEN_FROM = 28.2;
export const HEAVEN_FULL = 30.0;
export const CHIME_AT = 29.6;
export const CHIME_GAP = 0.085;
export const CHIME_GAP_SECRET = 0.13;
export const CHIME_NOTES = [783.99, 739.99, 622.25, 440.0, 415.3, 659.25, 830.61, 1046.5];

export const TYPE_AT = 32.1;
export const TYPE_CPS = 16;
export const INSTALL_CMD = 'npm i cloudterm';
export const TERMINAL_LINES_AT = [33.3, 33.9, 34.3];

export interface BenchTerminal {
  id: string;
  version: string;
  gzipBytes: number;
  canvas: boolean;
  textInDom: boolean;
  halfblockMs: number;
  shaderMs: number;
}

export interface ReelData {
  generatedAt: string;
  machine: string;
  browser: string;
  terminals: BenchTerminal[];
  conformance: string;
  usability: string;
  axDomNodes: number;
  axReadMs: number;
}

export function sceneAt(t: number): Scene {
  return SCENES.find((s) => t >= s.start && t < s.end) ?? SCENES[SCENES.length - 1]!;
}

export function keepsTextInDom(t: BenchTerminal): boolean {
  return t.textInDom && !t.canvas;
}

export function rejected(data: ReelData): BenchTerminal[] {
  return data.terminals.filter((t) => !keepsTextInDom(t));
}

export function finalists(data: ReelData): BenchTerminal[] {
  return data.terminals.filter(keepsTextInDom);
}

export function rosterRevealTimes(count: number): number[] {
  return Array.from({ length: count }, (_, i) => ROSTER_REVEAL_AT + i * ROSTER_REVEAL_GAP);
}

export function filterStrikeTimes(data: ReelData): number[] {
  return rejected(data).map((_, i) => FILTER_START + i * FILTER_GAP);
}

export function raceFinishTimes(data: ReelData): { t: number; us: boolean }[] {
  return RACES.flatMap((race) =>
    finalists(data).map((f) => ({
      t: race.start + RACE_LEAD + f[race.key] * RACE_SECONDS_PER_MS,
      us: f.id === 'cloudterm',
    })),
  );
}

export function useHitTimes(): number[] {
  return USES.map((_, i) => USE_START + i * USE_GAP);
}

export function typeClickTimes(): number[] {
  return Array.from(INSTALL_CMD, (_, i) => TYPE_AT + i / TYPE_CPS);
}
