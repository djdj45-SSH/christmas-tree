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
  // 基于页面 URL 解析成绝对地址：动态 import() 默认相对“模块文件”解析，
  // 会把 ./vendor 解析成 js/vendor（404）。必须用 location 作为基准，
  // 这样 GitHub Pages 子路径（/christmas-tree/）和本地根路径（/）都正确。
  const BASE = new URL('vendor/mediapipe/', location.href).href;
  let landmarker = null, video = null, stream = null, running = false;
  let previewWrap = null, previewVideo = null, previewCanvas = null, previewCtx = null;
  let statusEl = null, labelEl = null;
  let lastDetect = 0;

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  // 带超时+重试的下载：用于模型和 wasm，避免移动网络下一次抖动就整体失败
  async function fetchWithRetry(url, tries, label) {
    let lastErr = null;
    for (let i = 0; i < tries; i++) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 25000) : null;
      try {
        if (statusEl) statusEl.textContent = label + '下载中' + (i ? ' (' + (i + 1) + '/' + tries + ')' : '') + '…';
        const r = await fetch(url, ctrl ? { signal: ctrl.signal, cache: 'force-cache' } : undefined);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.arrayBuffer();
      } catch (e) {
        lastErr = e;
        if (i < tries - 1) {
          if (statusEl) statusEl.textContent = label + '下载超时，重试 (' + (i + 2) + '/' + tries + ')…';
          await sleep(700 * (i + 1));
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    throw lastErr;
  }

  // 模块导入重试：浏览器会缓存失败的同 URL import，重试必须换 URL
  async function importWithRetry(url, tries) {
    let lastErr = null;
    for (let i = 0; i < tries; i++) {
      try {
        const u = i === 0 ? url : url + (url.indexOf('?') >= 0 ? '&' : '?') + 'retry=' + i;
        return await import(u);
      } catch (e) {
        lastErr = e;
        if (i < tries - 1) {
          if (statusEl) statusEl.textContent = '模型下载超时，重试中 (' + (i + 2) + '/' + tries + ')…';
          await sleep(900 * (i + 1));
        }
      }
    }
    throw lastErr;
  }

  // 把底层英文异常改写为可读中文提示
  function friendlyError(err) {
    const m = String((err && err.message) || err || '');
    if (/dynamically imported|Failed to fetch|ERR_|network|timeout|Load failed/i.test(m)) {
      return '模型下载失败，请检查网络后重试';
    }
    if (/Permission|NotAllowed|denied/i.test(m)) return '未授权摄像头，请在地址栏允许后重试';
    if (/NotFound|Requested device|device not found/i.test(m)) return '未检测到摄像头设备';
    if (/不支持的/i.test(m)) return m;
    return m || '未知错误';
  }

  // 与原开源项目一致的中文标签
  const GESTURE_LABEL = {
    open: '张掌 · 转树', point: '单指 · 转树', victory: '✌ · 切歌',
    pinch: '捏合 · 缩放', fist: '握拳 · 炸开', none: '—'
  };

  // 手指骨架连线（MediaPipe 21 点标准连接）
  const CONNECTIONS = [
    [0,1],[1,2],[2,3],[3,4], [0,5],[5,6],[6,7],[7,8],
    [5,9],[9,10],[10,11],[11,12], [9,13],[13,14],[14,15],[15,16],
    [13,17],[17,18],[18,19],[19,20], [0,17]
  ];

  // 21 个关键点的几何分类（照搬原开源项目 jirui_index.html）
  // 返回 { name, pinch, palm, thumbOut }，供连续状态驱动使用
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
    const thumbOut = dist3(lm[4], lm[17]) > dist3(lm[3], lm[17]) * 1.05;

    let name = 'none';
    if (pinch < 0.42) name = 'pinch';
    else if (ext === 0) name = 'fist';
    else if (ext >= 4) name = 'open';
    else if (ext === 2 && dist3(lm[8], wrist) > dist3(lm[12], wrist) * 0.75) name = 'victory';
    else if (ext === 1) name = 'point';

    // 掌心位置（镜像到预览画面坐标系，与原项目一致）
    const palm = {
      x: 1 - (lm[9].x * 0.5 + lm[0].x * 0.5),
      y: lm[9].y * 0.6 + lm[0].y * 0.4
    };
    return { name, pinch, palm, thumbOut };
  }
  G._classify = classify; // 便于单元测试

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
    // 点标题栏折叠/展开，避免小窗遮挡画面
    previewWrap.querySelector('.handTitle').addEventListener('click', () => {
      previewWrap.classList.toggle('folded');
    });
    previewVideo = document.getElementById('handVideo');
    previewCanvas = document.getElementById('handCanvas');
    previewCtx = previewCanvas.getContext('2d');
    statusEl = document.getElementById('handState');
    labelEl = document.getElementById('handLabel');
  }

  function loop(now) {
    if (!running || !landmarker) return;
    // 检测节流 ~26fps，避免 GPU 过载拖累主场景
    if (video && video.readyState >= 2 && video.videoWidth > 0 && now - lastDetect >= 38) {
      lastDetect = now;
      try {
        const res = landmarker.detectForVideo(video, now);
        const lm = res && res.landmarks && res.landmarks[0];
        // 照搬原项目：每帧输出连续状态（name / pinch / palm），由主循环平滑驱动场景
        const info = lm ? classify(lm) : { name: 'none', pinch: 1, palm: null, thumbOut: false };
        drawPreview(lm, info.name);
        if (typeof G.onFrame === 'function') G.onFrame(info);
        if (labelEl) labelEl.textContent = GESTURE_LABEL[info.name] || '—';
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
      // 等 Service Worker 接管后再下载，确保首次下载即被持久化缓存（最多等 3s）
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        await Promise.race([
          navigator.serviceWorker.ready.catch(() => {}),
          sleep(3000)
        ]);
      }
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false
      });
      // 关键：预览与推理共用同一个挂载在 DOM 里的 video。
      // 之前另建了一个游离 video 做推理，手机浏览器不会为未挂载 DOM 的 video 解码帧，
      // 导致预览有画面、detectForVideo 却始终拿不到手部关键点（原项目也是单 video）。
      video = previewVideo;
      video.srcObject = stream;
      video.playsInline = true;
      video.muted = true;
      await video.play();

      if (statusEl) statusEl.textContent = '正在加载手势模型…';
      // ESM 动态导入失败（网络抖动）时加查询串重试：浏览器会缓存失败的同 URL import
      const mod = await importWithRetry(BASE + 'vision_bundle.js', 3);

      // 自己带超时+重试下载模型（7.8MB），再以 modelAssetBuffer 交给 MediaPipe，
      // 避免黑盒 fetch 一次超时就整体失败；Service Worker 会把它持久化缓存
      const modelBuf = await fetchWithRetry(BASE + 'models/hand_landmarker.task', 3, '手势模型');

      // wasm 解析同样加重试
      let vision = null, lastErr = null;
      for (let i = 0; i < 3 && !vision; i++) {
        if (i > 0 && statusEl) statusEl.textContent = '运行时加载重试 (' + (i + 1) + '/3)…';
        try { vision = await mod.FilesetResolver.forVisionTasks(BASE + 'wasm'); }
        catch (e) { lastErr = e; await sleep(700 * i); }
      }
      if (!vision) throw lastErr || new Error('wasm 运行时加载失败');

      const optsBase = {
        runningMode: 'VIDEO', numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5
      };
      // 手机端 GPU delegate 常出现 WebGL context 启动后即被销毁（见控制台 Graph finished /
      // destroyed WebGL context），导致 detectForVideo 静默失败；移动端直接用 CPU 更稳。
      // 桌面仍 GPU 优先、失败降级 CPU。
      const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
      const firstDelegate = isMobile ? 'CPU' : 'GPU';
      // 用已下载的模型缓冲初始化；整体重试
      for (let attempt = 0; attempt < 3 && !landmarker; attempt++) {
        if (attempt > 0) {
          if (statusEl) statusEl.textContent = '初始化重试 (' + (attempt + 1) + '/3)…';
          await sleep(700 * attempt);
        }
        try {
          const opts = Object.assign({}, optsBase, {
            baseOptions: { modelAssetBuffer: new Uint8Array(modelBuf), delegate: firstDelegate }
          });
          try {
            landmarker = await mod.HandLandmarker.createFromOptions(vision, opts);
          } catch (firstErr) {
            opts.baseOptions.delegate = firstDelegate === 'GPU' ? 'CPU' : 'GPU';
            opts.baseOptions.modelAssetBuffer = new Uint8Array(modelBuf);
            landmarker = await mod.HandLandmarker.createFromOptions(vision, opts);
          }
        } catch (e) {
          lastErr = e;
        }
      }
      if (!landmarker) throw lastErr || new Error('模型初始化失败');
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
      G.status('error', friendlyError(err));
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
