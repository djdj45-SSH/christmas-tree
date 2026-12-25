/* ============================================================
 * main.js — 主循环、剧情状态机、交互、代码面板、合成音乐
 * 手势体系：1:1 照搬参考项目 newlxj/christmas-tree-for-tiktok
 *   ☝ point   → FOCUS 随机聚焦放大一张照片
 *   🖐 open    → SCATTER 粒子散开
 *   ✊ fist    → TREE 聚成圣诞树
 *   👍 thumb   → 暗色主题（黑色背景）
 *   🤙 shaka   → 浅色主题（白色背景）
 *   ✌ victory → 显示金色祝福文字 + 背景散开
 *   👌 ok      → 隐藏/显示 UI（同 H 键）
 *   手掌位置   → 连续控制树旋转（左右/上下）
 * 剧情状态：INTRO → IDLE → WALKING → HUG → CELEBRATE → DONE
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
  X.Photos.init();
  X.Text.init();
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
  function syncAudioBtn() {
    const b = $('btnAudio');
    if (b) b.textContent = musicOn ? '⏸ 暂停' : '▶ 播放';
  }
  function toggleMusic() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    musicOn = !musicOn;
    const tm = $('btnMusic');
    if (tm) tm.classList.toggle('on', musicOn);
    syncAudioBtn();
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

  // ---------- 手势接入：照搬参考项目 processGestures + 模式 ----------
  const MODES = { TREE: 'tree', SCATTER: 'scatter', FOCUS: 'focus' };
  let mode = MODES.TREE;
  let gestureLock = 0;      // 冷却帧数（每次检测帧 -1，参考项目同款）
  let handActive = false;   // 当前是否检测到手
  const handRot = { x: 0, y: 0 }; // 手掌位置 -> 旋转（参考项目 STATE.rotation）
  let autoRot = 0;          // 无手时缓慢自动旋转
  let bloomPulse = 0;       // 泛光脉冲（切模式/祝福时闪一下）
  let uiHidden = false;

  let toastTimer = null;
  function toast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2600);
  }

  function debugGesture(text) {
    const el = $('debugInfo');
    if (el) el.textContent = '你的手势: ' + text;
  }

  // 主题：dark（👍 黑底）/ light（🤙 白底）/ pink（默认）
  function setTheme(name) {
    const t = X.THEMES[name];
    if (!t || theme === t) return;
    theme = t;
    X.Tree.setTheme(theme);
    if (name === 'dark') toast('👍 黑色主题', 1800);
    else if (name === 'light') toast('🤙 白色主题', 1800);
  }

  // 模式切换（自动联动文字/聚焦/树）
  function setMode(m) {
    if (mode === m) return;
    if (mode === MODES.FOCUS && m !== MODES.FOCUS) X.Photos.clearFocus();
    mode = m;
    X.Tree.setMode(m);
    if (m === MODES.TREE) toast('✊ 粒子聚成圣诞树', 1600);
    else if (m === MODES.SCATTER) toast('🖐 粒子散开', 1600);
  }

  function toggleUI() {
    uiHidden = !uiHidden;
    document.body.classList.toggle('clean', uiHidden);
  }

  // 每帧识别结果：{ detected, name, palm, rot }
  // 参考项目 processGestures：先旋转，再 gestureLock 冷却，再按优先级判定
  X.Gesture.onFrame = function (info) {
    if (!info || !info.detected) {
      handActive = false;
      // 无手：旋转衰减 + 隐藏金色文字并恢复树形（参考项目逻辑）
      handRot.x *= 0.95; handRot.y *= 0.95;
      if (X.Text.isVisible()) {
        X.Text.setVisible(false);
        if (mode !== MODES.TREE) setMode(MODES.TREE);
      }
      debugGesture('未找到手');
      return;
    }
    handActive = true;
    // 手掌位置连续控旋转：targetRotY=(0.5-palm.x)*3, targetRotX=(palm.y-0.5)*2（参考项目同款）
    handRot.y += (info.rot.y - handRot.y) * 0.1;
    handRot.x += (info.rot.x - handRot.x) * 0.1;

    if (gestureLock > 0) { gestureLock--; return; }

    const g = info.name;
    // 0. OK 👌：隐藏/显示界面
    if (g === 'ok') {
      toggleUI();
      debugGesture('OK (👌' + (uiHidden ? '隐藏界面' : '显示界面') + ')');
      gestureLock = 25;
      return;
    }
    // 🤙 SHAKA：白色主题；其他手势出现时隐藏文字并恢复树
    if (g === 'shaka') {
      debugGesture('666 (🤙白色主题)');
      setTheme('light');
      gestureLock = 10;
    } else if (X.Text.isVisible()) {
      X.Text.setVisible(false);
      if (mode === MODES.SCATTER) setMode(MODES.TREE);
    }
    // 1. ✌ 剪刀手：金色祝福文字 + 背景散开
    if (g === 'victory') {
      debugGesture('✌️ (' + X.Text.getContent() + ')');
      X.Text.setVisible(true);
      bloomPulse = 1;
      if (mode !== MODES.SCATTER) setMode(MODES.SCATTER);
      gestureLock = 20;
      return;
    }
    // 2. 👍 点赞：黑色主题
    if (g === 'thumb') {
      debugGesture('点赞 (👍黑色主题)');
      setTheme('dark');
      gestureLock = 5;
    }
    // 3. ☝ 单指：随机聚焦放大一张照片
    if (g === 'point') {
      debugGesture('聚焦 (选择☝️)');
      if (mode !== MODES.FOCUS) {
        setMode(MODES.FOCUS);
        X.Photos.pickFocus();
        X.Tree.setMode(MODES.FOCUS);
        toast('☝ 聚焦照片', 1600);
        gestureLock = 15;
      }
      return;
    }
    // 4. ✊ 握拳：聚成圣诞树（参考项目中 thumb 也会走到这里）
    if (g === 'fist' || g === 'thumb') {
      debugGesture(g === 'thumb' ? '点赞 (👍黑色主题)' : '拳头 (✊圣诞树)');
      if (mode !== MODES.TREE) {
        setMode(MODES.TREE);
        gestureLock = 18;
      }
      return;
    }
    // 5. 🖐 张开：粒子散开
    if (g === 'open') {
      debugGesture('张开 (🖐️散开)');
      if (mode !== MODES.SCATTER) {
        setMode(MODES.SCATTER);
        gestureLock = 10;
      }
      return;
    }
    debugGesture('...');
  };

  X.Gesture.onStatus = function (s, detail) {
    const btn = $('btnGesture');
    if (s === 'loading') btn.classList.add('on');
    else if (s === 'ready') {
      btn.classList.add('on');
      toast('✋ 手势已开启：☝️聚焦 · 🖐️散开 · ✊聚树 · 👍黑底 · ✌️祝福 · 👌隐藏界面', 4600);
    } else if (s === 'error') {
      btn.classList.remove('on');
      toast('手势启动失败：' + (detail || '请允许摄像头权限，并通过 https / localhost 打开'), 5000);
    } else if (s === 'off') {
      btn.classList.remove('on');
      handActive = false;
      handRot.x = 0; handRot.y = 0;
      X.Text.setVisible(false);
      if (mode !== MODES.TREE) setMode(MODES.TREE);
    }
  };

  async function toggleGesture() {
    if (X.Gesture.enabled) { X.Gesture.disable(); toast('已关闭手势'); }
    else await X.Gesture.enable();
  }

  // ---------- 照片上传（📷 添加相片）----------
  function setupPhotoUpload() {
    const btnPhoto = $('btnPhoto'), fileInput = $('fileInput');
    if (btnPhoto && fileInput) {
      btnPhoto.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
      fileInput.addEventListener('change', e => {
        const files = e.target.files;
        if (!files || !files.length) return;
        X.Photos.addFiles(files, () => {
          toast('📷 已添加 ' + X.Photos.count() + ' 张照片粒子', 2400);
        });
        fileInput.value = '';
      });
    }
  }

  // ---------- 高级模式面板（祝福语 + 音乐 + 手势状态）----------
  function setupAdvanced() {
    const btnAdv = $('btnAdvanced'), panel = $('advPanel');
    if (!btnAdv || !panel) return;
    btnAdv.addEventListener('click', e => {
      e.stopPropagation();
      panel.classList.toggle('show');
    });
    // 点击外部关闭（参考项目同款）
    window.addEventListener('click', e => {
      if (panel.classList.contains('show') && !panel.contains(e.target) && e.target !== btnAdv) {
        panel.classList.remove('show');
      }
    });
    // 自定义祝福语（最多 20 字符，500ms 防抖，参考项目同款）
    const input = $('customTextInput');
    let typingTimer;
    input.addEventListener('input', e => {
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => {
        X.Text.setContent(e.target.value);
      }, 500);
    });
    input.addEventListener('click', e => e.stopPropagation());
    // 音乐播放按钮（面板内）
    const btnAudio = $('btnAudio');
    btnAudio.addEventListener('click', e => { e.stopPropagation(); toggleMusic(); });
  }

  // ---------- 分享好友（🔗 复制链接）----------
  function setupShare() {
    const btnShare = $('btnShare');
    if (!btnShare) return;
    btnShare.addEventListener('click', e => {
      e.stopPropagation();
      const url = location.href;
      const done = () => toast('🔗 链接已复制，分享给好友吧', 2400);
      const fallback = () => {
        const ta = document.createElement('textarea');
        ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); }
        catch (err) { toast('复制失败，请手动复制地址栏链接', 2600); }
        document.body.removeChild(ta);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(fallback);
      } else fallback();
    });
  }

  $('btnGesture').addEventListener('click', e => { e.stopPropagation(); toggleGesture(); });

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
  $('btnReplay').addEventListener('click', e => { e.stopPropagation(); replay(); });
  $('btnFull').addEventListener('click', e => {
    e.stopPropagation();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  });
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'h') toggleUI();
    else if (k === 'r') replay();
    else if (k === 'm') toggleMusic();
    else if (k === ' ') { e.preventDefault(); triggerStory(); }
  });

  setupPhotoUpload();
  setupAdvanced();
  setupShare();
  syncAudioBtn();

  // ---------- 主循环 ----------
  function frame(now) {
    const dt = Math.min(48, now - last); last = now;
    const ds = dt / 1000;
    stateT += dt;
    const W = X.view.W, H = X.view.H;
    ctx.setTransform(X.view.dpr, 0, 0, X.view.dpr, 0, 0);

    // 手势状态同步到场景：模式 + 文字展开标志
    X.Tree.setMode(mode);
    X.Tree.setTextShown(X.Text.isVisible());

    // 相机：手掌位置控旋转（有手时）+ 无手时缓慢自转 + 电影感轻微摆动
    if (!handActive) autoRot += ds * 0.05; // 参考项目 mainGroup.rotation.y += 0.05*delta
    const sway = handActive ? 0 : 1;
    const hRotY = handActive ? handRot.y : 0;
    const hRotX = handActive ? X.clamp(handRot.x * 0.38, -0.3, 0.42) : 0;
    X.cam.rotY = userRotY + autoRot + hRotY + Math.sin(now * 0.00022) * 0.075 * sway;
    X.cam.rotX = X.clamp(userRotX + 0.09 + hRotX + Math.sin(now * 0.00017) * 0.012 * sway, -0.35, 0.55);
    X.syncCam(W, H); // 每帧缓存三角函数与投影常量

    // 背景
    X.FX.drawSky(ctx, W, H, theme, now);
    X.People.drawGround(ctx, W, H, theme, now);

    // 剧情阶段推进
    let phase = 'idle', p = 0;
    if (state === 'INTRO') {
      const cometDone = X.FX.drawComet(ctx, dt);
      if (cometDone && !cometBurstDone) {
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
        if (Math.random() < 0.028) X.FX.launchFirework(W, H);
        if (stateT > 6500) state = 'DONE';
      } else if (state === 'DONE') {
        phase = 'celebrate'; p = 1;
        if (Math.random() < 0.012) X.FX.launchFirework(W, H);
      }
    }

    // 树（在地面与人之间）
    X.Tree.draw(ctx, W, H, dt, now, gather, theme, ribbon);

    // 照片粒子（树上的相框，参与 TREE/SCATTER/FOCUS 三模式）
    X.Photos.draw(ctx, W, H, dt, now, mode, X.Text.isVisible(), theme);

    // 人物 + 爱心发射点回调
    X.People.draw(ctx, W, H, now, phase, p, theme, {
      onHugCenter: (cx, cy) => {
        if ((phase === 'hug' || phase === 'celebrate') && Math.random() < 0.14) {
          X.FX.emitHearts(cx, cy, 1);
        }
      }
    });

    // 飘雪 & 烟花 & 爱心（最上层）
    X.FX.drawSnow(ctx, W, H, dt, theme);
    X.FX.drawAndUpdate(ctx, dt);

    // 金色祝福文字（✌ 显示）
    X.Text.draw(ctx, W, H, now, theme);

    // 泛光脉冲
    bloomPulse = Math.max(0, bloomPulse - ds * 1.8);
    const bloom = bloomPulse * 0.75;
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
