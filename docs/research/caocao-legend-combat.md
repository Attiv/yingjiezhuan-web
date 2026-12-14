# 《三國志曹操伝》战斗、兵种与人物动作素材研究笔记

更新时间：2026-12-10（Asia/Shanghai）

> 本次来源复核：2026-12-10；只修订本研究文档的证据描述与来源链接，未改源码或测试。

## 结论摘要

- 光荣特库摩（GAMECITY）可访问的官方产品页确认《三國志曹操伝》页面所列媒介为 Windows/CD-ROM，宣传文案包括“个性化且战术性高的部队属性”、演义战场地图和武具成长系统；页面没有公开反击判定、兵种攻击射程表或逐帧动画规格。该旧目录页还显示“定番シリーズ”标识；页面所列规格和价格是该目录条目内容，不应据此推断为 1998 首发包装规格或首发售价。
- 官方“《三國志》系列40周年”年表将《三國志曹操伝》列为 **1998年12月**作品；其前一项是 **1998年08月《三國志Ⅵ パワーアップキット》**，后一项为 **1999年04月《三國志Internet》**。年表只支持发行史定位，不提供战斗规则。
- 产品页的三张官方 JPG 均可直接获取且哈希复核一致：`sousou_1.jpg` 是野外地图背景上的人物肖像、顶部状态栏和底部文字；`sousou_2.jpg` 是室内场景、人物肖像和对话 UI；`sousou_3.jpg` 显示战斗地图、多个单位与大面积火焰效果。尤其第一张不宜描述为已能确认的“多个战场棋子”；三图都只是静态画面，不能证明攻击/受击帧序、反击算法或射程。
- GAMECITY 官方在线手册目录 <https://www.gamecity.ne.jp/products/manual.htm> 列有《三國志英傑伝》的 Steam 版 PDF（目录链接至 <https://cdn.akamai.steamstatic.com/steam/apps/628150/manuals/SanEiketsu.pdf?t=1504054496>），但当前目录未列出《三國志曹操伝》的在线手册；这只描述该目录当前所列内容，不能据此断言历史上从未有随盒纸质说明书。官网规则细节与逐帧动作资料本轮均未找到。
- 可直接查看的开源重实现与同系列格式文档各有用途，但都是非官方参考；以下两类仅支持其仓库/文档实际记载的范围：
  1. `wateret/mengde` 是受《三國志曹操伝》启发的 MIT 引擎。仓库自述明确写“inspired by 三國志曹操傳”，并说明 sprite 来自 Naver 的中文 MOD，不是 KOEI 原版。仓库内 `game/sce/demo/gui/model/CaoCao/atk.BMP`、`mov.BMP`、`spc.BMP` 是曹操角色演示位图，可用于研究该项目的图集布局或作占位，不可作为原版资源/动作规则来源。
  2. `jeiel85/eiketsuden-reloaded` 是《三國志英傑伝》（1995）重实现，不是《曹操伝》（1998）。它的 `FORMATS.md` 是对韩文 DOS/V 版《英杰传》样本的逆向文档，可作该作品图形结构参考；其帧号、数量、分组、像素布局与战斗规则均不能当作《曹操传》素材或规则。文档自身也将部分结论标为 `[推断]` 或 `[外部]`，应保留其证据等级。

## 官方一手来源

### 1. GAMECITY 产品页

URL：<https://www.gamecity.ne.jp/products/products/ee/Rlsousou.htm>

页面文本（日文旧版目录页，页面声明 EUC-JP；先前 `web_fetch` 的文本输出出现解码错乱，不能据此说页面原文字符损坏；关键语义以页面原文和官方截图链接复核）：

- “三國志曹操伝”；“超世の傑”曹操孟德的波澜生涯。
- “个性的かつ戦術性の高い部隊属性”（个性化且战术性高的部队属性）。
- “官渡の戦い”“赤壁の戦い”等依《三國演义》的战场地图。
- “戦闘で使うとレベルアップする武具成長システム”，并举“方天画戟”等带特殊效果的武具。
- 规格栏：Windows、CD-ROM、发售中；旧页面列出的建议售价为 1,980 日元（含税 2,079 日元）。

