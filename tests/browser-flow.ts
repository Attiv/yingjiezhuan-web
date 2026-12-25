import { enlist } from '../src/recruitment';
import { TRAINER_PASSWORD } from '../src/trainer';
import { activeSkills } from '../src/rules/skills';
import { playableTurn } from '../src/battle-save';
import { aiStep, doWait, endPhase, newBattle } from '../src/rules/turn';
import { level, officers, SCRIPT } from '../src/data/game';
import { makeSaveArchive } from '../src/save-archive';
import { nextStep, startStory } from '../src/story';
import { reachField, canStop } from '../src/rules/move';
import { attackTargets } from '../src/rules/core';
import { decryptSaveText } from '../src/save-crypto';
import type { Battle } from '../src/rules/types';
import type { Story } from '../src/story';

const frame = document.querySelector('iframe')!;
const results = document.querySelector('#results')!;
const log = (message: string) => results.append('\n' + message);
const delay = (ms = 40) => new Promise<void>(done => setTimeout(done, ms));
const win = () => frame.contentWindow as Window & typeof globalThis & {
  __yjz: { b: Battle; story: Story; mode: string; scene: { canPan(): boolean; keyboardCell: {x:number; y:number} } };
};
const doc = () => win().document;
const el = (selector: string) => doc().querySelector<HTMLElement>(selector);
const errors: string[] = [];
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
async function until(label: string, predicate: () => unknown, limit = 15000) {
  const end = performance.now() + limit;
  while (!predicate()) {
    check(performance.now() < end, label + ' 超时 ' + doc().body.innerText.slice(-230));
    await delay();
  }
}
function click(selector: string) {
  const button = el(selector);
  check(button && !button.matches(':disabled'), '无法点击 ' + selector);
  button.click();
}
function key(key: string) {
  (doc().activeElement ?? doc()).dispatchEvent(new (win().KeyboardEvent)('keydown', { key, bubbles: true, cancelable: true }));
}
async function openGame(url = '/?fast&seed=123') {
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('游戏加载超时')), 30000);
    frame.onload = () => { clearTimeout(timeout); resolve(); };
    frame.src = url;
  });
  win().addEventListener('error', e => errors.push(e.message));
  win().addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
  await until('标题', () => el('[data-go="start"]'));
}
type Mode = 'normal' | 'special';
function choose(mode: Mode) {
  click('[data-go="mode"]');
  click('[data-mode-choice="' + mode + '"]');
}

// 用未修改的发布构建从标题走到汜水关。只截取浏览器下载的文件，绝不在测试里创建旧档。
async function releaseSave(mode: Mode) {
  log(mode + ' · 0.1.3 开始新游戏');
  await openGame('/dist/legacy/index.html?seed=123');
  check(!win().__yjz, '旧版必须为生产构建');
  choose(mode);
  click('[data-go="start"]');
  let visited = false;
  await until('发布版第一战', () => {
    if (el('#turn-next:enabled:not([hidden])') && el('#screen[hidden]') && el('#talk[hidden]')) return true;
    if (!visited && el('[data-go="camp-go"]')) {
      if (mode === 'special') {
        click('[data-go="skill-books"]');
        click('[data-skill-action="buy"][data-key="march"]');
        click('[data-skill-tab="learn"]');
        click('[data-skill-action="learn"][data-key="march"]');
        click('#skill-books form button');
      }
      visited = true;
      return false;
    }
    const button = el('#talk:not([hidden]) [data-i="0"], #talk:not([hidden]):not(:has(.ask))')
      ?? el('#screen:not([hidden]) [data-go="battle"]:enabled')
      ?? el('#screen:not([hidden]) [data-go="auto"], #screen:not([hidden]) [data-go="deploy"]')
      ?? el('[data-go="camp-go"]')
      ?? (el('[data-room="save"]') && el(visited ? '[data-who="1"]' : '[data-who="374"]'));
    if (button) button.click();
    else key('Enter');
    return false;
  }, 60000);
  key('s');
  await until('发布版快速存档', () => localStorage.getItem('yjz.saves.v1'));
  const save = [...doc().querySelectorAll('button')].find(btn => /存[档檔]/.test(btn.textContent) && btn.closest('#sys'));
  check(save, '缺少存档按钮');
  save.click();
  const proto = win().HTMLAnchorElement.prototype;
  const originalClick = proto.click;
  const download = new Promise<Blob>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('发布版导出超时')), 8000);
    proto.click = function (this: HTMLAnchorElement) {
      proto.click = originalClick;
      clearTimeout(timer);
      fetch(this.href).then(r => r.blob()).then(resolve, reject);
    };
  });
  click('[data-act="export"]');
  const blob = await download;
  const archive = JSON.parse(await decryptSaveText(await blob.text()));
  const old = archive.slots[0];
  check(old?.battle?.combatMode === mode && old.battle.level === 'c0_s0_b5' &&
    !('recruitMigrationVersion' in old.story), '发布版导出内容错误');
  if (mode === 'special') check(old.battle.units.some((u: Battle['units'][number]) =>
    u.learnedSkills?.includes('march')), '特殊模式旧档缺少已研习的疾行');
  log(mode + ' · 发布版成功导出战中档，' + blob.size + ' 字节');
  return { blob, old };
}

