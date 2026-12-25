/* ============================================================
 * gesture.js — 手势识别统一接口（由 gesture-mediapipe.js 实现）
 *
 * 沿用原开源项目（jirui_index.html）的连续手势映射：
 *   🖐 open / ☝ point / ✌ victory -> 手掌位置连续控制「转树 + 俯仰」
 *   🤏 pinch                      -> 捏合程度连续控制「相机远近」
 *   ✊ fist                        -> 按住「粒子炸散」，松拳「烟花 + 泛光」
 *   ✌ victory 边沿                -> 切换背景音乐
 * ============================================================ */
(function (X) {
  'use strict';

  const G = {
    enabled: false,
    loading: false,
    onGesture: null,     // 兼容旧接口（当前未用）
    onStatus: null,      // 由 main.js 注入：状态变化时回调 (state, detail)
    onFrame: null,       // 由 main.js 注入：每帧识别结果回调 ({name,pinch,palm,thumbOut})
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
