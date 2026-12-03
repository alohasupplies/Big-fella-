const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const exportsUnderTest = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../src/utils/recapLayout.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { exports: exportsUnderTest });
const { RECAP_ASPECT_RATIO, RECAP_IMAGE_SIZE, recapCaptureSize, recapMapPadding } = exportsUnderTest;

test('preview and full-resolution still exports use the same 9:16 ratio', () => {
  assert.equal(RECAP_ASPECT_RATIO, 9 / 16);
  assert.equal(RECAP_IMAGE_SIZE.width, 1080);
  assert.equal(RECAP_IMAGE_SIZE.height, 1920);
  assert.equal(RECAP_IMAGE_SIZE.width / RECAP_IMAGE_SIZE.height, RECAP_ASPECT_RATIO);
});

test('map fitting scales with phone size and keeps the route above recap stats', () => {
  for (const width of [280, 350, 390, 768]) {
    const height = width / RECAP_ASPECT_RATIO;
    const padding = recapMapPadding(width);
    assert.ok(padding.top > height * .2); // clear of branding
    assert.ok(height - padding.bottom <= height * .57); // clear of distance/stats
    assert.ok(padding.bottom >= height * .15 + 190); // small-phone typography
    assert.ok(width - padding.left - padding.right > width * .7);
    assert.ok(height - padding.top - padding.bottom > height * .20);
    assert.ok(Math.abs(padding.right / width - .12) < 1e-8);
  }
});

test('iOS still exports are exactly 1080x1920 pixels on 1x, 2x, and 3x screens', () => {
  for (const scale of [1, 2, 3]) {
    const size = recapCaptureSize(scale);
    assert.equal(size.width * scale, 1080);
    assert.equal(size.height * scale, 1920);
  }
  assert.equal(recapCaptureSize(0).width,1080);
});
