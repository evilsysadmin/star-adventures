// One audio clock and one volume for the whole game. Everything is synthesised
// here: no recorded, licensed or imitated sounds. Audio is feedback only and
// must never change, delay or interrupt an accepted command.
import { readGamePreferences } from './gamePreferences.ts';
import { localStorageOrNull } from './session.ts';

type Levels = { volume: number; muted: boolean; ambience: boolean };
export type GameCue = 'order' | 'transport' | 'alert';

let context: AudioContext | null = null;
let master: GainNode | null = null;
let levels: Levels | null = null;
let unlocked = false;
let onBridge = false;
let hum: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

const currentLevels = (): Levels => levels ?? readGamePreferences(localStorageOrNull());

/** Call from a user gesture: browsers refuse to start audio otherwise. */
export function openGameAudio(): { context: AudioContext; output: GainNode } | null {
  if (typeof window === 'undefined' || document.hidden || !window.AudioContext) return null;
  const { volume, muted } = currentLevels();
  if (muted || volume === 0) return null;
  if (!context || context.state === 'closed') {
    context = new window.AudioContext();
    master = context.createGain();
    master.connect(context.destination);
    hum = null;
  }
  master!.gain.setValueAtTime(volume, context.currentTime);
  if (context.state === 'suspended') void context.resume().catch(() => {});
  return { context, output: master! };
}

export function setGameAudioLevels(next: Levels): void {
  levels = next;
  try {
    if (context && master) master.gain.setValueAtTime(next.muted ? 0 : next.volume, context.currentTime);
  } catch { /* a lost device is not a reason to reject the option */ }
  refreshAmbience();
}

// Pitch, start, length and loudness of every note, in seconds from the cue.
type Note = [type: OscillatorType, from: number, to: number, at: number, seconds: number, volume: number];
export const CUES: Readonly<Record<GameCue, readonly Note[]>> = {
  order: [['sine', 520, 540, 0, .07, .022], ['sine', 780, 790, .06, .09, .018]],
  transport: [['triangle', 120, 480, 0, .9, .03], ['sine', 240, 965, .12, .9, .016], ['sine', 1440, 1430, .85, .5, .01]],
  alert: [['triangle', 392, 388, 0, .16, .04], ['triangle', 294, 290, .19, .2, .04], ['triangle', 392, 388, .48, .16, .034], ['triangle', 294, 290, .67, .26, .034]],
};

export function scheduleNotes(audio: AudioContext, output: AudioNode, notes: readonly Note[], at = audio.currentTime): void {
  for (const [type, from, to, delay, seconds, volume] of notes) {
    const when = at + delay;
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, when);
    oscillator.frequency.exponentialRampToValueAtTime(to, when + seconds);
    envelope.gain.setValueAtTime(0.0001, when);
    envelope.gain.exponentialRampToValueAtTime(volume, when + Math.min(.03, seconds / 4));
    envelope.gain.exponentialRampToValueAtTime(0.0001, when + seconds);
    oscillator.connect(envelope);
    envelope.connect(output);
    oscillator.start(when);
    oscillator.stop(when + seconds + .015);
  }
}

/** Confirms something the rules have already accepted. */
export function playGameCue(cue: GameCue): boolean {
  if (!unlocked) return false;
  try {
    const audio = openGameAudio();
    if (!audio) return false;
    scheduleNotes(audio.context, audio.output, CUES[cue]);
    return true;
  } catch { return false; }
}

const HUM_SECONDS = 6, HUM_RATE = 16_000, HUM_LEVEL = .03;

/** Air and machinery. Whole cycles per loop, so the repeat has no click. */
export function bridgeHumSamples(rate = HUM_RATE, seconds = HUM_SECONDS): Float32Array {
  const samples = new Float32Array(rate * seconds);
  let seed = 47;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const partials: Array<[cycles: number, level: number]> = [[55, .5], [110, .45], [165, .22], [220, .12]]
    .map(([hertz, level]) => [hertz * seconds, level]);
  for (let i = 0; i < 28; i++) {
    const hertz = 90 + random() * 330;
    partials.push([Math.round(hertz * seconds), 9 / hertz]);
  }
  for (const [cycles, level] of partials) {
    const phase = random() * 2 * Math.PI, step = 2 * Math.PI * cycles / samples.length;
    for (let i = 0; i < samples.length; i++) samples[i] += level * Math.sin(phase + step * i);
  }
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return samples.map(sample => sample / peak);
}

function refreshAmbience(): void {
  try {
    const { volume, muted, ambience } = currentLevels();
    const wanted = unlocked && onBridge && ambience && !muted && volume > 0;
    if (!wanted) {
      if (!hum || !context) return;
      const { source, gain } = hum;
      hum = null;
      gain.gain.setTargetAtTime(0, context.currentTime, .15);
      source.stop(context.currentTime + 1);
      return;
    }
    if (hum) return;
    const audio = openGameAudio();
    if (!audio) return;
    const samples = bridgeHumSamples();
    const buffer = audio.context.createBuffer(1, samples.length, HUM_RATE);
    buffer.getChannelData(0).set(samples);
    const source = audio.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = audio.context.createGain();
    gain.gain.setValueAtTime(0, audio.context.currentTime);
    gain.gain.setTargetAtTime(HUM_LEVEL, audio.context.currentTime, .6);
    source.connect(gain);
    gain.connect(audio.output);
    source.start();
    hum = { source, gain };
  } catch { /* the bridge is simply silent */ }
}

export function setBridgeAmbience(active: boolean): void {
  onBridge = active;
  refreshAmbience();
}

/** Nothing sounds before the first interaction, nor while the tab is hidden. */
export function installGameAudio(): () => void {
  const unlock = () => {
    unlocked = true;
    for (const type of ['pointerdown', 'keydown']) window.removeEventListener(type, unlock, true);
    refreshAmbience();
  };
  const visibility = () => {
    if (!context || context.state === 'closed') return;
    void (document.hidden ? context.suspend() : context.resume()).catch(() => {});
    if (!document.hidden) refreshAmbience();
  };
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, unlock, true);
  document.addEventListener('visibilitychange', visibility);
  return () => {
    for (const type of ['pointerdown', 'keydown']) window.removeEventListener(type, unlock, true);
    document.removeEventListener('visibilitychange', visibility);
    setBridgeAmbience(false);
  };
}