页面未提供规则说明。Windows 环境页列出 Windows XP、300MHz CPU、120MB 内存、70MB 硬盘、640×480/256 色等要求；产品页还带有“定番シリーズ”标识，所以这些是当前可访问旧目录条目对该版本的列示，不能据此认定为 1998 年首发版要求。

### 2. 官方系列年表

URL：<https://www.gamecity.ne.jp/sangokushi40th/jp/history/>

该页的历史条目写明：

- `1998.12`：`三國志曹操伝`

同页上一条为 `1998.08 三國志Ⅵ パワーアップキット`，下一条为 `1999.04 三國志Internet`。年表只提供发行史与系列定位，不提供兵种、反击或动画数据。

### 3. 官方三张战斗/剧情截图

图片均由官方产品页原始 HTML 的 `<img>` 直接引用；该 HTML 声明 `charset=EUC-JP`，并给出图片原始尺寸。复核时图片均 HTTP 200，SHA-256 与下表一致：

| 文件 | 官方 URL | 尺寸 | SHA-256 | 画面可观察内容 |
|---|---|---:|---|---|
| `sousou_1.jpg` | <https://www.gamecity.ne.jp/products/products/ee/images/gamen/sousou_1.jpg> | 160×120 | `f01e7e605039b3c7c114a8630b773cfa5b37bc366d7a6e79b0c95bb7a655dab2` | 野外地图背景、人物肖像、顶部状态条、底部文字；仅凭此图不把头像称作单位棋子 |
| `sousou_2.jpg` | <https://www.gamecity.ne.jp/products/products/ee/images/gamen/sousou_2.jpg> | 160×120 | `31d9c7b4940244d8985d6fddf5ff1aef9ed42a8f4c042faca9376e297a35f9bb` | 室内场景、人物肖像、顶部 UI、对白框 |
| `sousou_3.jpg` | <https://www.gamecity.ne.jp/products/products/ee/images/gamen/sousou_3.jpg> | 160×123 | `6a8cc7be95ae49ddaf0ed36254623d89c82a344621320b2a50014e6091bd24ba` | 战斗地图、多个单位棋子、大面积火焰/策略视觉效果、底部 UI |

截图观察边界：三图都是单帧 JPG，无法证明单位动作的连续帧数、攻击者/防守者的具体动作顺序、反击触发概率或射程。`sousou_3.jpg` 能证明“战斗地图上有火焰类大特效”，不能据此推导火计的伤害或范围规则。

## 开源重实现与素材目录（非官方、仅作研究参考）

### A. wateret/mengde

仓库：<https://github.com/wateret/mengde>

README（固定到复核版本）：<https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/README.md>

仓库版本：`03c1894603b76916351550d03df8f4af38eb4ca6`。

README 明确称项目是 “A turn-based RPG game engine inspired by 三國志曹操傳”，并写明：`Sprite resource from https://cafe.naver.com/jojopeople, which is originally from 三國志曹操傳 Chinese MODs`。因此它不是 KOEI 原版的官方素材仓库。

可直接查看的曹操演示素材：

- 攻击图：<https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/game/sce/demo/gui/model/CaoCao/atk.BMP>（HTTP 200，50,230 bytes；64×768，12 个方形切片）
- 移动图：<https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/game/sce/demo/gui/model/CaoCao/mov.BMP>（HTTP 200，26,422 bytes；48×528，11 个方形切片）
- 特殊动作图：<https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/game/sce/demo/gui/model/CaoCao/spc.BMP>（HTTP 200，12,598 bytes；48×240，5 个方形切片）
- 目录 API（固定提交）：<https://api.github.com/repos/wateret/mengde/contents/game/sce/demo/gui/model/CaoCao?ref=03c1894603b76916351550d03df8f4af38eb4ca6>

