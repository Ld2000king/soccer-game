/* soccer-render-kit.js — reference renderer for the SOCCER GAME look.
 * Canvas 2D, no dependencies. Draws a full "situation" (moment) frame:
 * striped chalky pitch, stands + ad boards, 3D-ish goals with diamond net,
 * chunky big-head players with drop shadows, ball, indicators, scoreboard HUD
 * and slanted caption banner.
 *
 * World units are METRES. Pitch is 68 (x, width) by 105 (y, length).
 * y = 0 is the TOP goal line (the goal the "you" team attacks by default),
 * y = 105 is the bottom goal line.
 *
 * Usage:
 *   const r = SoccerKit.createRenderer(canvas);          // handles DPR
 *   r.render(situation, timeSeconds);                    // call every frame
 * See SKILL.md for the situation schema.
 * In this project: js/situation.js builds the situations and drives the animation.
 */
(function (global) {
  'use strict';

  const PITCH = { W: 68, L: 105 };

  const PAL = {
    grassA: '#5b853e',
    grassB: '#507837',
    grassEdge: '#4f7a37',
    line: 'rgba(255,255,255,0.94)',
    shadow: 'rgba(0,25,0,0.34)',
    standStep: ['#8a8e9d', '#777b8c'],
    skin: ['#f2caa4', '#e3a97f', '#c0864f', '#8a5530', '#4f2f1c'],
    hair: ['#f4d56e', '#d08a2e', '#6a4424', '#1e1611', '#b8452c', '#2a2a2a'],
    outline: 'rgba(0,0,0,0.45)',
  };

  // Default kits — saturated, flat, instantly readable from above.
  const KITS = {
    red:    { shirt: '#e0241c', shorts: '#e0241c', socks: '#e0241c', trim: '#ffffff', stripe: '#f5d000' },
    blue:   { shirt: '#1f3fd1', shorts: '#ffffff', socks: '#1f3fd1', trim: '#ffffff', stripe: '#ffffff' },
    yellow: { shirt: '#f2d21b', shorts: '#ffffff', socks: '#f2d21b', trim: '#1a1a1a', stripe: '#1a1a1a' },
    white:  { shirt: '#f4f4f4', shorts: '#1a1a1a', socks: '#f4f4f4', trim: '#1a1a1a', stripe: '#1a1a1a' },
    green:  { shirt: '#1e9e3a', shorts: '#ffffff', socks: '#1e9e3a', trim: '#ffffff', stripe: '#ffffff' },
    black:  { shirt: '#1d1d22', shorts: '#1d1d22', socks: '#1d1d22', trim: '#e8c23a', stripe: '#e8c23a' },
    keeper: { shirt: '#9fe07a', shorts: '#2f6b2a', socks: '#9fe07a', trim: '#2f6b2a', stripe: '#2f6b2a' },
  };

  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shade(hex, amt) {
    // amt -1..1 : darken / lighten
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const f = amt < 0 ? 0 : 255, p = Math.abs(amt);
    r = Math.round((f - r) * p + r); g = Math.round((f - g) * p + g); b = Math.round((f - b) * p + b);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function mix(a, b, k) { // blend hex colour a toward b by k (0..1)
    const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16), c = (sh) => Math.round(((A >> sh) & 255) * (1 - k) + ((B >> sh) & 255) * k);
    return '#' + ((1 << 24) + (c(16) << 16) + (c(8) << 8) + c(0)).toString(16).slice(1);
  }

  // ---------- camera ----------
  // A broadcast camera above and behind the play, in true perspective. (cam.x, cam.y) is the
  // point on the grass it looks at, `zoom` the pixels per metre there, `tilt` the sine of the
  // angle it looks down at: 1 is straight down, lower sees more of the players and the stands.
  // "Turned" ground coordinates: rx to the right of the screen, ry toward the viewer.
  function makeCamera(W, H, cam) {
    const rot = ((cam.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const s = cam.zoom || 16, tilt = cam.tilt || 0.56, up = Math.sqrt(1 - tilt * tilt);
    const D = (1.75 * W) / s;           // metres from the camera to the point it looks at
    const cx = cam.x, cy = cam.y;
    const oy = H * (cam.screenY != null ? cam.screenY : 0.5); // where that point sits on screen
    const turn = (x, y) => ({ rx: (x - cx) * cos - (y - cy) * sin, ry: (x - cx) * sin + (y - cy) * cos });
    function projT(rx, ry, z) {
      const k = (s * D) / Math.max(1.5, D - ry * up - (z || 0) * tilt);
      return { x: W / 2 + rx * k, y: oy + (ry * tilt - (z || 0) * up) * k, s: k }; // s: pixels per metre right there
    }
    const proj = (x, y, z) => { const q = turn(x, y); return projT(q.rx, q.ry, z); };
    // a screen row → how far toward the viewer the grass there is
    const rowT = (py) => { const v = (py - oy) / s, d = D * tilt + v * up; return d > 0.02 * D ? (v * D) / d : -Infinity; };
    // screen point → ground point, the inverse of proj at z = 0 (rows above the horizon count as the far distance)
    function unproj(px, py) {
      const ry = Math.max(-400, rowT(py)), rx = (px - W / 2) / projT(0, ry, 0).s;
      return { x: cx + rx * cos + ry * sin, y: cy - rx * sin + ry * cos };
    }
    // canvas units become metres on the grass around (x, y), with (x, y) as the origin
    function groundTransform(ctx, dpr, x, y) {
      const o = proj(x, y), e = 0.05, a = proj(x + e, y), b = proj(x, y + e), m = dpr / e;
      ctx.setTransform((a.x - o.x) * m, (a.y - o.y) * m, (b.x - o.x) * m, (b.y - o.y) * m, o.x * dpr, o.y * dpr);
    }
    const near = Math.min(rowT(H) + 3, (D * 0.9) / up); // nothing closer than this can be drawn
    const eye = { x: cx + D * up * sin, y: cy + D * up * cos };
    return { s, tilt, up, elev: Math.asin(tilt), rot, cos, sin, cx, cy, near, eye, horizon: oy - (D * tilt / up) * s, turn, projT, proj, rowT, unproj, groundTransform, W, H };
  }

  // ---------- static textures ----------
  function makeNoisePattern(ctx) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), r = rng(7);
    for (let i = 0; i < 160; i++) {
      const light = r() < 0.5;
      g.fillStyle = light ? `rgba(190,255,140,${0.05 + r() * 0.09})` : `rgba(10,60,0,${0.06 + r() * 0.12})`;
      g.fillRect(r() * 128, r() * 128, 1 + r() * 1.5, 1 + r() * 2.5);
    }
    return ctx.createPattern(c, 'repeat');
  }

  // A block of seats full of fans, front row at the bottom, tiled along the stands.
  const SEAT = { ppm: 16, len: 48, deep: 24 };
  function makeCrowdTile(home, away) {
    const c = document.createElement('canvas');
    c.width = SEAT.len * SEAT.ppm; c.height = SEAT.deep * SEAT.ppm;
    const g = c.getContext('2d'), r = rng(42), rows = 24, w = 0.8;
    g.scale(SEAT.ppm, SEAT.ppm);
    const colours = [home.shirt, home.shirt, home.shirt, away.shirt, '#ffffff', home.shorts || '#ffffff'];
    for (let i = 0; i < rows; i++) {
      g.fillStyle = PAL.standStep[i % 2]; g.fillRect(0, i, SEAT.len, 1);
      for (let x = (i % 2) * 0.4; x < SEAT.len; x += w) {
        if (x > 22.6 && x < 24.4) continue;                 // an aisle
        if (r() > 0.9) continue;
        const dy = r() * 0.14;
        g.fillStyle = colours[(r() * colours.length) | 0]; g.fillRect(x + 0.08, i + 0.4 + dy, 0.64, 0.6);
        g.fillStyle = PAL.skin[(r() * PAL.skin.length) | 0]; g.fillRect(x + 0.22, i + 0.06 + dy, 0.36, 0.38);
      }
      g.fillStyle = 'rgba(15,20,40,' + (0.16 * (1 - i / rows)).toFixed(3) + ')'; g.fillRect(0, i, SEAT.len, 1);  // shade under the roof
    }
    return c;
  }

  // ---------- pitch ----------
  // Adds a ground polygon (world points) to the path, cut off where it would pass the camera.
  function groundPath(ctx, cam, pts) {
    const q = pts.map((p) => cam.turn(p[0], p[1])), out = [];
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length], ia = a.ry <= cam.near, ib = b.ry <= cam.near;
      if (ia) out.push(a);
      if (ia !== ib) { const k = (cam.near - a.ry) / (b.ry - a.ry); out.push({ rx: a.rx + (b.rx - a.rx) * k, ry: cam.near }); }
    }
    if (out.length < 3) return;
    out.forEach((p, i) => { const o = cam.projT(p.rx, p.ry, 0); if (i) ctx.lineTo(o.x, o.y); else ctx.moveTo(o.x, o.y); });
    ctx.closePath();
  }

  function drawGround(ctx, cam, dpr, st, sit) {
    const { W, H } = cam;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // sky down to the foot of the farthest stand, which covers the seam
    const farT = Math.min(...[[0, 0], [PITCH.W, 0], [0, PITCH.L], [PITCH.W, PITCH.L]].map((c) => cam.turn(c[0], c[1]).ry)) - 9;
    const ground = cam.projT(0, farT, 0).y;
    const sky = ctx.createLinearGradient(0, Math.min(0, ground - H * 0.5), 0, Math.max(60, ground));
    sky.addColorStop(0, '#5f93bd'); sky.addColorStop(1, '#b9cdd8');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = PAL.grassEdge;
    ctx.fillRect(0, Math.max(0, ground), W, H);

    // mowing stripes (across the pitch, every 5.25 m), extending past the lines like a real stadium
    for (let i = -2; i < 22; i++) {
      ctx.fillStyle = i % 2 ? PAL.grassA : PAL.grassB;
      const a = i * 5.25, b = a + 5.3;
      ctx.beginPath(); groundPath(ctx, cam, [[-7, a], [PITCH.W + 7, a], [PITCH.W + 7, b], [-7, b]]); ctx.fill();
    }
    // worn patches: goal mouths, penalty spots, centre
    const worn = [[34, 3, 7, 0.28], [34, 11, 3, 0.22], [34, 102, 7, 0.28], [34, 94, 3, 0.22], [34, 52.5, 5, 0.14]];
    for (const [x, y, rad, a] of worn) {
      if (cam.turn(x, y).ry + rad > cam.near) continue;
      cam.groundTransform(ctx, dpr, x, y);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
      g.addColorStop(0, `rgba(220,235,170,${a})`);
      g.addColorStop(1, 'rgba(220,235,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.fill();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // grass grain, in bands two metres deep that shrink with distance and stay put on the pitch
    const band = 2, tex = 14, off = cam.cx * cam.sin + cam.cy * cam.cos, o0 = cam.turn(0, 0).rx;
    ctx.fillStyle = st.noise; ctx.globalAlpha = 0.9;
    for (let i = Math.floor((cam.near + off) / band); i > -200; i--) {
      const a = cam.projT(0, i * band - off, 0), b = cam.projT(0, (i + 1) * band - off, 0);
      if (b.y < 0 || a.y < ground) break;
      if (a.y > H) continue;
      const kx = a.s / tex, ky = (b.y - a.y) / (band * tex);
      st.noise.setTransform(new DOMMatrix([kx, 0, 0, ky, W / 2 + o0 * a.s, a.y - i * band * tex * ky]));
      ctx.fillRect(0, a.y, W, b.y - a.y);
    }
    st.noise.setTransform(new DOMMatrix());
    ctx.globalAlpha = 1;

    drawLines(ctx, cam);
    // back sides first, so the side stands close the corners in front of them
    const sides = [
      { o: [0, 0], u: [1, 0], n: [0, -1], len: PITCH.W }, { o: [PITCH.W, PITCH.L], u: [-1, 0], n: [0, 1], len: PITCH.W },
      { o: [0, PITCH.L], u: [0, -1], n: [-1, 0], len: PITCH.L }, { o: [PITCH.W, 0], u: [0, 1], n: [1, 0], len: PITCH.L },
    ].map((q) => ({ ...q, far: cam.turn(q.n[0] * 1e3, q.n[1] * 1e3).ry })).sort((a, b) => a.far - b.far);
    for (const q of sides) drawStand(ctx, cam, dpr, st, q);
    for (const q of sides) drawBoards(ctx, cam, dpr, sit, q);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawLines(ctx, cam) {
    const W = PITCH.W, L = PITCH.L, w = 0.085;       // half a line's width
    ctx.fillStyle = PAL.line;
    const bar = (x0, y0, x1, y1) => { ctx.beginPath(); groundPath(ctx, cam, [[x0 - w, y0 - w], [x1 + w, y0 - w], [x1 + w, y1 + w], [x0 - w, y1 + w]]); ctx.fill(); };
    const arc = (x, y, r, a0, a1) => {
      const n = Math.max(8, Math.ceil(r * (a1 - a0) * 2)), at = (i, q) => { const a = a0 + (a1 - a0) * i / n; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; };
      ctx.beginPath();
      for (let i = 0; i < n; i++) groundPath(ctx, cam, [at(i, r - w), at(i, r + w), at(i + 1.04, r + w), at(i + 1.04, r - w)]);
      ctx.fill();
    };
    const dot = (x, y, r) => { ctx.beginPath(); groundPath(ctx, cam, Array.from({ length: 14 }, (_, i) => [x + Math.cos(i / 14 * Math.PI * 2) * r, y + Math.sin(i / 14 * Math.PI * 2) * r])); ctx.fill(); };
    const box = (x0, y0, x1, y1) => { bar(x0, y0, x1, y0); bar(x0, y1, x1, y1); bar(x0, y0, x0, y1); bar(x1, y0, x1, y1); };
    box(0, 0, W, L);
    bar(0, L / 2, W, L / 2);
    arc(W / 2, L / 2, 9.15, 0, Math.PI * 2);
    dot(W / 2, L / 2, 0.3);
    const a = Math.asin((16.5 - 11) / 9.15);
    for (const top of [true, false]) {
      const Y = (d) => top ? d : L - d;
      for (const [bw, d] of [[40.32, 16.5], [18.32, 5.5]]) box((W - bw) / 2, Math.min(Y(0), Y(d)), (W + bw) / 2, Math.max(Y(0), Y(d)));
      dot(W / 2, Y(11), 0.25);
      if (top) arc(W / 2, 11, 9.15, a, Math.PI - a); else arc(W / 2, L - 11, 9.15, Math.PI + a, Math.PI * 2 - a);
    }
    [[0, 0], [W, 0], [W, L], [0, L]].forEach(([x, y], i) => arc(x, y, 1, i * Math.PI / 2, (i + 1) * Math.PI / 2));
  }

  // ---------- around the pitch ----------
  // A side is { o: corner, u: direction along it, n: outward direction, len }.
  // at(along, out, height) → screen point; null when it is too close to the camera to draw.
  function sideAt(cam, q) {
    return (a, d, z) => { const t = cam.turn(q.o[0] + q.u[0] * a + q.n[0] * d, q.o[1] + q.u[1] * a + q.n[1] * d); return t.ry > cam.near ? null : cam.projT(t.rx, t.ry, z); };
  }
  // is the camera on the pitch side of a line `d` metres out?
  const faces = (cam, q, d) => (cam.eye.x - q.o[0]) * q.n[0] + (cam.eye.y - q.o[1]) * q.n[1] < d;
  const visible = (cam, p) => p.every(Boolean) && Math.max(...p.map((v) => v.x)) > 0 && Math.min(...p.map((v) => v.x)) < cam.W && Math.max(...p.map((v) => v.y)) > 0 && Math.min(...p.map((v) => v.y)) < cam.H;

  const STAND = { from: 7.5, wall: 1.3, deep: 24, out: 0.86, rise: 0.56 }; // metres out and up per metre of seating
  function drawStand(ctx, cam, dpr, st, q) {
    if (!faces(cam, q, STAND.from)) return;
    const at = sideAt(cam, q), seat = (a, v) => at(a, STAND.from + v * STAND.out, STAND.wall + v * STAND.rise);
    const u = 6, dv = 6, P = SEAT.ppm, from = -30, to = q.len + 30;
    for (let a = from; a < to; a += u) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const wall = [at(a, STAND.from, 0), at(a + u + 0.1, STAND.from, 0), at(a + u + 0.1, STAND.from, STAND.wall), at(a, STAND.from, STAND.wall)];
      if (visible(cam, wall)) { ctx.fillStyle = INK; poly(ctx, wall); ctx.fill(); }
      const roof = [seat(a, STAND.deep), seat(a + u + 0.1, STAND.deep)];
      if (roof.every(Boolean)) { const h = roof[0].s * 0.9; ctx.fillStyle = '#e9edf2'; poly(ctx, [...roof, { x: roof[1].x, y: roof[1].y - h }, { x: roof[0].x, y: roof[0].y - h }]); ctx.fill(); }
      for (let v = STAND.deep - dv; v >= 0; v -= dv) {
        const p = [seat(a, v + dv), seat(a + u, v + dv), seat(a + u, v), seat(a, v)];  // back left, back right, front right, front left
        if (!visible(cam, p)) continue;
        // the block as a parallelogram through its middle, a touch oversized to hide the seams
        const ax = (p[1].x - p[0].x + p[2].x - p[3].x) / 2, ay = (p[1].y - p[0].y + p[2].y - p[3].y) / 2;
        const bx = (p[3].x - p[0].x + p[2].x - p[1].x) / 2, by = (p[3].y - p[0].y + p[2].y - p[1].y) / 2;
        const mx = (p[0].x + p[1].x + p[2].x + p[3].x) / 4, my = (p[0].y + p[1].y + p[2].y + p[3].y) / 4;
        ctx.setTransform(ax * dpr, ay * dpr, bx * dpr, by * dpr, mx * dpr, my * dpr);
        ctx.drawImage(st.crowd, ((((a - from) % SEAT.len) + SEAT.len) % SEAT.len) * P, (SEAT.deep - v - dv) * P, u * P, dv * P, -0.515, -0.515, 1.03, 1.03);
      }
    }
  }

  // Advertising boards: standing panels just outside the lines, facing the pitch.
  function drawBoards(ctx, cam, dpr, sit, q) {
    const gap = 4.2, seg = 9, h = 1.15;
    if (!faces(cam, q, gap)) return;
    const texts = sit.boards || ['SOCCER', 'NEW SEASON', 'SOCCER', 'MATCHDAY'];
    const cols = ['#c4482f', '#2b4c86', '#c4482f', '#1f2740'], at = sideAt(cam, q);
    for (let a = -5, k = 0; a < q.len + 5; a += seg, k++) {
      const p = [at(a, gap, 0), at(a + seg, gap, 0), at(a + seg, gap, h), at(a, gap, h)];
      if (!visible(cam, p)) continue;
      const lerp = (m, n, v) => ({ x: m.x + (n.x - m.x) * v, y: m.y + (n.y - m.y) * v });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = 'rgba(0,30,0,.25)'; poly(ctx, [p[0], p[1], { x: p[1].x + 4, y: p[1].y + 4 }, { x: p[0].x + 4, y: p[0].y + 4 }]); ctx.fill();
      ctx.fillStyle = cols[k % cols.length]; poly(ctx, p); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; poly(ctx, [lerp(p[3], p[0], 0.35), lerp(p[2], p[1], 0.35), p[2], p[3]]); ctx.fill();
      const c = at(a + seg / 2, gap, h / 2), c1 = at(a + seg / 2 + 0.5, gap, h / 2), c2 = at(a + seg / 2, gap, h / 2 - 0.5);
      if (!c || !c1 || !c2) continue;
      const f = c1.x < c.x ? -2 : 2;
      ctx.setTransform((c1.x - c.x) * f * dpr, (c1.y - c.y) * f * dpr, (c2.x - c.x) * 2 * dpr, (c2.y - c.y) * 2 * dpr, c.x * dpr, c.y * dpr);
      ctx.scale(0.01, 0.01);           // tiny font sizes are unreliable, so set the text in centimetres
      ctx.font = '900 78px Rubik, "Arial Black", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
      ctx.fillStyle = '#fff'; ctx.fillText(texts[k % texts.length], 0, 5);
    }
  }

  // ---------- goals ----------
  function drawGoal(ctx, cam, top, t, ripple) {
    const W = 7.32, Hh = 2.44, D = 2.1;
    const x0 = PITCH.W / 2 - W / 2, x1 = PITCH.W / 2 + W / 2;
    const yl = top ? 0 : PITCH.L, yb = top ? -D : PITCH.L + D;
    if (cam.turn(PITCH.W / 2, yb).ry > cam.near) return;
    const P = (x, y, z) => cam.proj(x, y, z), gs = P(PITCH.W / 2, yl, 0).s;
    // net shadow on grass
    const sh = [P(x0 + 0.6, yl), P(x1 + 0.6, yl), P(x1 + 1.6, yb + (top ? 0.8 : -0.8)), P(x0 + 1.6, yb + (top ? 0.8 : -0.8))];
    ctx.fillStyle = 'rgba(0,30,0,0.22)';
    poly(ctx, sh); ctx.fill();

    const rip = ripple ? Math.sin(t * 18) * ripple : 0;
    const back = (x, z) => [x, yb + (top ? -rip : rip) * (1 - Math.abs(x - PITCH.W / 2) / 4), z];
    ctx.strokeStyle = 'rgba(255,255,255,0.62)';
    ctx.lineWidth = 1;
    // faces: back, roof, left, right  (each: 4 corners in 3D)
    const faces = [
      [back(x0, 0), back(x1, 0), back(x1, Hh * 0.9), back(x0, Hh * 0.9)],
      [[x0, yl, Hh], [x1, yl, Hh], back(x1, Hh * 0.9), back(x0, Hh * 0.9)],
      [[x0, yl, 0], back(x0, 0), back(x0, Hh * 0.9), [x0, yl, Hh]],
      [[x1, yl, 0], back(x1, 0), back(x1, Hh * 0.9), [x1, yl, Hh]],
    ];
    for (const f of faces) {
      const q = f.map((p) => P(p[0], p[1], p[2]));
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      poly(ctx, q); ctx.fill();
      diamondMesh(ctx, q, 14);
    }
    // frame: posts + crossbar with a dark underside
    const pts = [P(x0, yl, 0), P(x0, yl, Hh), P(x1, yl, Hh), P(x1, yl, 0)];
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = gs * 0.2;
    ctx.beginPath(); ctx.moveTo(pts[0].x + 1.5, pts[0].y + 1); for (const p of pts.slice(1)) ctx.lineTo(p.x + 1.5, p.y + 1); ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, gs * 0.15);
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y); ctx.stroke();
  }
  function poly(ctx, q) { ctx.beginPath(); ctx.moveTo(q[0].x, q[0].y); for (const p of q.slice(1)) ctx.lineTo(p.x, p.y); ctx.closePath(); }
  function bil(q, u, v) {
    return {
      x: (1 - u) * (1 - v) * q[0].x + u * (1 - v) * q[1].x + u * v * q[2].x + (1 - u) * v * q[3].x,
      y: (1 - u) * (1 - v) * q[0].y + u * (1 - v) * q[1].y + u * v * q[2].y + (1 - u) * v * q[3].y,
    };
  }
  function diamondMesh(ctx, q, n) {
    ctx.beginPath();
    for (let i = 1; i < 2 * n; i++) {
      const k = i / n;
      // u + v = k
      let a = bil(q, Math.max(0, k - 1), Math.min(1, k)), b = bil(q, Math.min(1, k), Math.max(0, k - 1));
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      // u - v = k - 1
      const d = k - 1;
      a = bil(q, Math.max(0, d), Math.max(0, -d)); b = bil(q, Math.min(1, 1 + d), Math.min(1, 1 - d));
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
  }

  function drawCornerFlag(ctx, cam, x, y, t) {
    if (cam.turn(x, y).ry > cam.near) return;
    const b = cam.proj(x, y, 0), tp = cam.proj(x, y, 1.6);
    ctx.strokeStyle = 'rgba(0,30,0,0.3)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + b.s * 0.9, b.y + b.s * 0.25); ctx.stroke();
    ctx.strokeStyle = '#f2f2f2'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(tp.x, tp.y); ctx.stroke();
    const w = Math.sin(t * 5 + x) * b.s * 0.12;
    ctx.fillStyle = '#e8261e';
    ctx.beginPath(); ctx.moveTo(tp.x, tp.y); ctx.lineTo(tp.x + b.s * 0.75, tp.y + b.s * 0.2 + w); ctx.lineTo(tp.x, tp.y + b.s * 0.45); ctx.closePath(); ctx.fill();
  }

  // ---------- players ----------
  // Chunky, big-head, flat-shaded figure seen from above/front. Feet at (sx, sy).
  // What a player is doing this frame: his entry plus the pose and direction his movement implies.
  // where a right-footed player stands so that his boot meets the ball on its way to `to`
  function stance(ball, to) {
    const dx = to.x - ball.x, dy = to.y - ball.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    return { x: ball.x - ux * 0.62 + uy * 0.28, y: ball.y - uy * 0.62 - ux * 0.28 };
  }
  // One-off moves run 0..1: a kick on its own clock (KICK.time seconds, boot on the ball at
  // KICK.hit), a slide or a stumble as far as p.act says. null for the poses that loop.
  const KICK = { time: 1, hit: 0.46 };
  function moveAt(p, t) {
    if (p.pose === 'slide' || p.pose === 'trip' || p.pose === 'header') return [p.pose, Math.min(1, p.act || 0)];
    if (p.pose !== 'kick') return null;
    const k = p.kickProgress != null ? p.kickProgress : p.kickStarted != null ? Math.max(0, (t - p.kickStarted) / KICK.time) : (t % 1.6) / 1.2;
    return k > 1 ? ['idle', 0] : ['kick', k];
  }
  function motion(cam, p, t, sit) {
    const pt = cam.proj(p.x, p.y, 0);
    let options = p;
    if (sit && !p.view) {
      // Turn toward the ball. An outfield ball carrier looks toward the goal.
      const onBall = sit.ball && Math.hypot(p.x-sit.ball.x, p.y-sit.ball.y) < 2.4;
      const target = onBall && p.role !== 'gk' ? cam.proj(34, 0) : sit.ball ? cam.proj(sit.ball.x, sit.ball.y) : pt;
      const dx = target.x-pt.x, dy = target.y-pt.y;
      const view = p.pose === 'celebrate' ? 'front' : Math.abs(dx)>Math.abs(dy)*1.6 ? 'side' : dy < -2 ? 'back' : 'front';
      options = { ...p, view, facing: p.facing || (dx < -1 ? 'left' : 'right'), elev: cam.elev };
      // The 3D players turn freely: where they are running, else the target of a kick
      // (p.lookAt), else the ball. A player who is being moved runs rather than slides.
      const heading = (a, b) => { const m = cam.turn(a.x, a.y), n = cam.turn(b.x, b.y); return Math.atan2(n.rx - m.rx, n.ry - m.ry); };
      const dt = p._t != null ? t - p._t : 0;
      let speed = p._speed || 0;
      if (dt > 0.001) {
        const vx = p.x - p._x, vy = p.y - p._y;
        speed += (Math.min(9, Math.hypot(vx, vy) / dt) - speed) * Math.min(1, dt * 12);
        if (speed > 0.7 && Math.hypot(vx, vy) > 1e-4) { p._way = heading(p, { x: p.x + vx, y: p.y + vy }); }
      }
      // strides as long as the ground he covers, so the feet do not skate
      if (dt > 0 && dt < 1) p._gait = (p._gait != null ? p._gait : (p.num || 0) * 1.7) + dt * Math.max(options.pose === 'run' ? 8 : 5.5, Math.min(15, speed * 1.7));
      if (dt < 0 || dt > 0.001 || p._t == null) { p._t = t; p._x = p.x; p._y = p.y; p._speed = speed; }
      const at = p.lookAt || (onBall && p.role !== 'gk' ? { x: 34, y: 0 } : sit.ball || { x: p.x, y: p.y + 1 });
      const still = p.pose === 'kick' || p.pose === 'slide' || p.pose === 'keeper' || p.lean;
      const want = p.pose === 'celebrate' ? 0 : speed > 0.7 && !still && !p.guard && p._way != null ? p._way : heading(p, at);
      if (p._yaw == null) p._yaw = want;
      const turn = Math.atan2(Math.sin(want - p._yaw), Math.cos(want - p._yaw));
      p._yaw += turn * Math.min(1, Math.max(0, dt) * (p.pose === 'slide' ? 24 : 11));
      options.yaw = p._yaw; options.gait = p._gait;
      if (speed > 1.6 && !p.lean && (p.pose === 'idle' || p.pose === 'jog' || !p.pose)) options.pose = speed > 3.2 ? 'run' : 'jog';
    }
    return options;
  }
  function drawPlayer(ctx, cam, p, kit, t, look, sit) {
    const pt = cam.proj(p.x, p.y, 0);
    const H = 1.8 * pt.s * cam.up * 1.62; // exaggerated size — players read as characters, not dots
    drawFigure(ctx, pt.x, pt.y, H, kit, look, motion(cam, p, t, sit), t);
  }

  // Screen-space figure, feet at (sx, sy), H px tall. Also used by the close-up minigames.
  // o: { pose, facing, lean (-1..1 sideways dive), seed, marker, call }
  function drawFigure(ctx, sx, sy, H, kit, look, o, t) {
    const art = global.LowPolyPlayers || global.ComicPlayers;   // 3D once loaded, comic until then
    if (art) return art.drawFigure(ctx, sx, sy, H, kit, look, o, t);
    kit = normKit(kit);
    look = look || { skin: PAL.skin[1], hair: PAL.hair[3] };
    const acc = look.acc || {};
    const bootCol = look.boot || '#16161a';
    const p = o || {};
    const face = p.facing === 'left' ? -1 : 1;
    const pose = p.pose || 'idle';
    const seed = p.seed != null ? p.seed : (p.x || 0) * 3.1 + (p.y || 0) * 1.7;
    const ph = t * 9 + seed;
    const run = pose === 'run' ? 1 : pose === 'jog' ? 0.5 : 0;
    const bob = run ? Math.abs(Math.sin(ph)) * H * 0.025 : Math.sin(t * 2 + seed) * H * 0.006;
    const lean = p.lean || 0;

    // drop shadow (down-right, soft)
    ctx.fillStyle = PAL.shadow;
    ctx.beginPath();
    ctx.ellipse(sx + H * 0.14 + lean * H * 0.35, sy + H * 0.03, H * (0.3 + Math.abs(lean) * 0.25), H * 0.12, 0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(sx, sy - bob);
    if (lean) { ctx.translate(0, -H * 0.5); ctx.rotate(lean * 1.15); ctx.translate(0, H * 0.5); }
    ctx.lineWidth = Math.max(1, H * 0.018);
    ctx.strokeStyle = PAL.outline;
    const skin = look.skin, hair = look.hair;
    const swing = Math.sin(ph) * run;

    // legs
    for (const side of [-1, 1]) {
      const lx = side * H * 0.085 + side * swing * H * 0.04 * face;
      const lift = run ? Math.max(0, Math.sin(ph + (side > 0 ? 0 : Math.PI))) * H * 0.07 : 0;
      rr(ctx, lx - H * 0.055, -H * 0.46 - lift, H * 0.11, H * 0.2, H * 0.04, skin);
      rr(ctx, lx - H * 0.058, -H * 0.27 - lift, H * 0.116, H * 0.21, H * 0.04, kit.socks);
      // boot: a darker sole under the coloured upper, and a glint on the toe
      ctx.fillStyle = shade(bootCol, -0.5);
      ctx.beginPath(); ctx.ellipse(lx + face * H * 0.015, -H * 0.033 - lift, H * 0.07, H * 0.045, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = bootCol;
      ctx.beginPath(); ctx.ellipse(lx + face * H * 0.015, -H * 0.045 - lift, H * 0.07, H * 0.042, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath(); ctx.ellipse(lx + face * H * 0.04, -H * 0.055 - lift, H * 0.03, H * 0.013, 0, 0, Math.PI * 2); ctx.fill();
    }
    // shorts
    rr(ctx, -H * 0.18, -H * 0.56, H * 0.36, H * 0.16, H * 0.05, kit.shorts);
    // arms (behind torso edges)
    const armUp = pose === 'keeper' ? 1 : pose === 'celebrate' ? 1.6 : 0;
    for (const side of [-1, 1]) {
      const sw = -side * swing * H * 0.05;
      ctx.save();
      ctx.translate(side * H * 0.235, -H * 0.82);
      // positive angle swings the hand outward, away from the body
      ctx.rotate(-side * (0.24 + armUp * 1.0) + (run ? Math.sin(ph + (side > 0 ? Math.PI : 0)) * 0.5 : 0) * 0.6);
      rr(ctx, -H * 0.055, 0 + sw * 0.2, H * 0.11, H * 0.14, H * 0.045, kit.shirt);
      rr(ctx, -H * 0.045, H * 0.12, H * 0.09, H * 0.15, H * 0.04, acc.thermal || skin);
      if (acc.captain && side === 1) rr(ctx, -H * 0.06, H * 0.03, H * 0.12, H * 0.05, H * 0.015, acc.captain);
      if (acc.wristbands) rr(ctx, -H * 0.05, H * 0.2, H * 0.1, H * 0.04, H * 0.015, acc.wristbands);
      if (acc.gloves && pose !== 'keeper') rr(ctx, -H * 0.052, H * 0.2, H * 0.104, H * 0.085, H * 0.035, acc.gloves);
      if (pose === 'keeper') { ctx.fillStyle = '#f5f5f5'; ctx.beginPath(); ctx.arc(0, H * 0.28, H * 0.055, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      ctx.restore();
    }
    // torso with soft top-left light
    const g = ctx.createLinearGradient(-H * 0.2, -H * 0.9, H * 0.2, -H * 0.5);
    g.addColorStop(0, shade(kit.shirt, 0.22));
    g.addColorStop(1, shade(kit.shirt, -0.18));
    rr(ctx, -H * 0.2, -H * 0.9, H * 0.4, H * 0.37, H * 0.09, g);
    if (kit.pattern === 'stripes') {
      ctx.save(); ctx.beginPath(); ctx.rect(-H * 0.2, -H * 0.9, H * 0.4, H * 0.37); ctx.clip();
      ctx.fillStyle = kit.trim;
      for (let i = -2; i <= 2; i += 2) ctx.fillRect(i * H * 0.05 - H * 0.025, -H * 0.9, H * 0.05, H * 0.37);
      ctx.restore();
    }
    // collar / trim
    ctx.strokeStyle = kit.trim; ctx.lineWidth = Math.max(1, H * 0.025);
    ctx.beginPath(); ctx.arc(0, -H * 0.9, H * 0.07, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.strokeStyle = PAL.outline; ctx.lineWidth = Math.max(1, H * 0.018);
    if (acc.chain) {
      ctx.strokeStyle = '#f2c94c'; ctx.lineWidth = Math.max(1, H * 0.022);
      ctx.beginPath(); ctx.moveTo(-H * 0.085, -H * 0.9); ctx.quadraticCurveTo(0, -H * 0.72, H * 0.085, -H * 0.9); ctx.stroke();
      ctx.fillStyle = '#f2c94c'; ctx.strokeStyle = PAL.outline; ctx.lineWidth = Math.max(1, H * 0.012);
      ctx.beginPath(); ctx.arc(0, -H * 0.79, H * 0.03, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // head (big) + hair + face accessories
    drawHead(ctx, face * H * 0.02, -H * 1.01, H * 0.13, look, face, t);
    ctx.restore();

    // "you" / focus marker: small down-arrow above head
    if (p.marker) {
      const my = sy - H * 1.35 + Math.sin(t * 5) * 3;
      ctx.fillStyle = p.marker === true ? '#e0b13c' : p.marker;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx - 7, my - 8); ctx.lineTo(sx + 7, my - 8); ctx.lineTo(sx, my); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (p.call) drawCallBubble(ctx, sx + H * 0.22, sy - H * 1.25, H * 0.42, t);
  }

  // ---------- head, hair and face accessories ----------
  // Hair styles: short, buzz, bald, curly, afro, mohawk, long, ponytail, bun, dreads.
  // look.acc holds the worn accessories: headband/sunglasses/earring/diamond are
  // drawn here, the rest by drawFigure.
  const NPC_STYLES = ['short', 'short', 'short', 'buzz', 'buzz', 'bald', 'curly', 'afro', 'long', 'mohawk', 'bun', 'ponytail'];

  function hairCap(ctx, hx, hy, r, lo) { // lo: how far the sides come down (0 = at the temples)
    ctx.beginPath();
    ctx.arc(hx, hy - r * 0.06, r * 1.03, Math.PI * (1.02 - lo), Math.PI * (1.98 + lo));
    ctx.closePath();
  }

  function drawHair(ctx, hx, hy, r, style, col, face, t, back, skin) {
    const sway = Math.sin(t * 2.4) * 0.12;
    ctx.fillStyle = col;
    if (back) {
      if (style === 'afro') {
        ctx.beginPath(); ctx.arc(hx, hy - r * 0.28, r * 1.62, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (style === 'long') {
        ctx.beginPath(); ctx.roundRect(hx - r * 1.14, hy - r * 0.7, r * 2.28, r * 2.7, r * 0.7); ctx.fill(); ctx.stroke();
      } else if (style === 'ponytail') {
        ctx.save();
        ctx.translate(hx - face * r * 1.0, hy - r * 0.05);
        ctx.rotate(-face * (0.5 + sway));
        ctx.beginPath(); ctx.ellipse(0, r * 0.62, r * 0.34, r * 0.85, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      } else if (style === 'dreads') {
        const keep = ctx.strokeStyle;
        ctx.strokeStyle = col; ctx.lineWidth = r * 0.3;
        [-1.02, -0.78, 0.78, 1.02].forEach((k, i) => {
          const wob = Math.sin(t * 3 + i * 1.7) * r * 0.1;
          ctx.beginPath(); ctx.moveTo(hx + k * r, hy - r * 0.3); ctx.lineTo(hx + k * r * 1.12 + wob, hy + r * 1.55); ctx.stroke();
        });
        ctx.strokeStyle = keep;
      }
      return;
    }
    switch (style) {
      case 'bald': {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath(); ctx.ellipse(hx - r * 0.3, hy - r * 0.62, r * 0.28, r * 0.13, -0.5, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'buzz': {
        ctx.fillStyle = mix(skin, col, 0.62); hairCap(ctx, hx, hy, r, 0.02); ctx.fill();
        break;
      }
      case 'curly': {
        for (let i = 0; i < 7; i++) {
          const a = Math.PI * (1.04 + i * 0.153);
          ctx.beginPath(); ctx.arc(hx + Math.cos(a) * r * 0.98, hy - r * 0.06 + Math.sin(a) * r * 0.98, r * 0.3, 0, Math.PI * 2); ctx.fill();
        }
        hairCap(ctx, hx, hy, r * 0.98, 0.02); ctx.fill();
        break;
      }
      case 'afro': {
        hairCap(ctx, hx, hy, r, 0.06); ctx.fill();
        break;
      }
      case 'mohawk': {
        ctx.fillStyle = mix(skin, col, 0.28); hairCap(ctx, hx, hy, r, 0.02); ctx.fill();
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.roundRect(hx - r * 0.2, hy - r * 1.62, r * 0.4, r * 1.2, r * 0.2); ctx.fill(); ctx.stroke();
        break;
      }
      case 'long': {
        hairCap(ctx, hx, hy, r, 0.07); ctx.fill();
        break;
      }
      case 'bun': {
        ctx.beginPath(); ctx.arc(hx, hy - r * 1.12, r * 0.42, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        hairCap(ctx, hx, hy, r, 0.02); ctx.fill();
        break;
      }
      default: { // short, ponytail, dreads
        hairCap(ctx, hx, hy, r, 0.02); ctx.fill();
      }
    }
  }

  // Screen-space head centred on (hx, hy) with radius r. Outline width comes from r,
  // so a big preview and a tiny sprite match.
  function drawHead(ctx, hx, hy, r, look, face, t) {
    if (global.ComicPlayers) return global.ComicPlayers.drawHead(ctx, hx, hy, r, look, face, t);
    const skin = look.skin || PAL.skin[1], hair = look.hair || PAL.hair[3], style = look.style || 'short';
    const acc = look.acc || {};
    ctx.save();
    ctx.lineWidth = Math.max(1, r * 0.14); ctx.strokeStyle = PAL.outline; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    drawHair(ctx, hx, hy, r, style, hair, face, t, true, skin);
    // ears
    ctx.fillStyle = shade(skin, -0.06);
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + side * r * 0.97, hy + r * 0.12, r * 0.19, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    // head
    const hg = ctx.createRadialGradient(hx - r * 0.3, hy - r * 0.3, r * 0.15, hx, hy, r * 1.08);
    hg.addColorStop(0, shade(skin, 0.18)); hg.addColorStop(1, shade(skin, -0.12));
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(hx, hy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // a face only when the head is big enough to carry one
    if (r >= 9) {
      ctx.fillStyle = 'rgba(30,20,15,0.85)';
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + side * r * 0.36 + face * r * 0.06, hy + r * 0.1, r * 0.075, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = 'rgba(30,20,15,0.55)'; ctx.lineWidth = Math.max(1, r * 0.07);
      ctx.beginPath(); ctx.arc(hx + face * r * 0.05, hy + r * 0.32, r * 0.3, 0.25 * Math.PI, 0.75 * Math.PI); ctx.stroke();
      ctx.strokeStyle = PAL.outline; ctx.lineWidth = Math.max(1, r * 0.14);
    }
    drawHair(ctx, hx, hy, r, style, hair, face, t, false, skin);
    if (acc.headband) {
      ctx.save();
      ctx.beginPath(); ctx.arc(hx, hy, r * 1.02, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = acc.headband; ctx.fillRect(hx - r * 1.1, hy - r * 0.56, r * 2.2, r * 0.3);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = Math.max(1, r * 0.06);
      ctx.strokeRect(hx - r * 1.1, hy - r * 0.56, r * 2.2, r * 0.3);
      ctx.restore();
    }
    if (acc.sunglasses) {
      const gx = face * r * 0.06;
      ctx.fillStyle = '#14161b'; ctx.strokeStyle = '#000'; ctx.lineWidth = Math.max(1, r * 0.06);
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.roundRect(hx + gx + side * r * 0.44 - r * 0.38, hy - r * 0.1, r * 0.76, r * 0.42, r * 0.14); ctx.fill(); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(hx + gx - r * 0.06, hy + r * 0.04); ctx.lineTo(hx + gx + r * 0.06, hy + r * 0.04); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.roundRect(hx + gx + side * r * 0.44 - r * 0.28, hy - r * 0.05, r * 0.22, r * 0.07, r * 0.03); ctx.fill(); }
    }
    if (acc.earring || acc.diamond) {
      const ex = hx + r * 0.97, ey = hy + r * 0.36;
      if (acc.diamond) {
        ctx.fillStyle = '#cdeeff'; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = Math.max(1, r * 0.05);
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        const k = 0.6 + 0.4 * Math.sin(t * 4);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(1, r * 0.05);
        ctx.beginPath(); ctx.moveTo(ex - r * 0.3 * k, ey); ctx.lineTo(ex + r * 0.3 * k, ey); ctx.moveTo(ex, ey - r * 0.3 * k); ctx.lineTo(ex, ey + r * 0.3 * k); ctx.stroke();
      } else {
        ctx.fillStyle = '#dfe6ee'; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = Math.max(1, r * 0.05);
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Head and shoulders in a box `size` px wide, resting on y = bottom. Used for the dashboard avatar.
  function drawBust(ctx, cx, bottom, size, kit, look, t) {
    const art = global.LowPolyPlayers || global.ComicPlayers;
    if (art) return art.drawBust(ctx, cx, bottom, size, kit, look, t);
    kit = normKit(kit);
    const acc = look.acc || {};
    const r = size * 0.27;
    ctx.save();
    ctx.lineWidth = Math.max(1, size * 0.03); ctx.strokeStyle = PAL.outline; ctx.lineJoin = 'round';
    const g = ctx.createLinearGradient(cx - size * 0.4, bottom - size * 0.4, cx + size * 0.4, bottom);
    g.addColorStop(0, shade(kit.shirt, 0.22)); g.addColorStop(1, shade(kit.shirt, -0.18));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.roundRect(cx - size * 0.44, bottom - size * 0.34, size * 0.88, size * 0.6, size * 0.26); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = kit.trim; ctx.lineWidth = Math.max(1, size * 0.05);
    ctx.beginPath(); ctx.arc(cx, bottom - size * 0.34, size * 0.15, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    if (acc.chain) {
      ctx.strokeStyle = '#f2c94c'; ctx.lineWidth = Math.max(1, size * 0.04);
      ctx.beginPath(); ctx.moveTo(cx - size * 0.2, bottom - size * 0.3); ctx.quadraticCurveTo(cx, bottom - size * 0.04, cx + size * 0.2, bottom - size * 0.3); ctx.stroke();
    }
    drawHead(ctx, cx, bottom - size * 0.6, r, look, 1, t);
    ctx.restore();
  }

  // the game's clubs only carry {shirt, shorts}; fill in the rest the way a real strip does
  function normKit(k) {
    if (k.socks && k.trim && k.stripe) return k;
    return {
      shirt: k.shirt, shorts: k.shorts || '#ffffff',
      socks: k.socks || k.shirt, trim: k.trim || k.shorts || '#ffffff',
      stripe: k.stripe || k.shorts || '#ffffff', pattern: k.pattern,
    };
  }

  function rr(ctx, x, y, w, h, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
    ctx.fill(); ctx.stroke();
  }

  // teammate calling for the ball: white rounded bubble with a tail + ball icon
  function drawCallBubble(ctx, x, y, size, t) {
    const pop = 1 + Math.max(0, Math.sin(t * 6)) * 0.06;
    const s = size * pop;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2 + 3, s, s, s * 0.22); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.22); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-s * 0.25, s / 2 - 1); ctx.lineTo(-s * 0.42, s * 0.82); ctx.lineTo(-s * 0.02, s / 2 - 1); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-s * 0.25, s / 2); ctx.lineTo(-s * 0.42, s * 0.82); ctx.lineTo(-s * 0.02, s / 2); ctx.stroke();
    drawBallIcon(ctx, 0, 0, s * 0.32, 0);
    ctx.restore();
  }

  // ---------- ball ----------
  function drawBallIcon(ctx, x, y, r, spin) {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK;
    const pent = (px, py, pr, rot) => {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) { const a = rot + (i * Math.PI * 2) / 5 - Math.PI / 2; ctx.lineTo(px + Math.cos(a) * pr, py + Math.sin(a) * pr); }
      ctx.closePath(); ctx.fill();
    };
    pent(x, y, r * 0.36, spin);
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    for (let i = 0; i < 5; i++) { const a = spin + (i * Math.PI * 2) / 5 - Math.PI / 2; pent(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95, r * 0.3, a); }
    ctx.restore();
  }
  function drawBall(ctx, cam, b, t) {
    const z = b.z || 0;
    const g = cam.proj(b.x, b.y, 0), p = cam.proj(b.x, b.y, z);
    const r = Math.max(3.5, g.s * 0.3);
    const sh = Math.max(0.35, 1 - z * 0.08);
    ctx.fillStyle = `rgba(0,25,0,${0.4 * sh})`;
    ctx.beginPath(); ctx.ellipse(g.x + r * 0.5 + z * g.s * 0.25, g.y + r * 0.3, r * 1.05 * (2 - sh), r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
    drawBallIcon(ctx, p.x, p.y - r * 0.7, r * (1 + z * 0.03), (b.spin || 0) * t);
  }

  // ---------- ground markers ----------
  function drawMarker(ctx, cam, dpr, m, t) {
    if (m.type === 'pass' || m.type === 'run') {
      const a = cam.proj(m.from[0], m.from[1]), b = cam.proj(m.to[0], m.to[1]);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.strokeStyle = m.type === 'pass' ? 'rgba(255,255,255,0.85)' : 'rgba(255,225,60,0.85)';
      ctx.lineWidth = 3; ctx.setLineDash([8, 7]); ctx.lineDashOffset = -t * 30;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - Math.cos(ang - 0.45) * 13, b.y - Math.sin(ang - 0.45) * 13); ctx.lineTo(b.x - Math.cos(ang + 0.45) * 13, b.y - Math.sin(ang + 0.45) * 13); ctx.closePath(); ctx.fill();
      return;
    }
    const [x, y] = m.at;
    cam.groundTransform(ctx, dpr, x, y);
    const pulse = 1 + Math.sin(t * 4) * 0.06;
    const r = (m.r || (m.type === 'control' ? 1.3 : 1.1)) * pulse;
    const col = m.type === 'control' ? [110, 255, 110] : m.type === 'target' ? [255, 228, 70] : [255, 80, 70];
    ctx.fillStyle = `rgba(${col},${m.type === 'control' ? 0.28 : 0.16})`;
    ctx.strokeStyle = `rgba(${col},0.75)`;
    ctx.lineWidth = 0.12;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.stroke();
  }

  // ---------- HUD ----------
  // skewed stickers: flat colour with a two-tone cut, a thick ink border and a hard shadow
  const FONT = 'Rubik, "Arial Black", sans-serif', INK = '#141624';
  const isRTL = (txt) => /[֐-׿]/.test(txt);
  function slantText(ctx, txt, x, y, size, fill, align) {
    ctx.save();
    ctx.translate(x, y);
    ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    ctx.direction = isRTL(txt) ? 'rtl' : 'ltr';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = size * 0.3; ctx.strokeText(txt, 0, 0);
    ctx.fillStyle = fill; ctx.fillText(txt, 0, 0);
    ctx.restore();
  }

  function drawScoreboard(ctx, W, sit) {
    const h = Math.round(Math.max(30, Math.min(44, W * 0.088))), w = Math.min(W - 28, h * 8.6);
    const x = (W - w) / 2, y = sit.hudTop != null ? sit.hudTop : Math.max(16, W * 0.1);
    const mid = h * 1.45, side = (w - mid) / 2, skew = h * 0.1, r = h * 0.18;
    const plate = (px, py, pw, ph, fill, cut) => {          // a leaning plate, its lower part a shade darker
      const path = () => { ctx.beginPath(); ctx.roundRect(px, py, pw, ph, r); };
      path(); ctx.fillStyle = fill; ctx.fill(); ctx.save(); path(); ctx.clip();
      ctx.fillStyle = cut; ctx.beginPath(); ctx.moveTo(px, py + ph * 0.66); ctx.lineTo(px + pw, py + ph * 0.5); ctx.lineTo(px + pw, py + ph); ctx.lineTo(px, py + ph); ctx.fill(); ctx.restore();
    };
    ctx.save();
    ctx.transform(1, 0, -skew / h, 1, (y + h / 2) * skew / h, 0);
    ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(x - 3, y - 3, w + 6, h + 10, r + 3); ctx.fill();
    const hk = normKit(sit.home.kit), ak = normKit(sit.away.kit);
    plate(x, y, side - 1.5, h, shade(hk.shirt, -0.12), shade(hk.shirt, -0.26));
    plate(x + side + mid + 1.5, y, side - 1.5, h, shade(ak.shirt, -0.12), shade(ak.shirt, -0.26));
    plate(x + side + 1.5, y, mid - 3, h, '#1f2740', '#171d31');
    const fs = h * 0.44, cy = y + h / 2 + 1, name = (txt, cx) => {
      ctx.font = `900 ${fs}px ${FONT}`; const m = ctx.measureText(txt).width; slantText(ctx, txt, cx, cy, Math.min(fs, fs * (side - h * 1.15) / m), '#fff');
    };
    name(sit.home.abbr, x + (side - h * 0.75) / 2);
    slantText(ctx, String(sit.home.score), x + side - h * 0.45, cy, h * 0.68, '#fff');
    slantText(ctx, String(sit.away.score), x + side + mid + h * 0.45, cy, h * 0.68, '#fff');
    name(sit.away.abbr, x + side + mid + (side + h * 0.75) / 2);
    ctx.font = `900 ${h * 0.5}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
    ctx.fillStyle = '#d9a441'; ctx.fillText(`${sit.minute}'`, x + side + mid / 2, cy);
    ctx.restore();
  }

  // Slanted caption band: flat blue between white and ink rails, heavy white text with an ink outline.
  function drawBanner(ctx, W, H, text, t, appear) {
    if (!text) return;
    const k = appear == null ? 1 : Math.min(1, appear);
    const e = 1 - Math.pow(1 - k, 3);
    const bh = Math.max(56, W * 0.2);
    ctx.save();
    ctx.translate(W / 2 + (1 - e) * W * 1.2, H - bh * 1.05);
    ctx.rotate(-0.045);
    const bw = W * 1.3;
    ctx.fillStyle = INK; ctx.fillRect(-bw / 2, -bh / 2 - 9, bw, bh + 22);
    ctx.fillStyle = '#fff'; ctx.fillRect(-bw / 2, -bh / 2 - 5, bw, bh + 10);
    ctx.fillStyle = '#2b4c86'; ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
    ctx.fillStyle = '#234072'; ctx.beginPath(); ctx.moveTo(-bw / 2, bh * 0.32); ctx.lineTo(bw / 2, bh * 0.05); ctx.lineTo(bw / 2, bh / 2); ctx.lineTo(-bw / 2, bh / 2); ctx.fill();
    const lines = String(text).split('\n');
    const fs = Math.min(bh * (lines.length > 1 ? 0.36 : 0.5), (W * 1.45) / Math.max(...lines.map((l) => l.length)));
    lines.forEach((l, i) => {
      const ly = (i - (lines.length - 1) / 2) * fs * 1.05;
      ctx.save();
      ctx.font = `900 ${fs}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.direction = isRTL(l) ? 'rtl' : 'ltr';
      ctx.strokeStyle = INK; ctx.lineWidth = fs * 0.26; ctx.strokeText(l, 0, ly + 3); ctx.strokeText(l, 0, ly + 7);
      ctx.fillStyle = '#fff'; ctx.fillText(l, 0, ly + 2);
      ctx.restore();
    });
    ctx.restore();
  }

  // ---------- scene ----------
  // Pitch, stadium, markers, players and ball, without the HUD. The minigames draw their
  // close-ups with it too. W×H are canvas units at dpr device pixels each; returns the camera.
  let st = null, stKey = '';
  const still = new WeakMap();
  // Everyone in a situation with his kit, look and number. Other players get a stable random
  // look; yours arrives as p.look.
  function roster(sit) {
    const r = rng(99);
    return sit.players.map((p, i) => {
      const team = sit[p.team], kit = p.role === 'gk' ? (team.gkKit || KITS.keeper) : team.kit;
      const rs = PAL.skin[(r() * PAL.skin.length) | 0], rh = PAL.hair[(r() * PAL.hair.length) | 0], rt = NPC_STYLES[(r() * NPC_STYLES.length) | 0];
      if (p.num == null) p.num = p.role === 'gk' ? 1 : p === sit.hero ? 10 : [2, 3, 4, 5, 6, 7, 8, 9, 11][i % 9];
      return { p, kit, look: p.look || { skin: p.skin || rs, hair: p.hair || rh, style: p.style || rt, beard: (p.style || rt) === 'bald' } };
    });
  }

  function drawScene(ctx, W, H, dpr, sit, t) {
    const cam = makeCamera(W, H, sit.camera);
    // the 3D stadium (js/arena-game.js) when it is there, the drawn one otherwise
    if (global.Arena3D && global.Arena3D.drawScene(ctx, W, H, dpr, sit, t, cam)) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const p of sit.players) if (p.marker || p.call) {
        const q = cam.proj(p.x, p.y, 2.95), m = Math.max(5, q.s * 0.28), y = q.y + Math.sin(t * 5) * 2;
        if (p.marker) {
          ctx.fillStyle = p.marker === true ? '#d9a441' : p.marker; ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.lineJoin = 'round';
          ctx.beginPath(); ctx.moveTo(q.x - m, y - m * 1.35); ctx.lineTo(q.x + m, y - m * 1.35); ctx.lineTo(q.x, y); ctx.closePath(); ctx.stroke(); ctx.fill();
        }
        if (p.call) drawCallBubble(ctx, q.x + q.s * 0.6, q.y - q.s * 0.3, Math.max(14, q.s), t);
      }
    } else drawSceneFlat(ctx, W, H, dpr, sit, t, cam);

    // the live swipe sits above the players, starting at the ball
    const sw = (sit.markers || []).find((m) => m.type === 'swipe');
    if (sw && sit.ball) {
      const o = cam.proj(sit.ball.x, sit.ball.y);
      global.drawSwipeArrow(ctx, o, { x: o.x + sw.dx, y: o.y + sw.dy }, sw.ok ? '#d9a441' : '#cfd3d6');
    }
    return cam;
  }

  function drawSceneFlat(ctx, W, H, dpr, sit, t, cam) {
    const key = sit.home.kit.shirt + sit.away.kit.shirt;
    if (key !== stKey) { st = { noise: makeNoisePattern(ctx), crowd: makeCrowdTile(sit.home.kit, sit.away.kit) }; stKey = key; }

    // While the camera rests, the pitch and stadium are drawn once and reused
    const c = sit.camera, key2 = [stKey, W, H, dpr, c.x.toFixed(2), c.y.toFixed(2), c.zoom, c.rotation, c.tilt, (c.screenY || 0).toFixed(4), sit.boards].join();
    let g = still.get(ctx.canvas);
    if (!g) still.set(ctx.canvas, g = { layer: document.createElement('canvas') });
    if (g.key === key2 && g.ready !== key2) {
      g.layer.width = ctx.canvas.width; g.layer.height = ctx.canvas.height;
      drawGround(g.layer.getContext('2d'), cam, dpr, st, sit); g.ready = key2;
    }
    g.key = key2;
    if (g.ready === key2) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(g.layer, 0, 0); }
    else drawGround(ctx, cam, dpr, st, sit);
    for (const m of sit.markers || []) if (m.type !== 'swipe') drawMarker(ctx, cam, dpr, m, t);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // depth-sorted sprites: goals (by their line), flags, players, ball
    const items = [];
    items.push({ y: cam.proj(34, -1).y, draw: () => drawGoal(ctx, cam, true, t, sit.netRipple && sit.netRipple.top) });
    items.push({ y: cam.proj(34, PITCH.L + 1).y, draw: () => drawGoal(ctx, cam, false, t, sit.netRipple && sit.netRipple.bottom) });
    for (const [fx, fy] of [[0, 0], [PITCH.W, 0], [0, PITCH.L], [PITCH.W, PITCH.L]]) items.push({ y: cam.proj(fx, fy).y, draw: () => drawCornerFlag(ctx, cam, fx, fy, t) });
    for (const { p, kit, look } of roster(sit)) if (cam.turn(p.x, p.y).ry < cam.near) items.push({ y: cam.proj(p.x, p.y).y, draw: () => drawPlayer(ctx, cam, p, kit, t, look, sit) });
    if (sit.ball) items.push({ y: cam.proj(sit.ball.x, sit.ball.y).y + 0.1, draw: () => drawBall(ctx, cam, sit.ball, t) });
    items.sort((a, b) => a.y - b.y).forEach((i) => i.draw());
  }

  // ---------- renderer ----------
  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    function render(sit, t) {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const W = canvas.clientWidth, H = canvas.clientHeight;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      }
      const cam = drawScene(ctx, W, H, dpr, sit, t);
      if (global.InkFX) global.InkFX.draw(ctx, W, H, sit, t, cam);
      drawScoreboard(ctx, W, sit);
      drawBanner(ctx, W, H, sit.caption, t, sit.captionAppear);
    }
    return { render, ctx };
  }

  global.SoccerKit = {
    createRenderer, drawScene, makeCamera, KITS, PAL, PITCH, drawBanner, drawScoreboard, shade,
    drawFigure, drawBust, drawHead, motion, moveAt, stance, KICK, roster, drawBallIcon, drawCallBubble, makeNoisePattern, normKit, slantText, FONT, rng,
  };
})(typeof window !== 'undefined' ? window : globalThis);
