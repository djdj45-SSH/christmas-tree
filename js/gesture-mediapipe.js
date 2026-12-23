/* ============================================================
 * gesture-mediapipe.js — 基于 MediaPipe Tasks Vision 的手势识别实现
 *
 * 模型与运行时已全部本地化到 vendor/mediapipe/（离线可用、免墙）：
 *   - vision_bundle.js
 *   - wasm/（SIMD + noSIMD 两套）
 *   - models/hand_landmarker.task（float16，7.5MB）
 *
 * 硬前提：HTTPS 或 localhost 访问（GitHub Pages 自带 HTTPS）；
 *        file:// 双击打开时浏览器禁止摄像头与动态加载 ESM 模型。
 *        摄像头画面只在本机推理，不上传、不保存。
 * ============================================================ */
(function (X) {
  'use strict';
  if (!X || !X.Gesture) return;

  const G = X.Gesture;
  const BASE = './vendor/mediapipe/';
  let landmarker = null, video = null, stream = null, running = false;
  let previewWrap = null, previewVideo = null, previewCanvas = null, previewCtx = null;
  let statusEl = null, labelEl = null;
  let lastDetect = 0, lastGesture = 'none', stable = 0, cooldownUntil = 0;

  const GESTURE_LABEL = {
    victory: '✌ 比 V · 走向彼此', fist: '✊ 握拳 · 烟花',
    open: '🖐 张掌 · 点亮树灯', point: '☝ 单指 · 换配色',
    pinch: '🤏 捏合 · 撒星火', none: '未识别'
  };

  // 手指骨架连线（MediaPipe 21 点标准连接）
  const CONNECTIONS = [
    [0,1],[1,2],[2,3],[3,4], [0,5],[5,6],[6,7],[7,8],
    [5,9],[9,10],[10,11],[11,12], [9,13],[13,14],[14,15],[15,16],
    [13,17],[17,18],[18,19],[19,20], [0,17]
  ];

  // 21 个关键点的几何分类（纯数值，无需额外模型）
  function dist3(a, b) {
    const dx = a.x - b.x, dy = a.y - b.y, dz = (a.z || 0) - (b.z || 0);
    return Math.hypot(dx, dy, dz);
  }
  function classify(lm) {
    const wrist = lm[0], midMcp = lm[9];
    const size = Math.max(dist3(wrist, midMcp), 1e-4);
    const tips = [8, 12, 16, 20], pips = [6, 10, 14, 18];
    let ext = 0;
    for (let i = 0; i < 4; i++) {
      if (dist3(lm[tips[i]], wrist) > dist3(lm[pips[i]], wrist) * 1.08) ext++;
    }
    const pinch = dist3(lm[4], lm[8]) / size;
    if (pinch < 0.42) return 'pinch';
    if (ext === 0) return 'fist';
    if (ext >= 4) return 'open';
    if (ext === 2 && dist3(lm[8], wrist) > dist3(lm[12], wrist) * 0.75) return 'victory';
    if (ext === 1) return 'point';
    return 'none';
  }

  // 在预览窗上绘制手部关键点与骨架
  function drawPreview(lm, name) {
    if (!previewCtx || !previewCanvas) return;
    const w = previewCanvas.width, h = previewCanvas.height;
    previewCtx.clearRect(0, 0, w, h);
    if (!lm) return;
    previewCtx.strokeStyle = 'rgba(255,180,225,0.85)';
    previewCtx.lineWidth = 1.6;
    previewCtx.beginPath();
    for (const [a, b] of CONNECTIONS) {
      previewCtx.moveTo((1 - lm[a].x) * w, lm[a].y * h);
      previewCtx.lineTo((1 - lm[b].x) * w, lm[b].y * h);
    }
    previewCtx.stroke();
    previewCtx.fillStyle = name === 'none' ? '#ffe0a3' : '#ff6fb5';
    for (let i = 0; i < lm.length; i++) {
      previewCtx.beginPath();
      previewCtx.arc((1 - lm[i].x) * w, lm[i].y * h, i % 4 === 0 ? 3.2 : 2.2, 0, Math.PI * 2);
      previewCtx.fill();
    }
  }

  function createPreview() {
    if (previewWrap) return;
    previewWrap = document.createElement('div');
    previewWrap.id = 'handPanel';
    previewWrap.innerHTML =
      '<div class="handTitle"><span class="handDot" id="handDot"></span><span id="handState">准备中…</span></div>' +
      '<div class="handView"><video id="handVideo" playsinline muted></video>' +
      '<canvas id="handCanvas" width="200" height="150"></canvas></div>' +
      '<div class="handLabel" id="handLabel">把手放进画面里</div>';
    document.body.appendChild(previewWrap);
    previewVideo = document.getElementById('handVideo');
    previewCanvas = document.getElementById('handCanvas');
    previewCtx = previewCanvas.getContext('2d');
    statusEl = document.getElementById('handState');
    labelEl = document.getElementById('handLabel');
  }

  function loop(now) {
    if (!running || !landmarker) return;
    // 检测节流 ~26fps，避免 GPU 过载拖累主场景
    if (video.readyState >= 2 && now - lastDetect >= 38) {
      lastDetect = now;
      try {
        const res = landmarker.detectForVideo(video, now);
        const lm = res && res.landmarks && res.landmarks[0];
        const name = lm ? classify(lm) : 'none';
        drawPreview(lm, name);
        if (typeof G.onFrame === 'function') G.onFrame(lm, name);
        if (labelEl) labelEl.textContent = GESTURE_LABEL[name] || '未识别';

        if (name === lastGesture) stable++;
        else { stable = 0; lastGesture = name; }
        if (stable >= 5 && name !== 'none' && now >= cooldownUntil) {
          G.emit(name);
          stable = 0;
          cooldownUntil = now + 1100; // 冷却 1.1s，防止一次手势连发
        }
      } catch (e) { /* 忽略单帧异常，不中断识别 */ }
    }
    requestAnimationFrame(loop);
  }

  G.enable = async function () {
    if (landmarker) return true;
    if (G.loading) return false;
    G.loading = true;
    G.status('loading');
    createPreview();
    previewWrap.classList.add('show');
    if (statusEl) statusEl.textContent = '正在打开摄像头…';

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('当前环境不支持摄像头（需 HTTPS 或 localhost）');
      }
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false
      });
      video = document.createElement('video');
      video.srcObject = stream;
      video.playsInline = true;
      video.muted = true;
      await video.play();
      previewVideo.srcObject = stream;
      await previewVideo.play();

      if (statusEl) statusEl.textContent = '正在加载手势模型…';
      const mod = await import(BASE + 'vision_bundle.js');
      const vision = await mod.FilesetResolver.forVisionTasks(BASE + 'wasm');
      const opts = {
        baseOptions: { modelAssetPath: BASE + 'models/hand_landmarker.task', delegate: 'GPU' },
        runningMode: 'VIDEO', numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5
      };
      try {
        landmarker = await mod.HandLandmarker.createFromOptions(vision, opts);
      } catch (e) {
        opts.baseOptions.delegate = 'CPU';
        landmarker = await mod.HandLandmarker.createFromOptions(vision, opts);
      }
      G.enabled = true;
      running = true;
      if (statusEl) statusEl.textContent = '识别中';
      document.getElementById('handDot')?.classList.remove('wait');
      G.status('ready');
      requestAnimationFrame(loop);
      return true;
    } catch (err) {
      console.warn('[gesture]', err);
      G.disable();
      G.status('error', err && err.message ? err.message : '未知错误');
      return false;
    } finally {
      G.loading = false;
    }
  };

  G.disable = function () {
    running = false;
    G.enabled = false;
    if (landmarker) { try { landmarker.close(); } catch (e) {} landmarker = null; }
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    if (video) { video.srcObject = null; video = null; }
    if (previewVideo) previewVideo.srcObject = null;
    if (previewWrap) previewWrap.classList.remove('show');
    if (previewCtx) previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    G.status('off');
  };

})(window.Xmas);
