/* ============================================================
 * people.js — 雪地、通向树下的小路、一男一女模糊剪影
 * 剧情：分立路两旁 → 沿路走向树下 → 相拥（含心形粒子）
 * 性别靠轮廓区分：男=短发/宽肩/裤装/略高；女=长发/裙摆/略矮
 * ============================================================ */
(function (X) {
  'use strict';

  const People = {};
  X.People = People;
  const FX = X.FX;

  // 世界坐标（树在原点，地面 y=groundY）
  const gy = X.CFG.groundY;
  // 注意：本投影中 z 越小越靠近相机、屏幕越靠下；树在 z=0，人站在树前方(z<0)的地面上
  const START = { male: { x: -7.5, z: -2.0 }, female: { x: 7.5, z: -2.0 } };
  const MEET  = { male: { x: -1.25, z: -6.0 }, female: { x: 1.25, z: -6.0 } };
  const HUG   = { male: { x: -0.5, z: -6.2 }, female: { x: 0.5, z: -6.2 } };

  // ---------- 雪地 + 小路 ----------
  People.drawGround = function (ctx, W, H, theme, t) {
    // 地面远景雪坡（用投影后的地平线区域填一层渐变）
    const horizon = X.project(0, gy, 120, W, H).y;
    const g = ctx.createLinearGradient(0, horizon - 40, 0, H);
    g.addColorStop(0, 'rgba(45,20,52,0)');
    g.addColorStop(0.35, theme.ground + '0.55)');
    g.addColorStop(1, theme.groundBottom || 'rgba(12,4,18,0.96)');
    ctx.fillStyle = g;
    ctx.fillRect(0, horizon - 40, W, H - horizon + 40);

    // 小路：从近处(z=22)通向树前(z=0)，两侧有柔光边缘
    const halfW = 2.8;
    // 路从前景(z=-12,屏幕下方)延伸到树下(z=3,屏幕上方)
    const nearL = X.project(-halfW, gy, -12, W, H);
    const nearR = X.project(halfW, gy, -12, W, H);
    const farL  = X.project(-halfW * 0.7, gy, 3, W, H);
    const farR  = X.project(halfW * 0.7, gy, 3, W, H);

    ctx.save();
    const pg = ctx.createLinearGradient(0, farL.y, 0, nearL.y);
    // 两端淡出、中段柔和，避免硬边梯形感
    pg.addColorStop(0, theme.path + '0.02)');
    pg.addColorStop(0.45, theme.path + '0.11)');
    pg.addColorStop(0.78, theme.path + '0.07)');
    pg.addColorStop(1, theme.path + '0.00)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.moveTo(farL.x, farL.y); ctx.lineTo(farR.x, farR.y);
    ctx.lineTo(nearR.x, nearR.y); ctx.lineTo(nearL.x, nearL.y);
    ctx.closePath(); ctx.fill();

    // 路沿微光（更克制）
    ctx.strokeStyle = theme.path + '0.18)';
    ctx.lineWidth = 1.2;
    ctx.shadowColor = theme.ribbon; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(farL.x, farL.y); ctx.lineTo(nearL.x, nearL.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(farR.x, farR.y); ctx.lineTo(nearR.x, nearR.y); ctx.stroke();
    ctx.shadowBlur = 0;

    // 路两侧小灯串（引导视线到树下）
    for (let z = -10; z <= 3; z += 2.6) {
      for (const side of [-1, 1]) {
        const lp = X.project(side * (halfW + 0.45), gy + 0.15, z, W, H);
        const a = 0.25 + 0.25 * Math.sin(t * 0.003 + z);
        FX.glowDot(ctx, lp.x, lp.y, 9 * lp.scale * 0.04, '#ffd98a', a);
      }
    }
    ctx.restore();
  };

  // ---------- 画一个模糊剪影小人 ----------
  // height: 世界坐标身高 -> 屏幕像素；gender: 'male' | 'female'
  function drawSilhouette(ctx, sx, sy, h, gender, walkPhase, hugLean, alpha, theme) {
    if (h < 6) return;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.globalAlpha = alpha;
    // 拥抱时身体朝对方微微倾斜
    ctx.rotate(hugLean * (gender === 'male' ? 1 : -1) * 0.13);

    const rim = gender === 'male' ? 'rgba(180,205,255,0.55)' : 'rgba(255,160,210,0.65)';
    const body = '#160a1e';
    const legSwing = Math.sin(walkPhase) * h * 0.085;
    const bob = Math.abs(Math.sin(walkPhase)) * h * 0.018;

    // 柔焦轮廓：移除高成本的 ctx.filter 全屏模糊，改用单次 shadow 描边光晕
    // （仅 2 个剪影，成本可忽略；视觉效果接近）
    ctx.shadowColor = rim;
    ctx.shadowBlur = Math.max(6, h * 0.09);

    // 腿（走路摆动）
    ctx.fillStyle = body;
    const hipY = -h * 0.42 - bob;
    const legW = h * (gender === 'male' ? 0.085 : 0.065);
    ctx.beginPath();
    ctx.moveTo(-legW * 1.2, hipY);
    ctx.lineTo(-legW * 0.2 + legSwing, 0);
    ctx.lineTo(-legW * 1.8 + legSwing, 0);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(legW * 0.2, hipY);
    ctx.lineTo(legW * 1.8 - legSwing, 0);
    ctx.lineTo(legW * 0.2 - legSwing, 0);
    ctx.closePath(); ctx.fill();

    if (gender === 'male') {
      // 男：宽肩、梯形上衣、短发
      const sh = h * 0.23, waist = h * 0.15;
      const shoulderY = -h * 0.84 - bob;
      ctx.beginPath();
      ctx.moveTo(-sh, shoulderY); ctx.lineTo(sh, shoulderY);
      ctx.lineTo(waist, hipY + 2); ctx.lineTo(-waist, hipY + 2);
      ctx.closePath(); ctx.fill();
      // 手臂
      const armSwing = Math.sin(walkPhase + Math.PI) * h * 0.06;
      ctx.beginPath();
      ctx.moveTo(-sh, shoulderY + 2); ctx.lineTo(-sh - h * 0.05, hipY + armSwing);
      ctx.lineTo(-sh + h * 0.01, hipY + armSwing); ctx.lineTo(-sh + h * 0.06, shoulderY + 8);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sh, shoulderY + 2); ctx.lineTo(sh + h * 0.05, hipY - armSwing);
      ctx.lineTo(sh - h * 0.01, hipY - armSwing); ctx.lineTo(sh - h * 0.06, shoulderY + 8);
      ctx.closePath(); ctx.fill();
      // 头 + 短发
      const headR = h * 0.105, headY = -h * 0.93 - bob;
      ctx.beginPath(); ctx.arc(0, headY, headR, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.arc(0, headY - headR * 0.18, headR * 1.06, Math.PI * 1.05, Math.PI * 1.95);
      ctx.closePath(); ctx.fill();
    } else {
      // 女：收腰、A 字裙摆、长发飘垂
      const sh = h * 0.145, waist = h * 0.095, skirt = h * 0.27;
      const shoulderY = -h * 0.80 - bob;
      ctx.beginPath();
      ctx.moveTo(-sh, shoulderY); ctx.lineTo(sh, shoulderY);
      ctx.lineTo(waist, -h * 0.56 - bob); ctx.lineTo(skirt, -h * 0.30 - bob);
      ctx.lineTo(-skirt, -h * 0.30 - bob); ctx.lineTo(-waist, -h * 0.56 - bob);
      ctx.closePath(); ctx.fill();
      // 手臂
      const armSwing = Math.sin(walkPhase + Math.PI) * h * 0.05;
      ctx.beginPath();
      ctx.moveTo(-sh, shoulderY + 2); ctx.lineTo(-sh - h * 0.045, -h * 0.44 + armSwing);
      ctx.lineTo(-sh + h * 0.01, -h * 0.44 + armSwing); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sh, shoulderY + 2); ctx.lineTo(sh + h * 0.045, -h * 0.44 - armSwing);
      ctx.lineTo(sh - h * 0.01, -h * 0.44 - armSwing); ctx.closePath(); ctx.fill();
      // 头 + 长发（垂到肩下，随风轻摆）
      const headR = h * 0.098, headY = -h * 0.90 - bob;
      const hairSway = Math.sin(walkPhase * 0.5) * h * 0.02;
      ctx.beginPath(); ctx.arc(0, headY, headR, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-headR * 1.05, headY - headR * 0.2);
      ctx.quadraticCurveTo(-headR * 1.5 + hairSway, headY + h * 0.12, -headR * 1.1 + hairSway, -h * 0.60 - bob);
      ctx.lineTo(headR * 1.1 + hairSway, -h * 0.60 - bob);
      ctx.quadraticCurveTo(headR * 1.5 + hairSway, headY + h * 0.12, headR * 1.05, headY - headR * 0.2);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- 根据剧情状态计算两人位置并绘制 ----------
  // phase: 'idle' | 'walking' | 'hug' | 'celebrate'
  // p: 0..1 当前阶段进度
  People.draw = function (ctx, W, H, t, phase, p, theme, hook) {
    let mx, mz, fx, fz, walkPhase, hugLean = 0, alpha = 1;

    if (phase === 'idle') {
      mx = START.male.x; mz = START.male.z;
      fx = START.female.x; fz = START.female.z;
      walkPhase = t * 0.0012; // 原地轻微呼吸摆动
      alpha = X.clamp((t - 0) / 1000, 0.85, 1);
    } else if (phase === 'walking') {
      const e = X.easeInOutCubic(p);
      mx = X.lerp(START.male.x, MEET.male.x, e);
      mz = X.lerp(START.male.z, MEET.male.z, e);
      fx = X.lerp(START.female.x, MEET.female.x, e);
      fz = X.lerp(START.female.z, MEET.female.z, e);
      walkPhase = p * Math.PI * 12; // 走路步频
    } else {
      // hug / celebrate：靠近相拥
      const e = phase === 'hug' ? X.easeOutCubic(p) : 1;
      mx = X.lerp(MEET.male.x, HUG.male.x, e);
      mz = X.lerp(MEET.male.z, HUG.male.z, e);
      fx = X.lerp(MEET.female.x, HUG.female.x, e);
      fz = X.lerp(MEET.female.z, HUG.female.z, e);
      walkPhase = 0;
      hugLean = e;
    }

    // 投影并计算身高（世界身高 2.5 / 2.3）
    const mp = X.project(mx, gy, mz, W, H);
    const fp = X.project(fx, gy, fz, W, H);
    const mh = 3.6 * mp.scale;
    const fh = 3.35 * fp.scale;

    // 脚下柔光投影（接地感）
    FX.glowDot(ctx, mp.x, mp.y, mh * 0.28, theme.glow + '0.28)', 0.7);
    FX.glowDot(ctx, fp.x, fp.y, fh * 0.28, theme.glow + '0.28)', 0.7);

    // 按深度排序后画
    const items = [
      { p: mp, h: mh, g: 'male', lean: hugLean },
      { p: fp, h: fh, g: 'female', lean: hugLean }
    ].sort((a, b) => b.p.z - a.p.z);
    for (const it of items) {
      drawSilhouette(ctx, it.p.x, it.p.y, it.h, it.g, walkPhase, it.lean, alpha, theme);
    }

    // 相拥时在两人中间冒爱心 + 暖光
    if (phase === 'hug' || phase === 'celebrate') {
      const cx = (mp.x + fp.x) * 0.5;
      const cy = (mp.y + fp.y) * 0.5 - Math.max(mh, fh) * 0.62;
      FX.glowDot(ctx, cx, cy, Math.max(mh, fh) * 0.55, 'rgba(255,140,200,0.35)', 0.8);
      if (hook && hook.onHugCenter) hook.onHugCenter(cx, cy);
    }
    return { male: mp, female: fp };
  };

})(window.Xmas);