type Entry = { story: Story; battle: Battle };
const game = () => win().__yjz;
const idle = async () => {
  await until('我军可操作', () => game()?.mode === 'idle' && game().b?.stage === 'player' && game().scene.canPan());
  // 将焦点交回战场，等待已隐藏的菜单和存档按钮释放键盘焦点。
  await new Promise<void>(done => win().requestAnimationFrame(() => done()));
};
const read = (n: number) => '[data-act="read"][data-slot="' + n + '"]:enabled';
function snapshot({story, battle: b}: Entry) {
  return JSON.stringify({
    battle: b.level, mode: b.combatMode, round: b.round, party: story.party, deploy: story.deploy,
    last: story.lastDeploy, books: story.skillBooks ?? {},
    roster: Object.entries(story.roster).map(([id, r]) => [id, r.level, r.learnedSkills ?? []]),
    units: b.units.map(u => [u.slot, u.key, u.on, u.x, u.y, u.hp, u.level, u.acted, u.learnedSkills ?? [], activeSkills(b.combatMode, u)]),
  });
}
const current = () => snapshot({ story: game().story, battle: game().b });
async function importFile(blob: Blob) {
  click('[data-go="import"]');
  const input = el('.archive-file') as HTMLInputElement;
  const files = new (win().DataTransfer)();
  files.items.add(new (win().File)([blob], 'review.yjzsave'));
  input.files = files.files;
  input.dispatchEvent(new (win().Event)('change', { bubbles: true }));
  await until('导入', () => {
    const notice = el('#save-notice')?.innerText;
    check(!notice?.includes('失败'), notice ?? '导入失败');
    return el(read(0));
  });
  click(read(0));
}
function cursor(x: number, y: number) {
  const from = game().scene.keyboardCell;
  check(from, '未定位到武将');
  const dx = x - from.x, dy = y - from.y;
  for (let i = 0; i < Math.abs(dx); i++) key(dx < 0 ? 'ArrowLeft' : 'ArrowRight');
  for (let i = 0; i < Math.abs(dy); i++) key(dy < 0 ? 'ArrowUp' : 'ArrowDown');
}
async function fight() {
  el('#turn-next')!.focus();
  key('n');
  await until('键盘选人', () => game().mode === 'unit');
  const origin = JSON.stringify(game().scene.keyboardCell);
  const canvas = el('#map canvas')!;
  for (const x of [180, 181]) canvas.dispatchEvent(new (win().PointerEvent)('pointermove',
    { clientX: x, clientY: 170, pointerType: 'mouse', bubbles: true }));
  check(JSON.stringify(game().scene.keyboardCell) === origin, '鼠标抢走选框');
  key(' ');
  await until('打开军令', () => game().mode === 'menu');
  const selected = doc().activeElement;
  key('ArrowDown');
  check(doc().activeElement !== selected, '无法切换军令');
  key('Escape');
  if (game().mode === 'unit') key('Escape');
  await idle();
  key('e');
  check(el('#talk :focus')?.dataset.i === '1', '结束回合未默认取消');
  key('Escape');
  await idle();

  const b = game().b;
  let moved = false;
  for (let i = 0; i < 4; i++) {
    key('n');
    await until('选择行动单位', () => game().mode === 'unit');
    const cell = game().scene.keyboardCell;
    const u = b.units.find(t => t.on && t.x === cell.x && t.y === cell.y)!;
    const field = reachField(b, u);
    const stops = [];
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
      if (!canStop(b, u, field, x, y) && (x !== u.x || y !== u.y)) continue;
      const target = attackTargets(b, u, x, y)[0];
      stops.push({ x, y, target, distance: Math.abs(x - 10) + Math.abs(y - 10) });
    }
    const stop = stops.sort((a, b) => Number(!!b.target) - Number(!!a.target) || a.distance - b.distance)[0];
    const before = [u.x, u.y].join();
    cursor(stop.x, stop.y);
    key('Enter');
    await until('移动完毕', () => game().mode === 'menu');
    check(u.x === stop.x && u.y === stop.y, '落点错误');
    moved ||= [u.x, u.y].join() !== before;
    const buttons = [...doc().querySelectorAll<HTMLButtonElement>('#menu button')];
    const foe = stop.target;
    if (foe) {
      const hp = foe.hp;
      buttons[0].click();
      await until('攻击选敌', () => game().mode === 'target');
      await delay();
      cursor(foe.x, foe.y);
      check(game().scene.keyboardCell.x === foe.x && game().scene.keyboardCell.y === foe.y, '选敌落点错误');
      key(' ');
      if (game().mode === 'target') key(' ');
      check(game().mode !== 'target', '确认后未攻击 ' + doc().activeElement?.tagName);
      await idle();
      check(moved && hp > foe.hp && u.acted, '移动或交战未生效');
      log('第 ' + b.round + ' 回合 · ' + u.name + ' 攻击，敌军兵力 ' + hp + ' → ' + foe.hp);
      return;
    }
    buttons.at(-1)!.click();
    await idle();
    key('e');
    click('#talk [data-i="0"]');
    await idle();
  }
  throw Error('未在四回合内交战');
}
async function roundTrip(mode: Mode) {
  const { blob, old } = await releaseSave(mode);
  // 同源冷启动直接读发布版落盘的两个槽。即使没有武将需要调级，也必须写回版本。
  await openGame();
  const stored = async (name: string) => JSON.parse(await decryptSaveText(localStorage.getItem(name)!));
  const manual = (await stored('yjz.saves.v1')).slots[0];
  const auto = await stored('yjz.autosave.v1');
  check(manual.story.recruitMigrationVersion === 1 && auto.story.recruitMigrationVersion === 1 &&
    snapshot(manual) === snapshot(old), '冷启动迁移未写回或改变了进度');
  log(mode + ' · 冷启动手动档及自动档迁移通过');
  await reset();
  localStorage.setItem('yjz.anim-speed', '0');
  await openGame();
  await importFile(blob);
  await idle();
  check(current() === snapshot(old), '导入战况不符');
  check(game().story.recruitMigrationVersion === 1, '导入未标记版本');
  check((await stored('yjz.autosave.v1')).story.recruitMigrationVersion === 1, '自动档导入未写版本');
  await fight();
  const expected = current();
  await saveReload();
  check(current() === expected && current() !== snapshot(old), '刷新后读取了错误战况');
  check(game().story.recruitMigrationVersion === 1, '新档未保留迁移版本');
  log(mode + ' · 导入、移动、攻击、写入、刷新、读取第二格和逐项比对通过');
}

