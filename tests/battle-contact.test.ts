import { describe, expect, it } from 'vitest';
import { BATTLE_UNIT_SIZES, HP_GAP, HP_HEIGHT, fitFormation, formationNeighbours, opaqueFrameBounds } from '../src/battle-display';
import { contactOf } from '../src/contact-sound';

describe('特殊模式 · 站位避让', () => {
  it('只调整相邻武将，离队后恢复原大小', () => {
    const units = [{slot: 10, x: 4, y: 6}, {slot: 11, x: 4, y: 7}, {slot: 12, x: 5, y: 5}, {slot: 13, x: 7, y: 5}];
    const neighbours = formationNeighbours(units);
    expect(neighbours.get(10)).toMatchObject({stacked: true, across: true});
    expect(neighbours.get(11)).toMatchObject({stacked: true, across: false});
    expect(neighbours.get(12)).toMatchObject({stacked: false, across: true});
    expect(neighbours.has(13)).toBe(false);
    expect(formationNeighbours(units.slice(1)).size).toBe(0);
    const corners = formationNeighbours([{slot: 0,x: 0,y: 0},{slot: 1,x: 24,y: 19}], {w:25,h:20,rim:26});
    expect(corners.get(0)).toMatchObject({insetX:23,insetY:23});
    expect(corners.get(1)).toMatchObject({insetX:-23,insetY:-23});
  });

  it('实测四个边界，忽略透明留白与浅阴影', () => {
    const rgba = new Uint8ClampedArray(8 * 6 * 4);
    rgba[3] = 127;
    expect(opaqueFrameBounds(rgba, 8, 6)).toBeNull();
    rgba[(8 + 6) * 4 + 3] = 128;
    rgba[(8 * 4 + 2) * 4 + 3] = 255;
    expect(opaqueFrameBounds(rgba, 8, 6)).toEqual({left: 2, right: 7, top: 1, bottom: 5});
  });

  it('宽体、偏心、混乱倾斜都不越格，血条在所选侧另留间距', () => {
    const cell = 96;
    for (const placement of ['above','below'] as const) for (const angle of [0, -16 * Math.PI / 180]) {
      for (const box of [{left: 0, right: 96, top: 20, bottom: 86}, {left: 35, right: 88, top: 3, bottom: 95}]) {
        let previous = 0;
        for (const size of BATTLE_UNIT_SIZES) {
          const {scale, originX, originY} = fitFormation(box, cell, size, 1.4 * size, placement, {across: true, stacked: true}, angle);
          expect(scale).toBeGreaterThan(previous);
          previous = scale;
          for (const x of [box.left, box.right]) for (const y of [box.top, box.bottom]) {
            const dx = (x - originX * cell) * scale, dy = (y - originY * cell) * scale;
            const px = dx * Math.cos(angle) - dy * Math.sin(angle);
            const py = dx * Math.sin(angle) + dy * Math.cos(angle);
            expect(Math.abs(px)).toBeLessThanOrEqual(44.001);
            expect(py).toBeGreaterThanOrEqual(-44.001 + (placement === 'above' ? HP_GAP + HP_HEIGHT : 0));
            expect(py).toBeLessThanOrEqual(44.001 - (placement === 'below' ? HP_GAP + HP_HEIGHT : 0));
          }
        }
      }
    }
  });
});

describe('特殊模式 · 一次接触一个瞬态', () => {
  it('区分刀击、弓弩与落石', () => {
    expect([0,3,4,5,6].map(contactOf)).toEqual(['slash','arrow','arrow','stone','slash']);
  });

});
