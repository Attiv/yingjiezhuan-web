import type { SkillBooks, SkillId } from './skills';

/** 脚本标志：原版流程里的开关，存档原样保存。 */
export type Flag = string | number | boolean;

/** 一支部队。槽位沿用原版：0–14 我方（我军 + 友军），15–44 敌军。 */
export interface Unit {
  slot: number;
  joinedAtLevel?: number; // 临阵归降的初始等级，用于战后统计
  key?: string; // 武将 id；杂兵与名字相同
  name: string;
  face: string; // 头像与棋子素材键
  cls: number; // 兵种 ID（原版 0–18）
  level: number;
  exp: number;
  lead: number; // 统御
  str: number; // 武力
  int: number; // 智力
  hp: number; // 兵力
  mp: number; // 策略值
  morale: number; // 士气
  x: number;
  y: number;
  on: boolean; // 在场
  confused: boolean;
  /** 旧档兼容字段；DOS 混乱没有固定时限，结算时忽略。 */
  confusedTurns?: number;
  facingLeft?: boolean; // 最后一次移动或出手的朝向；缺省时开局面向敌军
  trainerCopy?: boolean; // 修改器复制出的我军，不顶替原武将触发剧情
  moved: boolean;
  acted: boolean;
  mode: number; // 7 = 玩家手动；0 向目标移动，1 攻击最近敌人，2 原地不动，3 待机，4 只移动不攻击
  target: number | null; // AI 目标部队槽位
  goal: [number, number] | null; // AI 目标格
  items: number[]; // 最多 8 件
  learnedSkills?: SkillId[]; // 技能书学会的额外被动；正常模式保留但不启用
  skillAssistRound?: number; // 同仇敌忾上次触发回合
  skillBodyguardRound?: number; // 护卫上次触发回合
  skillInsightRound?: number; // 洞察上次触发回合
  skillTerrainStop?: [number, number]; // 特殊模式进入的原禁行格，切回后允许仅从此格退出
  commander?: boolean; // 敌军主将
  group?: string; // 增援组的名字，开战前不在场
}

/** 跨战斗保留的成长：按武将 id 记等级、经验和道具（转职还记兵种）。 */
export type Roster = Record<string, { level: number; exp: number; items: number[]; learnedSkills?: SkillId[]; cls?: number; lead?: number; str?: number; int?: number; trainerCopy?: boolean }>;

export type Stage = 'player' | 'ally' | 'enemy' | 'won' | 'lost';
export type CombatMode = 'normal' | 'special';

/** 完整战斗状态：整个对象可直接 JSON 序列化，就是存档内容。 */
export interface Battle {
  level: string;
  armyOrdersVersion?: number; // 老存档没有记录战前命令的解析版本
  w: number;
  h: number;
  terrain: number[];
  units: Unit[];
  round: number; // 当前回合（从 1 开始）
  stage: Stage;
  combatMode: CombatMode;
  weather: number; // 原版天气索引 0–5
  rng: number; // 随机数状态
  skillLootRng?: number; // 与战斗原随机流分离
  skillCritRng?: number; // 会心随机流，不消耗普通攻击 / 奖励骰
  skillBlockRng?: number; // 格挡随机流，不消耗原版 / 会心 / 掉落骰
  skillLootChecked?: number[]; // 本战已判定过掉落的敌方槽位（保存读档不得重掷）
  skillBookLoot?: SkillBooks; // 当场掉落，胜利后入仓
  gold: number;
  flags: string[]; // 已发生的一次性事件（含旧式触发记录、已捡的宝物、已阵亡的槽位）
  vars: Record<string, Flag>; // 战场脚本标志，战后带回流程
  objective: string; // 当前胜利条件（事件可以改）
  queue: number[]; // 本阶段尚未行动的 AI 槽位
  undo: { slot: number; x: number; y: number; facingLeft?: boolean; skillTerrainStop?: [number, number] } | null; // 已移动未行动部队的原位
  reason: string; // 结束原因
}

/** 规则层发给画面的事件。画面只负责按顺序播放，不参与结算。 */
export type Ev =
  | { t: 'round'; round: number; weather: number }
  | { t: 'stage'; stage: Stage }
  | { t: 'move'; slot: number; path: [number, number][] }
  | { t: 'hit'; a: number; d: number; dmg: number; morale: number; counter: boolean }
  | { t: 'block'; a: number; d: number; counter: boolean }
  /** 起势：施法者抬手的演出。一次施法只发一条，多个目标共用。 */
  | { t: 'castbegin'; slot: number; id: number }
  | { t: 'cast'; a: number; d: number; id: number; ok: boolean; dmg: number; morale: number }
  | { t: 'aid'; a: number; d: number; id: number; ok: boolean; hp: number; morale: number; confusion?: 'new' | 'ongoing' | 'cleared' }
  | { t: 'exp'; slot: number; gain: number; levels: number; learned: number[] }
  | { t: 'recover'; slot: number; hp: number; morale: number; stillConfused?: boolean }
  | { t: 'morale'; slot: number; delta: number }
  | { t: 'hp'; slot: number; delta: number }
  | { t: 'confuse'; slot: number; on: boolean }
  | { t: 'retreat'; slot: number }
  | { t: 'skill'; slot: number; skill: SkillId }
  | { t: 'skill-book'; slot: number; skill: SkillId }
  | { t: 'spawn'; slots: number[] }
  | { t: 'terrain'; x: number; y: number; code: number }
  | { t: 'objective'; text: string }
  | { t: 'drama'; scene: string }
  | { t: 'duel'; a: number; d: number }
  | { t: 'gain'; full?: boolean; slot: number; text: string }
  /** 把道具交给身边的友军 / 扔掉。 */
  | { t: 'give'; a: number; d: number; item: number }
  | { t: 'drop'; slot: number; item: number }
  | { t: 'talk'; who: string; text: string }
  | { t: 'end'; won: boolean; text: string };
