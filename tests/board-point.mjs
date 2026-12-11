/** 坐标取自当前游戏画布。镜头瞬移后须等 Phaser 提交新帧，否则真实鼠标会点中上一帧的格。 */
export function boardPoint(page, x, y) {
  return page.evaluate(async ([x, y]) => {
    const { scene } = window.__yjz;
    await scene.focus(x, y, true);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const r = scene.game.canvas.getBoundingClientRect(), c = scene.cameras.main;
    return { x: r.left + ((x + .5) * 96 - c.scrollX) * r.width / c.width,
      y: r.top + ((y + .5) * 96 - c.scrollY) * r.height / c.height };
  }, [x, y]);
}
