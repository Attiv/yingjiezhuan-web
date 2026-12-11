import type { Actor } from './scene';
import type { Unit } from './rules/types';

/** 已随工程收录的英杰传单挑图，不导入曹操传或 MOD 的贴图。只给实际骑兵使用。 */
const aliases: Record<string, string> = { '关羽': 'guan_yu', '關羽': 'guan_yu', '张飞': 'zhang_fei', '張飛': 'zhang_fei', '吕布': 'lu_bu', '呂布': 'lu_bu' };
const riders = new Map(['guan_yu', 'zhang_fei', 'lu_bu'].map(id => [id, {
  sheet: 'duel/' + id + '.png', frameWidth: 96, frameHeight: 96, anims: {
    idle: { frames: [0], fps: 6 }, walk: { frames: [1, 2, 3, 4], fps: 9 },
    attack: { frames: [0, 5, 6, 7, 8, 9, 10, 0], fps: 13, impact: 4 },
    // 不用落马帧冒充普通受击；人马立定、短促后撤，再归位。
    hurt: { frames: [0, 1, 0], fps: 14 },
  },
} satisfies Actor] as const));
export const gridOfficer = (u: Pick<Unit, 'key' | 'name' | 'cls'>): Actor | undefined =>
  u.cls >= 6 && u.cls <= 8 ? riders.get(u.key ?? aliases[u.name]) : undefined;

export type Shot = 'arrow' | 'bolt' | 'stone';
export const shotOf = (cls: number): Shot | undefined =>
  cls === 3 ? 'arrow' : cls === 4 ? 'bolt' : cls === 5 ? 'stone' : undefined;

/** 地图演出参数；出手帧号才是时间源，掉帧/快进不会让弹道与伤害漂移。 */
export function shotPose(kind: Shot, fraction: number, x0: number, y0: number, x1: number, y1: number, cell: number) {
  const t = Math.min(1, Math.max(0, fraction));
  const height = kind === 'stone' ? Math.min(Math.hypot(x1 - x0, y1 - y0) * .32, cell * .75)
    : kind === 'arrow' ? cell * .12 : 0;
  return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t - 4 * height * t * (1 - t),
    angle: Math.atan2(y1 - y0 - 4 * height * (1 - 2 * t), x1 - x0) };
}
