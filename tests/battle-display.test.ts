import { describe, expect, it } from 'vitest';
import { battleAttackRate, battleHpOffset, battleHpPlacement, battleUnitCalibration, battleUnitSize, battleUnitTransform, opaqueColumnSpan } from '../src/battle-display';

describe('战场人物大小偏好', () => {
  it('默认放大 120%，读取合法值而回退错误值', () => {
    expect(battleUnitSize(null)).toBe(1.2);
    expect(battleUnitSize('broken')).toBe(1.2);
    expect(battleUnitSize('1')).toBe(1);
    expect(battleUnitSize('1.35')).toBe(1.35);
    expect(battleUnitSize(600)).toBe(1.2);
  });
  it('按非透明站姿定可见基线、保留极小体型，并只缩放特殊模式已知图集', () => {
    for (const [asset, height] of [['sword--blue', 66], ['li-ming-tiger', 65], ['liu-bei-horse', 72]] as const) {
      const texture = 'actor:caocao/' + asset;
      expect(battleUnitCalibration(texture) * height).toBeCloseTo(94);
      for (const pref of [1, 1.2, 1.35] as const) {
        const t = battleUnitTransform('special', pref, texture);
        expect(t.scale * height).toBeCloseTo(94 * pref);
        expect((.86 - t.originY) * t.scale).toBeCloseTo(.36);
      }
      expect(battleUnitTransform('normal', 1.35, texture)).toEqual({scale: 1, originY: .5});
    }
    expect(battleUnitCalibration('actor:caocao/sun-shangxiang')).toBe(1.45);
    expect(battleUnitCalibration('actor:caocao/unmeasured')).toBe(1);
    expect(battleUnitCalibration('tokens:c0_s0_b5')).toBe(1);
  });
  it('正常模式始终原大小；三档的脚点落在同一高度', () => {
    expect(battleUnitTransform('normal', 1.35)).toEqual({scale: 1, originY: .5});
    for (const size of [1, 1.2, 1.35] as const) {
      const t = battleUnitTransform('special', size);
      expect(t.scale).toBe(size);
      expect((.86 - t.originY) * t.scale).toBeCloseTo(.86 - .5);
    }
  });
});

describe('战场速度及血条偏好', () => {
  it('攻击默认 1×，不接受存档字串中的其他倍率', () => {
    for (const value of [null, true, '2.0', '', 'Infinity', 0]) expect(battleAttackRate(value)).toBe(1);
    expect(battleAttackRate('1.5')).toBe(1.5);
    expect(battleAttackRate(2)).toBe(2);
  });
  it('下方维持脚点；上方随实际可见体型抬高', () => {
    expect(battleHpPlacement(undefined)).toBe('below');
    expect(battleHpPlacement('above')).toBe('above');
    expect(battleHpPlacement('other')).toBe('below');
    for (const key of ['actor:caocao/sword--blue', 'actor:caocao/li-ming-tiger', 'tokens:demo']) {
      expect(battleHpOffset('below', 1.35, 96, key)).toBe(battleHpOffset('below', 1, 96, key));
      expect(battleHpOffset('below', 1, 96, key)).toBeGreaterThan(0);
      expect(battleHpOffset('above', 1.35, 96, key)).toBeLessThan(battleHpOffset('above', 1, 96, key));
      expect(battleHpOffset('above', 1, 96, key)).toBeLessThan(0);
    }
  });
});

it('只测半透明以上的可见像素，不把透明边和弱阴影算进血条', () => {
  const rgba = new Uint8ClampedArray(6 * 2 * 4);
  rgba[3] = 127; rgba[(6 + 5) * 4 + 3] = 63;
  expect(opaqueColumnSpan(rgba, 6, 2)).toBeNull();
  rgba[(6 + 1) * 4 + 3] = 128; rgba[(4 * 4) + 3] = 255;
  expect(opaqueColumnSpan(rgba, 6, 2)).toEqual({ left: 1, right: 5 });
});
