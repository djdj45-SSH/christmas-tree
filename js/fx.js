/* ============================================================
 * fx.js — 背景星空、飘雪、彗星、烟花、爱心粒子、光晕工具
 * ============================================================ */
(function (X) {
  'use strict';

  const FX = {};
  X.FX = FX;

  // ---------- 静态星空 ----------
  let stars = [];
  FX.initStars = function () {
    stars = [];
    for (let i = 0; i < 220; i++) {
      stars.push({
        x: Math.random(), y: Math.random() * 0.78,
        r: X.rand(0.4, 1.7),
        phase: X.rand(0, Math.PI * 2),
        speed: X.rand(0.001, 0.003),
        tinted: Math.random() < 0.35
      });
    }
  };

  // 天空渐变 + 中心柔光 + 静态星预渲染到离屏画布，仅尺寸/主题变化时重建
  let skyCache = null, skyKey = '';
  function buildSkyCache(W, H, theme) {
    const key = W + 'x' + H + ':' + theme.name;
    if (skyCache && skyKey === key) return;
    skyKey = key;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g2 = c.getContext('2d');
    const g = g2.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, theme.skyTop);
    g.addColorStop(0.55, theme.skyMid);
    g.addColorStop(1, theme.skyBottom);
    g2.fillStyle = g;
    g2.fillRect(0, 0, W, H);

    // 顶部横向镜头光带（参考图里的蓝紫电影光晕）
    const band = g2.createLinearGradient(0, 0, 0, H * 0.22);
    band.addColorStop(0, 'rgba(70,50,130,0.22)');
    band.addColorStop(0.45, 'rgba(120,70,160,0.10)');
    band.addColorStop(1, 'rgba(0,0,0,0)');
    g2.fillStyle = band;
    g2.fillRect(0, 0, W, H * 0.22);

    // 中心粉紫柔光（树后氛围光，比之前更饱满）
    const halo = g2.createRadialGradient(W * .5, H * .48, 0, W * .5, H * .48, Math.min(W, H) * .62);
    halo.addColorStop(0, theme.glow + '0.22)');
    halo.addColorStop(0.45, theme.glow + '0.08)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    g2.fillStyle = halo;
    g2.fillRect(0, 0, W, H);

    // 背景虚化散景光斑（bokeh，电影景深，静态预渲染零每帧成本；克制不抢主体）
    const bColors = ['#ff6fb5', '#ff9ed0', '#bfe3ff', '#c9a6ff', '#ffd98a'];
    for (let i = 0; i < 18; i++) {
      const bx = X.rand(0.02, 0.98) * W;
      const by = X.rand(0.04, 0.92) * H;
      const br = X.rand(20, 62);
      const bs = X.bokeh(bColors[i % bColors.length]);
      g2.globalAlpha = X.rand(0.18, 0.38);
      g2.drawImage(bs, bx - br, by - br, br * 2, br * 2);
    }
    g2.globalAlpha = 1;

    // 静态星（用 fillRect 代替 arc，小点更快）
    for (const s of stars) {
      g2.fillStyle = s.tinted ? 'rgba(255,205,230,0.55)' : 'rgba(255,245,255,0.6)';
      g2.fillRect(s.x * W, s.y * H, s.r * 1.6, s.r * 1.6);
    }
    skyCache = c;
  }

  FX.drawSky = function (ctx, W, H, theme, t) {
    buildSkyCache(W, H, theme);
    ctx.drawImage(skyCache, 0, 0, W, H);
    // 少量动态闪烁星（约 40 颗，用 fillRect）
    for (let i = 0; i < stars.length; i += 5) {
      const s = stars[i];
      const a = 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
      ctx.fillStyle = s.tinted ? `rgba(255,205,230,${a})` : `rgba(255,245,255,${a})`;
      const r = s.r * 1.6;
      ctx.fillRect(s.x * W, s.y * H, r, r);
    }
  };

  // ---------- 飘雪 ----------
  let snow = [];
  FX.initSnow = function () {
    snow = [];
    for (let i = 0; i < 160; i++) {
      snow.push({
        x: Math.random(), y: Math.random(),
        r: X.rand(0.8, 2.6),
        vy: X.rand(0.00018, 0.00055),
        vx: X.rand(-0.00012, 0.00012),
        phase: X.rand(0, Math.PI * 2),
        depth: X.rand(0.4, 1)
      });
    }
  };
  FX.drawSnow = function (ctx, W, H, dt, theme) {
    ctx.save();
    const snowColor = (theme && theme.snowColor) || '#fff4fb';
    for (const s of snow) {
      s.y += s.vy * dt;
      s.x += (s.vx + Math.sin(s.phase + performance.now() * 0.0006) * 0.00008) * dt;
      if (s.y > 1.02) { s.y = -0.02; s.x = Math.random(); }
      if (s.x < -0.02) s.x = 1.02;
      if (s.x > 1.02) s.x = -0.02;
      ctx.globalAlpha = 0.25 + 0.5 * s.depth;
      ctx.fillStyle = snowColor;
      ctx.beginPath();
      ctx.arc(s.x * W, s.y * H, s.r * s.depth, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  // ---------- 彗星（开场分镜用）----------
  FX.comet = null;
  FX.launchComet = function (W, H) {
    FX.comet = {
      x: -W * 0.15, y: H * 0.12,
      tx: W * 0.5, ty: H * 0.72,
      t: 0, dur: 1500,
      trail: []
    };
  };
  FX.drawComet = function (ctx, dt) {
    const c = FX.comet;
    if (!c) return false;
    c.t += dt;
    const p = X.clamp(c.t / c.dur, 0, 1);
    const e = X.easeInOutCubic(p);
    c.x = X.lerp(-X.view.W * 0.15, X.view.W * 0.5, e);
    c.y = X.lerp(X.view.H * 0.10, X.view.H * 0.72, e);
    c.trail.push({ x: c.x, y: c.y, a: 1 });
    if (c.trail.length > 34) c.trail.shift();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < c.trail.length; i++) {
      const pt = c.trail[i], k = i / c.trail.length;
      ctx.fillStyle = `rgba(255,150,210,${k * 0.55})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1 + k * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    X.drawGlow(ctx, c.x, c.y, 14, '#ff9ed0', 0.95);
    ctx.restore();
    return p >= 1; // 到达地面
  };

  // ---------- 烟花系统 ----------
  let rockets = [], sparks = [], hearts = [];
  const FB_COLORS = ['#ff6fb5', '#ffd98a', '#bfe3ff', '#ff9ed0', '#fff0f6', '#c9a6ff', '#7dffb0'];

  FX.launchFirework = function (W, H, targetX, targetY) {
    const tx = targetX != null ? targetX : X.rand(W * 0.12, W * 0.88);
    const ty = targetY != null ? targetY : X.rand(H * 0.12, H * 0.45);
    rockets.push({
      x: X.rand(W * 0.15, W * 0.85), y: H + 10,
      tx, ty, t: 0, dur: X.rand(620, 950),
      trail: [], color: X.pick(FB_COLORS)
    });
  };
  FX.burstFireworks = function (W, H, n) {
    for (let i = 0; i < n; i++) FX.launchFirework(W, H);
  };
  function explode(x, y, color) {
    const count = 70 + (Math.random() * 45 | 0);
    const base = color || X.pick(FB_COLORS);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + X.rand(-0.06, 0.06);
      const spd = X.rand(1.2, 5.2) * (Math.random() < 0.25 ? 1.35 : 1);
      const color = Math.random() < 0.72 ? base : X.pick(FB_COLORS);
      sparks.push({
        x, y,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 1, decay: X.rand(0.008, 0.017),
        r: X.rand(1.1, 2.8),
        color, sprite: X.sprite(color),
        px: x, py: y   // 上一帧位置，用一条线代替 trail 数组
      });
    }
  }

  // ---------- 爱心粒子（相拥时）----------
  FX.emitHearts = function (x, y, n) {
    for (let i = 0; i < n; i++) {
      hearts.push({
        x: x + X.rand(-26, 26), y: y + X.rand(-10, 14),
        vx: X.rand(-0.45, 0.45), vy: X.rand(-1.5, -0.7),
        size: X.rand(5, 11), life: 1, decay: X.rand(0.008, 0.015),
        rot: X.rand(-0.3, 0.3), color: X.pick(['#ff6fb5', '#ff9ed0', '#ffd98a'])
      });
    }
  };

  function drawHeart(ctx, x, y, size, rot, color, alpha) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    const s = size;
    ctx.moveTo(0, s * 0.35);
    ctx.bezierCurveTo(-s, -s * 0.25, -s * 0.55, -s, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.55, -s, s, -s * 0.25, 0, s * 0.35);
    ctx.fill();
    ctx.restore();
  }

  FX.drawAndUpdate = function (ctx, dt) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const dtf = dt / 16.67;

    // 升空火箭
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.t += dt;
      const p = X.clamp(r.t / r.dur, 0, 1);
      const e = X.easeOutCubic(p);
      r.x = X.lerp(r.x, r.tx, 0.06);
      r.y = X.lerp(X.view.H + 10, r.ty, e);
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 12) r.trail.shift();
      for (let j = 0; j < r.trail.length; j++) {
        const k = j / r.trail.length;
        ctx.fillStyle = r.color;
        ctx.globalAlpha = k * 0.7;
        ctx.beginPath(); ctx.arc(r.trail[j].x, r.trail[j].y, 0.8 + k * 1.8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (p >= 1) {
        explode(r.tx, r.ty, r.color);
        rockets.splice(i, 1);
      }
    }

    // 烟花碎屑：精灵替代 shadowBlur；一条线段替代 5 元 trail 数组
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.px = s.x; s.py = s.y;
      s.x += s.vx * dtf; s.y += s.vy * dtf;
      s.vy += 0.032 * dtf; s.vx *= 0.988; s.vy *= 0.988;
      s.life -= s.decay * dtf;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      // 拖尾线
      ctx.globalAlpha = s.life * 0.45;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.r * 0.9;
      ctx.beginPath();
      ctx.moveTo(s.px, s.py); ctx.lineTo(s.x, s.y); ctx.stroke();
      // 发光头（精灵）
      const d = s.r * s.life * 3.2;
      ctx.globalAlpha = s.life;
      ctx.drawImage(s.sprite, s.x - d * 0.5, s.y - d * 0.5, d, d);
    }

    // 爱心
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.x += h.vx * dtf + Math.sin(performance.now() * 0.002 + i) * 0.25;
      h.y += h.vy * dtf;
      h.vy *= 0.992; h.life -= h.decay * dtf;
      if (h.life <= 0) { hearts.splice(i, 1); continue; }
      drawHeart(ctx, h.x, h.y, h.size, h.rot, h.color, h.life);
    }
    ctx.restore();
  };

  // 柔和光点（通用）：精灵替代 createRadialGradient
  FX.glowDot = function (ctx, x, y, r, color, alpha) {
    X.drawHalo(ctx, x, y, r, color, alpha);
  };

})(window.Xmas);
