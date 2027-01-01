// 產生要送上風扇的來源影像（黑底＝看起來透明）。
const Content = (() => {
  'use strict';
  const SIZE = 512, H = SIZE / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  let image = null;

  const rotate = ([x, y, z], ax, ay) => {
    const x1 = x * Math.cos(ay) + z * Math.sin(ay), z1 = -x * Math.sin(ay) + z * Math.cos(ay);
    return [x1, y * Math.cos(ax) - z1 * Math.sin(ax), y * Math.sin(ax) + z1 * Math.cos(ax)];
  };
  const project = ([x, y, z], scale) => { const k = scale * 4 / (4 - z); return [H + x * k, H - y * k]; };
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const LIGHT = unit([-0.4, 0.7, 0.9]);

  function path(points) {
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.closePath();
  }

  // 環結的管面網格，只建一次
  const knot = (() => {
    const U = 150, V = 10, quads = [], grid = [];
    const curve = t => { const r = 0.62 + 0.27 * Math.cos(3 * t); return [r * Math.cos(2 * t), r * Math.sin(2 * t), 0.34 * Math.sin(3 * t)]; };
    for (let u = 0; u < U; u++) {
      const t = u / U * 2 * Math.PI, c = curve(t);
      const tan = unit(sub(curve(t + 0.01), c));
      const n = unit(cross(tan, [0, 0, 1])), b = cross(tan, n);
      grid.push(Array.from({ length: V }, (_, v) => {
        const a = v / V * 2 * Math.PI;
        const dir = n.map((q, i) => q * Math.cos(a) + b[i] * Math.sin(a));
        return { p: c.map((q, i) => q + dir[i] * 0.13), n: dir };
      }));
    }
    for (let u = 0; u < U; u++) for (let v = 0; v < V; v++) {
      const u2 = (u + 1) % U, v2 = (v + 1) % V;
      quads.push({ pts: [grid[u][v], grid[u2][v], grid[u2][v2], grid[u][v2]], hue: u / U * 360 });
    }
    return quads;
  })();

  const draw = {
    knot(t) {
      const ax = -0.5 + 0.25 * Math.sin(t * 0.6), ay = t * 0.8;
      knot.map(q => {
        const p = q.pts.map(o => rotate(o.p, ax, ay));
        return { p, n: rotate(q.pts[0].n, ax, ay), hue: q.hue, z: p[0][2] + p[2][2] };
      }).filter(q => q.n[2] > -0.25).sort((a, b) => a.z - b.z).forEach(q => {
        const light = Math.max(0, q.n[0] * LIGHT[0] + q.n[1] * LIGHT[1] + q.n[2] * LIGHT[2]);
        ctx.fillStyle = ctx.strokeStyle = `hsl(${q.hue} 90% ${14 + 48 * light}%)`;
        path(q.p.map(v => project(v, 205)));
        ctx.fill(); ctx.stroke();
      });
    },
    cube(t) {
      const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
      const verts = Array.from({ length: 8 }, (_, i) => rotate([(i >> 2) * 2 - 1, (i >> 1 & 1) * 2 - 1, (i & 1) * 2 - 1].map(v => v * 0.72), 0.55, t * 0.7));
      faces.forEach((f, i) => {
        const p = f.map(k => verts[k]);
        let n = unit(cross(sub(p[1], p[0]), sub(p[2], p[0])));
        const mid = p[0].map((v, k) => (v + p[2][k]) / 2);
        if (n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] < 0) n = n.map(v => -v);
        // 透視下的背面剔除：視點在 z = 4
        if (n[0] * -mid[0] + n[1] * -mid[1] + n[2] * (4 - mid[2]) <= 0) return;
        const light = Math.max(0.12, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
        path(p.map(v => project(v, 165)));
        ctx.fillStyle = `hsl(${i * 60 + 10} 85% ${10 + 38 * light}%)`;
        ctx.fill();
        ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.lineWidth = 1;
      });
    },
    text(t) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd23e'; ctx.font = '700 150px "Microsoft JhengHei", "Noto Sans TC", sans-serif';
      ctx.fillText('全息', H, 165);
      ctx.fillStyle = '#35d6ff'; ctx.font = '700 84px "Segoe UI", sans-serif';
      ctx.fillText('3D FAN', H, 300);
      ctx.fillStyle = '#fff'; ctx.font = '600 38px "Segoe UI", sans-serif';
      ctx.fillText(new Date().toLocaleTimeString('zh-TW', { hour12: false }), H, 385);
    },
    test() {
      for (let i = 0; i < 12; i++) {
        ctx.beginPath(); ctx.moveTo(H, H);
        ctx.arc(H, H, H, i * Math.PI / 6, (i + 1) * Math.PI / 6); ctx.closePath();
        ctx.fillStyle = `hsl(${i * 30} 100% 50%)`; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(H, H, H * 0.8, 0, 7); ctx.fillStyle = '#000'; ctx.fill();
      // 灰階環，檢查暗部
      for (let i = 0; i < 16; i++) {
        ctx.beginPath(); ctx.arc(H, H, H * 0.72, i * Math.PI / 8, (i + 1) * Math.PI / 8);
        ctx.lineWidth = 26; ctx.strokeStyle = `hsl(0 0% ${(i + 1) / 16 * 100}%)`; ctx.stroke();
      }
      // 放射線越往中心越密，檢查角度解析度
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      for (let i = 0; i < 48; i++) {
        const a = i * Math.PI / 24;
        ctx.beginPath(); ctx.moveTo(H + 80 * Math.cos(a), H + 80 * Math.sin(a));
        ctx.lineTo(H + 160 * Math.cos(a), H + 160 * Math.sin(a)); ctx.stroke();
      }
      ctx.lineWidth = 6;
      for (const r of [40, 62]) { ctx.beginPath(); ctx.arc(H, H, r, 0, 7); ctx.stroke(); }
      ctx.lineWidth = 1;
    },
    image() {
      if (!image) return;
      const k = SIZE / Math.min(image.width, image.height);
      ctx.drawImage(image, H - image.width * k / 2, H - image.height * k / 2, image.width * k, image.height * k);
    },
  };

  return {
    canvas,
    render(kind, t) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, SIZE, SIZE);
      draw[kind](t);
    },
    async load(file) { image = await createImageBitmap(file); },
  };
})();
