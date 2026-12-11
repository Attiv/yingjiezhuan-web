import game from './data/game.json';

/** 补识别历史/外部资料的字段，不改武将数据、存档 key 或关卡脚本。 */
export const LI_MING_ID = 'orig_p375';
type OfficerIdentity = { key?: string; name?: string; face?: string; cls: number };
const text = (value?: string) => typeof value === 'string' ? value.normalize('NFKC').trim() : '';
export const officerKey = (value?: string) => text(value).toLowerCase();
export const officerName = (value?: string) => text(value).replace(/\s+/g, '');
export const officerFace = (value?: string) => text(value).toLowerCase().replace(/\\/g,'/')
  .replace(/^\/?(?:assets\/)?/,'').replace(/\.png$/,'');
export const isPlaceholderFace = (face: string) => !face || /^cls\d+$/.test(face) ||
  face === 'portraits/_unknown' || face === 'faces/_unknown';

/** 李明的姓名＋职业／原作独有肖像足以校验旧档；有另一个明确肖像的同名自定义单位不换。 */
export function isLiMing(u: OfficerIdentity): boolean {
  const key = officerKey(u.key), name = officerName(u.name), face = officerFace(u.face);
  if (/^(orig_p0*375|li[_ -]?ming)$/.test(key)) return true;
  if (name !== '李明' || Object.hasOwn(game.officers, key)) return false;
  if (face === 'faces/230' || /^person_0*375$/.test(key)) return true;
  return u.cls === 13 && isPlaceholderFace(face);
}
