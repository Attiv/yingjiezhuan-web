import type { Actor } from './scene';
import type { Unit } from './rules/types';
import { isLiMing, isPlaceholderFace, officerFace, officerName } from './officer-identity';
import game from './data/game.json';

/** 只读取发布用运行图集；保留的本机导入输出不参与开发或打包。 */
const png = import.meta.glob<string>('./battle-atlases/*.png', { eager: true, query: '?url', import: 'default' });
const byClass: Readonly<Record<number, string>> = {
  0: 'sword', 1: 'heavy-infantry', 3: 'archer', 4: 'crossbow', 6: 'light-cavalry',
  7: 'heavy-cavalry', 8: 'heavy-cavalry', 9: 'bandit', 10: 'bandit-chief', 11: 'bandit',
  14: 'brawler', 15: 'strategist', 18: 'transport',
};
type Named = { profile: string; roles: readonly number[]; names: readonly string[] };
const riders = [6, 7, 8], foot = [0, 1, 9, 10, 11, 14, 16];
const named: readonly Named[] = [
  { profile: 'cao-cao-horse', roles: riders, names: ['cao_cao', '曹操'] },
  { profile: 'cao-ren', roles: foot, names: ['cao_ren', '曹仁'] },
  // 指定骑马原图也作为短兵／长兵刘备的专属外观；仅绘图，不触碰兵种或战斗数值。
  { profile: 'liu-bei-horse', roles: [0, 1, ...riders], names: ['liu_bei', '刘备', '劉備'] },
  { profile: 'guan-yu-horse', roles: riders, names: ['guan_yu', '关羽', '關羽'] },
  { profile: 'guan-yu-foot', roles: foot, names: ['guan_yu', '关羽', '關羽'] },
  { profile: 'guan-ping', roles: foot, names: ['guan_ping', '关平', '關平'] },
  { profile: 'zhang-fei-horse', roles: riders, names: ['zhang_fei', '张飞', '張飛'] },
  { profile: 'zhang-fei-foot', roles: foot, names: ['zhang_fei', '张飞', '張飛'] },
  { profile: 'zhao-yun-horse', roles: riders, names: ['zhao_yun', '赵云', '趙雲'] },
  { profile: 'zhao-yun-foot', roles: foot, names: ['zhao_yun', '赵云', '趙雲'] },
  { profile: 'ma-chao-horse', roles: riders, names: ['ma_chao', '马超', '馬超'] },
  { profile: 'huang-zhong-horse', roles: riders, names: ['huang_zhong', '黄忠', '黃忠'] },
  { profile: 'wei-yan', roles: foot, names: ['wei_yan', '魏延'] },
  { profile: 'zhou-cang', roles: foot, names: ['zhou_cang', '周仓', '周倉'] },
  { profile: 'zhuge-liang', roles: [15], names: ['zhuge_liang', '诸葛亮', '諸葛亮'] },
  { profile: 'xiahou-dun-horse', roles: riders, names: ['xiahou_dun', '夏侯惇', '夏侯敦'] },
  { profile: 'xiahou-dun-foot', roles: foot, names: ['xiahou_dun', '夏侯惇', '夏侯敦'] },
  { profile: 'zhang-liao-horse', roles: riders, names: ['zhang_liao', '张辽', '張遼'] },
  { profile: 'zhang-he', roles: foot, names: ['zhang_he', '张郃', '張郃', '张合'] },
  { profile: 'xu-huang-horse', roles: riders, names: ['xu_huang', 'person_78', '徐晃'] },
  { profile: 'xu-huang-foot', roles: foot, names: ['xu_huang', 'person_78', '徐晃'] },
  { profile: 'xu-chu-horse', roles: riders, names: ['xu_chu', '许褚', '許褚'] },
  { profile: 'xu-chu-foot', roles: foot, names: ['xu_chu', '许褚', '許褚'] },
  { profile: 'pang-de', roles: foot, names: ['pang_de', 'person_215', '庞德', '龐德'] },
  { profile: 'sima-yi', roles: [15], names: ['sima_yi', 'person_213', '司马懿', '司馬懿'] },
  { profile: 'lu-xun', roles: [15], names: ['lu_xun', 'person_150', '陆逊', '陸遜'] },
  { profile: 'zhou-tai', roles: foot, names: ['zhou_tai', 'person_162', '周泰'] },
  { profile: 'gan-ning', roles: foot, names: ['gan_ning', '甘宁', '甘寧'] },
  { profile: 'huang-gai', roles: foot, names: ['huang_gai', '黄盖', '黃蓋'] },
  { profile: 'sun-jian', roles: foot, names: ['sun_jian', '孙坚', '孫堅'] },
  { profile: 'sun-ce', roles: foot, names: ['sun_ce', '孙策', '孫策'] },
  { profile: 'sun-shangxiang', roles: [14], names: ['sun_shangxiang', '孙尚香', '孫尚香'] },
];
// 每个兵种都有适合的 RAR 轮廓；不能用旧贴图填特殊模式的空缺。
const specialByClass: Readonly<Record<number, string>> = {
  ...byClass, 2: 'war-chariot', 5: 'stone-carriage', 12: 'adviser', 13: 'beast-handlers',
  16: 'tribal', 17: 'civilian',
};
const specialNamed: readonly Named[] = [
  { profile: 'lu-bu-approx', roles: riders, names: ['lu_bu', 'lv_bu', '吕布', '呂布'] },
  { profile: 'liu-bei-foot', roles: foot, names: ['liu_bei', '刘备', '劉備'] },
  { profile: 'beast-gan-ning', roles: [13], names: ['gan_ning', '甘宁', '甘寧'] },
  { profile: 'guard-foot', roles: foot, names: ['zhang_liao', '张辽', '張遼'] },
  { profile: 'light-cavalry', roles: riders, names: ['guan_ping', '关平', '關平'] },
];
const isMountedInPack = new Set(['sun-jian', 'sun-ce']);
/** 拼音的连接符、全角、声调不改变身份；中文简繁别名仍由资料表逐一确定。 */
const visualAlias = (name?: string) => officerName(name).normalize('NFD').toLowerCase()
  .replace(/\p{M}/gu, '').replace(/[-_‐‑–—]+/g, '');
