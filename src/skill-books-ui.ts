import { MAX_BOOK_STACK, MAX_LEARNED_SKILLS, PASSIVE_SKILLS, SKILL_IDS, canLearnSkill, defaultSkillsFor, isSkillId } from './rules/skills';
import { buySkillBook, learnSkillBook, totalBooks } from './skill-books';
import type { Story } from './story';
import { TB } from './rules/core';

const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

type DialogContext = {
  story: Story;
  /** Derived viewer input plus actual saved growth, never a copied learning destination. */
  members: Array<Parameters<typeof canLearnSkill>[0] & { id: string; name: string }>;
  preferred: string;
  guideOnly?: boolean;
  active: () => boolean;
  refresh: (changed: boolean) => void;
};

export function showSkillBooks(dialog: HTMLDialogElement, ctx: DialogContext) {
  if (!ctx.active() || dialog.open) return;
  const body = dialog.querySelector<HTMLElement>('#skill-books-body')!;
  const status = dialog.querySelector<HTMLElement>('#skill-books-status')!;
  let picked = ctx.members.find((u) => u.id === ctx.preferred) ?? ctx.members[0];
  let tab: 'buy' | 'learn' | 'guide' = ctx.guideOnly ? 'guide' : 'buy';
  const heading = dialog.querySelector<HTMLElement>('#skill-books-heading')!;
  heading.textContent = ctx.guideOnly ? '技能介绍' : '技能书';
  let changed = false;
  status.textContent = '';

  const render = (focus = '', preserveScroll = false) => {
    const previousList = body.querySelector<HTMLElement>('.skill-books-list');
    const scrollTop = preserveScroll ? previousList?.scrollTop ?? 0 : 0;
    const counts = ctx.story.skillBooks;
    const innate = picked ? defaultSkillsFor(picked) : [];
    const learned = picked?.learnedSkills ?? [];
    const list = (tab !== 'learn' ? SKILL_IDS : SKILL_IDS.filter((id) => !!counts?.[id] || innate.includes(id) || learned.includes(id))).map((id) => {
      const spec = PASSIVE_SKILLS[id];
      const count = counts?.[id] ?? 0;
      const tag = tab !== 'learn' ? '' : innate.includes(id) ? '天赋' : learned.includes(id) ? '已研习' : '';
      const scope = spec.playerOnly ? '<span class="skill-tag skill-scope">我军限定</span>' : '';
      let reason = '';
      if (tab === 'buy') {
        if (count >= MAX_BOOK_STACK) reason = '此书已达库存上限';
        else if (ctx.story.gold < spec.price) reason = '军资不足';
      } else if (tab === 'guide') reason = '';
      else if (!picked) reason = '没有可研习的武将';
      else if (tag) reason = '已拥有，无需消耗技能书';
      else if (learned.length >= MAX_LEARNED_SKILLS) reason = '已达到研习上限';
      else if (!canLearnSkill(picked, id)) reason = spec.playerOnly && !picked.isPlayer ? '只有可手动指挥的我军可研习' : '当前兵种不适用';
      const action = tab === 'buy' ? `购买 · ${spec.price} 金` : '研习';
      return `<article class="skill-book" data-book="${id}" tabindex="-1"><div class="skill-book-title">` +
        `<h3>${esc(spec.name)}</h3><div class="skill-book-tags">${scope}${tag ? `<span class="skill-tag">${tag}</span>` : ''}</div></div>` +
        `<p>${esc(spec.description)}</p>` +
        (tab === 'guide' ? '' : `<div class="skill-book-foot"><div>库存 <b>${count}</b>${reason ? `<small>${reason}</small>` : ''}</div>` +
          `<button class="btn" type="button" data-key="${id}" data-skill-action="${tab}" aria-label="${esc(action + '：' + spec.name)}"${reason ? ' disabled' : ''}>${action}</button></div>`) + '</article>';
    }).join('');
    const options = ctx.members.map((u) => `<option value="${esc(u.id)}"${u === picked ? ' selected' : ''}>${esc(u.name)} · ${esc(TB.classNames[u.cls] ?? '')}</option>`).join('');
    body.innerHTML = (ctx.guideOnly ? '' : '<nav class="skill-books-tabs" aria-label="技能书操作">' +
      `<button class="btn" type="button" data-skill-tab="buy" aria-pressed="${tab === 'buy'}">购买</button>` +
      `<button class="btn" type="button" data-skill-tab="learn" aria-pressed="${tab === 'learn'}">研习・${totalBooks(counts)} 本</button>` +
      `<button class="btn" type="button" data-skill-tab="guide" aria-pressed="${tab === 'guide'}">技能介绍</button></nav>`) +
      (tab === 'buy' ? `<div class="skill-books-summary"><p>买入即入库；在「研习」中指定武将。</p><strong>军资 ${ctx.story.gold} 金</strong></div>` :
        tab === 'guide' ? '<div class="skill-books-summary"><p>被动由条件自动触发，不需下令；正常模式不生效。标注「我军限定」的技能不适用于敌军或 NPC 友军。</p></div>' :
        `<div class="skill-books-summary"><label>研习武将 <select id="skill-learner"${picked ? '' : ' disabled'}>${options || '<option>暂无武将</option>'}</select></label>` +
        `<p>已研习 ${learned.length}/${MAX_LEARNED_SKILLS} 项；天赋不占名额。技能在特殊模式自动生效。</p></div>`) +
      `<div class="skill-books-list" tabindex="0" aria-label="技能书列表">${list || '<p class="skill-empty">书库是空的。可从商店购买，或在战斗获胜后带回掉落的技能书。</p>'}</div>`;
    body.querySelector<HTMLElement>('.skill-books-list')!.scrollTop = scrollTop;
    if (focus) {
      const controls = [...body.querySelectorAll<HTMLElement>('[data-skill-tab], [data-key], select')];
      const card = isSkillId(focus) ? body.querySelector<HTMLElement>(`[data-book="${focus}"]`) : null;
      (controls.find((node) => (node.dataset.skillTab === focus || node.dataset.key === focus || node.id === focus) && !(node as HTMLButtonElement).disabled)
        ?? card ?? body.querySelector<HTMLElement>('[data-skill-tab="learn"]'))?.focus({ preventScroll: true });
    }
  };

  body.onclick = (event) => {
    if (ctx.guideOnly || !ctx.active()) return;
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    const view = button.dataset.skillTab;
    if (view === 'buy' || view === 'learn' || view === 'guide') {
      tab = view;
      status.textContent = '';
      return render(view);
    }
    const id = button.dataset.key;
    if (!isSkillId(id)) return;
    if (button.dataset.skillAction === 'buy' && buySkillBook('special', ctx.story, id)) {
      changed = true;
      status.textContent = `「${PASSIVE_SKILLS[id].name}」已放入技能书库。`;
    } else if (button.dataset.skillAction === 'learn' && picked && learnSkillBook('special', ctx.story, picked, id)) {
      ctx.story.roster[picked.id]!.learnedSkills = [...(picked.learnedSkills ?? [])];
      changed = true;
      status.textContent = `${picked.name}已研习「${PASSIVE_SKILLS[id].name}」。`;
    }
    render(id, true);
  };
  body.onchange = (event) => {
    const select = event.target as HTMLSelectElement;
    if (select.id !== 'skill-learner' || !ctx.active()) return;
    picked = ctx.members.find((u) => u.id === select.value) ?? picked;
    status.textContent = '';
    render('skill-learner', true);
  };
  dialog.addEventListener('close', () => {
    body.onclick = null;
    body.onchange = null;
    body.replaceChildren();
    status.textContent = '';
    ctx.refresh(changed);
  }, { once: true });
  render();
  dialog.showModal();
  (ctx.guideOnly ? body.querySelector<HTMLElement>('.skill-books-list') : body.querySelector<HTMLElement>('[data-skill-tab="buy"]'))?.focus({ preventScroll: true });
}
