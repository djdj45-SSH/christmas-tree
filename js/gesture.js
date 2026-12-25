/* ============================================================
 * gesture.js — 手势识别统一接口（由 gesture-mediapipe.js 实现）
 *
 * 手势体系照搬参考项目 newlxj/christmas-tree-for-tiktok：
 *   ☝ point   -> 随机聚焦放大一张照片（FOCUS 模式）
 *   🖐 open    -> 粒子散开（SCATTER 模式）
 *   ✊ fist    -> 粒子聚成圣诞树（TREE 模式）
 *   👍 thumb   -> 切换暗色主题（黑色背景）
 *   🤙 shaka   -> 切换浅色主题（白色背景）
 *   ✌ victory -> 显示金色祝福文字并让背景散开
 *   👌 ok      -> 隐藏/显示 UI（同 H 键）
 *   手掌位置   -> 连续控制树旋转（左右 / 上下）
 *   冷却 gestureLock 由 main.js 逐帧管理（照搬参考项目）
 * ============================================================ */
(function (X) {
  'use strict';

  const G = {
    enabled: false,
    loading: false,
    onGesture: null,     // 兼容旧接口（当前未用）
    onStatus: null,      // 由 main.js 注入：状态变化时回调 (state, detail)
    onFrame: null,       // 由 main.js 注入：每帧识别结果回调 ({detected,name,palm,rot})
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
