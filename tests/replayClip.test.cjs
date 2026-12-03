const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const exportsUnderTest = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../src/utils/replayClip.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { exports: exportsUnderTest });
const { replayClipKey } = exportsUnderTest;
const points = [{ latitude: 25, longitude: -80 }, { latitude: 25.01, longitude: -80.01 }];
const key = (mode = '3d', night = false, route = points, distance = 15, duration = 7770, pace = 518, unit = 'miles') =>
  replayClipKey(mode, night, route, distance, duration, pace, unit);

test('day and night 3D exports cannot reuse each other, and switching back reuses the original', () => {
  const clips = new Map([[key(), 'day.mp4'], [key('3d', true), 'night.mp4']]);
  assert.equal(clips.get(key('3d', true)), 'night.mp4');
  assert.equal(clips.get(key()), 'day.mp4');
  // An old generation completing late only updates its own keyed entry.
  clips.set(key(), 'late-day.mp4');
  assert.equal(clips.get(key('3d', true)), 'night.mp4');
});

test('night mode has no effect on Rewind and every rendered input invalidates 3D', () => {
  assert.equal(key('rewind'), key('rewind', true));
  assert.notEqual(key(), key('rewind'));
  assert.notEqual(key(), key('3d', false, points.slice(1)));
  assert.notEqual(key(), key('3d', false, points, 14));
  assert.notEqual(key(), key('3d', false, points, 15, 7000));
  assert.notEqual(key(), key('3d', false, points, 15, 7770, 500));
  assert.notEqual(key(), key('3d', false, points, 15, 7770, 518, 'km'));
});
