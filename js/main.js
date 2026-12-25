/* ============================================================
 * main.js — 主循环、剧情状态机、交互、代码面板、合成音乐
 * 状态：INTRO → IDLE → WALKING → HUG → CELEBRATE → DONE
 * ============================================================ */
(function (X) {
  'use strict';

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);
  const codePanel = $('codePanel'), titleWrap = $('titleWrap');
  const startBtn = $('startBtn'), hint = $('hint');

  let theme = X.THEMES.pink;
  let state = 'INTRO';
  let stateT = 0;          // 当前阶段已用毫秒
  let last = performance.now();
  let gather = 0;          // 粒子汇聚进度 0..1
  let ribbon = 0;          // 光带进度
  let cometBurstDone = false;
  let hugHeartsFired = false;
  let celebrateWave = 0;
  let userRotY = 0, userRotX = 0;

  // ---------- 初始化 ----------
  X.resize(canvas);
  X.syncCam(X.view.W, X.view.H);
  X.warmSprites(theme);       // 预热发光精灵，避免首帧卡顿
  X.FX.initStars();
  X.FX.initSnow();
  X.Tree.init();
  window.addEventListener('resize', () => { X.resize(canvas); X.syncCam(X.view.W, X.view.H); });

  // ---------- 左上角代码面板（逐行打字）----------
  const CODE_INTRO = [
    '<span class="cm">// Christmas Eve · vibe coding</span>',
    '<span class="kw">const</span> tree = <span class="fn">new</span> <span class="st">Pine</span>();',
    '<span class="kw">const</span> dust = <span class="fn">comet</span>().<span class="fn">land</span>();',
    '<span class="kw">await</span> dust.<span class="fn">gather</span>();',
    '<span class="kw">await</span> tree.<span class="fn">traceRibbon</span>();'
  ];
  const CODE_STORY = [
    '<span class="cm">// two hearts, one winter</span>',
    '<span class="kw">await</span> him.<span class="fn">walkTo</span>(tree);',
    '<span class="kw">await</span> her.<span class="fn">walkTo</span>(tree);',
    '<span class="fn">embrace</span>(him, her);',
    'tree.<span class="fn">lights</span>.<span class="fn">ignite</span>();',
    'sky.<span class="fn">fireworks</span>();'
  ];
  let codeLines = CODE_INTRO, codeChars = 0, codeLast = 0;
  function setCode(lines) { codeLines = lines; codeChars = 0; }
  function updateCode(t) {
    const full = codeLines.join('\n');
    // 逐字显示（约 32 字/秒）
    const target = Math.min(full.length, Math.floor((t - codeLast) / 30));
    if (target === codeChars) return;
    codeChars = target;
    // 按行裁剪，保证标签不被截断
    let acc = 0, out = '', done = false;
    for (let i = 0; i < codeLines.length && !done; i++) {
      const line = codeLines[i];
      const plain = line.replace(/<[^>]+>/g, '');
      if (acc + plain.length <= codeChars) {
        out += line + '\n'; acc += plain.length;
      } else {
        const take = codeChars - acc;
        // 对带标签的行做简单安全截断：只显示纯文本前缀
        out += plain.slice(0, take) + '<span class="cur"></span>';
        done = true;
      }
    }
    if (!done) out += '<span class="cur"></span>';
    codePanel.innerHTML = out;
  }

  // ---------- Web Audio 合成《Jingle Bells》（无外链 mp3）----------
  let audioCtx = null, musicOn = false, musicTimer = null, noteIdx = 0;
  const MELODY = [
    [659,1],[659,1],[659,2],[659,1],[659,1],[659,2],
    [659,1],[784,1],[523,1.5],[587,0.5],[659,4],
    [698,1],[698,1],[698,1.5],[698,0.5],[698,1],[659,1],[659,1],[659,0.5],[659,0.5],
    [659,1],[587,1],[587,1],[659,1],[587,2],[784,2]
  ];
  function playNote(freq, dur) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = 'sine'; osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.42);
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(now); osc.stop(now + dur * 0.45);
  }
  function toggleMusic() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    musicOn = !musicOn;
    $('btnMusic').classList.toggle('on', musicOn);
    if (musicOn) {
      audioCtx.resume();
      const tick = () => {
        if (!musicOn) return;
        const [f, d] = MELODY[noteIdx % MELODY.length];
        playNote(f, d);
        noteIdx++;
        musicTimer = setTimeout(tick, d * 430);
      };
      tick();
    } else {
      clearTimeout(musicTimer);
    }
  }

  // ---------- 剧情状态切换 ----------
  function setState(s) {
    state = s; stateT = 0;
    if (s === 'IDLE') {
      startBtn.classList.add('show');
      hint.style.opacity = '0.9';
    } else if (s === 'WALKING') {
      startBtn.classList.remove('show');
      setCode(CODE_STORY); codeLast = performance.now();
    } else if (s === 'HUG') {
      hugHeartsFired = false;
    } else if (s === 'CELEBRATE') {
      X.Tree.triggerLightUp();
      X.Tree.triggerBurst();
      X.FX.burstFireworks(X.view.W, X.view.H, 9);
      titleWrap.style.opacity = '1';
    }
  }

  function triggerStory() {
    if (state !== 'IDLE' && state !== 'DONE') return;
    if (state === 'DONE') replay();
    setState('WALKING');
  }
  function replay() {
    X.Tree.resetLights();
    titleWrap.style.opacity = '0';
    state = 'IDLE'; stateT = 0;
    setCode(CODE_INTRO); codeLast = performance.now();
    startBtn.classList.add('show');
    hint.style.opacity = '0.9';
  }

  // ---------- 手势接口接入（照搬原开源项目 jirui_index.html 的连续映射） ----------
  let toastTimer = null;
  function toast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2600);
  }

  // 每帧识别状态：{ name, pinch, palm, thumbOut }
  let handInfo = null;
  const handSmooth = { x: 0.5, y: 0.5 };
  let lastHandGesture = 'none';
  let handDriving = false;   // 张掌/单指/V 正在驱动视角
  let bloomPulse = 0;        // 泛光脉冲（松拳/握拳时闪烁，对应原项目 bloomPulse）

  X.Gesture.onFrame = function (info) {
    handInfo = info;
  };

  // 照搬原项目 applyHand(dt) + frameCamera(dt)：dt 为秒
  function applyHand(ds, W, H) {
    const has = !!(handInfo && handInfo.palm);
    const g = has ? handInfo.name : 'none';
    if (has) {
      handSmooth.x += (handInfo.palm.x - handSmooth.x) * Math.min(1, ds * 8);
      handSmooth.y += (handInfo.palm.y - handSmooth.y) * Math.min(1, ds * 8);
    }
    const active = has && g !== 'none';

    // 张掌 / 单指 / V：手掌左右 → 转树，上下 → 俯仰
    const rotateGesture = active && (g === 'open' || g === 'point' || g === 'victory');
    handDriving = rotateGesture;
    if (rotateGesture) {
      userRotY += ((handSmooth.x - 0.5) * 2.6 - userRotY) * Math.min(1, ds * 3);
      userRotX += (X.clamp(0.13 + (0.5 - handSmooth.y) * 0.55, -0.22, 0.32) - userRotX) * Math.min(1, ds * 3);
    }

    // 捏合：捏合程度 → 相机远近；不捏合时缓回默认距离
    if (active && g === 'pinch') {
      const k = X.clamp((handInfo.pinch - 0.15) / 0.9, 0, 1);
      X.cam.targetDist = 16 + k * 34;
    } else {
      X.cam.targetDist += (X.CFG.camDist - X.cam.targetDist) * Math.min(1, ds * 2);
    }
    X.cam.dist += (X.cam.targetDist - X.cam.dist) * Math.min(1, ds * 3.2);

    // 握拳按住 → 粒子炸散（tree.js 内平滑回弹）
    X.Tree.setExplode(active && g === 'fist');

    // 手势切换边沿：松拳放烟花、握拳放一发、V 切歌
    if (g !== lastHandGesture) {
      if (lastHandGesture === 'fist' && g !== 'fist') {
        X.FX.burstFireworks(W, H, 3);
        bloomPulse = 1;
      }
      if (g === 'victory') toggleMusic();
      if (g === 'fist') {
        X.FX.burstFireworks(W, H, 1);
        bloomPulse = 1;
      }
      lastHandGesture = g;
    }
    bloomPulse = Math.max(0, bloomPulse - ds * 1.8);
  }

  X.Gesture.onStatus = function (state, detail) {
    const btn = $('btnGesture');
    if (state === 'loading') btn.classList.add('on');
    else if (state === 'ready') {
      btn.classList.add('on');
      toast('✋ 手势已开启：张开手掌转树 · 捏合缩放 · 握拳炸开 · 比 ✌ 切歌', 4600);
    } else if (state === 'error') {
      btn.classList.remove('on');
      toast('手势启动失败：' + (detail || '请允许摄像头权限，并通过 https / localhost 打开'), 5000);
    } else if (state === 'off') {
      btn.classList.remove('on');
      handInfo = null;
      X.Tree.setExplode(false);
    }
  };

  async function toggleGesture() {
    if (X.Gesture.enabled) { X.Gesture.disable(); toast('已关闭手势'); }
    else await X.Gesture.enable();
  }
  $('btnGesture').addEventListener('click', e => { e.stopPropagation(); toggleGesture(); });

  function toggleTheme() {
    theme = theme.name === 'pink' ? X.THEMES.gold : X.THEMES.pink;
    X.Tree.setTheme(theme);
  }

  // ---------- 交互：点击 / 拖动 ----------
  let down = null, dragged = false;
  canvas.addEventListener('pointerdown', e => {
    down = { x: e.clientX, y: e.clientY }; dragged = false;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (Math.hypot(dx, dy) > 7) dragged = true;
    if (dragged) {
      userRotY += dx * 0.0055;
      userRotX = X.clamp(userRotX + dy * 0.0025, -0.22, 0.32);
      down.x = e.clientX; down.y = e.clientY;
    }
  });
  canvas.addEventListener('pointerup', () => {
    if (!dragged) {
      if (state === 'IDLE' || state === 'DONE') triggerStory();
      else X.FX.burstFireworks(X.view.W, X.view.H, 3);
    }
    down = null;
  });
  startBtn.addEventListener('click', e => { e.stopPropagation(); triggerStory(); });
  $('btnMusic').addEventListener('click', toggleMusic);
  $('btnReplay').addEventListener('click', replay);
  $('btnFull').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  });
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'h') document.body.classList.toggle('clean');
    else if (k === 'r') replay();
    else if (k === 'm') toggleMusic();
    else if (k === ' ') { e.preventDefault(); triggerStory(); }
  });

  // ---------- 主循环 ----------
  function frame(now) {
    const dt = Math.min(48, now - last); last = now;
    stateT += dt;
    const W = X.view.W, H = X.view.H;
    ctx.setTransform(X.view.dpr, 0, 0, X.view.dpr, 0, 0);

    // 手势连续控制（照搬原项目 applyHand）：视角、缩放、炸散、泛光
    applyHand(dt / 1000, W, H);

    // 相机：电影感轻微摆动 + 用户拖拽/手势偏移（手势驱动时停掉自动摆动）
    const sway = handDriving ? 0 : 1;
    X.cam.rotY = userRotY + Math.sin(now * 0.00022) * 0.075 * sway;
    X.cam.rotX = userRotX + 0.09 + Math.sin(now * 0.00017) * 0.012 * sway;
    X.syncCam(W, H); // 每帧缓存三角函数与投影常量

    // 背景
    X.FX.drawSky(ctx, W, H, theme, now);
    X.People.drawGround(ctx, W, H, theme, now);

    // 剧情阶段推进
    let phase = 'idle', p = 0;
    if (state === 'INTRO') {
      const cometDone = X.FX.drawComet(ctx, dt);
      if (cometDone && !cometBurstDone) {
        // 彗星落地：粉雾爆开，进入汇聚
        X.FX.burstFireworks(W, H, 2);
        cometBurstDone = true;
      }
      gather = X.clamp((stateT - 1500) / 4200, 0, 1);
      ribbon = X.clamp((stateT - 3400) / 3600, 0, 1.15);
      if (stateT > 6200) titleWrap.style.opacity = '1';
      if (stateT > 8200) {
        setState('IDLE');
        codeLast = now;
      }
    } else {
      gather = 1;
      if (state === 'WALKING') {
        phase = 'walking'; p = X.clamp(stateT / 2600, 0, 1);
        if (p >= 1) setState('HUG');
      } else if (state === 'HUG') {
        phase = 'hug'; p = X.clamp(stateT / 1300, 0, 1);
        if (!hugHeartsFired) {
          X.FX.emitHearts(W * 0.5, H * 0.62, 12);
          hugHeartsFired = true;
        }
        if (p >= 1) setState('CELEBRATE');
      } else if (state === 'CELEBRATE') {
        phase = 'celebrate'; p = 1;
        if (stateT > 900 && celebrateWave === 0) {
          X.FX.emitHearts(W * 0.5, H * 0.62, 10);
          celebrateWave = 1;
        }
        // 持续放烟花
        if (Math.random() < 0.028) X.FX.launchFirework(W, H);
        if (stateT > 6500) state = 'DONE';
      } else if (state === 'DONE') {
        phase = 'celebrate'; p = 1;
        if (Math.random() < 0.012) X.FX.launchFirework(W, H);
      }
    }

    // 树（在地面与人之间：树在原点，人在 z>0 更靠近相机，所以先画树再画人）
    X.Tree.draw(ctx, W, H, dt, now, gather, theme, ribbon);

    // 人物 + 爱心发射点回调
    X.People.draw(ctx, W, H, now, phase, p, theme, {
      onHugCenter: (cx, cy) => {
        if ((phase === 'hug' || phase === 'celebrate') && Math.random() < 0.14) {
          X.FX.emitHearts(cx, cy, 1);
        }
      }
    });

    // 飘雪 & 烟花 & 爱心（最上层）
    X.FX.drawSnow(ctx, W, H, dt);
    X.FX.drawAndUpdate(ctx, dt);

    // 泛光脉冲（对应原项目 uStrength = 0.62 + bloomPulse*0.75 + explode*0.30）
    const bloom = bloomPulse * 0.75 + X.Tree.getExplode() * 0.30;
    if (bloom > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      X.drawHalo(ctx, W * 0.5, H * 0.5, Math.min(W, H) * 0.6, '#ff9ed0', Math.min(0.42, bloom * 0.34));
      ctx.restore();
    }

    updateCode(now);
    requestAnimationFrame(frame);
  }

  // 开场只发一次彗星
  X.FX.launchComet(X.view.W, X.view.H);
  codeLast = performance.now();
  requestAnimationFrame(frame);

})(window.Xmas);
