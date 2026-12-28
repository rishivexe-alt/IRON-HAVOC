// Browser console: await fpsReport() measures the running game against its own parts.
window.fpsReport = async function () {
  const g = QS.game, fps = (s = 1500) => new Promise((r) => { let n = 0; const t = performance.now(), f = () => { n++; const e = performance.now() - t; if (e > s) r(+(n / e * 1000).toFixed(1)); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const o = { normal: await fps() }, post = g.rd.post, rr = post.render.bind(post); post.render = () => {}; o.noPost = await fps(); post.render = rr;
  const d = g.draw.bind(g); g.draw = () => {}; o.noDraw = await fps(); g.draw = d; const a = performance.now(); for (let i = 0; i < 100; i++) g.draw(0.5); o.cpuDrawMs = +((performance.now() - a) / 100).toFixed(2); o.quality = g.rd.quality; o.canvas = [g.rd.cv.width, g.rd.cv.height]; return o;
};
