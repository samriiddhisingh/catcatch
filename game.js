'use strict';

(function () {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  const elScore = document.getElementById('score');
  const elBest = document.getElementById('best');
  const elHearts = Array.prototype.slice.call(document.querySelectorAll('#hearts .heart'));
  const elOverlay = document.getElementById('overlay');
  const elMenu = document.getElementById('menu-panel');
  const elOver = document.getElementById('over-panel');
  const elFinalScore = document.getElementById('final-score');
  const elFinalBest = document.getElementById('final-best');
  const elNewBest = document.getElementById('new-best');
  const btnStart = document.getElementById('start-btn');
  const btnAgain = document.getElementById('again-btn');

  const MAX_HEARTS = 3;
  const CATCH_Y = 176;      // basket rim height, in cat-local units above the feet
  const CATCH_HALF = 32;    // half the rim width, cat-local units
  const BALL_R = 15;        // cat-local units
  const BEST_KEY = 'catnip-catch-best';

  const C = {
    fur: '#ffb877',
    furDark: '#f0a45e',
    cream: '#fff5e8',
    pink: '#ffb3c6',
    ink: '#5b3a5e',
    basket: '#d9a066',
    basketWarm: '#cf9052',
    basketDark: '#b8823f',
    basketIn: '#8a5a2b',
  };

  const BALL_COLORS = [
    { main: '#ff8fa3', dark: '#dd5f7a' },
    { main: '#7fb8e8', dark: '#4f8fc4' },
    { main: '#9fdc7a', dark: '#6fb64f' },
    { main: '#ffd166', dark: '#dda832' },
    { main: '#b9a4ff', dark: '#8f74e0' },
    { main: '#ff9f6b', dark: '#d97439' },
  ];
  const GOLD = { main: '#ffe066', dark: '#dfae22' };

  let W = 0, H = 0, S = 1, groundY = 0, playMargin = 0;

  let state = 'menu';                 // menu | playing | over
  let lastTs = 0;
  let clock = 0;
  let caught = 0;
  let hearts = MAX_HEARTS;
  let best = readBest();
  let spawnTimer = 0;
  let shake = 0;
  let flash = 0;
  let overDelay = 0;

  let balls = [];
  let pops = [];
  let stars = [];
  let clouds = [];
  let tufts = [];

  const cat = { x: 0, target: 0, happy: 0, sad: 0, blink: 0, blinkTimer: 2.4 };
  const keys = { left: false, right: false };

  /* ---------------------------------------------------------------- utils */

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(list) { return list[(Math.random() * list.length) | 0]; }

  function readBest() {
    try {
      const v = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch (e) {
      return 0;
    }
  }

  function saveBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* private mode */ }
  }

  /* --------------------------------------------------------------- layout */

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    S = clamp(Math.min(W / 520, (H * 0.52) / 184), 0.5, 0.95);
    playMargin = 46 * S;
    groundY = H - Math.max(32, H * 0.072);

    if (!cat.x) { cat.x = W / 2; cat.target = W / 2; }
    cat.x = clamp(cat.x, playMargin, W - playMargin);
    cat.target = clamp(cat.target, playMargin, W - playMargin);

    buildScenery();
  }

  function buildScenery() {
    stars = [];
    for (let i = 0; i < 14; i++) {
      stars.push({ x: rand(20, W - 20), y: rand(20, H * 0.45), r: rand(1.2, 2.8), phase: rand(0, 6.28) });
    }
    clouds = [];
    for (let i = 0; i < 4; i++) {
      clouds.push({ x: rand(-60, W), y: rand(H * 0.08, H * 0.42), sc: rand(0.6, 1.25), sp: rand(4, 11) });
    }
    tufts = [];
    for (let i = 0; i < 20; i++) {
      tufts.push({ x: rand(0, W), y: rand(groundY + 4, H - 6), sc: rand(0.6, 1.2) });
    }
  }

  /* ------------------------------------------------------------ game flow */

  function updateHud() {
    elScore.textContent = String(caught);
    elBest.textContent = String(Math.max(best, caught));
    elHearts.forEach(function (h, i) {
      h.classList.toggle('lost', i >= hearts);
    });
  }

  function startGame() {
    state = 'playing';
    caught = 0;
    hearts = MAX_HEARTS;
    spawnTimer = 0.45;
    shake = 0;
    flash = 0;
    overDelay = 0;
    balls = [];
    pops = [];
    cat.x = W / 2;
    cat.target = W / 2;
    cat.happy = 0;
    cat.sad = 0;
    elOverlay.classList.add('hidden');
    updateHud();
  }

  function endGame() {
    state = 'over';
    const isRecord = caught > best;
    if (isRecord) { best = caught; saveBest(best); }
    elFinalScore.textContent = String(caught);
    elFinalBest.textContent = String(best);
    elNewBest.classList.toggle('hidden', !(isRecord && caught > 0));
    elMenu.classList.add('hidden');
    elOver.classList.remove('hidden');
    elOverlay.classList.remove('hidden');
    updateHud();
  }

  function difficulty() {
    return clamp(caught / 28, 0, 1);
  }

  /* -------------------------------------------------------------- spawning */

  function spawnBall() {
    const d = difficulty();
    const gold = caught >= 8 && Math.random() < 0.08;
    const r = (gold ? BALL_R * 1.18 : BALL_R) * S;
    const palette = gold ? GOLD : pick(BALL_COLORS);
    const baseSpeed = H * 0.38;
    const speedMul = 1 + d * 1.15;
    const minX = Math.max(r + 8, playMargin * 0.9);
    const maxX = Math.max(minX + 1, W - minX);
    balls.push({
      x: rand(minX, maxX),
      y: -r - 10,
      r: r,
      vy: baseSpeed * speedMul * rand(0.9, 1.12),
      main: palette.main,
      dark: palette.dark,
      gold: gold,
      points: gold ? 3 : 1,
      spin: rand(-1, 1),
      face: rand(-0.9, 0.9),
      bob: rand(0, 6.28),
    });
  }

  /* ------------------------------------------------------------- reactions */

  function catchBall(b) {
    caught += b.points;
    cat.happy = 1;
    cat.sad = 0;

    pops.push({
      kind: 'text',
      x: b.x,
      y: groundY - CATCH_Y * S - 6,
      vy: -58,
      life: 0.95,
      max: 0.95,
      text: '+' + b.points,
      color: b.gold ? '#d99b00' : '#4b7a4b',
      size: (b.gold ? 22 : 18) * S,
    });

    const cx = cat.x;
    const cy = groundY - CATCH_Y * S - 4 * S;
    const count = b.gold ? 16 : 9;
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(60, 210) * S;
      pops.push({
        kind: 'spark',
        x: cx + rand(-14, 14) * S,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40 * S,
        life: rand(0.35, 0.75),
        max: 0.75,
        r: rand(1.8, 4.2) * S,
        color: b.gold ? '#ffdf5e' : (Math.random() < 0.5 ? '#ffffff' : b.main),
      });
    }
    updateHud();
  }

  function missBall(b) {
    hearts = Math.max(0, hearts - 1);
    cat.sad = 1;
    cat.happy = 0;
    shake = 1;
    flash = 1;

    for (let i = 0; i < 8; i++) {
      const a = rand(-Math.PI, 0);
      const sp = rand(40, 150) * S;
      pops.push({
        kind: 'spark',
        x: b.x + rand(-6, 6),
        y: groundY - 2,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.6,
        life: rand(0.3, 0.6),
        max: 0.6,
        r: rand(1.6, 3.4) * S,
        color: '#c8a6c9',
      });
    }

    updateHud();
    if (hearts === 0 && overDelay <= 0) overDelay = 0.65;
  }

  /* --------------------------------------------------------------- update */

  function update(dt) {
    clock += dt;

    // cat mood + blinking
    if (cat.happy > 0) cat.happy = Math.max(0, cat.happy - dt * 1.9);
    if (cat.sad > 0) cat.sad = Math.max(0, cat.sad - dt * 1.4);
    if (cat.blink > 0) cat.blink = Math.max(0, cat.blink - dt);
    cat.blinkTimer -= dt;
    if (cat.blinkTimer <= 0) {
      cat.blink = 0.13;
      cat.blinkTimer = rand(1.8, 4.6);
    }

    if (shake > 0) shake = Math.max(0, shake - dt * 2.6);
    if (flash > 0) flash = Math.max(0, flash - dt * 2.4);

    // background drift
    for (let i = 0; i < clouds.length; i++) {
      clouds[i].x += clouds[i].sp * dt;
      if (clouds[i].x - 90 * clouds[i].sc > W) clouds[i].x = -90 * clouds[i].sc;
    }

    // particles
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i];
      p.life -= dt;
      p.x += (p.vx || 0) * dt;
      p.y += (p.vy || 0) * dt;
      if (p.kind === 'spark') {
        p.vy += 320 * S * dt;
        p.vx *= 1 - 1.6 * dt;
      } else {
        p.vy += 40 * dt;
      }
      if (p.life <= 0) pops.splice(i, 1);
    }

    if (state !== 'playing') return;

    // movement
    if (keys.left || keys.right) {
      const speed = 680 * Math.max(0.7, S);
      if (keys.left) cat.target -= speed * dt;
      if (keys.right) cat.target += speed * dt;
      cat.target = clamp(cat.target, playMargin, W - playMargin);
    }
    cat.x += (cat.target - cat.x) * (1 - Math.exp(-18 * dt));
    cat.x = clamp(cat.x, playMargin, W - playMargin);

    // spawning
    if (overDelay <= 0) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        const d = difficulty();
        spawnBall();
        if (d > 0.45 && Math.random() < 0.22) {
          spawnBall();
          spawnTimer = Math.max(0.42, 0.95 - d * 0.55) * 1.25;
        } else {
          spawnTimer = Math.max(0.4, 0.95 - d * 0.58);
        }
      }
    } else {
      overDelay -= dt;
      if (overDelay <= 0) { endGame(); return; }
    }

    // falling balls
    const catchY = groundY - CATCH_Y * S;
    const rim = CATCH_HALF * S;
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      const before = b.y + b.r;
      b.y += b.vy * dt;
      const after = b.y + b.r;

      if (before < catchY && after >= catchY && Math.abs(b.x - cat.x) <= rim) {
        balls.splice(i, 1);
        catchBall(b);
        continue;
      }
      if (after > groundY + b.r * 0.2) {
        balls.splice(i, 1);
        missBall(b);
      }
    }
  }

  /* --------------------------------------------------------------- render */

  function render() {
    ctx.clearRect(0, 0, W, H);

    ctx.save();
    if (shake > 0) {
      const m = shake * 9;
      ctx.translate(rand(-m, m), rand(-m, m));
    }

    drawSky();
    drawScenery();

    for (let i = 0; i < balls.length; i++) drawBall(balls[i]);

    drawCat();

    for (let i = 0; i < pops.length; i++) drawPop(pops[i]);

    ctx.restore();

    if (flash > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(255,90,120,0)');
      g.addColorStop(1, 'rgba(255,90,120,' + (0.4 * flash).toFixed(3) + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#cfeeff');
    g.addColorStop(0.5, '#ffe6f4');
    g.addColorStop(1, '#fff2d8');
    ctx.fillStyle = g;
    ctx.fillRect(-24, -24, W + 48, H + 48);

    // sun
    const sx = W * 0.84, sy = H * 0.16, sr = Math.min(W, H) * 0.075;
    const glow = ctx.createRadialGradient(sx, sy, sr * 0.5, sx, sy, sr * 3);
    glow.addColorStop(0, 'rgba(255, 240, 170, 0.75)');
    glow.addColorStop(1, 'rgba(255, 240, 170, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff3b8';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();

    // twinkles
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(clock * 1.7 + s.phase));
      ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawScenery() {
    // clouds
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      const puffs = [[-26, 4, 20], [0, -8, 26], [26, 3, 19], [4, 8, 22]];
      for (let p = 0; p < puffs.length; p++) {
        ctx.beginPath();
        ctx.arc(c.x + puffs[p][0] * c.sc, c.y + puffs[p][1] * c.sc, puffs[p][2] * c.sc, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // far hill
    ctx.fillStyle = '#c6e9b0';
    ctx.beginPath();
    ctx.moveTo(-30, H + 30);
    ctx.quadraticCurveTo(W * 0.22, groundY - 96, W * 0.54, groundY - 30);
    ctx.quadraticCurveTo(W * 0.8, groundY + 24, W + 30, groundY - 56);
    ctx.lineTo(W + 30, H + 30);
    ctx.closePath();
    ctx.fill();

    // near hill / ground
    ctx.fillStyle = '#a7db92';
    ctx.beginPath();
    ctx.moveTo(-30, H + 30);
    ctx.quadraticCurveTo(W * 0.18, groundY - 44, W * 0.48, groundY + 2);
    ctx.quadraticCurveTo(W * 0.74, groundY + 40, W + 30, groundY - 8);
    ctx.lineTo(W + 30, H + 30);
    ctx.closePath();
    ctx.fill();

    // grass floor
    ctx.fillStyle = '#8ecd7c';
    ctx.fillRect(-24, groundY + 2, W + 48, H - groundY + 30);

    // grass tufts
    ctx.strokeStyle = 'rgba(96, 158, 84, 0.55)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < tufts.length; i++) {
      const t = tufts[i];
      const hgt = 8 * t.sc;
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.quadraticCurveTo(t.x + 3 * t.sc, t.y - hgt * 0.7, t.x + 7 * t.sc, t.y - hgt);
      ctx.moveTo(t.x, t.y);
      ctx.quadraticCurveTo(t.x - 3 * t.sc, t.y - hgt * 0.6, t.x - 6 * t.sc, t.y - hgt * 0.9);
      ctx.stroke();
    }
  }

  function drawBall(b) {
    ctx.save();
    ctx.translate(b.x, b.y);

    // squash a touch as it falls
    const stretch = 1 + Math.min(0.12, b.vy / 6000);

    // shadowless soft glow for gold
    if (b.gold) {
      const gl = ctx.createRadialGradient(0, 0, b.r * 0.4, 0, 0, b.r * 2.1);
      gl.addColorStop(0, 'rgba(255, 224, 102, 0.5)');
      gl.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(0, 0, b.r * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.scale(1 / stretch, stretch);

    const g = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.42, b.r * 0.12, 0, 0, b.r * 1.05);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.32, b.main);
    g.addColorStop(1, b.dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, b.r, 0, Math.PI * 2);
    ctx.fill();

    // shine
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-b.r * 0.34, -b.r * 0.44, b.r * 0.22, b.r * 0.15, -0.7, 0, Math.PI * 2);
    ctx.fill();

    // face
    const ex = b.r * 0.3, ey = b.r * 0.04, er = Math.max(1.1, b.r * 0.105);
    ctx.fillStyle = 'rgba(70, 40, 60, 0.82)';
    ctx.beginPath();
    ctx.arc(-ex, ey, er, 0, Math.PI * 2);
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(70, 40, 60, 0.7)';
    ctx.lineWidth = Math.max(1, b.r * 0.075);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, b.r * 0.16, b.r * 0.3, 0.25 * Math.PI, 0.75 * Math.PI);
    ctx.stroke();

    ctx.restore();
  }

  /* ------------------------------------------------------------------ cat */

  function drawCat() {
    // ground shadow
    ctx.save();
    ctx.fillStyle = 'rgba(84, 56, 100, 0.16)';
    ctx.beginPath();
    ctx.ellipse(cat.x, groundY + 3 * S, 50 * S, 10 * S, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const bob = Math.sin(clock * 2.3) * 1.7 * S - cat.happy * 6 * S + cat.sad * 3 * S;
    const swing = Math.sin(clock * 2.6);

    ctx.save();
    ctx.translate(cat.x, groundY + bob);
    ctx.scale(S, S);
    if (cat.sad > 0) ctx.rotate(Math.sin(clock * 22) * 0.02 * cat.sad);

    drawTail(swing);
    drawBody();
    drawArms();
    drawEars();
    drawHead();
    drawBasket(swing);

    ctx.restore();
  }

  function drawTail(swing) {
    ctx.save();
    ctx.translate(26, -40);
    ctx.rotate(swing * 0.18 - 0.1 + cat.happy * 0.35 - cat.sad * 0.5);
    ctx.lineCap = 'round';
    ctx.strokeStyle = C.furDark;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(30, -4, 25, -42);
    ctx.stroke();
    ctx.strokeStyle = C.fur;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(30, -4, 25, -42);
    ctx.stroke();
    ctx.restore();
  }

  function drawBody() {
    // body
    ctx.fillStyle = C.fur;
    ctx.beginPath();
    ctx.ellipse(0, -48, 34, 44, 0, 0, Math.PI * 2);
    ctx.fill();

    // belly
    ctx.fillStyle = C.cream;
    ctx.beginPath();
    ctx.ellipse(0, -38, 21, 29, 0, 0, Math.PI * 2);
    ctx.fill();

    // front paws / feet
    ctx.fillStyle = C.fur;
    ctx.beginPath();
    ctx.ellipse(-16, -7, 13, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(16, -7, 13, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(-16, -5, 8, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(16, -5, 8, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // little stripe on the back
    ctx.strokeStyle = C.furDark;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-27, -70);
    ctx.quadraticCurveTo(-20, -62, -10, -60);
    ctx.stroke();
  }

  function drawArms() {
    const pawY = -150;
    ctx.strokeStyle = C.fur;
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      ctx.beginPath();
      ctx.moveTo(sgn * 24, -64);
      ctx.quadraticCurveTo(sgn * 40, -104, sgn * 31, pawY);
      ctx.stroke();
    }
    // paw tips resting on the rim
    ctx.fillStyle = C.cream;
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      ctx.beginPath();
      ctx.ellipse(sgn * 31, pawY + 2, 8, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawEars() {
    const ears = [[-1, 1], [1, -1]];
    for (let i = 0; i < 2; i++) {
      const sgn = ears[i][0];
      const flap = Math.sin(clock * 1.6 + i) * 1.2;
      ctx.fillStyle = C.fur;
      ctx.beginPath();
      ctx.moveTo(sgn * 26, -108);
      ctx.lineTo(sgn * 34 + flap * sgn, -140 - flap);
      ctx.lineTo(sgn * 6, -118);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = C.pink;
      ctx.beginPath();
      ctx.moveTo(sgn * 24, -110);
      ctx.lineTo(sgn * 30, -132);
      ctx.lineTo(sgn * 11, -117);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawHead() {
    const hy = -92, hr = 30;

    ctx.fillStyle = C.fur;
    ctx.beginPath();
    ctx.arc(0, hy, hr, 0, Math.PI * 2);
    ctx.fill();

    // forehead stripes
    ctx.strokeStyle = C.furDark;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8, hy - 24); ctx.lineTo(-8, hy - 17);
    ctx.moveTo(0, hy - 26); ctx.lineTo(0, hy - 18);
    ctx.moveTo(8, hy - 24); ctx.lineTo(8, hy - 17);
    ctx.stroke();

    drawFace(hy);
  }

  function drawFace(hy) {
    const happy = cat.happy > 0.12;
    const sad = cat.sad > 0.12;
    const closed = cat.blink > 0 && !happy && !sad;
    const eyeY = hy - 1;
    const eyeDX = 11;

    ctx.lineCap = 'round';
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = C.ink;

    if (happy) {
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        ctx.beginPath();
        ctx.moveTo(sgn * eyeDX - 6, eyeY + 3);
        ctx.quadraticCurveTo(sgn * eyeDX, eyeY - 7, sgn * eyeDX + 6, eyeY + 3);
        ctx.stroke();
      }
    } else if (sad) {
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        ctx.beginPath();
        ctx.moveTo(sgn * eyeDX - 6, eyeY - 3);
        ctx.quadraticCurveTo(sgn * eyeDX, eyeY + 5, sgn * eyeDX + 6, eyeY - 3);
        ctx.stroke();
      }
    } else if (closed) {
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        ctx.beginPath();
        ctx.moveTo(sgn * eyeDX - 6, eyeY);
        ctx.quadraticCurveTo(sgn * eyeDX, eyeY + 4, sgn * eyeDX + 6, eyeY);
        ctx.stroke();
      }
    } else {
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        ctx.fillStyle = C.ink;
        ctx.beginPath();
        ctx.ellipse(sgn * eyeDX, eyeY, 5.6, 6.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath();
        ctx.arc(sgn * eyeDX + 2, eyeY - 2.6, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // muzzle
    ctx.fillStyle = C.cream;
    ctx.beginPath();
    ctx.ellipse(0, hy + 10, 14, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // blush
    ctx.fillStyle = 'rgba(255, 143, 170, 0.45)';
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      ctx.beginPath();
      ctx.ellipse(sgn * 20, hy + 6, 6.2, 4.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // nose
    ctx.fillStyle = C.pink;
    ctx.beginPath();
    ctx.moveTo(-4.2, hy + 5);
    ctx.lineTo(4.2, hy + 5);
    ctx.lineTo(0, hy + 10);
    ctx.closePath();
    ctx.fill();

    // mouth
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    if (happy) {
      ctx.arc(0, hy + 12, 5.4, 0.15 * Math.PI, 0.85 * Math.PI);
    } else if (sad) {
      ctx.arc(0, hy + 22, 5.4, 1.15 * Math.PI, 1.85 * Math.PI);
    } else {
      ctx.moveTo(-5, hy + 12);
      ctx.quadraticCurveTo(-2.4, hy + 16, 0, hy + 12);
      ctx.quadraticCurveTo(2.4, hy + 16, 5, hy + 12);
    }
    ctx.stroke();

    // whiskers
    ctx.strokeStyle = 'rgba(120, 80, 90, 0.5)';
    ctx.lineWidth = 1.6;
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        ctx.moveTo(sgn * 12, hy + 8 + k * 4);
        ctx.lineTo(sgn * 34, hy + 3 + k * 8);
        ctx.stroke();
      }
    }
  }

  function drawBasket(swing) {
    const rimY = -CATCH_Y;
    const topW = 34, botW = 23, bottomY = -144;

    // paws behind the rim
    ctx.fillStyle = C.cream;
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      ctx.beginPath();
      ctx.ellipse(sgn * 31, rimY - 1, 7.5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // body of the basket
    ctx.fillStyle = C.basket;
    ctx.beginPath();
    ctx.moveTo(-topW, rimY + 1);
    ctx.quadraticCurveTo(-topW + 2, (rimY + bottomY) / 2, -botW, bottomY);
    ctx.quadraticCurveTo(0, bottomY + 6, botW, bottomY);
    ctx.quadraticCurveTo(topW - 2, (rimY + bottomY) / 2, topW, rimY + 1);
    ctx.closePath();
    ctx.fill();

    // weave
    ctx.strokeStyle = C.basketWarm;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (let k = 1; k <= 3; k++) {
      const t = k / 4;
      const y = rimY + (bottomY - rimY) * t + 2;
      const w = topW + (botW - topW) * t;
      ctx.beginPath();
      ctx.moveTo(-w + 1, y);
      ctx.quadraticCurveTo(0, y + 4, w - 1, y);
      ctx.stroke();
    }
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 11, rimY + 5);
      ctx.lineTo(k * 8.5, bottomY - 1);
      ctx.stroke();
    }

    // rim
    ctx.fillStyle = C.basketDark;
    ctx.beginPath();
    ctx.ellipse(0, rimY, topW + 2.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.basket;
    ctx.beginPath();
    ctx.ellipse(0, rimY - 1.5, topW + 1, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.basketIn;
    ctx.beginPath();
    ctx.ellipse(0, rimY - 1.5, topW - 6, 5.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // a tiny ribbon on the rim for cuteness
    const ribX = -topW + 9 + Math.sin(swing * 0.6) * 0.6;
    ctx.fillStyle = '#ff8fb1';
    ctx.beginPath();
    ctx.ellipse(ribX - 4, rimY - 4, 5, 3.4, -0.5, 0, Math.PI * 2);
    ctx.ellipse(ribX + 4, rimY - 4, 5, 3.4, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ribX, rimY - 4, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ------------------------------------------------------------- particles */

  function drawPop(p) {
    const t = clamp(p.life / p.max, 0, 1);

    if (p.kind === 'text') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillStyle = p.color;
      ctx.font = '800 ' + p.size.toFixed(1) + 'px ui-rounded, "Nunito", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.5);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (0.4 + 0.6 * t), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ------------------------------------------------------------------ loop */

  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    dt = Math.min(dt, 1 / 30);
    update(dt);
    render();
  }

  /* ---------------------------------------------------------------- input */

  function pointerToCat(clientX) {
    const rect = canvas.getBoundingClientRect();
    cat.target = clamp(clientX - rect.left, playMargin, W - playMargin);
  }

  canvas.addEventListener('pointermove', function (e) {
    if (state !== 'playing') return;
    pointerToCat(e.clientX);
  });

  canvas.addEventListener('pointerdown', function (e) {
    if (state !== 'playing') return;
    pointerToCat(e.clientX);
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
  });

  canvas.addEventListener('touchstart', function (e) {
    if (state === 'playing') e.preventDefault();
  }, { passive: false });

  window.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      keys.left = true;
      if (state === 'playing') e.preventDefault();
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      keys.right = true;
      if (state === 'playing') e.preventDefault();
    } else if ((e.key === 'Enter' || e.key === ' ') && state !== 'playing') {
      e.preventDefault();
      startGame();
    }
  });

  window.addEventListener('keyup', function (e) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  });

  btnStart.addEventListener('click', startGame);
  btnAgain.addEventListener('click', startGame);

  document.addEventListener('visibilitychange', function () {
    lastTs = 0;
  });

  window.addEventListener('resize', resize);
  if (window.ResizeObserver) {
    new ResizeObserver(function () { resize(); }).observe(canvas);
  }

  /* ----------------------------------------------------------------- boot */

  resize();
  updateHud();
  requestAnimationFrame(frame);
})();
