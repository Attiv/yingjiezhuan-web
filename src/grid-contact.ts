import type Phaser from 'phaser';
import type { ContactKind } from './contact-sound';

type Point = readonly [number, number];
const INK = 0x251a24;

/** Chiseled pixel effects: one directional silhouette, a small impact and a short-lived tail.
 * +x is incoming force. The shield deflects back along −x. There is no whole-sprite flash. */
export function makeContact(scene: Phaser.Scene, kind: ContactKind, x: number, y: number, angle: number, size: number) {
  const block = kind === 'block', stone = kind === 'stone', arrow = kind === 'arrow';
  const hot = block ? 0x69c9f9 : stone ? 0xcf823e : arrow ? 0xe3af70 : 0xf0a244;
  const light = block ? 0xe0f6ff : stone ? 0xffd184 : arrow ? 0xffe9bf : 0xfff0c9;
  const layer = scene.add.container(x, y).setRotation(angle).setScale(size).setDepth(7.35).setName('grid-contact:' + kind);
  const draw = () => {
    const g = scene.add.graphics();
    layer.add(g);
    return g;
  };
  const facet = (g: Phaser.GameObjects.Graphics, color: number, vertices: readonly Point[]) => {
    g.fillStyle(color).beginPath().moveTo(vertices[0][0], vertices[0][1]);
    for (let i = 1; i < vertices.length; i++) g.lineTo(vertices[i][0], vertices[i][1]);
    g.closePath().fillPath();
  };
  const trail = draw(), core = draw();
  if (block) {
    // A hooked iron edge: dark rim, clear brace and two steps instead of an enclosing bubble.
    facet(trail, INK, [[11,-24],[-5,-17],[-12,-8],[-14,0],[-12,8],[-5,17],[11,24],[3,12],[-2,4],[-2,-4],[3,-12]]);
    facet(trail, hot, [[8,-20],[-4,-14],[-10,-7],[-12,0],[-10,7],[-4,14],[8,20],[1,10],[-4,4],[-4,-4],[1,-10]]);
    facet(trail, light, [[3,-16],[-5,-11],[-9,-6],[-10,0],[-9,6],[-5,11],[3,16],[-3,7],[-6,1],[-6,-1],[-3,-7]]);
  } else if (kind === 'slash') {
    // Tapered stroke offset towards the hand on arrival and following through past the contact.
    facet(trail, INK, [[-29,-22],[-10,-18],[4,-10],[16,1],[22,13],[19,23],[13,12],[3,1],[-12,-11]]);
    facet(trail, hot, [[-27,-20],[-10,-16],[3,-8],[14,3],[20,13],[18,20],[13,10],[3,-1],[-12,-13]]);
    facet(trail, light, [[-24,-19],[-10,-15],[3,-7],[14,3],[18,12],[16,13],[11,7],[0,-4],[-12,-14]]);
  } else if (stone) {
    facet(trail, INK, [[-21,7],[-17,-2],[-11,-6],[-7,-12],[1,-9],[7,-12],[17,-4],[24,1],[19,10],[6,13],[-12,12]]);
    facet(trail, hot, [[-18,6],[-14,-2],[-9,-4],[-5,-10],[0,-7],[7,-10],[15,-3],[21,2],[17,8],[6,11],[-10,10]]);
    facet(trail, light, [[-15,2],[-9,-2],[-4,-7],[1,-5],[7,-7],[15,-2],[10,1],[2,-1],[-5,2]]);
  } else {
    facet(trail, INK, [[-20,-3],[-4,-4],[7,-4],[13,0],[7,4],[-4,4],[-20,2]]);
    facet(trail, light, [[-18,-1],[-3,-2],[6,-2],[10,0],[6,2],[-3,2],[-18,1]]);
  }
  facet(core, INK, [[-10,-3],[-4,-4],[-4,-10],[1,-5],[8,-9],[5,-2],[12,2],[4,4],[4,10],[-1,5],[-8,8],[-5,1]]);
  facet(core, light, [[-7,-2],[-3,-3],[-3,-7],[1,-3],[6,-6],[3,-1],[9,2],[3,3],[3,7],[-1,3],[-6,6],[-3,0]]);
  core.setRotation(arrow ? -.2 : .12);
  const shapes = block ? [-.82,-.25,.26,.82] : stone ? [-1.16,-.64,-.28,.34,.91,1.25] : arrow ? [-.65,.05,.69] : [-.97,-.46,.12,.74];
  const shards = shapes.map((theta, i) => {
    const g = draw(), w = stone ? 5 + (i & 1) * 2 : arrow ? 3 : 4;
    const h = stone ? 3 + i % 3 : 2;
    if (stone) {
      facet(g, INK, [[-w,-1],[-2,-h-1],[w,-h+1],[w-1,h+1],[-w+1,h]]);
      facet(g, hot, [[-w+1,0],[-2,-h],[w-1,-h+2],[w-2,h],[-w+2,h-1]]);
    } else {
      g.fillStyle(INK).fillRect(-w-1,-h/2-1,w*2+2,h+2)
        .fillStyle(i % 2 ? light : hot).fillRect(-w,-h/2,w*2,h);
    }
    const direction = block ? Math.PI + theta : theta;
    return {g, theta: direction, vx: Math.cos(direction), vy: Math.sin(direction), range: 14 + i % 3 * 5};
  });
  const update = (t: number) => {
    const p = 1 - (1 - t) ** 3;
    const trailAlpha = Math.max(0, 1 - Math.max(0, t - .13) * (stone ? 1.6 : arrow ? 3.4 : 2));
    trail.setAlpha(trailAlpha).setScale(.88 + .17 * p).setX(Math.round((block ? -7 : arrow ? 4 : 9) * p));
    if (kind === 'slash') trail.setRotation(-.52 + p * .82);
    const flash = Math.max(0, 1 - Math.max(0, t - .12) * (arrow ? 3.8 : 2.9));
    core.setVisible(flash > 0).setScale((stone ? 1.03 : arrow ? .69 : .94) * (.62 + flash * .38)).setAlpha(flash);
    for (const {g, theta, vx, vy, range} of shards) {
      const travel = 4 + range * (1 - (1 - t) ** 2);
      g.setPosition(Math.round(vx * travel), Math.round(vy * travel + (stone ? 10 : 6) * t * t))
        .setRotation(theta + (stone ? t * 1.2 : 0)).setAlpha(1 - t * t).setScale(1 - t * .44);
    }
  };
  update(0);
  return {update, destroy: () => layer.destroy()};
}
