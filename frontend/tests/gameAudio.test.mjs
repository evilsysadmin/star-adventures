import test from 'node:test';
import assert from 'node:assert/strict';
import { bridgeHumSamples, CUES, openGameAudio, playGameCue, scheduleNotes } from '../src/gameAudio.ts';

test('the bridge hum loops without a click and stays within range', () => {
  const samples = bridgeHumSamples();
  let step = 0, peak = 0;
  for (let i = 1; i < samples.length; i++) {
    step = Math.max(step, Math.abs(samples[i] - samples[i - 1]));
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  assert.ok(Math.abs(peak - 1) < 1e-6);
  assert.ok(Math.abs(samples[0] - samples.at(-1)) <= step, 'the seam is an ordinary step');
  assert.deepEqual(bridgeHumSamples(), samples);
});
test('every cue is short, quiet and ends silent', () => {
  for (const [name, notes] of Object.entries(CUES)) {
    const events = [];
    const param = list => ({ setValueAtTime: (v, t) => list.push([v, t]), exponentialRampToValueAtTime: (v, t) => list.push([v, t]) });
    const audio = { currentTime: 3,
      createOscillator: () => ({ frequency: param([]), connect() {}, start: at => events.push(['start', at]), stop: at => events.push(['stop', at]) }),
      createGain: () => { const list = []; events.push(['gain', list]); return { gain: param(list), connect() {} }; } };
    scheduleNotes(audio, {}, notes);
    for (const [kind, value] of events) {
      if (kind === 'start') assert.ok(value >= 3, name);
      if (kind === 'stop') assert.ok(value <= 3 + 1.6, name + ' does not linger');
      if (kind === 'gain') {
        assert.ok(Math.max(...value.map(([level]) => level)) <= .05, name + ' is quiet');
        assert.ok(value.at(-1)[0] <= .0001, name + ' fades out');
        assert.ok(value.every(([level], i) => level > 0 && (!i || value[i][1] > value[i - 1][1])), name + ' envelope');
      }
    }
  }
});
test('without a browser nothing sounds and nothing throws', () => {
  assert.equal(openGameAudio(), null);
  assert.equal(playGameCue('order'), false);
});
