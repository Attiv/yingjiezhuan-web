import { PROMOTE, classUse, priceOf, specOf } from './data/items';
import { strategySpec } from './data/strategies';
import type { Roster } from './rules/types';
import type { Story } from './story';

// 旧货单、已开放的晋升道具和分章常备品都可随军携带。
// 参考各地物产 https://xycq.org.cn/forum/viewthread.php?action=printable&tid=12663
const regional: Record<string, number[]> = {
  陳留:[40], 北平:[43], 信都:[34,37,40], 廣川:[], 北海:[34,37,40,33],
  徐州:[46,49], 下邳:[31,46,49,33], 小沛:[34,37,40], 許昌:[28],
  鄴:[28,31], 白馬:[34,37,38,40,43], 汝南:[34,35,37,38,40,41],
  襄陽:[28,31,33], 江夏:[35,38,41,43,44], 江陵:[28,31,53,49,50,46],
  長沙:[37,38,46,47,49,50], 涪:[28,31,33,41,53], 成都:[28,29,31,53],
  西陵:[28,31,35,38,41,47,50,53], '江陵Ⅱ':[35,36,38,39,41,47,50,51],
  '成都Ⅱ':[28,29,31,32], '襄陽Ⅲ':[29,32,42,54], 宛:[29,32,36,39,42,44,45,54],
  '許昌Ⅱ':[29,32,48,54],
};

// 按战前可接触的城镇补货。连续作战的营地也保留补给入口。
export function markets(place: string): string[] {
  const key = place.replace(/_f\d+$/, '');
  if (key.startsWith('c0_')) return ['陳留'];
  if (key === 'c1_s0_story5:b5g4') return ['廣川'];
  if (key.startsWith('c1_s0_')) return ['北平'];
  if (key === 'c1_s1_b3') return ['北平','信都'];
  if (key === 'c1_s1_b5') return ['北平','信都','北海'];
  if (key === 'c1_s1_b7') return ['北海','徐州','下邳'];
  if (key.startsWith('c1_s2_')) return ['北海','徐州','下邳','小沛'];
  if (key.startsWith('c1_s3_')) return ['北海','徐州','小沛','許昌'];
  if (key.startsWith('c1_s4_')) return ['下邳','許昌'];
  if (key === 'c2_s0_b16') return ['汝南'];
  if (key.startsWith('c2_s0_')) return ['鄴','北海','白馬'];
  if (key === 'c2_s1_b7') return ['襄陽'];
  if (key.startsWith('c2_') || key === 'c3_s0_b2') return ['襄陽','江夏'];
  if (key.startsWith('c3_s0_')) return ['江夏','江陵'];
  if (key.startsWith('c3_s1_')) return ['江夏','江陵','長沙'];
  if (key === 'c3_s2_b10' || key === 'c3_s2_b14') return ['涪'];
  if (key.startsWith('c3_s2_')) return ['江夏','江陵','長沙','涪'];
  if (key === 'c3_s4_b6') return ['成都','涪','西陵'];
  if (key.startsWith('c3_')) return ['成都','涪'];
  if (key === 'c4_s0_b5') return ['成都Ⅱ','江陵Ⅱ'];
  if (key.startsWith('c4_s0_')) return ['成都Ⅱ','江陵Ⅱ','襄陽Ⅲ'];
  if (key.startsWith('c4_s1_')) return ['成都Ⅱ','江陵Ⅱ','襄陽Ⅲ','宛'];
  if (key.startsWith('c4_s2_')) return ['成都Ⅱ','江陵Ⅱ','襄陽Ⅲ','宛','許昌Ⅱ'];
  return [];
}

const basic = [28,31,33,34,37,40,43,46,49];
const advanced = [29,32,53,54,35,38,41,44,47,50];
const upgrades = Object.values(PROMOTE).sort((a,b) => a.level - b.level);
export function campaignStock(place: string, original: number[]): number[] {
  const chapter = /^c([0-4])_/.exec(place);
  if (!chapter) return original;
  const n = Number(chapter[1]);
  const limit = n === 0 ? 0 : n === 1 ? 15 : 30;
  const stock = new Set(original);
  for (const {item,level} of upgrades) {
    if (item !== null && level <= limit && specOf(item)?.promote && priceOf(item) !== null) stock.add(item);
  }
  if (n >= 2) for (const id of basic) stock.add(id);
  if (n >= 3) for (const id of advanced) stock.add(id);
  for (const city of markets(place)) for (const id of regional[city]) stock.add(id);
  return [...stock];
}

export const shelves = ['補給','攻擊','輔助','晉升','出售'] as const;
export type Shelf = typeof shelves[number];
export function itemShelf(id: number): Shelf {
  const it = specOf(id);
  if (it?.promote) return '晉升';
  if (it?.strategyId == null) return '補給';
  return strategySpec(it.strategyId)?.kind === 'attack' ? '攻擊' : '輔助';
}

export function resalePrice(id: number): number | null {
  const price = priceOf(id);
  return price === null ? null : Math.floor(price * 3 / 40) * 10;
}

// 只从公用包袱取一件，不碰武将随身装备、非卖品或特殊模式技能书。
export function sellOne(st: Purse, id: number): boolean {
  const price = resalePrice(id);
  const index = st.bag.indexOf(id);
  if (price === null || index < 0) return false;
  st.bag.splice(index,1);
  st.gold += price;
  return true;
}

type Purse = Pick<Story,'gold' | 'bag'>;
type Officer = Roster[string];

export function purchase(st: Purse, stock: readonly number[], id: number): boolean {
  const price = priceOf(id);
  if (price === null || !stock.includes(id) || st.gold < price) return false;
  st.gold -= price;
  st.bag.push(id);
  return true;
}

export function takeFromBag(st: Pick<Story,'bag'>, officer: Officer, id: number): boolean {
  const index = st.bag.indexOf(id);
  if (index < 0 || officer.items.length >= 8) return false;
  officer.items.push(st.bag.splice(index,1)[0]);
  return true;
}

export function useClassItem(officer: Officer, baseClass: number, slot: number): number | null {
  const id = officer.items[slot];
  if (id === undefined) return null;
  const to = classUse(officer.cls ?? baseClass, officer.level, id);
  if (to === null) return null;
  officer.cls = to;
  officer.items.splice(slot,1);
  return to;
}