const portraits = new Map(Object.entries(game.officers).map(([key, u]) => [visualAlias(key), officerFace(u.face)]));
const knownArt = [...named, ...specialNamed].map(entry => ({
  ...entry, aliases: new Set(entry.names.map(visualAlias)), portrait: portraits.get(visualAlias(entry.names[0])),
}));
const explicitKeys = new Set([...portraits.keys(), ...knownArt.flatMap(entry => [...entry.aliases])]);
type SpriteUnit = Pick<Unit, 'key' | 'name' | 'cls'> & Partial<Pick<Unit, 'face'>>;
export function caocaoProfile(u: SpriteUnit, available: (profile: string) => boolean, special = false): string | undefined {
  if (!special) return undefined; // 正常模式禁止替换任何一支 DOS 棋子。
  if (u.cls === 13 && isLiMing(u) && available('li-ming-tiger')) return 'li-ming-tiger';
  const key = visualAlias(u.key), name = visualAlias(u.name);
  const face = officerFace(u.face);
  const fallback = !key || /^(person|origp)\d+$/.test(key);
  // 真实已知的另一人用自己的 ID；只有未命名旧编号或可核对的姓名＋肖像允许补认。
  const matches = (entry: typeof knownArt[number]) => entry.aliases.has(key) || (
    !explicitKeys.has(key) && entry.aliases.has(name) && (
      (fallback && (!entry.portrait || isPlaceholderFace(face) || face === entry.portrait)) ||
      (entry.portrait?.startsWith('faces/') && face === entry.portrait)
    ));
  const own = knownArt.find(entry => (isMountedInPack.has(entry.profile) ? riders : entry.roles).includes(u.cls)
    && matches(entry) && available(entry.profile));
  return own?.profile ?? [specialByClass[u.cls] ?? 'sword', 'sword'].find(available);
}

export type SpriteFacing = 0 | 1 | 2 | 3;
/** 源图四向行序：前、左、右、后；同格只保留已有方向。 */
export const caocaoFacing = (dx: number, dy: number, fallback: SpriteFacing): SpriteFacing =>
  dx && Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy ? (dy < 0 ? 3 : 0) : fallback;
const url = (id: string) => png['./battle-atlases/' + id + '.png'];
const actors = new Map<string, readonly Actor[]>();
const uniforms = ['red', 'green', 'blue'] as const; // 我军、友军、敌军（同 sideOf 顺序）
export function caocaoActors(u: SpriteUnit, special = false, side?: 0 | 1 | 2): readonly Actor[] | undefined {
  const atlasFor = (id: string) => {
    const uniform = `${id}--${uniforms[side ?? 0]}`;
    // 通用造型只随项目分发实际用到的三方配色，不额外放一份未着色的素材。
    return url(uniform) ? uniform : url(id) ? id : undefined;
  };
  const profile = caocaoProfile(u, id => Boolean(atlasFor(id)), special);
  const atlas = profile && atlasFor(profile);
  return atlas ? posesFor(atlas) : undefined;
}
/** 预加载运行图集，让换兵种和切模式即时生效。 */
export function allCaocaoActors(): Actor[] {
  return Object.keys(png).flatMap(path => posesFor(path.slice(path.lastIndexOf('/') + 1, -4)));
}
function posesFor(profile: string): readonly Actor[] {
  let poses = actors.get(profile);
  if (!poses) {
    poses = Array.from({ length: 4 }, (_, i) => {
      const f = i * 8;
      return { sheet: 'caocao/' + profile, localUrl: url(profile), animSet: String(i), frameWidth: 96, frameHeight: 96,
        anims: {
          idle: { frames: [f, f + 1], fps: 3 }, walk: { frames: [f + 2, f + 3], fps: 9 },
          // 提势、挥击、短停、收势分别两拍，动作帧负责定音与结算。
          attack: { frames: [f + 4, f + 4, f + 5, f + 5, f + 6, f + 6, f + 7, f + 7], fps: 16, impact: 4 },
          // 原包 *_dead 是败退/缴械/异状，不能当普通受伤。使用立姿配局部后撤。
          hurt: { frames: [f, f + 1, f], fps: 14 },
        } };
    });
    actors.set(profile, poses);
  }
  return poses;
}
