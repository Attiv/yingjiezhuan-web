import { afterEach, describe, expect, it, vi } from 'vitest';
import { convert, toSimplified } from '../src/zh';

afterEach(() => vi.unstubAllGlobals());

describe('简繁显示：纯转换', () => {
  it('原版剧本里的繁体字转成简体', () => {
    expect(toSimplified('三國志英傑傳')).toBe('三国志英杰传');
    expect(toSimplified('汜水關之戰')).toBe('汜水关之战');
    expect(toSimplified('讀取存檔')).toBe('读取存档');
    expect(toSimplified('劉備、關羽、張飛')).toBe('刘备、关羽、张飞');
    expect(toSimplified('陳留宮殿')).toBe('陈留宫殿');
    expect(toSimplified('勝利：一、殲滅華雄')).toBe('胜利：一、歼灭华雄');
  });

  it('数字、标点、全角空格和已经简体的字保持原样', () => {
    expect(toSimplified('軍資 500 金　出征 3/3 名')).toBe('军资 500 金　出征 3/3 名');
    expect(toSimplified('胜利：一、歼灭华雄')).toBe('胜利：一、歼灭华雄');
    expect(toSimplified('第1回合 100% -12')).toBe('第1回合 100% -12');
  });

  it('不改写标签 / 路径等非中文内容', () => {
    expect(toSimplified('<b>關羽</b>')).toBe('<b>关羽</b>');
    expect(toSimplified('/assets/faces/038.png')).toBe('/assets/faces/038.png');
  });

  it('保留 OpenCC 对兼容汉字的规范化，也保留全角字母和数字', () => {
    expect(toSimplified('劉備與孫乾：神機妙算。Ａ１')).toBe('刘备与孙乾：神机妙算。Ａ１');
  });

  it('繁体和已简化的人名都保留孙乾的「乾」，重复转换也不误改', () => {
    for (const name of ['孫乾', '孙乾']) {
      expect(toSimplified(name)).toBe('孙乾');
      expect(toSimplified(toSimplified(name))).toBe('孙乾');
    }
    expect(toSimplified('孫乾說：請與孫乾前往小沛。')).toBe('孙乾说：请与孙乾前往小沛。');
  });

  it('保留姓名不影响干净、干粮等普通词，也不把「幹」误改成「乾」', () => {
    expect(toSimplified('孫乾說：乾淨的乾糧已備好。')).toBe('孙乾说：干净的干粮已备好。');
    expect(toSimplified('孫幹與孫乾')).toBe('孙干与孙乾');
    expect(toSimplified('乾坤')).toBe('乾坤');
  });

  it('对白、属性和画布共用的显示入口在简体模式保留人名，繁体模式原样返回', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'hans' });
    expect(convert('孫乾')).toBe('孙乾');
    vi.stubGlobal('localStorage', { getItem: () => 'hant' });
    expect(convert('孫乾')).toBe('孫乾');
  });
});