// 下面是独立的后期定点场景，不作为发布版存档样本。
async function scenario(mode: Mode, story: Story, battle?: Battle) {
  if (battle) check(playableTurn(battle, level(battle.level)), battle.level + ' 定点战况不可用');
  const archive = makeSaveArchive(SCRIPT.id, {
    slots: [{ story, battle, at: Date.now() }, null, null, null, null, null], last: 0, auto: null,
  });
  await reset();
  localStorage.setItem('yjz.anim-speed', '0');
  await openGame();
  choose(mode);
  await importFile(new Blob([archive]));
  if (battle) await idle();
}

async function camp(mode: Mode, id: string) {
  const d = level(id)!.deploy!;
  const expected = [...d.required, 'jiang_wei'];
  const party = [...expected, 'zhang_fei'];
  const st = startStory(SCRIPT, { party, gold: 9999 });
  st.resume = { t: 'camp', id };
  st.pc = SCRIPT.steps.findIndex(s => s.t === 'camp' && s.battle === id);
  st.lastDeploy = st.deploy = [...party];
  await scenario(mode, st);
  await until('长安军议', () => el('[data-go="camp-go"]'));
  const toggle = '[data-toggle="zhang_fei"]';
  const verify = () => {
    check(el(toggle)?.matches(':disabled') && el('[data-pick="zhang_fei"] i')?.innerText.includes('名'),
      '未解释张飞禁出阵');
    check(!game().story.deploy.includes('zhang_fei') && game().story.deploy.length < d.max, '张飞占用了出阵位');
  };
  verify();
  click('[data-pick="zhang_fei"]');
  verify();
  el(toggle)!.dispatchEvent(new (win().MouseEvent)('click', { bubbles: true }));
  verify();
  click('[data-toggle="jiang_wei"]');
  check(!game().story.deploy.includes('jiang_wei'), '姜维未待命');
  click('[data-go="last-deploy"]');
  verify();
  click('[data-go="default-deploy"]');
  verify();
  check(game().story.deploy.join() === expected.join(), '出阵名单不符');
  const stock = [...doc().querySelectorAll<HTMLElement>('[data-buy]')].map(b => b.dataset.buy);
  check(stock.join() === '27,30,52', '长安货单变化 ' + stock);
  check(!!el('[data-go="skill-books"]') === (mode === 'special'), '技能书模式限制错误');
  click('[data-go="camp-go"]');
  await until('部队配置', () => el('[data-go="deploy"]'));
  click('[data-go="deploy"]');
  click('[data-go="auto"]');
  click('[data-go="battle"]');
  await idle();
  const soldiers = game().b.units.filter(u => u.on && u.slot < 15 && u.mode === 7);
  check(soldiers.map(u => u.key).join() === expected.join(), '实际部署和军议不符');
  log(mode + ' · ' + id + ' 重新渲染、禁选、编成、商店和实际出阵通过');
}

