// 旋轉 LED 顯示的物理計算。沒有 DOM 相依，瀏覽器與 Node 測試共用。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SimCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // pitch：燈距 mm；aperture：發光面直徑 mm（估計值）；mA：單顆全白電流；
  // cd：單顆全白光強（粗估）；pwm：亮度調變頻率 Hz
  const LEDS = {
    apa102_2020: { name: 'APA102-2020 燈條 200 顆/m', pitch: 5, aperture: 1.6, mA: 20, cd: 0.4, pwm: 20000, clocked: true },
    apa102_2020_250: { name: 'APA102-2020 燈條 250 顆/m', pitch: 4, aperture: 1.6, mA: 20, cd: 0.4, pwm: 20000, clocked: true },
    apa102_5050: { name: 'APA102 燈條 144 顆/m', pitch: 1000 / 144, aperture: 4, mA: 60, cd: 1.2, pwm: 20000, clocked: true },
    sk9822_5050: { name: 'SK9822 燈條 144 顆/m', pitch: 1000 / 144, aperture: 4, mA: 60, cd: 1.2, pwm: 4700, clocked: true },
    ws2812b: { name: 'WS2812B 燈條 144 顆/m', pitch: 1000 / 144, aperture: 4, mA: 60, cd: 1.2, pwm: 2000, clocked: false },
    pcb_2020: { name: '自製 PCB，APA102-2020', pitch: 2.5, aperture: 1.6, mA: 20, cd: 0.4, pwm: 20000, clocked: true },
  };

  // 選單與比較表用的名稱，燈距直接取自 pitch，兩者不會不一致
  function ledLabel(led) { return `${led.name}，燈距 ${+led.pitch.toFixed(2)} mm`; }

  const PRESETS = {
    rec: { name: '建議原型', led: 'apa102_2020', arms: 4, interlace: 2, rpm: 1200, lines: 2, mhz: 20, slices: 360, diameter: 300, hub: 15 },
    simple: { name: '兩臂簡化版', led: 'apa102_5050', arms: 2, interlace: 2, rpm: 1500, lines: 1, mhz: 20, slices: 360, diameter: 300, hub: 15 },
    ws: { name: 'WS2812B 對照', led: 'ws2812b', arms: 2, interlace: 2, rpm: 900, lines: 1, mhz: 20, slices: 360, diameter: 300, hub: 15 },
    fine: { name: '自製 PCB 進階版', led: 'pcb_2020', arms: 4, interlace: 2, rpm: 1200, lines: 2, mhz: 20, slices: 360, diameter: 300, hub: 15 },
  };

  // 風扇後方的消光黑板：反射率為消光黑漆的約略值，每邊比燈臂多 50 mm
  const BOARD = { reflect: 0.05, margin: 50 };
  const ARM_WIDTH = 0.010;  // m，估算風阻與背景遮擋用
  const DRAG_CD = 1.5;      // 扁平臂面的阻力係數，粗估
  const AIR = 1.2;          // kg/m³
  const VOLT = 5;

  // 交錯方式必須能整除臂數
  function validInterlace(arms, m) { return m >= 1 && arms % m === 0; }

  // 第 a 支臂的 LED 往內偏移幾分之幾個燈距
  function armOffset(a, interlace) {
    // 4、5 倍時打散順序，相鄰的臂不連續往內移，重心較不偏
    const order = { 4: [0, 2, 1, 3], 5: [0, 2, 4, 1, 3] }[interlace];
    const i = a % interlace;
    return (order ? order[i] : i) / interlace;
  }

  function updateTime(led, count, mhz) {
    if (!led.clocked) return count * 24 * 1.25e-6 + 280e-6;
    // 起始框 32 bit + 每顆 32 bit + 鎖存框 32 bit + 尾端每顆 1/2 個時脈
    return (64 + 32 * count + Math.ceil(count / 2)) / (mhz * 1e6);
  }

  function compute(cfg) {
    const led = LEDS[cfg.led];
    const interlace = validInterlace(cfg.arms, cfg.interlace) ? cfg.interlace : 1;
    const R = cfg.diameter / 2;
    const hub = cfg.hub;   // mm，這個半徑以內不裝燈
    const maxOffset = led.pitch * (interlace - 1) / interlace;
    const perArm = Math.floor((R - led.aperture / 2 - maxOffset - hub) / led.pitch + 1e-9) + 1;
    const total = perArm * cfg.arms;
    const rings = perArm * interlace;
    const ringPitch = led.pitch / interlace;
    const innerLed = R - led.aperture / 2 - maxOffset - (perArm - 1) * led.pitch;

    const revHz = cfg.rpm / 60;
    const T = 1 / revHz;
    const omega = 2 * Math.PI * revHz;
    const ringHz = revHz * cfg.arms / interlace;

    const perLine = Math.ceil(cfg.arms / cfg.lines) * perArm;   // 一支臂只接一條資料線
    const tUpdate = updateTime(led, perLine, cfg.mhz);
    const maxSlices = Math.floor(T / tUpdate + 1e-9);
    const slices = Math.max(1, Math.min(cfg.slices, maxSlices));

    const Rm = R / 1000;
    const tipSpeed = omega * Rm;
    const peakA = total * led.mA / 1000;
    return {
      led, interlace, R, hub, innerLed, perArm, total, rings, ringPitch,
      revHz, T, omega, ringHz, perLine, tUpdate, maxSlices, slices,
      capped: slices < cfg.slices,
      holeDiameter: 2 * innerLed - led.aperture,  // mm，中心看得到的黑洞
      tipArc: 2 * Math.PI * R / slices,           // mm，最外圈一格的弧長
      tipSpeed,
      tipG: omega * omega * Rm / 9.81,
      forcePerGram: 0.001 * omega * omega * Rm,   // N，外緣每差 1 g 的離心力
      armWidth: ARM_WIDTH * 1000,                 // mm
      // 燈臂平均擋住圓面內多少背景，不含中心的馬達與圓心
      blocked: cfg.arms * ARM_WIDTH * 1000 * (R - hub) / (Math.PI * R * R),
      peakA, peakW: peakA * VOLT,
      typA: peakA * 0.3,
      nits: cfg.arms * led.cd / (2 * Math.PI * Rm * led.pitch / 1000),
      dragW: cfg.arms * 0.5 * AIR * DRAG_CD * ARM_WIDTH * Math.pow(omega, 3) * Math.pow(Rm, 4) / 4,
      // 最外圈的時間平均發光占比，顯示時用來正規化亮度
      rimCoverage: cfg.arms * Math.PI * led.aperture * led.aperture / 4 / (2 * Math.PI * R * led.pitch),
    };
  }

  function findings(cfg, d) {
    const out = [];
    const add = (level, text) => out.push({ level, text });
    if (d.ringHz < 24) add('bad', `每圈每秒只更新 ${d.ringHz.toFixed(0)} 次，閃爍會很明顯。提高轉速、增加臂數，或降低交錯倍數。`);
    else if (d.ringHz < 40) add('warn', `每圈每秒更新 ${d.ringHz.toFixed(0)} 次，暗處仍看得出閃爍，目標是 40 次以上。`);
    if (d.capped) add(d.slices < 120 ? 'bad' : 'warn', `LED 傳輸速度只夠每圈切 ${d.slices} 格，達不到設定的 ${cfg.slices} 格。`);
    if (d.rings < 45) add('warn', `只有 ${d.rings} 個同心圓，細節和小字會糊掉。`);
    if (d.tipSpeed > 25) add('bad', `外緣速度 ${d.tipSpeed.toFixed(0)} m/s，超過本模擬器設的 25 m/s 原型上限。請降低轉速或直徑。`);
    if (d.led.pwm < 3000) add('warn', `LED 亮度調變只有約 ${(d.led.pwm / 1000).toFixed(0)} kHz，快速移動時暗色會斷成虛線。`);
    if (d.hub < 10) add('warn', `圓心半徑 ${d.hub} mm 放不下馬達和電路板，必須裝在燈臂後方。`);
    // 5 mm 寬燈條不互卡時，內端離軸心至少 2.5/tan(180°/臂數)，再加半個燈距 2.5 mm
    const minHub = Math.ceil(2.5 / Math.tan(Math.PI / cfg.arms) + 2.5 - 1e-9);
    if (d.hub < minHub) add('warn', `${cfg.arms} 支臂時，5 mm 寬的燈條會在中心互相卡住，圓心半徑至少要約 ${minHub} mm。`);
    // cfg.bg：背景中白色處的亮度 cd/m²，沒有背景時為 0。門檻是自訂的經驗值
    if (cfg.bg > d.nits / 3) add('bad', '背景太亮，影像會像鬼影。請調暗環境，或讓後方變成深色。');
    else if (cfg.bg > d.nits / 10) add('warn', '背景偏亮，影像的暗部和深色會被沖淡。');
    if (!out.length) add('ok', '更新率、角度格數和外緣速度都在目標範圍內。');
    return out;
  }

  return { BOARD, LEDS, ledLabel, PRESETS, validInterlace, armOffset, updateTime, compute, findings };
});
