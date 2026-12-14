import { expect, it } from 'vitest';
import { HP_HEIGHT } from '../src/battle-display';
import { drawBattleMeter, HP_RIM, HP_TEAM, HP_WELL, meterCapacity, meterFill } from '../src/battle-meter';
import { contactPoint, impactRecoil, pivotForBend, swingAt } from '../src/grid-motion';

function meter(side: 0|1|2, ratio: number, width = 65, loss?: {previous: number; phase: number}) {
  const pixels = new Uint32Array(HP_HEIGHT * width);
  let color = 0;
  const rect = { fillStyle(c: number) { color = c; return rect; },
    fillRect(x: number, y: number, w: number, h: number) {
      expect(x >= 0 && y >= 0 && x+w <= width && y+h <= HP_HEIGHT).toBe(true);
      for (let row = y; row < y+h; row++) pixels.fill(color, row * width + x, row * width + x+w);
      return rect;
    } };
  drawBattleMeter(rect,0,0,width,side,ratio,1,loss);
  return {pixels, at: (x: number,y: number) => pixels[y * width + x]};
}

const lightness = (hex: number) => [hex >> 16 & 255, hex >> 8 & 255, hex & 255]
  .map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  .reduce((l,v,i) => l + v * [.2126,.7152,.0722][i], 0);

it('血条保持 7 px 轮廓和刻度准确；填色与空槽明暗清楚', () => {
  for (const side of [0,1,2] as const) {
    const total = meterCapacity(65), half = meter(side,.5);
    const row = half.pixels.slice(2 * 65, 3 * 65);
    expect(row.filter(c => c === HP_TEAM[side]).length).toBe(meterFill(total,.5));
    expect(row.filter(c => c === HP_WELL).length).toBe(total - meterFill(total,.5));
    expect((lightness(HP_TEAM[side])+.05) / (lightness(HP_WELL)+.05)).toBeGreaterThan(3.3);
    expect(half.at(0,3)).toBe(HP_RIM);
    expect(half.at(64,3)).toBe(HP_RIM);
    expect(meter(side,2).pixels).toEqual(meter(side,1).pixels);
    expect(meter(side,-.1).pixels).toEqual(meter(side,0).pixels);
    expect(meter(side,.66,7).at(0,3)).toBe(HP_RIM);
  }
});

it('三种刻记在无色、空血时也互异；余量只画进已失兵力，不占用雕纹', () => {
  const masks = new Set<string>();
  for (const side of [0,1,2] as const) {
    const empty = meter(side,0);
    const mask = Array.from({length:5},(_,y)=> Array.from({length:9},(_,x)=>
      lightness(empty.at(x+1,y+1)) > .5 ? '1' : '0').join('')).join('');
    expect(mask).toContain('1');
    masks.add(mask);
    const current = meter(side,.28);
    expect(meter(side,.28,65,{previous:.7,phase:.13}).pixels).not.toEqual(current.pixels);
    expect(meter(side,.28,65,{previous:.7,phase:1}).pixels).toEqual(current.pixels);
    expect(meter(side,.28,65,{previous:.1,phase:0}).pixels).toEqual(current.pixels);
    expect(empty.at(4,3)).toEqual(meter(side,1).at(4,3));
  }
  expect(masks.size).toBe(3);
});

it('原格扎稳脚点：不同大小、方向和角度重新求原点，脚点不挪动', () => {
  for (const angle of [-.3,.3,-.08,.08]) for (const sx of [.8,1.3]) {
    const o = pivotForBend(47,36,53,82,sx,1.15,angle);
    const x = (53-o.x) * sx, y = (82-o.y) * 1.15;
    expect(Math.cos(angle)*x-Math.sin(angle)*y).toBeCloseTo((53-47)*sx,8);
    expect(Math.sin(angle)*x+Math.cos(angle)*y).toBeCloseTo((82-36)*1.15,8);
  }
  expect(swingAt(2,4)).toBeLessThan(swingAt(0,4));
  expect(swingAt(4,4)).toBeGreaterThan(1);
  expect(swingAt(7,4)).toBe(0);
  expect(impactRecoil(.16,false)).toBe(1);
  expect(impactRecoil(.9,false)).toBeLessThan(0);
  expect(Math.abs(impactRecoil(1,false))).toBeLessThan(1e-8);
});

it('落点按入射方向、兵种区别计算，落石更贴地，格挡比刀击更靠前', () => {
  const u = {x: 200, top: 65, bottom: 145, width: 66};
  const left = {x:90,y:105}, right = {x:310,y:105};
  const a = contactPoint(left,u,'slash'), b = contactPoint(right,u,'slash');
  expect(a.x).toBeLessThan(u.x);
  expect(b.x).toBeGreaterThan(u.x);
  expect(a.x + b.x).toBe(2 * u.x);
  expect(contactPoint(left,u,'stone').y).toBeGreaterThan(a.y+14);
  expect(contactPoint(left,u,'block').x).toBeLessThan(a.x);
  expect(a.y).toBeGreaterThan(u.top);
});
