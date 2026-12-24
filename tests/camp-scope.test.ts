import { expect, it } from 'vitest';
import { defaultDeploy, level, SCRIPT } from '../src/data/game';
import raw from '../src/data/game.json';
import { recallDeploy } from '../src/campaign-record';
import { deploymentBlock, lineup, newBattle } from '../src/rules/turn';

it('全剧本营地的商品和顺序保持发布版原表', () => {
  const stock = (steps: { t: string; battle?: string; shop?: number[] }[]) =>
    steps.filter(s => s.t === 'camp').map(s => [s.battle, s.shop]);
  expect(stock(SCRIPT.steps)).toEqual(stock(raw.steps));
});

it.each(['c4_s1_b3', 'c4_s1_b3_f38'])('%s 有空位时默认、沿用、手选与实际部署名单一致', id => {
  const lv = level(id)!;
  const d = lv.deploy!;
  const party = ['zhang_fei', ...d.required, 'jiang_wei'];
  const expected = [...d.required, 'jiang_wei'];
  expect(expected.length).toBeLessThan(d.max);
  expect(deploymentBlock(d, 'zhang_fei')).toBeTruthy();
  expect(!!deploymentBlock(d, 'pang_tong')).toBe(id.endsWith('_f38'));
  expect(defaultDeploy(id, party)).toEqual(expected);
  expect(recallDeploy(party, party, d)).toEqual(expected);
  expect(lineup(lv, party)).toEqual(expected);
  const { b } = newBattle(lv, 2, {}, { deploy: party });
  expect(b.units.filter(u => u.on && u.slot < 15 && u.mode === 7).map(u => u.key)).toEqual(expected);
});
