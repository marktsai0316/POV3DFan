(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cfg = { ...SimCore.PRESETS.rec, comp: true };
  const ui = { view: calm ? 'steady' : 'eye', content: 'knot', slow: 100, bg: 'none', lum: 13 };
  let d = SimCore.compute(cfg);

  // ---------- WebGL ----------
  const canvas = $('gl');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) { $('caption').textContent = '這個瀏覽器不支援 WebGL2，無法顯示模擬畫面。'; }

  const VERT = `#version 300 es
  void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`;

  // 每個像素解析計算「最近一次被哪支臂的哪顆 LED 掃過」，不靠累加影格，
  // 所以結果不受螢幕更新率影響。
  const FRAG = `#version 300 es
  precision highp float;
  const float TAU = 6.28318530718;
  uniform sampler2D uImg;
  uniform float uPx, uR, uHub, uPitch, uAp, uSlices, uT, uOmega, uRotor, uWindow, uEye, uGain, uPwm, uPwmPhase, uLod;
  uniform int uN, uArms, uMode;      // uMode 0 人眼、1 攝影機、2 長曝光、3 原圖
  uniform float uOff[6];
  uniform sampler2D uBg;
  uniform float uBgLum, uView, uArmW, uBoard, uBoardR;  // 背景亮度以畫面白色的線性值表示，0 代表沒有背景
  uniform bool uComp;
  out vec4 o;

  vec3 toLin(vec3 c){ return pow(c, vec3(2.2)); }
  vec3 src(float th, float r, float lod){
    vec2 uv = 0.5 + 0.5 * r / uR * vec2(cos(th), -sin(th));
    return toLin(textureLod(uImg, uv, lod).rgb);
  }
  // 週期性指數衰減的累積積分，長期平均為 1
  float G(float x){
    float n = floor(x / uT), y = x - n * uT;
    return n * uT + uT * (1.0 - exp(-y / uEye)) / (1.0 - exp(-uT / uEye));
  }
  // PWM 方波在 [x, x+len] 週期內的平均值
  vec3 pwmInt(float x, vec3 v){ return floor(x) * v + min(vec3(fract(x)), v); }

  vec3 light(vec2 p){
    float r = length(p), th = atan(p.y, p.x);
    if (r > uR || r < 1.0) return vec3(0);
    float slice = TAU / uSlices;
    vec3 sum = vec3(0);
    for (int a = 0; a < uArms; a++){
      float r0 = uR - uAp * 0.5 - uOff[a] * uPitch;
      float i = clamp(floor((r0 - r) / uPitch + 0.5), 0.0, float(uN - 1));
      float ri = r0 - i * uPitch, h = uAp * 0.5, dr = r - ri;
      if (abs(dr) >= h) continue;
      float w = 2.0 * sqrt(h * h - dr * dr) / r;          // 圓形發光面掃過此點的角寬
      float phi = float(a) * TAU / float(uArms);
      float dt = mod(uRotor + phi - th, TAU) / uOmega;    // 距離上次掃過的時間
      vec3 c = vec3(0);
      const int K = 5;
      for (int j = 0; j < K; j++){
        float al = th + w * ((float(j) + 0.5) / float(K) - 0.5);
        float k = floor((al - phi) / slice);
        vec3 v = src((k + 0.5) * slice + phi, ri, uLod);
        if (uComp) v *= ri / uR;
        if (uMode != 2){
          float x = uPwmPhase - dt * uPwm + (al - th) / uOmega * uPwm;
          float len = max(w / float(K) / uOmega * uPwm, 1e-3);
          v = (pwmInt(x + len * 0.5, v) - pwmInt(x - len * 0.5, v)) / len;
        }
        c += v / float(K);
      }
      float ripple = 1.0;
      if (uMode != 2) ripple = (G(dt) - G(dt - uWindow)) / uWindow;
      sum += c * w / TAU * ripple;
    }
    return sum;
  }

  void main(){
    vec2 p = (gl_FragCoord.xy / uPx - 0.5) * 2.0 * uR * uView;
    vec3 c = vec3(0);
    if (uMode == 3) {
      float r = length(p);
      if (r < uR) c = src(atan(p.y, p.x), r, 0.0);
    } else {
      float s = 2.0 * uR * uView / uPx * 0.25;
      c = 0.25 * (light(p + s * vec2(1, .4)) + light(p + s * vec2(-.4, 1)) + light(p + s * vec2(-1, -.4)) + light(p + s * vec2(.4, -1)));
      c *= uGain;
      if (uMode == 1) {
        for (int a = 0; a < uArms; a++){
          float an = uRotor + float(a) * TAU / float(uArms);
          vec2 e = vec2(cos(an), sin(an));
          float along = dot(p, e), side = abs(dot(p, vec2(-e.y, e.x)));
          if (along > 0.0 && along < uR && side < 3.0) c += 0.035;
        }
        if (length(p) < uHub - 2.0) c += 0.05;
      }
      if (uBgLum > 0.0) {
        // 光只會相加：沒發光的地方透出背景，再扣掉燈臂和圓心擋住的部分
        vec2 uv = gl_FragCoord.xy / uPx;
        vec3 b = toLin(texture(uBg, vec2(uv.x, 1.0 - uv.y)).rgb) * uBgLum;
        if (max(abs(p.x), abs(p.y)) < uBoard) b = vec3(uBoardR * uBgLum);
        float r = length(p);
        if (r < uHub - 2.0) b = vec3(0.003);
        else if (r < uR) {
          if (uMode == 1) {
            for (int a = 0; a < uArms; a++){
              float an = uRotor + float(a) * TAU / float(uArms);
              vec2 e = vec2(cos(an), sin(an));
              if (dot(p, e) > 0.0 && abs(dot(p, vec2(-e.y, e.x))) < uArmW * 0.5) b = vec3(0);
            }
          } else b *= max(0.0, 1.0 - float(uArms) * uArmW / (TAU * r));
        }
        c += b;
      }
    }
    o = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), 1);
  }`;

  let prog, U = {};
  if (gl) {
    const sh = (type, text) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    U = new Proxy({}, { get: (c, k) => c[k] ??= gl.getUniformLocation(prog, k) });
    gl.bindVertexArray(gl.createVertexArray());
    // 貼圖單元 1 放背景，0 放每個影格更新的影像
    for (const unit of [gl.TEXTURE1, gl.TEXTURE0]) {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.uniform1i(U.uBg, 1);
  }

  const envLum = () => 10 ** (ui.lum / 10);  // 環境中白色處的亮度 cd/m²

  function setBackground(kind) {
    ui.bg = kind;
    if (gl && kind !== 'none') {
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, Content.background(kind));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.activeTexture(gl.TEXTURE0);
    }
    refresh();
  }

  const EYE_TAU = 0.035;
  // 高速攝影的光跡衰減時間（秒）。放得越慢，光跡越短，才看得到單顆 LED 換色
  const CAM_TAU = { 10: 0.003, 30: 0.003, 100: 0.003, 300: 0.0015, 1000: 0.0005 };
  let simT = 0, last = performance.now();

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const cam = ui.view === 'cam';
    const step = cam ? dt / ui.slow : dt, camTau = CAM_TAU[ui.slow];
    simT += step;

    // 慢動作只放慢旋轉，影像內容維持正常速度，否則看起來像停住
    Content.render(ui.content, calm ? 0.6 : now / 1000);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, Content.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);

    const px = Math.min(1200, Math.round(canvas.clientWidth * devicePixelRatio)) || 600;
    if (canvas.width !== px) { canvas.width = canvas.height = px; }
    gl.viewport(0, 0, px, px);

    const f = (k, v) => gl.uniform1f(U[k], v);
    f('uPx', px); f('uR', d.R); f('uHub', d.hub); f('uPitch', d.led.pitch); f('uAp', d.led.aperture);
    f('uSlices', d.slices); f('uT', d.T); f('uOmega', d.omega);
    f('uRotor', (simT / d.T % 1) * 2 * Math.PI);
    f('uPwm', d.led.pwm); f('uPwmPhase', simT * d.led.pwm % 1);
    // 人眼模式取兩個影格的平均，減少和螢幕更新率產生的假閃爍
    f('uWindow', cam ? Math.max(step, Math.min(d.T * 0.004, camTau / 5)) : 1 / 30);
    f('uEye', cam ? camTau : EYE_TAU);
    f('uGain', 0.75 / d.rimCoverage * (cam ? 3 * camTau / d.T : 1));
    f('uLod', Math.max(0, Math.log2(d.ringPitch / (2 * d.R / Content.canvas.width))));
    // 影像的白色在畫面上是 0.75，對應 d.nits，背景照同一比例換算。有背景時視野拉遠，看得到四周
    const shown = ui.bg !== 'none' && ui.view !== 'source', board = ui.bg === 'board';
    f('uBgLum', shown ? 0.75 * envLum() / d.nits : 0); f('uView', !shown ? 1.03 : board ? 1.6 : 1.25);
    f('uBoard', board ? d.R + SimCore.BOARD.margin : 0); f('uBoardR', SimCore.BOARD.reflect); f('uArmW', d.armWidth);
    gl.uniform1i(U.uN, d.perArm); gl.uniform1i(U.uArms, cfg.arms);
    gl.uniform1i(U.uMode, { eye: 0, cam: 1, steady: 2, source: 3 }[ui.view]);
    gl.uniform1i(U.uComp, cfg.comp ? 1 : 0);
    gl.uniform1fv(U.uOff, [0, 1, 2, 3, 4, 5].map(a => SimCore.armOffset(a, d.interlace)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  }

  // ---------- 介面 ----------
  const form = $('form');
  const CAPTIONS = {
    eye: '殘影疊加後的即時畫面，包含閃爍和亮度調變。',
    steady: '排除閃爍，只看同心圓間距和角度格數造成的清晰度。',
    source: '送進風扇之前的影像，供對照。',
  };
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };

  for (const [k, v] of Object.entries(SimCore.LEDS)) form.elements.led.append(new Option(SimCore.ledLabel(v), k));

  function refresh() {
    for (const o of form.elements.interlace.options) o.disabled = !SimCore.validInterlace(cfg.arms, +o.value);
    // 臂數改變後不能用的倍數，降到仍可用的最大值
    while (!SimCore.validInterlace(cfg.arms, cfg.interlace)) cfg.interlace--;
    const env = envLum(), board = ui.bg === 'board';
    cfg.bg = ui.bg === 'none' ? 0 : env * (board ? SimCore.BOARD.reflect : 1);
    d = SimCore.compute(cfg);

    for (const k of ['led', 'arms', 'interlace', 'rpm', 'diameter', 'hub', 'slices', 'mhz', 'lines']) form.elements[k].value = cfg[k];
    form.elements.comp.checked = cfg.comp;
    form.elements.mhz.disabled = !d.led.clocked;
    const out = (k, t) => { form.querySelector(`output[for=${k}]`).textContent = t; };
    out('rpm', `${cfg.rpm} RPM`); out('diameter', `${cfg.diameter / 10} cm`); out('hub', `${cfg.hub} mm`);
    out('slices', d.capped ? `${cfg.slices}，實際 ${d.slices}` : cfg.slices);

    $('findings').replaceChildren(...SimCore.findings(cfg, d).map(x => el('p', x.text, x.level)));
    const rows = [
      ['更新率', `${d.ringHz.toFixed(1)} Hz`],
      ['同心圓', `${d.rings} 圈，間距 ${d.ringPitch.toFixed(2)} mm`],
      ['LED', `每臂 ${d.perArm}，共 ${d.total} 顆`],
      ['中心黑洞直徑', `${d.holeDiameter.toFixed(0)} mm`],
      ['每圈格數上限', `${d.maxSlices}`],
      ['單次傳輸', `${(d.tUpdate * 1e6).toFixed(0)} µs`],
      ['最外圈每格', `${d.tipArc.toFixed(1)} mm`],
      ['燈臂擋住背景', `${(d.blocked * 100).toFixed(0)}%`],
      ['LED 電流', `峰值 ${d.peakA.toFixed(1)} A`],
      ['亮度（粗估）', `${Math.round(d.nits / 10) * 10} cd/m²`],
      ['外緣速度', `${d.tipSpeed.toFixed(1)} m/s`],
      ['外緣離心加速度', `${d.tipG.toFixed(0)} g`],
      ['外緣每差 1 g', `${d.forcePerGram.toFixed(1)} N 晃動力`],
      ['風阻（粗估）', `${d.dragW.toFixed(1)} W`],
    ];
    $('stats').replaceChildren(...rows.map(([k, v]) => { const x = el('div'); x.append(el('dt', k), el('dd', v)); return x; }));

    for (const g of ['view', 'content', 'slow', 'bg'])
      for (const b of $(g).querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === String(ui[g]));
    $('slow').hidden = ui.view !== 'cam';
    $('word').hidden = ui.content !== 'word';
    $('ring').hidden = ui.content !== 'ring';
    $('lum').hidden = ui.bg === 'none';
    const place = [[3, '暗室'], [30, '夜間室內'], [100, '明亮室內'], [300, '窗邊'], [Infinity, '戶外']].find(x => env <= x[0])[1];
    $('lum').querySelector('output').textContent = board
      ? `約${place}，黑板 ${cfg.bg.toFixed(cfg.bg < 10 ? 1 : 0)} cd/m²`
      : `${env.toFixed(0)} cd/m²，約${place}`;
    const secs = d.T * ui.slow;
    if (gl) $('caption').textContent = ui.view === 'cam'
      ? `時間放慢 ${ui.slow} 倍。實際轉一圈 ${(d.T * 1000).toFixed(0)} ms，這裡要 ${secs < 10 ? secs.toFixed(1) : secs.toFixed(0)} 秒。影像動畫維持正常速度。`
      : CAPTIONS[ui.view];
  }

  form.addEventListener('input', e => {
    const { name, value, checked, type } = e.target;
    cfg[name] = type === 'checkbox' ? checked : name === 'led' ? value : +value;
    refresh();
  });
  form.addEventListener('submit', e => e.preventDefault());
  $('view').addEventListener('click', e => { const v = e.target.dataset.v; if (v) { ui.view = v; refresh(); } });
  $('slow').addEventListener('click', e => { const v = e.target.dataset.v; if (v) { ui.slow = +v; refresh(); } });
  $('content').addEventListener('click', e => {
    const v = e.target.dataset.v;
    if (v === 'image') $('file').click();
    else if (v) { ui.content = v; refresh(); }
  });
  $('bg').addEventListener('click', e => {
    const v = e.target.dataset.v;
    if (v === 'photo') $('bgfile').click();
    else if (v) setBackground(v);
  });
  $('lum').addEventListener('input', e => { ui.lum = +e.target.value; refresh(); });
  $('bgfile').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { await Content.loadBackground(file); setBackground('photo'); }
    catch { $('caption').textContent = `無法讀取「${file.name}」，請改用 PNG、JPG 或 WebP。`; }
  });
  $('word').addEventListener('input', e => Content.setWord(e.target.value));
  $('ring').addEventListener('input', e => Content.setRing(e.target.value));
  $('file').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { await Content.load(file); ui.content = 'image'; refresh(); }
    catch { $('caption').textContent = `無法讀取「${file.name}」，請改用 PNG、JPG 或 WebP。`; }
  });

  for (const p of Object.values(SimCore.PRESETS)) {
    const x = SimCore.compute(p), tr = el('tr'), b = el('button', '套用'), td = el('td');
    b.type = 'button';
    b.setAttribute('aria-label', `套用${p.name}`);
    b.addEventListener('click', () => { const { name, ...rest } = p; Object.assign(cfg, rest); refresh(); });
    td.append(b);
    tr.append(...[p.name, `${SimCore.ledLabel(x.led)}，${p.arms} 臂，${p.rpm} RPM`, x.total, x.rings, x.slices, `${x.ringHz.toFixed(0)} Hz`, `${Math.round(x.nits / 10) * 10} cd/m²`, `${x.peakA.toFixed(1)} A`].map(t => el('td', t)), td);
    $('presets').append(tr);
  }

  refresh();
  if (gl) requestAnimationFrame(frame);
})();
