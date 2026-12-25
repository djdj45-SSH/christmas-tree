/* ============================================================
 * photos.js — 树上「照片粒子」系统（照搬参考项目 addPhotoToScene + 三模式运动）
 *   - 默认一张占位照片「请添加你的照片」，上传后自动移除
 *   - 每张照片带金色相框，围绕树身分布，参与 TREE / SCATTER / FOCUS 三种模式
 *   - ☝ FOCUS：随机选中一张照片移到屏幕中心放大 3.5 倍、正对相机，其余退散
 *   - ✌ 显示金色祝福文字时，背景（含照片）散得更远腾出空间
 * 相机投影沿用 config.js 的 X.project，与树粒子同一坐标系。
 * ============================================================ */
(function (X) {
  'use strict';

  const Photos = {};
  X.Photos = Photos;

  let list = [];
  let defaultPhoto = null;
  let focusIndex = -1;
  const FRAME_COLOR = '#d4af37'; // 与参考项目 CONFIG.colors.gold 一致

  // 生成默认占位照片纹理（参考项目 createTextTexture("请添加你的照片")）
  function placeholderImage() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#2a1420';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#d4af37';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 248, 248);
    g.fillStyle = '#fceea7';
    g.font = 'bold 26px "PingFang SC","Microsoft YaHei",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('📷', 128, 105);
    g.font = '20px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('请添加你的照片', 128, 160);
    return c;
  }

  function makeParticle(img, isDefault) {
    // 与参考项目一致：y ∈ [-7.5,7.5]，半径 6~10，随机角度
    const y = X.rand(-7.5, 7.5);
    const radius = X.rand(6, 10);
    const angle = X.rand(0, Math.PI * 2);
    const tx = radius * Math.cos(angle);
    const tz = radius * Math.sin(angle);
    // 参考项目 frame.lookAt(treePos.x*2, treePos.y, treePos.z*2) 的朝向倾角
    const tilt = Math.atan2(tz * 2 - tz, tx * 2 - tx) * 0.12;
    const ratio = img.width / img.height || 1;
    // 世界尺寸基准 2（与参考项目 width/height=2 一致），长边归一
    const w = ratio >= 1 ? 2 : 2 * ratio;
    const h = ratio >= 1 ? 2 / ratio : 2;
    return {
      img,
      isDefault: !!isDefault,
      tx, ty: y, tz,
      sx: X.rand(-15, 15), sy: X.rand(-15, 15), sz: X.rand(-15, 15), // scatterPos
      w, h,
      tilt,
      // 当前世界坐标与缩放（逐帧 lerp，模拟参考项目 mesh.position.lerp）
      px: tx, py: y, pz: tz,
      scale: 1, targetScale: 1,
      spin: X.rand(0, 6.28),
      brightness: 1
    };
  }

  Photos.init = function () {
    list = [];
    defaultPhoto = makeParticle(placeholderImage(), true);
    list.push(defaultPhoto);
    focusIndex = -1;
  };

  // 上传多张图片：移除默认占位，按参考项目 TextureLoader 回调逐个加入
  Photos.addFiles = function (files, onDone) {
    const arr = Array.from(files || []).filter(f => /^image\//.test(f.type));
    if (!arr.length) return;
    if (defaultPhoto) {
      const i = list.indexOf(defaultPhoto);
      if (i >= 0) list.splice(i, 1);
      defaultPhoto = null;
      focusIndex = -1;
    }
    let left = arr.length;
    arr.forEach(f => {
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          list.push(makeParticle(img, false));
          if (--left === 0 && typeof onDone === 'function') onDone();
        };
        img.onerror = () => { if (--left === 0 && typeof onDone === 'function') onDone(); };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(f);
    });
  };

  Photos.count = function () { return list.length; };
  Photos.clearFocus = function () { focusIndex = -1; };
  // ☝ 单指：随机聚焦一张照片（返回是否成功选中）
  Photos.pickFocus = function () {
    if (!list.length) { focusIndex = -1; return false; }
    focusIndex = (Math.random() * list.length) | 0;
    return true;
  };
  Photos.getFocusIndex = function () { return focusIndex; };

  // 重算每个粒子的目标坐标/缩放（照搬参考项目 animate() 的三模式分支）
  // mode: 'tree' | 'scatter' | 'focus'；textShown: 金色祝福文字是否显示
  function updateTargets(mode, textShown, t) {
    const far = textShown ? 5.0 : 1.0; // ✌ 文字显示时背景散得更远
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      let tx, ty, tz, ts = 1, bright = 1;
      if (mode === 'tree') {
        tx = p.tx; ty = p.ty + Math.sin(t * 0.001 + p.tx) * 0.05; tz = p.tz;
      } else if (mode === 'focus' && i === focusIndex) {
        // 目标照片移到屏幕中心（世界 z=35 靠近相机），放大 3.5 倍，正对相机
        tx = 0; ty = 0; tz = 35; ts = 3.5; bright = 0.4;
      } else if (mode === 'focus') {
        tx = p.sx * 1.5; ty = p.sy * 1.5; tz = p.sz * 1.5;
      } else { // scatter
        tx = p.sx * far; ty = p.sy * far; tz = p.sz * far;
      }
      p.gx = tx; p.gy = ty; p.gz = tz; p.targetScale = ts; p.brightness = bright;
    }
  }

  // 绘制照片粒子（使用 X.project 投影，与 tree.js 同一相机）
  Photos.draw = function (ctx, W, H, dt, t, mode, textShown, theme) {
    if (!list.length) return;
    updateTargets(mode, textShown, t);
    const k = Math.min(1, dt / 1000 * 3.0); // 与参考 lerp 0.05 @60fps 接近
    const isLight = !!(theme && theme.light);
    const c = X.cam;

    ctx.save();
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      p.px += (p.gx - p.px) * k;
      p.py += (p.gy - p.py) * k;
      p.pz += (p.gz - p.pz) * k;
      p.scale += (p.targetScale - p.scale) * k;

      // 内联投影（复用 X.syncCam 缓存的三角函数）
      let x = p.px * c.cy - p.pz * c.sy;
      let z = p.px * c.sy + p.pz * c.cy;
      const dy = p.py - c.camY;
      let y = dy * c.cx - z * c.sx;
      z = dy * c.sx + z * c.cx;
      const depth = c.camDist + z;
      if (depth <= 4) continue;
      const scale = c.fov / depth;
      const sx = c.halfW + x * scale;
      const sy = c.halfH - y * scale;

      // 世界尺寸 2 -> 屏幕像素；FOCUS 聚焦时 scale=3.5 并贴近相机
      const pw = p.w * scale * p.scale * 0.9;
      const ph = p.h * scale * p.scale * 0.9;
      if (sx + pw < -40 || sx - pw > W + 40 || sy + ph < -40 || sy - ph > H + 40) continue;

      ctx.save();
      ctx.translate(sx, sy);
      // FOCUS 目标正对相机（rotation=0）；否则带轻微朝向倾角 + 缓慢呼吸
      const rot = (mode === 'focus' && i === focusIndex) ? 0 : p.tilt + Math.sin(t * 0.0005 + p.spin) * 0.06;
      ctx.rotate(rot);
      ctx.globalAlpha = X.clamp(p.brightness, 0, 1);
      // 金色相框（参考项目 MeshStandardMaterial gold）
      const pad = Math.max(2, pw * 0.045);
      ctx.fillStyle = FRAME_COLOR;
      ctx.fillRect(-pw * 0.5 - pad, -ph * 0.5 - pad, pw + pad * 2, ph + pad * 2);
      ctx.drawImage(p.img, -pw * 0.5, -ph * 0.5, pw, ph);
      // 相框内高光描边
      ctx.strokeStyle = isLight ? 'rgba(90,60,10,0.45)' : 'rgba(255,235,170,0.55)';
      ctx.lineWidth = Math.max(1, pad * 0.35);
      ctx.strokeRect(-pw * 0.5 - pad, -ph * 0.5 - pad, pw + pad * 2, ph + pad * 2);
      ctx.restore();
    }
    ctx.restore();
  };

})(window.Xmas);
