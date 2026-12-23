/* ============================================================
 * sprites.js — 预渲染发光精灵缓存（性能优化核心 + 电影感视觉）
 *
 * 所有「发光」视觉一次性预渲染成离屏位图并按颜色缓存：
 *   sprite()     发光圆点（树粒子 / 烟花）
 *   halo()       柔和光晕（树灯 / 顶星光球 / 投影）
 *   starburst()  十字星芒（参考图标志性的闪烁星点）
 *   bokeh()      虚化散景光斑（背景景深）
 * 渲染时只做 drawImage，零 shadowBlur / createRadialGradient / filter。
 * ============================================================ */
(function (X) {
  'use strict';

  const cache = new Map();
  const SIZE = 64;

  function hexToRgb(hex) {
    if (hex[0] !== '#') return null;
    let h = hex.slice(1);
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function canvas64() {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    return c;
  }

  // 发光圆点：白色高光核 + 彩色光晕 + 透明边缘
  function makeSprite(color) {
    const c = canvas64(), g = c.getContext('2d');
    const half = SIZE / 2;
    const rgb = hexToRgb(color) || [255, 255, 255];
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.00, 'rgba(255,255,255,1)');
    grad.addColorStop(0.28, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.98)`);
    grad.addColorStop(0.55, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.45)`);
    grad.addColorStop(1.00, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, SIZE, SIZE);
    return c;
  }

  // 柔和光晕（大光斑：树灯、顶星光球、地面投影）
  function makeHalo(color) {
    const c = canvas64(), g = c.getContext('2d');
    const half = SIZE / 2;
    const rgb = hexToRgb(color) || [255, 255, 255];
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.00, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.9)`);
    grad.addColorStop(0.28, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.36)`);
    grad.addColorStop(0.65, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.10)`);
    grad.addColorStop(1.00, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, SIZE, SIZE);
    return c;
  }

  // 十字星芒：中心光核 + 4 条细长光芒 + 4 条短斜芒（参考图标志性 sparkle）
  function makeStarburst(color) {
    const c = canvas64(), g = c.getContext('2d');
    const half = SIZE / 2;
    const rgb = hexToRgb(color) || [255, 255, 255];
    g.translate(half, half);
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, half * 0.55);
    halo.addColorStop(0, 'rgba(255,255,255,0.95)');
    halo.addColorStop(0.25, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.65)`);
    halo.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    g.fillStyle = halo;
    g.beginPath(); g.arc(0, 0, half * 0.55, 0, Math.PI * 2); g.fill();

    function ray(angle, len, width, alpha) {
      g.save(); g.rotate(angle);
      const grad = g.createLinearGradient(-len, 0, len, 0);
      grad.addColorStop(0.00, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
      grad.addColorStop(0.42, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha * 0.55})`);
      grad.addColorStop(0.50, `rgba(255,255,255,${alpha})`);
      grad.addColorStop(0.58, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha * 0.55})`);
      grad.addColorStop(1.00, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(-len, 0); g.lineTo(0, -width); g.lineTo(len, 0); g.lineTo(0, width);
      g.closePath(); g.fill();
      g.restore();
    }
    ray(0, half * 0.96, 1.8, 0.95);
    ray(Math.PI / 2, half * 0.96, 1.8, 0.95);
    ray(Math.PI / 4, half * 0.40, 1.1, 0.5);
    ray(-Math.PI / 4, half * 0.40, 1.1, 0.5);
    return c;
  }

  // 虚化散景光斑：柔和衰减的模糊光晕（电影景深，不抢主体）
  function makeBokeh(color) {
    const c = canvas64(), g = c.getContext('2d');
    const half = SIZE / 2;
    const rgb = hexToRgb(color) || [255, 160, 210];
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.00, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.22)`);
    grad.addColorStop(0.45, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.14)`);
    grad.addColorStop(0.78, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.06)`);
    grad.addColorStop(1.00, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, SIZE, SIZE);
    return c;
  }

  X.sprite = function (color) {
    let s = cache.get('s:' + color);
    if (!s) { s = makeSprite(color); cache.set('s:' + color, s); }
    return s;
  };
  X.halo = function (color) {
    let s = cache.get('h:' + color);
    if (!s) { s = makeHalo(color); cache.set('h:' + color, s); }
    return s;
  };
  X.starburst = function (color) {
    let s = cache.get('b:' + color);
    if (!s) { s = makeStarburst(color); cache.set('b:' + color, s); }
    return s;
  };
  X.bokeh = function (color) {
    let s = cache.get('k:' + color);
    if (!s) { s = makeBokeh(color); cache.set('k:' + color, s); }
    return s;
  };

  X.warmSprites = function (theme) {
    const colors = theme.palette.concat(['#ffe8a8', '#ffd98a', '#ff9ed0', '#fff7e8', '#ffffff', '#ff6fb5']);
    for (const c of colors) { X.sprite(c); X.halo(c); X.starburst(c); }
    for (const c of ['#ff6fb5', '#ff9ed0', '#bfe3ff', '#c9a6ff', '#ffd98a']) X.bokeh(c);
  };

  X.drawGlow = function (ctx, x, y, r, color, alpha) {
    const s = X.sprite(color);
    const d = r * 2.6;
    ctx.globalAlpha = alpha;
    ctx.drawImage(s, x - d * 0.5, y - d * 0.5, d, d);
  };

  X.drawHalo = function (ctx, x, y, radius, color, alpha) {
    const s = X.halo(color);
    ctx.globalAlpha = alpha;
    ctx.drawImage(s, x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = 1;
  };

})(window.Xmas);