仓库动画实现 `game/src/gui/foundation/texture_animator.cc` / `.h` 在固定版本 `03c1894603b76916351550d03df8f4af38eb4ca6` 中可复核：<https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/game/src/gui/foundation/texture_animator.cc>。实现取纹理宽度作为方形切片边长，以纹理高度除以宽度得到切片数，要求高度可被宽度整除，并以 `frames_per_cut` 控制每个切片保持的项目帧数、沿垂直方向取图。这只证实该重实现的图集读取约定。对应 BMP 文件头读数为：`atk.BMP` 64×768（12 切）、`mov.BMP` 48×528（11 切）、`spc.BMP` 48×240（5 切）；仅凭尺寸不能确认每切在《曹操传》原版中的动作语义、播放时长或触发顺序。

仓库攻击范围实现位于：

- <https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/game/src/core/attack_range.h.inc>
- <https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/game/src/core/attack_range.cc>

代码只说明 `mengde` 重实现以相对坐标列表表达其自有攻击范围（例如 Adjacent4、Adjacent8、Distance2 等）；不能证明原版《曹操传》的兵种射程、反击触发条件或反击算法。

### B. jeiel85/eiketsuden-reloaded（同系列但不同作品）

仓库：<https://github.com/jeiel85/eiketsuden-reloaded>

格式文档：<https://raw.githubusercontent.com/jeiel85/eiketsuden-reloaded/0740c0e1ce5b7f8cc8f58ec42148f7dd8a48a837/docs/reverse-engineering/FORMATS.md>

README：<https://raw.githubusercontent.com/jeiel85/eiketsuden-reloaded/0740c0e1ce5b7f8cc8f58ec42148f7dd8a48a837/README.md>

该项目明确是 1995 年《三国志英杰传》的开源重实现，且其发行物不包含 KOEI 原版图像/音乐/数据。它的格式文档仍有同系列参考价值：

- `HEXZCHR.R3`：47 项，每项 1,024 bytes，表示 32×32 px、两帧上下排列的战场单位图；0–37 为 19 兵种的两阵营图标，其他项目是旗帜、特殊单位和状态图。
- `HEXBCHR.R3`：181 项；0–168 为 64×64 的战斗场景单位/特效帧，169–180 为 48×48 项。
- `HEXICHR.R3`：78 项；96×96 骑马武将帧，包含疾跑、攻击、落马、倒地等 15 帧组及弓骑图。
- 图像是 16×16 cell 的 4-plane planar 数据；颜色 0 为透明；同一方向只存一份，另一方向由运行时镜像生成。
- 文档把 `HEXBCHR` 的单位/特效帧按兵种组列出，但这是《英杰传》的文件和编号，不能移植成《曹操传》的动作帧清单。

## 与用户当前实现的证据分层

### 一手来源直接支持

- 作品名、官方发行定位、Windows/CD-ROM 规格：GAMECITY 产品页。
- 1998 年 12 月发行时间：KOEI TECMO 40 周年官方年表。
- 战斗地图上存在单位棋子、顶部状态 UI、对白框、火焰类策略/战斗效果：官方三张 JPG 的直接画面观察。
- 官方产品页宣称的“部队属性”“武具成长/特殊武具”“演义战场”：产品页文字。

### 只能从运行画面或外部重实现观察，未获官方规则文字支持

- 具体兵种名称与每种兵种的攻击范围/反击范围。
- 反击触发条件、反击伤害比例、反击是否受距离/方向限制。
- 攻击动画的帧数、攻击者前进距离、受击后仰、远程单位的发射帧。
- 画面中火焰特效对应的具体策略、伤害、天气限制。

### 当前可直接使用的动作素材结论

