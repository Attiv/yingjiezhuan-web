import { describe, expect, it } from 'vitest';
import { editTrainerSkill, setTrainerSkillBook } from '../src/trainer';
import { level } from '../src/data/game';
import { newBattle } from '../src/rules/turn';
import { activeSkills, canLearnSkill, type SkillId } from '../src/rules/skills';
import type { Story } from '../src/story';

const setup = () => {
  const story: Pick<Story, 'party' | 'roster' | 'skillBooks'> = { party: ['liu_bei', 'guan_yu'], roster: {} };
  const b = newBattle(level('c0_s0_b5')!, 45, {}, { combatMode: 'special', deploy: ['liu_bei', 'guan_yu'] }).b;
  const ours = b.units.find((u) => u.key === 'guan_yu')!;
  const enemy = { ...ours, slot: 22, mode: 1 }, npc = { ...ours, slot: 9, mode: 1 };
  b.units.push(enemy, npc);
  return { story, b, ours, enemy, npc };
};
describe('修改器只编辑指定的我军技能和书库', () => {
  it('普通模式禁止编辑，技能书只能改对应数量、不能超出上限', () => {
    const { story } = setup();
    expect(setTrainerSkillBook('normal', story, 'critical', 2)).toBe(false);
    expect(setTrainerSkillBook('special', story, 'not-a-book', 4)).toBe(false);
    expect(setTrainerSkillBook('special', story, 'critical', 100)).toBe(false);
    expect(setTrainerSkillBook('special', story, 'critical', 1.5)).toBe(false);
    expect(setTrainerSkillBook('special', story, 'critical', 2)).toBe(true);
    setTrainerSkillBook('special', story, 'breakthrough', 1);
    expect(story.skillBooks).toEqual({ critical: 2, breakthrough: 1 });
    setTrainerSkillBook('special', story, 'critical', 0);
    expect(story.skillBooks).toEqual({ breakthrough: 1 });
  });
  it('只修改实际我军及其保存成长；同名敌人和自动友军不受影响，也不补兵补策或扣书', () => {
    const { story, b, ours, enemy, npc } = setup();
    ours.hp = 120; ours.mp = 2;
    story.skillBooks = { critical: 2 };
    expect(editTrainerSkill('normal', story, 'guan_yu', 'critical', 'grant', b)).toBe(false);
    expect(editTrainerSkill('special', story, 'hua_xiong', 'critical', 'grant', b)).toBe(false);
    expect(editTrainerSkill('special', story, 'guan_yu', 'critical', 'grant', b)).toBe(true);
    expect(editTrainerSkill('special', story, 'guan_yu', 'critical', 'grant', b)).toBe(false);
    expect(editTrainerSkill('special', story, 'guan_yu', 'counter-double', 'forget', b)).toBe(false);
    expect(editTrainerSkill('special', story, 'guan_yu', 'breakthrough', 'grant', b)).toBe(true);
    expect(editTrainerSkill('special', story, 'guan_yu', 'bodyguard', 'grant', b)).toBe(false);
    expect(story.roster.guan_yu.learnedSkills).toEqual(['critical', 'breakthrough']);
    expect(ours.learnedSkills).toEqual(['critical', 'breakthrough']);
    expect(ours.hp).toBe(120);
    expect(ours.mp).toBe(2);
    expect(enemy.learnedSkills).toBeUndefined();
    expect(npc.learnedSkills).toBeUndefined();
    expect(story.skillBooks).toEqual({ critical: 2 });
    for (const unit of [enemy, npc]) {
      const forged = { ...unit, isPlayer: true, learnedSkills: ['critical'] as SkillId[] };
      expect(canLearnSkill(forged, 'critical')).toBe(false);
      expect(activeSkills('special', forged)).not.toContain('critical');
    }
    expect(activeSkills('special', ours)).toContain('critical');
    expect(activeSkills('normal', ours)).toEqual([]);
    expect(editTrainerSkill('special', story, 'guan_yu', 'critical', 'forget', b)).toBe(true);
    expect(ours.learnedSkills).toEqual(['breakthrough']);
    expect(story.roster.guan_yu.learnedSkills).toEqual(['breakthrough']);
  });
});
