/* ============================================================
 * tree.js — 3D 粒子圣诞树 + 顶星 + 螺旋光带 + 树灯点亮波纹
 * 关键：圆锥半径必须「底宽顶窄」，避免漏斗 bug
 * ============================================================ */
(function (X) {
  'use strict';

  const Tree = {};
  X.Tree = Tree;
  const FX = X.FX;

  let particles = [];
  let lights = [];
  let lightWave = -1;      // 树灯点亮进度 0..1，-1 表示未触发
  let lightGlow = 0;       // 整体亮度增益（相拥后提升）
  let burst = 0;           // 剧情爆散/泛光用（CELEBRATE），手势散开由 mode 驱动
  let explodeTarget = 0;   // 剧情爆发目标值
  // 参考项目三模式：tree=聚成树 / scatter=散开 / focus=聚焦某张照片
  let mode = 'tree';
  let modeMix = 0;         // 0=树形，1=散开/聚焦退散（逐帧平滑，对应 mesh.position.lerp）
  let textShown = false;   // ✌ 金色祝福文字显示时背景散得更远（×5）

  // 世界坐标生成：t=0 在树底，t=1 在树顶
  function conePoint(t, ang, rScale) {
    const y = X.CFG.groundY + t * X.CFG.treeHeight;
    // 半径自底向顶递减（底宽顶窄），并带轻微内凹的松树枝层次
    const r = X.CFG.treeRadius * Math.pow(1 - t, 0.92) * rScale;
    return { x: Math.cos(ang) * r, y, z: Math.sin(ang) * r };
  }

  Tree.init = function () {
    particles = [];
    lights = [];
    const N = X.CFG.treeParticles;
    const GOLDEN = 2.399963229728653; // 黄金角，分布最均匀

    for (let i = 0; i < N; i++) {
      // 按圆锥侧面积分布（密度∝(1-t)），顶部自然稀疏，避免叠加过曝
      const t = 1 - Math.sqrt(1 - Math.random() * 0.999);
      const ang = i * GOLDEN + X.rand(-0.08, 0.08);
      const rScale = X.rand(0.72, 1.06);
      const p = conePoint(t, ang, rScale);
      // 开场星云/散开位置（围绕中心的一个扁平旋转盘）
      const sAng = X.rand(0, Math.PI * 2), sR = X.rand(0.5, 22);
      const sx = Math.cos(sAng) * sR, sz = Math.sin(sAng) * sR;
      const sy = X.CFG.groundY + X.rand(-1, 3);
      const color = X.pick(X.THEMES.pink.palette);
      // 约 6% 的粒子是十字星芒（参考图标志性 sparkle），其余为发光圆点
      const isStar = Math.random() < 0.06;
      particles.push({
        tx: p.x, ty: p.y, tz: p.z,      // 树目标坐标
        sx, sy, sz,                      // 散开坐标
        color,
        sprite: isStar ? X.starburst(color) : X.sprite(color),
        isStar,
        size: isStar ? X.rand(2.2, 4.0) : X.rand(0.9, 2.4),
        phase: X.rand(0, Math.PI * 2),
        twinkle: X.rand(0.002, 0.006),
        bx: X.rand(-1, 1), by: X.rand(-0.2, 1), bz: X.rand(-1, 1) // 爆发方向（扁平化，减少对象）
      });
    }

    // 树灯：沿树表面螺旋分布的亮点，相拥时自下而上「亮一圈」
    const L = X.CFG.lightCount;
    for (let i = 0; i < L; i++) {
      const t = i / L;
      const turns = 22;
      const ang = t * Math.PI * 2 * turns;
      const p = conePoint(t, ang, 1.03);
      lights.push({ t, x: p.x, y: p.y, z: p.z, hue: X.rand(0, 1), phase: X.rand(0, 6.28) });
    }
  };

  // 切换主题时更新粒子颜色与对应精灵
  Tree.setTheme = function (theme) {
    for (const p of particles) {
      p.color = X.pick(theme.palette);
      p.sprite = p.isStar ? X.starburst(p.color) : X.sprite(p.color);
    }
  };

  Tree.triggerLightUp = function () {
    lightWave = 0;
  };
  Tree.resetLights = function () {
    lightWave = -1; lightGlow = 0; burst = 0; explodeTarget = 0;
  };
  Tree.triggerBurst = function () {
    burst = 1;
  };
  Tree.setExplode = function (on) {
    explodeTarget = on ? 1 : 0;
  };
  Tree.getExplode = function () { return burst; };

  // 参考项目三模式入口
  Tree.setMode = function (m) { mode = m || 'tree'; };
  Tree.getMode = function () { return mode; };
  Tree.setTextShown = function (v) { textShown = !!v; };

  // gather: 0 = 完全散开（星云盘），1 = 完全聚成树
  // ribbonProgress: 0..1 光带绕树进度（开场）
  Tree.draw = function (ctx, W, H, dt, t, gather, theme, ribbonProgress) {
    if (lightWave >= 0 && lightWave < 1.4) lightWave += dt / 1900;
    if (lightWave > 1.4) lightWave = 1.4;
    burst += (explodeTarget - burst) * Math.min(1, dt / 1000 * 3.4);
    // 模式混合：tree→0，scatter/focus→1（对应参考项目 mesh.position.lerp(targetPos,0.05)）
    const targetMix = mode === 'tree' ? 0 : 1;
    modeMix += (targetMix - modeMix) * Math.min(1, dt / 1000 * 3.0);
    // 散开倍率：✌ 金色文字显示 ×5、聚焦 ×1.5、普通散开 ×1（与参考项目一致）
    const scatterMul = mode === 'focus' ? 1.5 : (textShown ? 5.0 : 1.0);
    // 亮起后维持柔和常亮
    const targetGlow = lightWave >= 0 ? Math.min(1, lightWave) : 0;
    lightGlow = X.lerp(lightGlow, targetGlow, 0.08);

    const eGather = X.easeOutCubic(X.clamp(gather, 0, 1));
    const c = X.cam;
    const glowScale = 1 + lightGlow * 0.4;
    const alphaBase = 0.92 + lightGlow * 0.45;
    const ex = burst * burst;          // 剧情爆发强度
    const burstK = ex * 5.0;           // 粒子沿随机方向炸开距离
    const spriteAlpha = 1.0; // 精灵中心是白核、边缘柔光，需满 alpha 才有足够亮度

    // 散开/聚焦时树形装饰（灯、光带、顶星）淡出，避免抢照片/文字
    const treeVis = 1 - modeMix;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 粒子：加法混合满足交换律，无需深度排序；drawImage 精灵替代 shadowBlur
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      // 树形目标（含开场汇聚）与散开目标按 modeMix 插值
      const twx = p.sx + (p.tx - p.sx) * eGather;
      const twy = p.sy + (p.ty - p.sy) * eGather;
      const twz = p.sz + (p.tz - p.sz) * eGather;
      let wx = twx + (p.sx * scatterMul - twx) * modeMix;
      let wy = twy + (p.sy * scatterMul - twy) * modeMix;
      let wz = twz + (p.sz * scatterMul - twz) * modeMix;
      if (burstK > 0) {
        wx += p.bx * burstK;
        wy += p.by * burstK * 0.75 + ex * (p.phase / 6.28 - 0.35) * 3.4; // 炸开时略微上浮
        wz += p.bz * burstK;
      }
      // 内联投影（复用每帧缓存的三角函数）
      let x = wx * c.cy - wz * c.sy;
      let z = wx * c.sy + wz * c.cy;
      const dy = wy - c.camY;
      const y = dy * c.cx - z * c.sx;
      z = dy * c.sx + z * c.cx;
      const depth = c.camDist + z;
      const scale = c.fov / (depth > 4 ? depth : 4);
      const sx = c.halfW + x * scale;
      const sy = c.halfH - y * scale;

      const tw = 0.55 + 0.45 * Math.sin(t * p.twinkle + p.phase);
      const r = Math.max(0.5, p.size * scale * 0.032 * glowScale);
      // 星芒粒子更大、闪烁更明显（模拟参考图里一闪一闪的十字光）
      const starBoost = p.isStar ? (0.65 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.004 + p.phase))) : 1;
      ctx.globalAlpha = X.clamp((0.30 + 0.52 * tw) * alphaBase, 0, 0.95) * spriteAlpha * starBoost * (1 - ex * 0.25);
      const d = r * (p.isStar ? 5.2 : 3.4);
      ctx.drawImage(p.sprite, sx - d * 0.5, sy - d * 0.5, d, d);
    }

    // ---- 树灯：自下而上点亮一圈的波纹（精灵替代 createRadialGradient）----
    if (lightWave >= 0 && treeVis > 0.02) {
      const haloSprite = X.halo('#ff9ed0');
      const coreSprite = X.sprite('#fff7e8');
      for (let i = 0; i < lights.length; i++) {
        const l = lights[i];
        const diff = lightWave - l.t;
        if (diff < 0) continue;
        const dd = (diff - 0.06) * 12;
        const flash = Math.exp(-dd * dd) * 1.6;
        const steady = 0.55 + 0.45 * Math.sin(t * 0.004 + l.phase);
        const a = X.clamp(0.35 * steady + flash, 0, 1) * treeVis;
        const pr = X.project(l.x, l.y, l.z, W, H);
        const r = Math.max(1.2, (2.2 + flash * 3) * pr.scale * 0.045);
        const haloR = r * 4.5;
        ctx.globalAlpha = a * 0.55;
        ctx.drawImage(haloSprite, pr.x - haloR, pr.y - haloR, haloR * 2, haloR * 2);
        const cd = r * 2.6;
        ctx.globalAlpha = a;
        ctx.drawImage(coreSprite, pr.x - cd * 0.5, pr.y - cd * 0.5, cd, cd);
      }
    }

    // ---- 螺旋光带（开场从下往上绕出树）----
    if (ribbonProgress > 0 && ribbonProgress < 1.15 && treeVis > 0.02) {
      const maxT = X.clamp(ribbonProgress, 0, 1);
      const steps = 120;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= steps; i++) {
        const s = (i / steps) * maxT;
        const ang = s * Math.PI * 2 * 9 + t * 0.0006;
        const p = conePoint(s, ang, 1.06);
        const pr = X.project(p.x, p.y, p.z, W, H);
        if (!started) { ctx.moveTo(pr.x, pr.y); started = true; }
        else ctx.lineTo(pr.x, pr.y);
      }
      const ra = (X.clamp(1.15 - ribbonProgress, 0, 1) * 0.9 + 0.12) * treeVis;
      ctx.strokeStyle = theme.ribbon;
      ctx.globalAlpha = ra * 0.28;
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.globalAlpha = ra;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // ---- 常驻绕树斜扫光带（参考图里横穿树身、末端带光球的亮线）----
    if (gather > 0.85 && treeVis > 0.02) {
      const sweep = (t * 0.00055) % 1; // 0..1 循环扫过
      const steps = 46;
      const trailStart = Math.max(0, sweep - 0.34);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= steps; i++) {
        const s = trailStart + (sweep - trailStart) * (i / steps);
        const ang = s * Math.PI * 2 * 2.2 + t * 0.0002;
        const p = conePoint(s, ang, 1.05);
        const pr = X.project(p.x, p.y, p.z, W, H);
        if (!started) { ctx.moveTo(pr.x, pr.y); started = true; }
        else ctx.lineTo(pr.x, pr.y);
      }
      const fade = Math.sin(sweep * Math.PI) * treeVis; // 两端淡入淡出
      ctx.strokeStyle = theme.ribbon;
      ctx.lineWidth = 2.0;
      ctx.globalAlpha = fade * 0.55;
      ctx.stroke();
      ctx.globalAlpha = 1;
      // 光带头部的大光球 + 星芒
      const headAng = sweep * Math.PI * 2 * 2.2 + t * 0.0002;
      const hp = conePoint(sweep, headAng, 1.05);
      const hpr = X.project(hp.x, hp.y, hp.z, W, H);
      const hr = 26 * hpr.scale * 0.045;
      X.drawHalo(ctx, hpr.x, hpr.y, hr * 2.4, '#ffb3de', fade * 0.7);
      ctx.globalAlpha = fade * 0.9;
      const sb = X.starburst('#ffffff');
      ctx.drawImage(sb, hpr.x - hr * 2, hpr.y - hr * 2, hr * 4, hr * 4);
      ctx.globalAlpha = 1;
    }

    // ---- 树顶巨型粉白光球（参考图顶部的发光球）----
    const top = { x: 0, y: X.CFG.groundY + X.CFG.treeHeight + 0.55, z: 0 };
    const sp = X.project(top.x, top.y, top.z, W, H);
    const starA = X.clamp(gather * 1.3, 0, 1) * (1 - burst * 0.5) * treeVis;
    const orb = (1.0 + 0.10 * Math.sin(t * 0.003)) * sp.scale * 0.22;
    X.drawHalo(ctx, sp.x, sp.y, orb * 8.0, '#ff7ec2', starA * (0.6 + lightGlow * 0.25));
    X.drawHalo(ctx, sp.x, sp.y, orb * 3.8, '#ffd0ec', starA * 0.9);
    X.drawGlow(ctx, sp.x, sp.y, orb * 1.6, '#ffffff', starA);
    const sbTop = X.starburst('#fff0f8');
    const sd = orb * 7.5;
    ctx.globalAlpha = starA * 0.9;
    ctx.drawImage(sbTop, sp.x - sd * 0.5, sp.y - sd * 0.5, sd, sd);
    ctx.globalAlpha = 1;

    ctx.restore();
  };

  function drawStar(ctx, cx, cy, spikes, outer, inner, rot, alpha) {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fff6d6';
    ctx.shadowColor = '#ffd98a'; ctx.shadowBlur = 22;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

})(window.Xmas);
