import assert from 'node:assert/strict';
import test from 'node:test';
import { WindSpectrum } from '../src/wind-spectrum.ts';

test('the rolling analyser matches the Web Audio Blackman window scale across sample rates', () => {
  for (const [rate, size] of [[22050, 1024], [44100, 2048], [48000, 2048], [96000, 4096]]) {
    const analyser = new WindSpectrum(size, rate);
    const context = { currentTime: 0, sampleRate: rate };
    const source = {
      context, getFloatTimeDomainData(frame: Float32Array) {
        for (let i = 0; i < frame.length; i++) frame[i] = .5 * Math.sin(2 * Math.PI * 24 * i / size);
      },
    } as unknown as AnalyserNode;
    const stamps: number[] = [];
    function read(bins: Float32Array, ms: number) {
      stamps.push(ms);
      assert.ok(Math.abs(bins[24] - 20 * Math.log10(.42 * .25)) < .001);
      assert.ok(bins[24] > bins[23] && bins[24] > bins[25]);
      assert.ok(bins[27] < -105);
    }
    analyser.read(source, false, 0, read);
    context.currentTime = .2;
    analyser.read(source, false, 200, read);
    assert.equal(stamps.length, 13);
    assert.ok(stamps.every((ms, i) => Math.abs(ms - i * 1000 / 60) < .1));
    analyser.read(source, false, 200, read);
    assert.equal(stamps.length, 13);
    context.currentTime = .3;
    analyser.read(source, true, 300, data => assert.ok(data.every(v => v === -Infinity)));
  }
});
