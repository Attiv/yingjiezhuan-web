import { describe, expect, it } from 'vitest';
import { addSkillBookLoot, buySkillBook, learnSkillBook, readLearnedSkills, readSkillBooks, totalBooks } from '../src/skill-books';
import { PASSIVE_SKILLS, type SkillBooks, type SkillId } from '../src/rules/skills';

describe('技能书独立书库', () => {
  it('拒绝未知、非法和重复数据，保留旧存档可加载', () => {
    expect(readSkillBooks(undefined)).toEqual({});
    expect(readSkillBooks(JSON.parse('{"march":500,"double":-1,"focus":"1","lifesteal":0.2,"x":3,"__proto__":100}')))
      .toEqual({ march: 99 });
    expect(readLearnedSkills(['march', 'march', 'fake', 'guard', 'double'])).toEqual(['march', 'guard']);
  });
  it('正常模式和军资不足不能购买；特殊模式按标价写入书库，不占随身道具栏', () => {
    const book: SkillId = 'march';
    const purse: { gold: number; skillBooks?: SkillBooks; bag: number[] } = { gold: PASSIVE_SKILLS[book].price, bag: [30] };
    expect(buySkillBook('normal', purse, book)).toBe(false);
    expect(purse.skillBooks).toBeUndefined();
    expect(buySkillBook('special', purse, book)).toBe(true);
    expect(purse.gold).toBe(0);
    expect(buySkillBook('special', purse, book)).toBe(false);
    expect(purse.skillBooks).toEqual({ march: 1 });
    expect(purse.bag).toEqual([30]);
  });
  it('只在特殊模式研习；天赋、重复、职业、上限和无书都不消耗库存', () => {
    const purse = { gold: 0, skillBooks: { march: 2, double: 1, guard: 1, recovery: 1, assist: 1 } };
    const u: { key: string; cls: number; learnedSkills?: SkillId[] } = { key: 'zhang_fei', cls: 6 };
    expect(learnSkillBook('normal', purse, u, 'march')).toBe(false);
    expect(learnSkillBook('special', purse, u, 'double')).toBe(false);
    expect(learnSkillBook('special', purse, { key: 'villager', cls: 17 }, 'assist')).toBe(false);
    expect(learnSkillBook('special', purse, u, 'focus')).toBe(false);
    expect(learnSkillBook('special', purse, u, 'march')).toBe(true);
    expect(learnSkillBook('special', purse, u, 'march')).toBe(false);
    expect(learnSkillBook('special', purse, u, 'guard')).toBe(true);
    expect(learnSkillBook('special', purse, u, 'recovery')).toBe(false);
    expect(u.learnedSkills).toEqual(['march', 'guard']);
    expect(purse.skillBooks).toEqual({ march: 1, double: 1, recovery: 1, assist: 1 });
  });
  it('结算战利品合并库存，不因满栈溢出', () => {
    const purse: { gold: number; skillBooks?: SkillBooks } = { gold: 0, skillBooks: { recovery: 98 } };
    addSkillBookLoot(purse, { recovery: 5, focus: 1 });
    expect(purse.skillBooks).toEqual({ recovery: 99, focus: 1 });
    expect(totalBooks(purse.skillBooks)).toBe(100);
  });
});
