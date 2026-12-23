/* ============================================================
 * gesture.js — 手势识别统一接口（由 gesture-mediapipe.js 实现）
 *
 * 手势 → 动作映射（见 main.js 的 Xmas.Gesture.onGesture）：
 *   ✌ victory -> 触发「两人走近相拥」剧情
 *   ✊ fist    -> 放一轮烟花
 *   🖐 open    -> 树灯点亮一圈 / 粒子爆发
 *   ☝ point   -> 切换主题配色
 *   🤏 pinch   -> 撒星火（额外烟花）
 * ============================================================ */
(function (X) {
  'use strict';

  const G = {
    enabled: false,
    loading: false,
    onGesture: null,     // 由 main.js 注入：识别到手势时回调
    onStatus: null,      // 由 main.js 注入：状态变化时回调 (state, detail)
    onFrame: null,       // 由 main.js 注入：每帧识别结果回调 (landmarks, gestureName)
    _handlers: {},

    status: function (state, detail) {
      if (typeof G.onStatus === 'function') G.onStatus(state, detail);
    },
    emit: function (name) {
      if (typeof G.onGesture === 'function') G.onGesture(name);
      const cb = G._handlers[name];
      if (typeof cb === 'function') cb();
    },
    on: function (name, cb) { G._handlers[name] = cb; },

    // 由 gesture-mediapipe.js 覆盖
    enable: async function () { throw new Error('手势实现模块未加载'); },
    disable: function () {}
  };
  X.Gesture = G;

})(window.Xmas);
