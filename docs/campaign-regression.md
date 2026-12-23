# 战役回归检查

## 常规检查

在仓库根目录执行以下命令。自动测试使用生成的战况和存档，不需要个人进度。

```sh
npm run typecheck
npm test -- --maxWorkers=3
npm run build
```

- `campaign-regression.test.ts` 检查回合、增援、存档以及被动推进到终局。
- `active-campaign.test.ts` 在 70 个战役节点分别以普通和特殊模式开局。队伍靠近最近的敌人、攻击、每回合读取序列化战况。测试要求正常结算，允许战败。
- `campaign-branches.test.ts` 和 `later-campaign.test.ts` 检查互斥分支、指定出阵、战后归队、旧档和时间限制。
- `dos-audit.test.ts` 对相邻事件分别设置正交和斜角站位，另在 `campaign.test.ts` 验证襄阳援军的自动行动。指定站位只能验证触发逻辑，无法证明玩家一定能按时到达。
- `camp-shop.test.ts` 检查货单、买卖、道具与晋升。营地常备货品和分章补货属于网页便利功能，未按 DOS 城镇库存逐项还原。

## 可选的 DOS 文件对照

本机已有对应繁中版本的开发者可指定游戏目录并使用 Python 3。脚本只读主程序和数据文件，限定主程序校验值，不上传或改写原文件。不要把游戏目录或存档加入提交。

```sh
YJZ_DOS_DIR="/path/to/game" npm test -- tests/dos-audit.test.ts
```

比较人物数据、数值表、出阵位置、敌军初始指令、地图奖励和接触事件人物组合。分支版本分别计数。原版事件与网页运行结果仍需按场景分别验证。此测试不要求原版文字内容一致。

## 可选的浏览器检查

在本机安装 Chrome，先构建并运行 `npm run preview -- --port 4173 --strictPort`，再在另一终端运行以下命令。脚本在独立的浏览器上下文中导入模拟旧档，检查键鼠交错、菜单、快速存档和刷新读档。请使用测试服务器，不要指向日常游戏页面。

```sh
VITE_LOCAL_SMOKE=yes npm test -- tests/browser-local.test.ts
```
