import { describe, expect, it } from 'vitest';
import { gridOfficer, shotOf, shotPose } from '../src/grid-officers';

describe('格子武将专属造型', () => {
  it('三将由稳定 key 选择；简繁旧档可识别，不给同名或转弩的武将强行装马', () => {
    for (const [key, cn, tw] of [['guan_yu', '关羽', '關羽'], ['zhang_fei', '张飞', '張飛'], ['lu_bu', '吕布', '呂布']]) {
      for (const cls of [6, 7, 8]) for (const name of [cn, tw]) {
        const spec = gridOfficer({ name, cls });
        expect(spec?.sheet).toBe('duel/' + key + '.png');
        expect(gridOfficer({ name: '另一个名字', cls, key })).toBe(spec);
        expect(gridOfficer({ name, cls, key: 'impostor' })).toBeUndefined();
      }
      expect(gridOfficer({ name: cn, cls: 4, key })).toBeUndefined();
    }
  });
  it('远程以真实兵种区分，近战不产生飞行物', () => {
    expect([0, 3, 4, 5, 6, 17].map(shotOf)).toEqual([undefined, 'arrow', 'bolt', 'stone', undefined, undefined]);
  });
  it('三种弹道的起终点一致，石走高弧、箭低弧、弩平射；反向和超界进度也正确', () => {
    for (const kind of ['arrow', 'bolt', 'stone'] as const) {
      expect(shotPose(kind, -1, 200, 100, 20, 100, 96)).toMatchObject({ x: 200, y: 100 });
      expect(shotPose(kind,  2, 200, 100, 20, 100, 96)).toMatchObject({ x: 20, y: 100 });
    }
    const atMid = (kind: 'arrow' | 'bolt' | 'stone') => shotPose(kind, .5, 200, 100, 20, 100, 96).y;
    expect(atMid('stone')).toBeLessThan(atMid('arrow')); expect(atMid('arrow')).toBeLessThan(atMid('bolt')); expect(atMid('bolt')).toBe(100);
  });
});
