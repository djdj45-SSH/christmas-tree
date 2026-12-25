/* ============================================================
 * config.js — 全局配置、数学工具、3D 投影
 * 所有模块共享 Xmas 命名空间，纯原生 JS，无构建、无 CDN 依赖
 * ============================================================ */
window.Xmas = window.Xmas || {};

(function (X) {
  'use strict';

  // ---- 主题配色（粉色电影感，对应参考图 1）----
  X.THEMES = {
    pink: {
      name: 'pink',
      skyTop: '#0a0314', skyMid: '#240a30', skyBottom: '#3a1038',
      palette: ['#ff6fb5', '#ff9ed0', '#ffd98a', '#ff3d96', '#ff7ec2', '#c9a6ff', '#bfe3ff', '#ffffff'],
      glow: 'rgba(255,111,181,',
      ribbon: '#ffaad6',
      ground: 'rgba(42,18,48,',
      groundBottom: 'rgba(12,4,18,0.96)',
      path: 'rgba(255,190,225,'
    },
    gold: {
      name: 'gold',
      skyTop: '#050308', skyMid: '#120c1a', skyBottom: '#1c1320',
      palette: ['#ffd98a', '#ffe9b8', '#7dffb0', '#ff8f6b', '#ffd166', '#bfe3ff'],
      glow: 'rgba(255,217,138,',
      ribbon: '#ffe0a3',
      ground: 'rgba(22,18,28,',
      groundBottom: 'rgba(8,6,12,0.96)',
      path: 'rgba(255,217,138,'
    },
    // 👍 点赞：纯黑背景（照搬参考项目 setTheme('dark')）
    dark: {
      name: 'dark',
      skyTop: '#000000', skyMid: '#000000', skyBottom: '#000000',
      palette: ['#ffd98a', '#ffe9b8', '#d4af37', '#ff8f6b', '#ffd166', '#ffffff'],
      glow: 'rgba(212,175,55,',
      ribbon: '#d4af37',
      ground: 'rgba(8,6,10,',
      groundBottom: 'rgba(4,3,6,0.96)',
      path: 'rgba(212,175,55,',
      snowColor: '#ffffff',
      light: false
    },
    // 🤙 SHAKA：白色背景 + 黑色雪花（照搬参考项目 setTheme('light')）
    light: {
      name: 'light',
      skyTop: '#f0f0f0', skyMid: '#eae6e0', skyBottom: '#e2dcd4',
      palette: ['#d4af37', '#b8860b', '#8a5a00', '#c0392b', '#1e7a44', '#6c5ce7'],
      glow: 'rgba(180,140,60,',
      ribbon: '#b8860b',
      ground: 'rgba(150,140,130,',
      groundBottom: 'rgba(205,196,182,0.92)',
      path: 'rgba(120,90,40,',
      snowColor: '#222222',
      light: true
    }
  };

  X.CFG = {
    treeHeight: 15,        // 树高（世界坐标）
    treeRadius: 6.2,       // 树底半径
    treeParticles: 2400,   // 树粒子数
    lightCount: 460,       // 树灯（可点亮的一圈/螺旋灯）数量
    fov: 620,              // 透视焦距
    camDist: 34,           // 相机离树中心距离
    camY: 2.5,             // 相机高度
    rotSpeed: 0.0016,      // 自动旋转速度 (rad/ms)
    groundY: -7.5          // 地面在世界坐标的 y
  };

  // ---- 数学工具 ----
  X.rand = (a, b) => a + Math.random() * (b - a);
  X.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  X.lerp = (a, b, t) => a + (b - a) * t;
  X.map = (v, a, b, c, d) => c + (d - c) * ((v - a) / (b - a));
  X.easeOutCubic = t => 1 - Math.pow(1 - t, 3);
  X.easeInOutCubic = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  X.easeOutBack = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  X.pick = arr => arr[(Math.random() * arr.length) | 0];

  // ---- 3D 相机状态 ----
  X.cam = {
    rotY: 0.35,        // 水平旋转角（拖动/手势改变）
    rotX: 0.10,        // 俯仰角
    dist: 34,          // 相机距离（捏合手势缩放）
    targetDist: 34,
    autoRotate: true,
    shake: 0,          // 电影感手持轻微晃动
    // 每帧缓存的相机参数（由 X.syncCam 更新），避免每个粒子重复算三角函数
    cy: 1, sy: 0, cx: 1, sx: 0, halfW: 0, halfH: 0, fov: 620, camDist: 34, camY: 2.5
  };

  // 每帧调用一次，缓存相机三角函数与常量
  X.syncCam = function (W, H) {
    const c = X.cam;
    c.cy = Math.cos(c.rotY); c.sy = Math.sin(c.rotY);
    c.cx = Math.cos(c.rotX); c.sx = Math.sin(c.rotX);
    c.halfW = W * 0.5; c.halfH = H * 0.52;
    c.fov = X.CFG.fov; c.camDist = c.dist; c.camY = X.CFG.camY;
  };

  // 将世界坐标 (x,y,z) 投影到屏幕 {x, y, scale, z}
  // 使用 X.syncCam 缓存的三角函数；注意先绕 Y 轴，再绕 X 轴，最后透视投影
  X.project = function (wx, wy, wz, W, H) {
    const c = X.cam;
    let x = wx * c.cy - wz * c.sy;
    let z = wx * c.sy + wz * c.cy;
    const dy = wy - c.camY;
    let y = dy * c.cx - z * c.sx;
    z = dy * c.sx + z * c.cx;
    const depth = c.camDist + z;
    const scale = c.fov / Math.max(4, depth);
    return {
      x: c.halfW + x * scale,
      y: c.halfH - y * scale,
      scale: scale,
      z: depth
    };
  };

  // 画布尺寸与 DPR
  X.view = { W: 0, H: 0, dpr: 1 };
  X.resize = function (canvas) {
    // 发光粒子场景 DPR 1.5 已足够清晰，相比 2 减少约 44% 光栅化像素
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = window.innerWidth, H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    // 让绘制坐标使用 CSS 像素，铺满整个物理画布，避免高 DPR 下右侧/下方残留旧帧
    canvas.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    X.view.W = W; X.view.H = H; X.view.dpr = dpr;
    return { W, H, dpr };
  };

})(window.Xmas);
