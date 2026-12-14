# 素材清单：原版像素还原

正常模式素材都在 `public/assets/` 下，运行时不加载任何外链。特殊模式用 `src/battle-atlases/` 中的派生人设，见文末。**原版画面与音乐逐像素/逐字节取自自己持有的原版
《三國志英傑傳》繁体中文 DOS/V 版（KOEI 1995，第三波发行）**，没有重绘、没有 AI 生成，
也没有引入第三方美术包。原版文件放在本机 `/Users/mac/Downloads/三国英杰传`，不进构建、不进提交。

## 许可提醒

原版游戏的图像、音乐与字体著作权归 KOEI（现光荣特库摩）及中文版发行方所有。本仓库是**个人持有原盘、
本机自用的复刻研究**；替换后的素材**不要公开发布、部署到公网或随仓库分发**。若要公开分享，请先按文末步骤
把 `public/assets/` 换回不含原版素材的 CC0/公有领域版本，或自行取得授权。

## 提取链

原版文件是 DOS 时代的私有格式，直接读不出来。三步把它解成网页要用的 PNG/MP3（工具来自开源项目
[eiketsuden-reloaded](https://github.com/jeiel85/eiketsuden-reloaded)，格式依据其
`docs/reverse-engineering/FORMATS.md`；本机编译的是 `main` 分支）：

```bash
# 1. 逐项解包：LS11/Ls11 容器、TF-DCE 图像压缩、4bpp planar、MAIN.EXE 里的 16 色调色板
hero-tools original extract "原版目录" --out <EXTRACT> --edition chinese-dos
# 2. 按语义打包：640×400 战斗画面框、事件插画、按名字对应的头像
hero-tools original pack "原版目录" --out <PACK> --base <eiketsuden-reloaded>/data/base --edition chinese-dos
# 3. 裁切 + 整数倍放大 + 拼版 + 音乐转码，生成整部游戏要用的文件
python3 tools/make_full_assets.py <EXTRACT> <PACK>
```

第 3 步只做 `NEAREST` 整数倍放大、逐像素拼版与 mp3 转码，**不改动任何一个原版像素的颜色**。
依赖 Pillow、numpy、ffmpeg。调色板是 `MAIN.EXE` 文件偏移 `0x37CDA` 处的 9 组 × 16 色
（4bit B,R,G 按 VGA DAC 扩成 6bit），战场/兵种用 slot 1，头像/界面用 slot 0；完整色值存于 `public/assets/palette.json`。

## 逐项来源

| 文件 | 内容 | 原版来源 | 规格 |
|---|---|---|---|
| `maps/*.png` | 58 张战场地图（整部游戏） | `HEXZMAP.R3` 的各条记录：图块索引 + 地形码；图块来自 `HEXZCHP.R3` | 原版 896×512（每格 32px），3 倍放大成 2688×1536 |
| `maps/<map>_p<i>.png` | 15 张地形补丁（火、水攻、落石、桥断等） | `HEXZMAP.R3` 同一条记录里的地形变体 | 同上 |
| `tokens.png` | 四组动作各 47 帧：站立、迈步、已行动站立、已行动迈步；后两组去饱和。0–37 为 19 兵种双阵营，38–40 为刘备短兵／长兵／战车，41–44 为特效与状态，45 吕布、46 曹操 | `HEXZCHR.R3`：47 个 32×64 双帧图标（**上半站立、下半迈步**）；普通兵种偶数（橙）= 我军/友军、奇数（绿）= 敌军；专属形象由 `src/token-art.ts` 按武将与兵种选择 | 96×96 帧，188 帧按原帧号铺成 16 列 × 12 行，1536×1152 |
| `faces/*.png` | 240 张武将头像 | `FACEDAT.R3` 的 240 张 TF-DCE 压缩头像，编号由 `BAKDATA.R3` 武将记录 +14 字节给出 | 64×80，原版原尺寸 |
| `portraits/_unknown.png` | 杂兵（无武将记录） | `HEXZCHR.R3` 短兵图标放大 2 倍放进 64×80 框（原版状态窗给杂兵显示的也是兵种图） | 64×80 |
| `pictures/*.png` | 31 张事件插画 | `PACKGRP.R3` 第 3–33 项 | 224×144，界面按 2 倍摆进舞台 |
| `story/people.png` | 29 种剧情人物外观，按 BAKDATA 的 sprite 编号取图 | `SSCCHR2.R3`，每项四个独立 planar 帧：行 0/1 正面站立 / 迈步，行 2/3 背面站立 / 迈步，左右靠镜像 | 29 列 × 4 行，每帧 32×40；`python3 tools/make_story_people.py <原版游戏目录>` 重建 |
| `story/pmap-000–022.png` | 23 张剧情宫殿内景（「陳留宮殿」「洛陽宮殿」这些场面站的地方） | `PMAP.R3` 的 23 张 32×20 瓦片图（调色板 `SMAPBGPL.R3` 第 1 项） | 原版 512×320，2 倍放大成 1024×640 |
| `story/field-00–04.png` | 5 张剧情野外地平（5 种天色） | 原版没有单独的野外图：用战场那套条带拼——天空 `HEXBMAP.R3` 背景条带 `000–004` 铺上部，地平线/地面 `005` 铺下部 | 512×320，2 倍放大成 1024×640 |
| `maps/campaign/000–003.png` | 4 张章节行军图（序章与第一章共用第一张，其后每章一张） | `MMAP.R3`（调色板用 `MMAPBGPL.R3` 第 0 项）；哪章用哪张由 `MAIN.EXE` 的每章尺寸表对出 | 原 1536² 到 1920×1408，缩到长边 1024 后量化 64 色，共 1.1MB |
| `title.png` | 标题页底图：金龙纹框、深蓝斜纹、两张事件插画、龙纹 | `PACKGRP.R3` 第 1 项（640×400 战斗画面框）与第 3–33 项 | 640×480 |
| `ui/gold.png` | 金龙纹边框的 3×3 九宫格，CSS `border-image` 用 | `PACKGRP.R3` 第 1 项的四角与四边 | 48×48，slice 16 |
| `ui/blue.png` / `dragon.png` / `titlebar.png` | 深蓝斜纹底纹、右下龙纹、顶部蓝色标题条 | 同上 | 32×32 / 176×112 / 176×24 |
| `battle/scene.png` | 攻击时的战斗特写背景（天空/地平线 + 石地） | `HEXBMAP.R3` 第 0、5 号条带 + `HEXBCHP.R3` 的 224 个背景图块 | 416×160 |
| `battle/unit-N.png` | 旧的静态特写大图（配好帧动画演员后不再显示，保留作回退） | `HEXBCHR.R3` 各兵种帧组的首帧 | 64×64 |
| `cutin/*.png` | 18 个兵种的战斗特写帧图集 | `HEXBCHR.R3` 的兵种帧组，每个兵种 150 帧演出与若干命中前进身帧 | 一帧 80×80（投石车 112×80）；16 列网格 |
| `duel/guan_yu.png`、`zhang_fei.png`、`lu_bu.png` | 单挑专属图集 | `HEXICHR.R3` 的专属骑将帧：关羽 030–044、张飞 045–059、吕布 060–074（逐帧 RGBA 对照） | 15 帧，96×96 一行（1440×96） |
| `duel/left.png`、`right.png` | 通用单挑骑将（其余武将共用） | 同上，取两套通用骑将帧 | 15 帧，96×96 |
| `duel/terrain_*.png` | 10 张单挑地形背景（平原、树林、山、河、桥、城墙、城、草地、村庄、荒地…） | `HEXBMAP.R3` 的战场条带按地形拼成 | 416×208 |
| `bgm/*.mp3` | 10 首原版 BGM：title / peace / camp / battle / boss / enemy / tension / sad / defeat / ending | 原版 BGM 数据（`hero-tools` 解出的音轨）：title = `OPMUSIC.R3` 0、ending = `EDMUSIC.R3` 0、其余 `MUSIC.R3` 的 5 / 12 / 11 / 2 / 4 / 18 / 9 / 16 号 | 44.1kHz 单声道 |
| `sfx/*.wav` | 21 个动作音效：cursor / confirm / cancel / error / step / hit / hit_heavy / arrow / fire / water / rock / heal / morale_up / morale_down / confuse / levelup / retreat / treasure / phase / victory / defeat | **非原版**：CC0 的 Ninja Adventure，经 eiketsuden-reloaded 的 `build_audio.py` 裁切淡出；原版效果音由 `SBOPL2.COM` 在 OPL2 上实时合成，乐谱经 `int 66h`（`ah=0`，`ds:dx` 指向数据）送出，尚无提取器 | 16-bit 单声道 44.1kHz，共 959KB |
| `fx/*.png` | 11 张特效贴图（斩痕、箭、火焰、烟、光点、光环、旋涡、迸溅） | `trace_06`/`flame_05`/`flame_06` 取 `HEXBCHR.R3` 169/154/157 号帧的轮廓；其余抽象粒子按原版 16 色硬像素风格用代码画 | 256×256，白色 + alpha，运行时染成调色板色 |
| `fx/original/*.png` | 原版彩色特效帧留档：火、水、石、箭、音符、虎 | `HEXBCHR.R3` 154–175 号 | 64×64 |
| `palette.json` | 原版 9 组 16 色 VGA 调色板 | `MAIN.EXE` 偏移 `0x37CDA` | JSON |
| `font/fusion-pixel-12px-zh_hans.woff2` | 界面像素字体 | **非原版素材之一**：Fusion Pixel 12px，SIL OFL 1.1（同目录 `OFL.txt`）。原版字库 `ZIKU.16P` 是 Big5 点阵，没有现成的 Unicode 网页字体，故用像素字体逼近 DOS 观感 | woff2 |

**非原版素材只有两处**：上面的像素字体和 `sfx/*.wav` 音效，其余画面与音乐都逐像素 / 逐音符取自原版盘。
音效的授权、来源与「为什么不是原版」写在 `public/assets/CREDITS.md`。

### 特殊模式的命中音（2026-12-14）

`sfx/contact/{slash,arrow,stone,block}.wav` 是重新混制的 22.05 kHz、16-bit 单声道短音，不是光荣原版录音。只用于特殊模式的近战命中、弓弩命中、投石和格挡；正常模式仍使用上面的 21 个通用音效。

| 文件 | CC0 原始素材 |
|---|---|
| `slash.wav` | artisticdude 的 [Swishes Sound Pack](https://opengameart.org/content/swishes-sound-pack) 中 `swish-12.wav`；Vehicle 的 [Fantasy Weapons and Apparel SFX Library](https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library) 中 `boots-leather-step-03.wav`、`sword-knife-clash-08.wav` |
| `arrow.wav` | Vehicle 的 `arrow-feathers-03.wav`；pauliuw 的 [Hit sounds](https://opengameart.org/content/hit-sounds) 中 `Wood Hits 2.wav` |
| `stone.wav` | Spring Spring（Julie Damsgaard）的 [Various Sound Effects](https://opengameart.org/content/various-sound-effects-0) 中 `small_rock_impact.wav`、`tap_stone.wav`；pauliuw 的 `Hit.wav` |
| `block.wav` | Vehicle 的 `sword-knife-clash-18.wav`、`boots-leather-step-01.wav` |

各层保留打击起音、压短余响，再混成一次命中的单个声音。[《三国志曹操传》实况“汜水关之战（战斗）”](https://www.bilibili.com/video/BV1Jp4y1H7Ft/?p=4)（约 1:52、1:54 的交锋）仅用来比对力度、瞬态和分频；未把原游戏或视频音频放进项目。

每首曲子用在哪，照原版剧本里的用法定（`src/music.ts`）：

| 曲子 | 原版编号 | 用在哪 |
|---|---|---|
| title | `OPMUSIC.R3` 0 | 标题画面 |
| ending | `EDMUSIC.R3` 0 | 通关结局 |
| peace | `MUSIC.R3` 5 | 议事厅、城里对话 |
| camp | `MUSIC.R3` 12 | 出兵准备（营地） |
| tension | `MUSIC.R3` 11 | 敌营、紧张场面 |
| sad | `MUSIC.R3` 2 | 悲叹、葬礼 |
| defeat | `MUSIC.R3` 4 | 败北 / 游戏结束 |
| battle | `MUSIC.R3` 18 | 战斗：我军、友军阶段 |
| enemy | `MUSIC.R3` 9 | 战斗：敌军阶段 |
| boss | `MUSIC.R3` 16 | 强敌出现、单挑 |

界面其余部分（兵力条、高亮格、按钮、飘字、对阵条边框）由 CSS 和运行时绘制，配色全部取自上表调色板：
黑 `#000000`、蓝 `#2045aa`、亮蓝 `#8acfff`、橙 `#ef6500`、绿 `#00ba75`、金 `#ffcf55`、白 `#ffffff`。

## 战斗特写的帧表

每个兵种的前 150 帧切成三段，末尾追加原版命中前的进身帧，由 `tools/make_full_assets.py` 的 `CUTIN` 表给出
（兵种号、文件名、原版起始帧、总帧数、待机帧数、命中帧局部号）：

| 段 | 帧号 | 帧率 | 说明 |
|---|---|---|---|
| 待机 | 0–59（60 帧） | 30fps | 循环播放，**呼吸**：躯干按余弦曲线在 0 / -1 / -2 三档间平滑起落，运行时再叠一层亚像素级的整体位移补间 |
| 出手 | 60–119（60 帧） | **60fps** | 播一遍；原版关键帧按缓动权重铺满 60 帧（起手慢、中段快、命中略停），命中帧号写在 `manifest.json` 的 `impact`，各兵种不同 |
| 受击 | 120–149（30 帧） | 30fps | 先播放原版带火花的受击帧，再接后仰帧，只给守方使用；命中时另有闪白与轻晃 |
| 进身 | 150 起（兵种不同） | 保留原版连续动作帧 | 近战仅攻击方随出手前进，守方留在原位并在命中后受击；远程兵种保持射击距离 |

- 双方人数按各自交手前兵力计算：`min(5, floor(兵力 / 600) + 1)`。1–599 兵显示 1 人，600–1199 显示 2 人，2400 起显示 5 人；同一次特写内即使击破也不减员，反击按届时兵力重新计算。已核对繁体 DOS 版 `MAIN.EXE` 文件偏移 `0x31f34..0x31f50`（除以 `0x258`、加一、上限 5）。错列队形与缩放适配网页版横幅，未与 DOS 实机逐帧对照。
- 图集排成 **16 列网格**而不是一行 150 帧。150×80=12000px 超过显卡/软件渲染的 8192 上限，
  整张图会变黑块——这是早期版本「特写横幅两团黑」的原因。
- 帧号仍按行优先连续排，`manifest.json` 的 `cutin.actors` 里 `frames` 与三段动作的帧号都不变，
  换排布不影响帧表。
- 原版每个兵种的末两帧是受击与后仰，带火花的帧不属于攻击命中；出手段在它们之前结束，
  再按上表扩展成待机、出手与受击三段。
- `cls17 民众` 只有 3 帧走路的样子、没有攻击动作，所以不给演员；正常模式仍走原回退演出；特殊模式只在原格做简化攻击和受击反馈。

## 格子交锋的素材与引用边界

- 格子交锋临时隐藏双方地图棋子，在原地图各显示一个已登记、帧号校验通过的演员。常规兵种用 `cutin.actors` 中的 `HEXBCHR.R3` 兵种代表图；符合条件的三名骑将用下文的个人骑将图。单个演员按图集帧的较长边缩到 96px（一个地图格），投石车也适用。
- 攻击方播放清单中的 `attack.frames`，以 `impact` 对应的实际动画帧同步唯一一次命中；守方此时播放 `hurt.frames`。特殊模式的近战、远程、反击和协击都留在原格；弓、弩和投石只让投射物沿弹道推进；结束后销毁临时演员、恢复原地图棋子。速度为 0 时直接命中，不创建演员。
- 这是网页版对既有《英杰传》兵种动作的地图内复用，并未声称与 DOS 原版格子交战逐帧一致，也未据此改变射程、反击或伤害规则。`tokens.png` 的 47 列与四动作组继续只承担地图待机、行走和已行动状态，未把其中的特效/状态列当作攻击帧。
- 《曹操传》资料的官方截图、第三方重实现与 MOD 来源边界见 [研究笔记](research/caocao-legend-combat.md)。`wateret/mengde` 自述其曹操演示位图来自中文 MOD；这些位图没有加入本实现，也不称作 KOEI 原版《曹操传》素材。

## 单挑演出

- 图集是 15 帧一行（96×96）：0 待机、1–4 冲锋、5–10 攻击（多段连击）、11/12/14 落马、4/3/2/1 回马。
- `acts` 表决定演出顺序：`charge`（2,3,4）、`strike`（5…10 循环，次数由 `n` 决定）、
  `fall`（11→12→14）、`back`（4,3,2,1）。
- 背景按战场中心格的地形取 `duel/terrain_*.png`，所以平地、桥、城下打起来背景不同。

## 上一版遗留文件

`public/assets/` 里还留着上一版「纸本舆图」与早期单关演示的文件：`sishui.png`、`sishui.jpg`、`title.jpg`、
`faces.png`、`tiles.png`、`units.png`、`fire.png`、顶层 `units/*.png`、`portraits/` 下除 `_unknown.png` 之外的旧头像，
以及 `font/wenkai-subset.woff2`。它们**当前版本不再加载**，只为方便对照/回退而保留，可以安全删除。
`manifest.json` 的 `levels` 段只剩汜水关一条旧记录（现在关卡由 `Level.map` 直接指定素材）。

## 回到不含原版素材的版本

```bash
# 四样输入：Cartography Pack、Particle Pack、eiketsuden-reloaded 克隆、LXGWWenKai-Medium.ttf
python3 tools/make_assets.py <cartography> <particles> <reloaded> <font.ttf>
```

该脚本会重新生成纸本舆图与古画头像（CC0 / 公有领域），覆盖同名文件。它末尾会把当时的
`docs/assets.md` 拷成 `public/assets/CREDITS.md`，所以公开分发前请按实际使用的素材版本核对署名文件。

### 地图内的武将与兵种识别（2026-12-10）

- 既有的兵种演员继续作默认形象；关羽、张飞、吕布在骑兵三阶改用仓库**已有**的 `duel/{guan_yu,zhang_fei,lu_bu}.png` 15 帧、96×96 专属骑将图。此项以 [工程内的打包资产](../public/assets/duel/) 和 [既有单挑入口](../src/main.ts) 为依据。本地核验：用 ffmpeg 解码成 RGBA，将每个 1440×96 横条按 96×96 等宽裁 15 帧，同 `original/extract/gfx/original/hexichr/*.png` 逐帧比对像素 SHA-256；45/45 帧分别匹配 030–044、045–059、060–074。这也纠正了旧表格误记为 `HEXBCHR` 的来源。待机看本人的马与武器，移动使用迈步姿态，攻击取现有挥击段 5–10；普通受击只后撤，不用败退落马帧。改职业则看实际兵种，不冒充骑将。足下短线标出阵营；已行动时造型变暗。横幅特写仍是原来的兵种编队。
- 弓兵低抛箭、弩兵直射短矢、投石车高抛石。形状为 Phaser 原创绘制，在攻击帧上推进；到达守方时同步伤害、声音和受击帧。近战留在原格挥击；同列交锋沿用旧朝向，减少动效时不生成弹道。没有受击帧的民众只在原格显示受击闪光；攻击者仍保留将领动作或弹道。帧序和弹道是网页演出设计，并非复刻 DOS 的战斗时序。
- [光荣《三國志曹操伝》产品页（含三张截图）](https://www.gamecity.ne.jp/products/products/ee/Rlsousou.htm) 直接支持“兵种有区别、单位在战场地图上展示”，不能证明反击算法或动画时序。[大都会博物馆：东汉绿釉陶骑马俑，1–2 世纪，编号 16.149.2](https://www.metmuseum.org/art/collection/search/62843) 是辨识“马与骑手为整体”轮廓的时代近例，不是三名武将的肖像或三国武器考据。没有拷贝上述网页照片、截图或网上 MOD；这里复用的是现有《英杰传》资产，原有本机自用/不可擅自分发的限制不变。更多史料边界见[研究笔记](research/caocao-legend-combat.md)。

### 《曹操传系列人物人设》派生运行图集

- 用户提供的同名 RAR，SHA-256 `3fef842d81e4192a1ae2025c8b0fef7965cd6898f1d5a4df8a835b1147257243`；是带透明背景、四向动作的战场像素图，不是立绘。本包来源只能证实到用户给的文件，**不标为光荣 1998 官方原版**。只加载它，不混用《瓦岗2012》。导入 `*.png` 待机/行军、`*_melee.png` 出手；不碰对白头像、声音、脚本、缩略图。未导入击倒或异状 `*_dead.png`，普通受击用保持本人的短退反馈。
- `tools/import_local_caocao.py` 的 `SOURCES` 是精确路径与输出名对照。使用已装 Pillow 的 Python 运行 `python3 tools/import_local_caocao.py <用户给的素材包>`：只接受已复核 SHA 的 RAR，按安全目录名单从 `bsdtar -xOf` 流读取 PNG，不把归档解包到任意路径，校验 PNG 尺寸和帧，拼为 4 行 × 8 列、每帧 96×96 的本机图。
- 同一武将优先匹配本人和当前兵种。关羽、张飞、赵云、夏侯惇等有步/骑两套；曹操用本人骑马版；没有匹配时使用通用短/长兵、弓/弩、轻/重骑、山贼、武术、策士或运输。压缩包里的“近卫兵”实为徒步持盾，不给本作骑乘近卫队强行下马。吕布没有本人图，刘备无本人步战和战车图；这些缺专图的武将和较少见的兵种从本包选形象近似，具体见下节。
- 这些图只用于特殊模式的格子交锋：按左、右、前、后四向播放，命中帧结算，远程保持原位。正常模式直接用本关完整 DOS 棋子图集，不再混入任何曹操传棋子。维护者已确认允许在此项目仓库和配套站点公开分发所附派生运行图集；此说明不是对原始素材包或原版 DOS 资料许可的变更，也不另行声明特定开源许可。原始 RAR、不用的工作图、截图和存档不包含在提交中。


### 特殊模式的全员棋子（2026-12-11）

- 同一个用户素材包和 SHA，未引入《瓦岗2012》或其他下载。正常模式不走此分配；特殊模式的格子、行走和攻击均优先用武将本人适配职业的图（关羽、张飞、赵云、曹操等；有步/骑版就分别使用），同名但只有另一种骑乘方式、武器方式的，不拿不合职业的本人图硬套。用相似的只换形象，不改名字、兵种、队伍、射程、伤害与存档。
- 特殊模式新增近似：吕布取包内马超骑将的长杆轮廓并调整甲色；刘备短兵、长兵及骑兵在特殊模式统一使用用户指定的本人骑马原图；实际兵种仍按原规则，步战近似图仅作缺图回退，改成战车或弓兵仍按职业画面；步战张辽用近卫步兵，骑战张辽用本人。战车由运输车与重步兵拼配，发石车由运输车与弩机手拼配，出手仍飞石；猛兽兵团用包内蛇和近战兵员，甘宁用本人加蛇；军乐以持物谋士作辅助近似，异民族用近战盗贼头目调整颜色，民众用无兵器的布衣近似。作替身的单位仍显示游戏原名。
- 实际映射见 `src/caocao-sprites.ts`；归档透明 PNG 的精确路径、近似组成与按格裁切见 `tools/import_local_caocao.py` 的 `SOURCES / EXTRA_SOURCES / DERIVED`。同一归档可导出 54 套基础图、四向各 8 格；通用外观另导出三方服饰色阶。仓库包含 37 套专用图和 51 套三方配色图，不含生成用的蛇素材和重复的未着色图。特殊模式兵力条总宽等于该朝向待机帧的可见轮廓宽，随人物大小一起缩放（不计透明边和软阴影）；彩色部分按实时兵力填充，可选人物上方或下方。


实际原图为用户给的运行图集中 「liu-bei-horse.png」（SHA-256 「cd23c14c95bd785af1bc67e8208b439f2d3be2e9c73d2ab7d4f7bc53daaaaf9f」）；与现有运行图集逐字节相同。专属人物的 ID 可识别全角、声调及拼音间隔的常见写法，拼音只认人不改变步骑适配；除用户指定的刘备外，不拿未经证实的不同兵种画像硬配。

### 特殊模式的棋子可见大小

- 100% 按原版普通站姿在 96 像素格中的约 94 可见像素标定，120%（默认）及 135% 再按此基准缩放，而不是按透明图集的方框估算。
- 每张四向图集取八个待机格的主体高度中位数（透明度至少 128），校正倍率最多 1.45；过小的原始形象仍可以稍矮。走路、攻击和受击使用同一张图集的同一倍率，棋子脚点不移动；普通模式和所有战斗规则不受影响。
- 量尺由本机工具 tools/measure_caocao_idle.py 生成；更换运行图集后需重算。生成值不改任何 PNG，用户此前保存的三档选择也不会重置。

### 特殊模式的同兵种阵营配色

17 套通用轮廓分别生成我军（红）、敌军（蓝）、友军（绿）的服饰色阶，覆盖 19 个兵种、四方向和待机、行走、攻击帧。只替换衣甲、帽饰、鞍饰的指定颜色，保留透明轮廓和明暗层次，不用整张棋子染色；武将专属图仍保留原色。特殊模式的兵力条、情报文字及小地图也采用同一约定，正常模式沿用原版，不改变反击、生命值或存档。普通构建直接使用附带的运行图集，不需要安装 Pillow 或取得 RAR。导入工具只给需要重做图集的人使用；输出写入 Git 忽略的本机工作目录。开发和打包均只读已确认的运行图集，不会自动带入本机工作图。

### 泰山之战：李明的专属驯兽形象

- `src/data/game.json` 的泰山之战（`c1_s2_b3`）记录实名李明（`orig_p375`），用 `faces/230` 女性头像，兵种为猛兽兵团（13）。特殊模式改用青衣女驯兽师和伴身虎，不再复用泛用男性猛兽造型；正常模式、原头像、兵种和全部战斗数值不变。
- 公开运行图 `src/battle-atlases/li-ming-tiger.png`：人物轮廓来自同一授权 RAR 的 `NPC/舞女/舞女.png`，加青衣、革甲与铜铃配色；档案不含貂蝉、虎或狮。四向虎的条纹、迈步、蓄力与扑击为本项目原创像素，未从外部下载。人物、虎始终共一格，是同一个单位。
- 本地有原包时可重建：`python3 tools/build_li_ming_atlas.py <已校验原始RAR> <输出PNG路径>`。仍用 4 行 × 8 格、每格 96 像素；日常构建直接读 PNG，无需解包或 Python。
