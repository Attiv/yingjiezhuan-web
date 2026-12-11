import { describe, expect, it } from 'vitest';
import { allCaocaoActors, caocaoActors, caocaoFacing, caocaoProfile } from '../src/caocao-sprites';
import game from '../src/data/game.json';

const select = (key: string, cls: number, can = (_: string) => true) => caocaoProfile({ key, name: key, cls }, can, true);
describe('本机曹操传系列棋子分配', () => {
  it('优先实名匹配；换兵种选对应步/骑，远程不能换刀枪', () => {
    expect(['cao_cao', 'guan_yu', 'zhang_fei', 'zhao_yun'].map(key => select(key, 6)))
      .toEqual(['cao-cao-horse', 'guan-yu-horse', 'zhang-fei-horse', 'zhao-yun-horse']);
    expect(select('guan_yu', 0)).toBe('guan-yu-foot');
    expect(select('guan_yu', 3)).toBe('archer');
    expect(select('person_78', 7)).toBe('xu-huang-horse');
    expect(select('old-copy', 6)).toBe('light-cavalry');
    expect(select('sun_shangxiang', 14)).toBe('sun-shangxiang');
    expect(select('sun_shangxiang', 4)).toBe('crossbow');
  });
  it('全角／拼音拼写识别实名武将，明确的别人与跨兵种造型不误替换', () => {
    expect(['LIU_BEI', 'liubei', 'Liú Bèi', 'Liu‐Bei', 'ＬＩＵ－ＢＥＩ'].map(key => select(key, 0)))
      .toEqual(Array(5).fill('liu-bei-horse'));
    for (const [key, cls, sheet] of [
      ['Guān-Yǔ', 6, 'guan-yu-horse'], ['GuanYu', 0, 'guan-yu-foot'],
      ['Zhao Yun', 7, 'zhao-yun-horse'], ['xiahoudun', 0, 'xiahou-dun-foot'],
      ['Xǔ Chǔ', 7, 'xu-chu-horse'], ['Xu-Huang', 6, 'xu-huang-horse'],
      ['Lv Bu', 7, 'lu-bu-approx'], ['Lǚ Bù', 7, 'lu-bu-approx'],
      ['ZhugeLiang', 15, 'zhuge-liang'], ['Sun-ShangXiang', 14, 'sun-shangxiang'],
    ] as const) expect(select(key, cls), key).toBe(sheet);
    const newProfile = (key: string | undefined, name: string, face: string) =>
      caocaoProfile({ key, name, face, cls: 0 }, () => true, true);
    expect(newProfile(undefined, ' 劉 備 ', 'faces/000')).toBe('liu-bei-horse');
    expect(newProfile('orig_p00375', '刘备', 'faces/230')).toBe('sword');
    expect(newProfile('legacy-copy', '刘备', '/assets/faces/000.png')).toBe('liu-bei-horse');
    expect(newProfile('legacy-copy', '刘备', '/assets/faces/030.png')).toBe('sword');
    expect(newProfile('cao_ren', '刘备', 'faces/000')).toBe('cao-ren');
    expect(select('guan_ping', 7)).toBe('light-cavalry');
    expect(select('zhang_he', 7)).toBe('heavy-cavalry');
    expect(select('liu_bei', 3)).toBe('archer');
    expect(select('liu_bei', 0, id => id !== 'liu-bei-horse')).toBe('liu-bei-foot');
  });
  it('正常模式绝不取本机人设；特殊模式缺少全部文件时安全回退', () => {
    for (const key of ['lu_bu', 'liu_bei', 'guan_yu', 'generic']) for (let cls = 0; cls < 19; cls++) {
      expect(caocaoProfile({ key, name: key, cls }, () => true, false)).toBeUndefined();
    }
    expect(select('guan_yu', 6, () => false)).toBeUndefined();
    expect(select('guan_yu', 6, id => id === 'light-cavalry')).toBe('light-cavalry');
  });
  it('特殊模式全兵种、全关卡、全名单及增援映射，正常的旧回退不受影响', () => {
    const own = (key: string, cls: number, name = key) => caocaoProfile({ key, name, cls }, () => true, true);
    expect(own('lu_bu', 6)).toBe('lu-bu-approx');
    expect(own('liu_bei', 0)).toBe('liu-bei-horse');
    expect(own('liu_bei', 1)).toBe('liu-bei-horse');
    expect(own('liu_bei', 2)).toBe('war-chariot');
    expect(own('liu_bei', 7)).toBe('liu-bei-horse');
    expect(own('gan_ning', 13)).toBe('beast-gan-ning');
    expect(own('unknown', 5)).toBe('stone-carriage');
    expect(own('person_200', 6, '孫策')).toBe('sun-ce');
    expect(own('person_200', 0, '孫策')).toBe('sword');
    expect(own('another', 6, '關羽')).toBe('light-cavalry');
    const officers = Object.entries(game.officers).map(([key, unit]) => ({ ...unit, key }));
    const battlefield = Object.values(game.battles).flatMap(b => [...b.units, ...Object.values(b.groups).flat()]);
    expect(officers).toHaveLength(129);
    expect(battlefield).toHaveLength(1500);
    expect(allCaocaoActors()).toHaveLength(88 * 4);
    for (const unit of [...officers, ...battlefield, ...Array.from({ length: 19 }, (_, cls) => ({ key: 'fallback', name: 'fallback', cls }))]) {
      expect(caocaoProfile(unit, () => true, true)).toBeDefined();
      for (const side of [0, 1, 2] as const) expect(caocaoActors(unit, true, side)).toHaveLength(4);
    }
  });
  it('同兵种的我军红、友军绿、敌军蓝；专属人设不变色', () => {
    const common = { key: 'foreman', name: '步兵', cls: 0 };
    const named = { key: 'guan_yu', name: '關羽', cls: 6 };
    for (const [side, color] of ['red', 'green', 'blue'].entries()) {
      const unitSide = side as 0 | 1 | 2;
      const actors = caocaoActors(common, true, unitSide);
      expect(actors).toHaveLength(4);
      expect(actors?.every(a => a.sheet === 'caocao/sword--' + color)).toBe(true);
      expect(caocaoActors(named, true, unitSide)?.[0].sheet).toBe('caocao/guan-yu-horse');
      expect(caocaoActors(common, false, unitSide)).toBeUndefined();
    }
  });
  it('泰山之战的李明在特殊模式是带虎驯兽师，普通模式仍用 DOS；不误换其他武将', () => {
    const u = game.battles.c1_s2_b3.units.find(u => u.key === 'orig_p375')!;
    expect([u.name, u.cls]).toEqual(['李明', 13]);
    expect(caocaoActors(u, false, 2)).toBeUndefined();
    const atlas = caocaoActors(u, true, 2);
    expect(atlas).toHaveLength(4);
    expect(atlas?.every(actor => actor.sheet === 'caocao/li-ming-tiger')).toBe(true);
    for (const key of [undefined, 'person_375', 'orig_p0375', 'LI-MING', 'legacy_own_recruit']) {
      expect(caocaoActors({ ...u, key, name: ' 李 明 ', face: '/assets/faces/230.png' }, true, 0)?.[0].sheet, String(key))
        .toBe('caocao/li-ming-tiger');
    }
    expect(caocaoActors({ ...u, key: 'li_ming', cls: 14 }, true, 2)?.[0].sheet).not.toContain('li-ming-tiger');
    expect(caocaoActors({ ...u, key: 'person_375', name: '猛兽兵团', face: 'tokens/13' }, true, 2)?.[0].sheet)
      .toBe('caocao/beast-handlers--blue');
    expect(caocaoActors({ ...u, key: 'recruit_other', name: '李明', face: 'faces/175' }, true, 2)?.[0].sheet)
      .toBe('caocao/beast-handlers--blue');
    expect(caocaoActors({ name: '李明', face: 'cls13', cls: 13 }, true, 2)?.[0].sheet)
      .toBe('caocao/li-ming-tiger');
    expect(caocaoActors({ key: 'gan_ning', name: '李明', face: 'cls13', cls: 13 }, true, 2)?.[0].sheet)
      .toBe('caocao/beast-gan-ning');
    expect(caocaoActors({ ...u, key: 'beast-extra', name: '猛兽兵团' }, true, 2)?.[0].sheet)
      .toBe('caocao/beast-handlers--blue');
  });
  it('真四向行序，不把左图镜像为右图；所有帧在对应方向内', () => {
    expect([[0, 1], [-1, 1], [1, 0], [0, -1], [0, 0]].map(([dx, dy]) => caocaoFacing(dx, dy, 2))).toEqual([0, 1, 2, 3, 2]);
    const pack = caocaoActors({ key: 'guan_yu', name: '關羽', cls: 6 }, true);
    if (pack) for (let i = 0; i < 4; ++i) {
      const role = pack[i];
      expect(role.frameWidth).toBe(96);
      expect(Object.values(role.anims).flatMap(a => a.frames).every(n => Math.floor(n / 8) === i)).toBe(true);
    }
  });
});