- **若要求“原版曹操传人物/攻击动画”**：本轮没有找到官方可下载素材包或官方帧序列 URL；不能把第三方 MOD 或同系列《英杰传》帧当成原版曹操传。
- **若只需要研究/占位素材**：`wateret/mengde` 的 `CaoCao/atk.BMP`、`mov.BMP`、`spc.BMP` 是可直接访问的公开演示位图，且仓库明确承认其来源为中文 MOD 素材；使用时应保留第三方来源说明，不能宣称“KOEI 原版”。
- **若需要同系列原始帧结构参考**：`eiketsuden-reloaded` 的 `FORMATS.md` 是公开、详细的《英杰传》DOS/V 格式说明，能帮助理解 KOEI 同期平面图/帧组组织方式，但不等于曹操传格式已经核验。

## 搜索与证据限制

- `web_search` 因 DeepSeek API 余额返回 HTTP 402，本笔记改用 Ego 浏览器访问 Google/Bing，再用 `web_fetch` 读取官方页、GitHub API/raw 文件和页面正文。
- 没有下载完整游戏、没有改动源码、没有执行第三方游戏素材包；仅保存了官方截图的临时校验副本并记录 URL/哈希，截图未加入仓库。
- 原始 `web_fetch` 文本输出中的日文出现乱码；页面 HTML 声明 `charset=EUC-JP`，因此这只能说明本次抓取输出存在编码呈现问题，不能据此称网页原文损坏。产品页、环境页均 HTTP 200。图片 URL、尺寸和哈希来自实际响应。
- 没有找到可公开核验的原版《曹操传》说明书 PDF、官方试玩包或逐帧动画资源；反击与射程应继续以拥有的原版运行画面、逆向数据或经可复现的实机观察为依据，不能把本笔记的第三方资料升级成官方结论。

## 来源清单

1. GAMECITY《曹操伝》产品页：<https://www.gamecity.ne.jp/products/products/ee/Rlsousou.htm>
2. GAMECITY Windows 环境页：<https://www.gamecity.ne.jp/products/products/ee/spec/winsousou.htm>
3. KOEI TECMO 系列年表：<https://www.gamecity.ne.jp/sangokushi40th/jp/history/>
4. GAMECITY 官方在线手册目录：<https://www.gamecity.ne.jp/products/manual.htm>
5. 《三國志英傑伝》Steam PDF（用于确认手册目录条目）：<https://cdn.akamai.steamstatic.com/steam/apps/628150/manuals/SanEiketsu.pdf?t=1504054496>
6. 官方截图：<https://www.gamecity.ne.jp/products/products/ee/images/gamen/sousou_1.jpg>、<https://www.gamecity.ne.jp/products/products/ee/images/gamen/sousou_2.jpg>、<https://www.gamecity.ne.jp/products/products/ee/images/gamen/sousou_3.jpg>
7. `wateret/mengde` 固定提交 README：<https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/README.md>
8. `mengde` 曹操演示素材目录（固定提交）：<https://github.com/wateret/mengde/tree/03c1894603b76916351550d03df8f4af38eb4ca6/game/sce/demo/gui/model/CaoCao>
9. `mengde` 动画切片实现（固定提交）：<https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/game/src/gui/foundation/texture_animator.cc>
10. `mengde` 攻击范围声明及实现（固定提交）：<https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/game/src/core/attack_range.h.inc>、<https://raw.githubusercontent.com/wateret/mengde/03c1894603b76916351550d03df8f4af38eb4ca6/game/src/core/attack_range.cc>
11. `jeiel85/eiketsuden-reloaded` 格式文档与 README（固定提交 `0740c0e1ce5b7f8cc8f58ec42148f7dd8a48a837`）：<https://raw.githubusercontent.com/jeiel85/eiketsuden-reloaded/0740c0e1ce5b7f8cc8f58ec42148f7dd8a48a837/docs/reverse-engineering/FORMATS.md>、<https://raw.githubusercontent.com/jeiel85/eiketsuden-reloaded/0740c0e1ce5b7f8cc8f58ec42148f7dd8a48a837/README.md>
