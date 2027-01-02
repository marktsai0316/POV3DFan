// 執行：node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./sim-core.js');

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} 應接近 ${b}`);

test('建議原型的數字與手算相符', () => {
  const d = C.compute(C.PRESETS.rec);
  // (150 - 0.8 - 2.5 - 15) / 5 = 26.34，所以每臂 27 顆
  assert.equal(d.perArm, 27);
  assert.equal(d.total, 108);
  assert.equal(d.rings, 54);
  near(d.ringHz, 40, 1e-9);
  // (64 + 32*54 + 27) / 20 MHz = 90.95 µs；50 ms / 90.95 µs = 549
  near(d.tUpdate, 90.95e-6, 1e-9);
  assert.equal(d.maxSlices, 549);
  assert.equal(d.slices, 360);
  near(d.tipSpeed, 18.85, 0.01);
  near(d.tipG, 241.5, 0.5);
  near(d.peakA, 2.16, 1e-9);
});

test('WS2812B 受傳輸時間限制', () => {
  const d = C.compute(C.PRESETS.ws);
  near(d.tUpdate, d.total * 30e-6 + 280e-6, 1e-12);
  assert.ok(d.capped && d.slices < 60);
});

test('所有 LED 都落在輪轂與外緣之間', () => {
  for (const led of Object.keys(C.LEDS))
    for (const arms of [1, 2, 3, 4, 5, 6])
      for (const interlace of [1, 2, 3, 4, 5])
        for (const [diameter, hub] of [[150, 5], [150, 40], [300, 5], [300, 15], [500, 40]]) {
          const d = C.compute({ ...C.PRESETS.rec, led, arms, interlace, diameter, hub });
          for (let a = 0; a < arms; a++) {
            const outer = d.R - d.led.aperture / 2 - C.armOffset(a, d.interlace) * d.led.pitch;
            const inner = outer - (d.perArm - 1) * d.led.pitch;
            assert.ok(inner >= d.hub - 1e-6, `${led} ${arms}/${interlace} 內圈 ${inner}`);
            assert.ok(outer <= d.R);
          }
        }
});

test('縮小圓心會多裝燈並縮小黑洞', () => {
  const big = C.compute(C.PRESETS.rec);
  const cfg = { ...C.PRESETS.rec, hub: 5 }, small = C.compute(cfg);
  near(big.holeDiameter, 31.8, 1e-9);     // 2 × (16.7 - 0.8)
  assert.equal(small.perArm, 29);         // (146.7 - 5) / 5 = 28.34
  assert.equal(small.total, 116);
  near(small.holeDiameter, 11.8, 1e-9);   // 2 × (6.7 - 0.8)
  assert.equal(small.slices, 360);
  assert.ok(C.findings(cfg, small).some(f => f.text.includes('燈臂後方')));
});

test('交錯後的同心圓等距且不重複', () => {
  for (const [arms, m] of [[4, 1], [4, 2], [4, 4], [3, 3], [5, 5], [6, 2], [6, 3]]) {
    const offs = [...new Set(Array.from({ length: arms }, (_, a) => C.armOffset(a, m)))].sort();
    assert.deepEqual(offs, Array.from({ length: m }, (_, i) => i / m));
  }
});

test('3 倍交錯的圈數、更新率與平衡', () => {
  const three = C.compute({ ...C.PRESETS.rec, arms: 3, interlace: 3 });
  assert.equal(three.total, 81);          // (150 - 0.8 - 3.33 - 15) / 5 = 26.17，每臂 27 顆
  assert.equal(three.rings, 81);
  near(three.ringPitch, 5 / 3, 1e-9);
  near(three.ringHz, 20, 1e-9);
  assert.equal(three.perLine, 54);        // 兩條資料線分 3 支臂，其中一條要推 2 支
  const cfg = { ...C.PRESETS.rec, arms: 6, interlace: 3 }, six = C.compute(cfg);
  assert.equal(six.total, 162);
  near(six.ringHz, 40, 1e-9);
  for (let a = 0; a < 3; a++) assert.equal(C.armOffset(a, 3), C.armOffset(a + 3, 3));  // 相對的兩臂相同
  assert.equal(C.findings(cfg, six)[0].level, 'ok');
  const tight = { ...cfg, hub: 5 };
  assert.ok(C.findings(tight, C.compute(tight)).some(f => f.text.includes('互相卡住')));
});

test('5 支臂只能不交錯或 5 倍交錯', () => {
  assert.deepEqual([1, 2, 3, 4, 5].filter(m => C.validInterlace(5, m)), [1, 5]);
  const d = C.compute({ ...C.PRESETS.rec, arms: 5, interlace: 5 });
  assert.equal(d.total, 135);             // (150 - 0.8 - 4 - 15) / 5 = 26.04，每臂 27 顆
  assert.equal(d.rings, 135);
  near(d.ringPitch, 1, 1e-9);
  near(d.ringHz, 20, 1e-9);
});

test('圓心太小時提示燈條互卡', () => {
  const jam = (arms, hub) => { const c = { ...C.PRESETS.rec, arms, interlace: 1, hub }; return C.findings(c, C.compute(c)).some(f => f.text.includes('互相卡住')); };
  for (const arms of [1, 2, 3, 4]) assert.ok(!jam(arms, 5));
  assert.ok(jam(5, 5) && !jam(5, 6));
  assert.ok(jam(6, 6) && !jam(6, 7));
});

test('背景遮擋比例與過亮提示', () => {
  const d = C.compute(C.PRESETS.rec);
  near(d.blocked, 0.0764, 1e-4);          // 4 × 10 × 135 / (π × 150²)
  const level = bg => C.findings({ ...C.PRESETS.rec, bg }, d)[0].level;
  assert.equal(level(0), 'ok');
  assert.equal(level(20), 'ok');
  assert.equal(level(60), 'warn');        // 影像約 340 cd/m²
  assert.equal(level(200), 'bad');
  assert.equal(level(200 * C.BOARD.reflect), 'ok');   // 同樣的環境，後方加消光黑板
});

test('無法整除的交錯設定退回不交錯', () => {
  assert.equal(C.compute({ ...C.PRESETS.rec, arms: 2, interlace: 4 }).interlace, 1);
});

test('提示會指出低更新率與過高外緣速度', () => {
  const slow = { ...C.PRESETS.rec, rpm: 300 };
  assert.ok(C.findings(slow, C.compute(slow)).some(f => f.level === 'bad'));
  const fast = { ...C.PRESETS.rec, rpm: 2400 };
  assert.ok(C.findings(fast, C.compute(fast)).some(f => f.text.includes('外緣速度')));
  assert.equal(C.findings(C.PRESETS.rec, C.compute(C.PRESETS.rec))[0].level, 'ok');
});