async function contact(mode: Mode, after: boolean) {
  const id = 'c4_s1_b7';
  const story = startStory(SCRIPT, { party: ['liu_bei', 'guan_yu'] });
  const { b } = newBattle(level(id)!, 7, {}, { deploy: ['guan_yu'], combatMode: mode });
  if (after) {
    endPhase(b);
    while (b.stage === 'ally' || b.stage === 'enemy') aiStep(b);
  }
  check(!!b.vars.orig_f173 === after, '曹丕撤离条件不符');
  const zhang = b.units.find(u => u.key === 'zhang_liao')!;
  const guan = b.units.find(u => u.key === 'guan_yu')!;
  guan.x = zhang.x - 1; guan.y = zhang.y;
  await scenario(mode, story, b);
  for (let i = 0; i < 15; i++) {
    key('n');
    const cell = game().scene.keyboardCell;
    if (cell?.x === guan.x && cell.y === guan.y) break;
  }
  key(' ');
  await until('关羽军令', () => game().mode === 'menu');
  click('#menu button:last-child');
  await until('关羽接触张辽', () => game().mode === 'idle' || game().b.stage === 'won');
  const actual = game().b;
  check(!!actual.vars.orig_join_zhang_liao === after && actual.units.find(u => u.key === 'zhang_liao')?.on === !after,
    '张辽招降时机错误');
  check(actual.units.find(u => u.key === 'guan_yu')?.level === guan.level + Number(after), '关羽单挑奖励错误');
  log(mode + ' · 许昌Ⅱ曹丕撤离' + (after ? '后触发招降' : '前不招降'));
}

