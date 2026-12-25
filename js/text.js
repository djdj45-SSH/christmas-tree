/* ============================================================
 * text.js — 金色粒子祝福文字（照搬参考项目 createGoldenText）
 *   - 离屏 canvas 渲染文字 -> 采样 alpha 像素 -> 生成金色闪烁粒子点阵
 *   - ✌ 剪刀手显示（默认 "Merry Christmas"），背景同时散开；无手/其他手势隐藏
 *   - 高级模式输入框可自定义文案（最多 20 字符）
 * ============================================================ */
(function (X) {
  'use strict';

  const Text = {};
  X.Text = Text;

  let particles = [];
  let visible = false;
  let content = 'Merry Christmas';
  let spanX = 1; // 点阵宽度（离屏像素），用于按屏宽等比缩放

  function build(str) {
    content = (str || '').trim() || 'Merry Christmas';
    const c = document.createElement('canvas');
    const cw = Math.max(1024, content.length * 60 + 200);
    const ch = 256;
    c.width = cw; c.height = ch;
    const g = c.getContext('2d');
    g.font = 'bold 80px "Times New Roman", Georgia, serif';
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(content, cw / 2, ch / 2);

    const data = g.getImageData(0, 0, cw, ch).data;
    particles = [];
    for (let y = 0; y < ch; y += 4) {
      for (let x = 0; x < cw; x += 4) {
        if (data[(y * cw + x) * 4 + 3] > 128) {
          particles.push({
            x: x - cw / 2,
            y: ch / 2 - y,
            r: Math.random()
          });
        }
      }
    }
    spanX = Math.min(cw, Math.max(360, content.length * 56));
  }

  Text.init = function () { build(content); };
  Text.setContent = function (str) { build(str); };
  Text.getContent = function () { return content; };
  Text.setVisible = function (v) { visible = !!v; };
  Text.isVisible = function () { return visible; };

  // 屏幕中央绘制闪烁金色粒子文字（加法混合，对应参考项目 ShaderMaterial）
  Text.draw = function (ctx, W, H, t, theme) {
    if (!visible || !particles.length) return;
    // 自适应屏宽，最多占 86% 屏宽；字号基准与参考项目一致
    const scale = Math.min(1.0, (W * 0.86) / spanX);
    const sprite = X.sprite('#ffe066');
    const glow = X.halo('#ffcf5c');
    const isLight = !!(theme && theme.light);

    ctx.save();
    ctx.globalCompositeOperation = isLight ? 'source-over' : 'lighter';
    const cx = W * 0.5, cy = H * 0.5;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const twinkle = Math.sin(t * 0.008 + p.r * 10);
      const alpha = 0.6 + 0.4 * twinkle;
      const px = cx + p.x * scale;
      const py = cy + p.y * scale;
      // 柔光底层 + 金色亮点
      ctx.globalAlpha = alpha * (isLight ? 0.35 : 0.5);
      const gd = 12 * scale;
      ctx.drawImage(glow, px - gd * 0.5, py - gd * 0.5, gd, gd);
      ctx.globalAlpha = alpha;
      const d = 5.5 * scale;
      ctx.drawImage(sprite, px - d * 0.5, py - d * 0.5, d, d);
    }
    ctx.restore();
  };

})(window.Xmas);