async function reinforcement(mode: Mode) {
  const story = startStory(SCRIPT, { party: ['liu_bei'] });
  const { b } = newBattle(level('c4_s0_b5')!, 1, {}, { deploy: story.party, flags: { orig_f58: 1 }, combatMode: mode });
  const liu = b.units.find(u => u.key === 'liu_bei')!;
  liu.x = 9; liu.y = 12;
  doWait(b, liu.slot);
  const savior = b.units.find(u => u.key === 'person_372' && u.on)!;
  const cao = b.units.find(u => u.key === 'cao_ren')!;
  savior.x = cao.x - 1; savior.y = cao.y; savior.mp = 0;
  await scenario(mode, story, b);
  key('e');
  if (el('#talk:not([hidden]) [data-i="0"]')) click('#talk [data-i="0"]');
  await until('襄阳援军胜利', () => game().b.stage === 'won');
  check(!game().b.units.find(u => u.key === 'cao_ren')?.on, '援军未击退曹仁');
  log(mode + ' · 襄阳援军相邻曹仁后击退并获胜');
}

async function saveReload() {
  key('s');
  await until('写入第二格', () => el('#save-notice:not([hidden])')?.textContent?.includes('快速'));
  await new Promise<void>(done => {
    frame.onload = () => done();
    win().location.reload();
  });
  await until('刷新后标题', () => el('[data-go="load"]:enabled'));
  click('[data-go="load"]');
  click(read(1));
  await idle();
}

async function trainedOfficer(mode: Mode) {
  // 从长沙战后剧情走正常入队流程，不使用修改器复制武将。
  const story = startStory(SCRIPT, { party: ['liu_bei'] });
  story.pc = SCRIPT.steps.findIndex(s => s.t === 'battle' && s.level === 'c3_s0_b13');
  for (let i = 0; i < 250 && !story.roster.huang_zhong; i++) {
    nextStep(SCRIPT, story, 0, { join(st, id) {
      enlist(st, id, () => ({ level: officers[id].level, exp: 0, items: [] }));
    } });
  }
  check(story.roster.huang_zhong?.level === 33 && !story.roster.huang_zhong.trainerCopy, '长沙入队不符');
  const { b } = newBattle(level('c3_s1_b5')!, 1, story.roster, { deploy: story.party, combatMode: mode });
  await scenario(mode, story, b);
  const rect = el('#stage')!.getBoundingClientRect();
  for (let i = 0; i < 3; i++) el('#stage')!.dispatchEvent(new (win().PointerEvent)('pointerdown', {
    clientX: rect.left + 5, clientY: rect.top + 5, bubbles: true,
  }));
  (el('#gate-pass') as HTMLInputElement).value = TRAINER_PASSWORD;
  click('[data-gate="ok"]');
  const input = el('[data-lv="huang_zhong"]') as HTMLInputElement;
  input.value = '10';
  input.dispatchEvent(new (win().Event)('change', { bubbles: true }));
  click('[data-tr="close"]');
  await idle();
  const verifyLevel = () => check(game().story.roster.huang_zhong.level === 10 &&
    game().b.units.find(u => u.key === 'huang_zhong' && u.on && u.mode === 7)?.level === 10,
    '黄忠等级未保留');
  verifyLevel();
  await saveReload();
  verifyLevel();
  log(mode + ' · 长沙入队黄忠经修改器调为 Lv10，刷新读档后名册与战场均保留');
}

async function reset() {
  frame.src = 'about:blank';
  await until('退出', () => win().location.href === 'about:blank');
  for (const name of Object.keys(localStorage)) if (name.startsWith('yjz.')) localStorage.removeItem(name);
}
async function run() {
  check(location.hostname === '127.0.0.1' && window.top === window, '仅在隔离的本机测试端口运行');
  check(!Object.keys(localStorage).some(k => k.startsWith('yjz.')), '此端口有游戏数据，换用空白端口');
  try {
    for (const mode of ['normal', 'special'] as const) {
      localStorage.setItem('yjz.anim-speed', '0');
      await roundTrip(mode);
      for (const id of ['c4_s1_b3', 'c4_s1_b3_f38']) await camp(mode, id);
      for (const after of [false, true]) await contact(mode, after);
      await reinforcement(mode);
      await trainedOfficer(mode);
      await reset();
    }
    check(!errors.length, errors.join('\n'));
  } finally { await reset(); }
  log('通过');
  results.setAttribute('data-status', 'pass');
}
void run().catch(e => {
  log('失败 · ' + e.message + '\n' + errors.join('\n'));
  results.setAttribute('data-status', 'fail');
});
