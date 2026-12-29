# SpriteProof 0.3.0-rc.3

[English](README.en.md) · [下载 AI 增强版 ZIP](https://github.com/amaduesCS/SpriteProof/releases/download/v0.3.0-rc.3/SpriteProof-0.3.0-rc.3.zip) · [发布说明](https://github.com/amaduesCS/SpriteProof/releases/tag/v0.3.0-rc.3) · [Godot 4 工程](godot/project.godot) · [示例原图](examples/)

角色站着时脚踩地，一走路就飘起来了？SpriteProof 能逐帧量出脚底和地面的距离，帮你校准应该踩地的画面，保留标记为腾空的动作。换一套新图后，还能核对之前手调的位置。

**解压后双击 [index.html](index.html)**，就能在浏览器里看修正前后的狐狸动画。网页可离线使用。想让 AI 根据一句话选择要修的画面，请使用下方的命令行工具并配置模型。

![SpriteProof 工作台实拍。左图悬空 12 px，右图修正到 0 px](docs/editor.png)

## 用一句话选择要修的画面 · AI 增强预发布版

先用 `plan` 预览逐帧提案，核对后再用 `apply` 另存。例如“只修 Walk 中悬空超过 3 像素的帧”可完全离线完成。

```sh
node bin/spriteproof plan @demo --strategy local --request '只修 Walk 中悬空超过 3 像素的帧' --json
```

- `local` 只使用本地规则。默认 `hybrid` 先试规则，无法处理时按显式配置调用模型生成条件。`model` 保留早期模型路径用于对照。
- `small` 适合弱模型。规则无法解析时，只有明确点名单个动作的简单描述才有机会交给模型判断偏高、偏低、双向或不改。其余请求转人工复核。小模型会混淆脚底位置与修正方向，也可能误解只读要求。只检查时请用 `inspect`。
- 最新 120 条新题中，Qwen3 1.7B 的 `small` 三轮完全正确率为 70.0%，纯规则为 39.2%。Qwen4 35B 同批单轮以 `hybrid` 最高，答对 109/120。样本为作者编写的中英文请求和已标注的可控变体。结果不衡量自动识别人体触地的能力。

[泛化实测与复现](docs/generalization.md) · [配置与完整示例](docs/harness.md) · [早期实验](docs/harness-results.md) · [最终测试指令](bench/general/transfer.cjs)

仅规划命令可能发出推理请求。回环地址上的网关可能转发请求文字和动作信息。模型接触不到图像。没有可信接地标注时需人确认。只想批量修正全部合格接地帧，直接使用离线 `align --ground`。

## 在命令行检查

[逐帧实测报告](docs/inspect-demo.md) · [报告 JSON](docs/inspect-demo.json) · [接地配置](examples/ember.json) · [Agent Skill](skills/spriteproof/SKILL.md)

安装 Node.js 20+ 后即可从解压目录运行。CLI 自带 PNG 编解码器，与网页共用检查、对齐和图集布局规则。基本命令无需安装 npm 依赖、浏览器或 Godot。下面的 `@demo` 读取随包分发的未校正样例，不依赖当前工作目录。

```sh
node bin/spriteproof --version
node bin/spriteproof inspect @demo --json
node bin/spriteproof align @demo --ground --out fixed.spriteproof.json
node bin/spriteproof export fixed.spriteproof.json --out atlas
node bin/spriteproof verify atlas --against fixed.spriteproof.json --json
```

第二条命令预期退出 **1**，因为 7 帧各悬空 12 px。逐行执行，或在脚本中显式处理这个退出码。对齐后这 7 帧都回到 0，`walk_04.png` 仍腾空 5 px，`idle_02.png` 的手调 X 仍为 49。用网页左上角菜单打开 `fixed.spriteproof.json` 即可继续编辑。网页保存的项目也可直接交给 CLI。

想在另一个项目中使用 `spriteproof` 命令，可在空目录本地安装 CLI 压缩包。以下路径以实际下载位置为准。CLI 包包含 Skill、示例和引擎模板，完整 Web 工作台与测试请使用源码 ZIP。

```sh
npm install --offline --no-save --ignore-scripts /path/to/spriteproof-0.3.0-rc.3.tgz
./node_modules/.bin/spriteproof --help
```

### 输入与输出

| 操作 | 示例 | 行为 |
| --- | --- | --- |
| 只读检查 | `spriteproof inspect ./sprites --json` | 读取 PNG、序列目录、动作子目录、配置或已保存项目 |
| 网格切分 | `spriteproof inspect walk.png --grid 4x2 --out review.spriteproof.json` | 4 列 2 行，另存为可在网页复核的项目 |
| 选择性对齐 | `spriteproof align ./sprites --config contacts.json --ground -o aligned.spriteproof.json` | 只修正确认接地且像素证据充分的帧 |
| 比较 | `spriteproof compare ./old ./new --json` | 按动作、帧标识和顺序比较，报告像素换位、尺寸、边界、状态、锚点及偏差变化 |
| 换图重导 | `spriteproof reimport fixed.spriteproof.json examples/Walk-v2 --action Walk --accept-art -o next.spriteproof.json` | 核对后替换指定动作，继承原有状态和锚点 |
| 导出 | `spriteproof export next.spriteproof.json --engine godot --out game` | 默认只输出透明 PNG + JSON，指定 Godot 时附带可运行工程 |
| 核验 | `spriteproof verify game --engine godot --against next.spriteproof.json --json` | 检查图集与源项目的一致性，并调用外部 Godot 4 无头验证 |

- 目录采用自然文件名顺序。单层 PNG 序列的动作名为 `Default`，分组时使用直接子目录名。根目录与子目录都含 PNG 时须显式配置，隐藏文件与更深层的子目录不参与自动发现。网格从左上角按行切分，帧名如 `walk.png#1,2`。
- 裸 PNG 默认待复核。`--ground` 仅授权修正确认接地的帧，不能代替触地标注。可在网页标注后保存，也可参考 [ember.json](examples/ember.json) 写 `SpriteProofConfig/1`。直接传入配置文件时，动作路径相对配置目录。使用 `--config` 时相对输入目录。网格动作可写 `"grid": "4x2"`。
- 每个动作的 `frames` 可省略，提供时必须按顺序列全所有 ID。每帧 `state` 可取 `ground`、`air`、`review`。显式给出 `anchor` 的帧视作手调。全透明、疑似贴边、弱像素证据和手调帧都不会自动对齐。
- 默认检查、比较和核验只读。`align` 默认另存为 `<输入名>.aligned.spriteproof.json`，`export` 默认新建 `<输入名>.export`。所有输出要求新路径，即使目标目录为空也不会覆盖。待复核的结果可以另存，命令仍返回 1。
- 先目检换图顺序。比较两套图时，纯像素变化默认要求复核。`--accept-art` 只确认已检查的美术变更，不能绕过换位、尺寸、锚点等冲突。重导时须指定该选项和新项目路径。重绘后的姿势含义仍需人工判断。

### Agent 报告与退出码

加 `--json` 后，stdout 始终只输出一个 `SpriteProofReport/1` 对象，包括参数错误。自动化调用请先解析 stdout，再按退出码处理。以下是 [实际报告](docs/inspect-demo.json) 的字段节选。

```json
{
  "format": "SpriteProofReport/1",
  "version": "0.3.0-rc.3",
  "command": "inspect",
  "status": "fail",
  "exitCode": 1,
  "summary": { "actions": 2, "frames": 12, "autoFixable": 7 }
}
```

| 退出码 | 状态 | 处理建议 |
| --- | --- | --- |
| 0 | `pass` | 本次检查通过 |
| 1 | `review` 或 `fail` | 检查逐帧问题、比较差异或核验失败原因。已写出的结果由 `output` 指明 |
| 2 | `error` | 查看 `error.code` 和 `error.message`。包括参数、文件、路径冲突或缺少运行程序 |

`actions[].frames[]` 包含帧 ID、从零开始的索引、边界、状态、锚点、原始偏差 `beforeGap`、当前偏差 `gap`、`canAutoFix` 和保护原因。问题按 `issues[].code` 和 `severity` 分组，修正与比较明细在 `changes` 中。CLI 导出带 PNG 和元数据校验值。网页及旧版导出没有这些值，仍会按像素重算布局、边界、落点与留白。使用 `--against` 可额外逐字节核对解码出的 RGBA 与源项目。校验值用于发现变动，不证明来源。

`verify` 省略目录时检查当前目录。指定 `--engine godot` 时，通过 `--godot /path/to/godot`、`GODOT4` 或 PATH 查找 Godot 4。命令会核对随包工程脚本，并在临时目录用自带查看器加载数据。纯图集也可使用此模式。缺少引擎时返回 2，绝不会报告引擎通过。`verification.ok` 表示文件一致性，待复核帧仍会使整体状态返回 1。无头检查不验证真实渲染，逐帧实拍见下文。

### 在 Codex 或 Claude Code 里使用

保留整个项目或本地 npm 包，从其根目录链接 [skills/spriteproof](skills/spriteproof/) 到 Agent 的技能目录。以下命令仅在没有同名文件或链接时安装。Claude Code 可把目标改为 `$HOME/.claude/skills/spriteproof`。

```sh
dest="${CODEX_HOME:-$HOME/.codex}/skills/spriteproof"
if [ ! -e "$dest" ] && [ ! -L "$dest" ]; then
  mkdir -p "$(dirname "$dest")"
  ln -s "$PWD/skills/spriteproof" "$dest"
fi
node "$dest/scripts/spriteproof.cjs" --version
```

开启能发现此技能的新会话，输入「用 $spriteproof 检查 ./sprites，给我逐帧报告。只修正确认接地的帧，另存项目并验证导出。」启动脚本通过链接定位 CLI，素材相对路径始终按调用目录解析。移动项目后需更新链接。当前版本提供 CLI、可选模型规划、Skill、通用图集和 Godot 4 参考查看器。暂未提供 MCP 服务和 Phaser、Cocos、Unity 专用适配器。

## 先试一次

解压整个目录，双击 [index.html](index.html)。运行工作台只需要现代浏览器，所有脚本、图像和样例都在本地。无需安装、服务器、账号或网络。右上角 **EN** 切换英文。

1. 打开后停在狐狸信使 Ember 的 `walk_01.png`。示例已保存修正。左边使用原始基准，右边显示实际导出位置。点 **复位**，右侧也会悬空 12 px。再点 **对齐脚底**，偏差回到 0。
2. 按空格连播，或用 ← / → 逐帧切换。点 **Idle** 或 **Walk** 单独循环，点 **动作连播** 从头查看切换。时间轴支持横向滚动。
3. 点 Walk 的第 4 帧。角色刻意腾空 5 px。单帧对齐已禁用，批量对齐也会跳过它。
4. 在右图拖动，或按 Shift + 方向键逐像素移动角色。用 ⌘ / Ctrl + Z 撤销，加 Shift 重做。点 **适应** 可重新计算两个视口共用的镜头范围。

示例的站立帧高 104 px，行走帧高 92 px，两者下方都留了 6 px。按左上角对齐时，两组接地帧的脚底分别在 Y = 98 和 Y = 86，相差 12 px。这是一个复现用例，工具不会给其他素材预设 12 px 的修正量。

## 导入自己的素材

- **导入素材 → 新建项目**。一次选一个动作的透明 PNG 序列，或选 **规则网格图** 并填写列数、行数。核对缩略图顺序，必要时点 **按文件名排序**。网格从左到右、从上到下读取，原图宽高必须能整除。
- 通过 **添加动作** 加入下一组。每个动作名唯一。第一张非空帧的水平中心和可见底边给出全项目的原始基准。新帧默认 **待复核**。
- 选中帧后指定 **接地** 或 **腾空**。**全部帧检查** 可筛选动作、逐帧修改状态并勾选要处理的帧。若有意腾空，先标出这些帧，再把其余帧标为接地。**对齐所选** 只处理勾选的、明确接地且证据充分的帧，保留手调锚点和 X 坐标。**复位所选** 会清除所选帧的手调位置。
- **锚点坐标** 从每张原图的左上角起算，X 向右、Y 向下。增加 Y 会把角色向上移。脚底偏差等于锚点 Y 减去最下方非透明像素的下边缘。正值表示悬空，负值表示下沉。
- 点击顶部保存图标或按 ⌘ / Ctrl + S，下载 `*.spriteproof.json`。它包含每帧 PNG、动作、锚点、状态、帧率和当前选帧。通过左上角项目名菜单重新打开。撤销记录仅在本次编辑期间有效，关闭网页前请保存。文件包含美术原图，分享前请检查。

## 验证换图

打开内置示例，在 Walk 第 1 帧按 Shift + ←，将 X 从 48 调为 49。导出一份 Godot 工程。再点 **导入素材 → 换图重导**，选择 Walk 和 [Walk-v2](examples/Walk-v2/) 下的 8 张蓝围巾 PNG。逐对检查旧图和新图并确认，应用后 X 应仍为 49，Walk 第 4 帧应仍腾空 5 px。再导出一份工程即可比较。

序列按动作名和原文件名匹配。网格还要求图名、网格形状和行列位置一致。帧数、顺序、尺寸、空帧位置或标识不符时会阻止覆盖，原项目保持不变。旧帧像素原封不动地出现在别的位置也会触发拦截。若所有图都重绘过，即使同名也无法自动证明姿势顺序正确，因此换图需要人工核对。结构变化时请作为新动作导入。

[Idle](examples/Idle/) 和 [Walk](examples/Walk/) 是原始序列。[walk-grid.png](examples/walk-grid.png) 可用 4 列 × 2 行切分。若从头导入该例，给 Walk 第 4 帧手动设置 Y = 86 并标为腾空，其余帧确认接地后批量对齐即可。

## 导出到游戏

**导出** 可下载图集 ZIP、单独的 PNG 或 JSON，也可直接下载 Godot 4 工程。图集只含精灵和透明留白。场景、辅助线和标记都不会写进 PNG。复核中的帧按当前锚点导出。

| 文件 | 用途 |
| --- | --- |
| `atlas.png` | 统一大小的透明单元格，保留整张源图，四周至少留 2 px |
| `spriteproof.json` | 运行用元数据。包含动作、帧标识、图集矩形、尺寸、支点、原始基准、触地状态和检查结果 |
| `project.godot` | 解压工程后在 Godot 4 中导入此文件，按 F5 运行 |

在自有引擎中，取每帧的 `rect` 区域，左上角放在世界接地点减去公共 `pivot` 的位置。图集中已经写入逐帧的 `offset = pivot − anchor`。坐标均以像素为单位，矩形不含右、下边界。完整用法见 [viewer.gd](godot/viewer.gd)。继续编辑请打开之前保存的项目文件。

### 在 Godot 4 里复核

仓库附带[可直接打开的样例](godot/project.godot)。固定镜头左边按原始基准绘制，右边使用修正结果。空格暂停，左右键逐帧，Tab 切动作，R 重读同目录下的图集和元数据。

下面是 Godot 4.5.1 图形窗口的逐帧采集。前后两轮分别使用红、蓝围巾。Walk 第 1 帧两次都保留了手调锚点 (49, 86)。

![Godot 原始和修正位置对照，重导前后各 12 帧](docs/godot.gif)

从项目根目录运行以下命令。将 `godot` 替换为本机 Godot 4 可执行文件。最后一条命令假设两版导出分别解压到了 A 和 B。

```sh
godot --headless --path godot -- --check
godot --path godot -- --capture=/tmp/spriteproof-frames
godot --headless --path B -- --check --compare="$PWD/A/spriteproof.json"
```

- `--check` 解码 PNG 并核对图集边界、每帧可见区域、支点及两侧偏差。无头运行只验证数据。
- `--capture` 需要图形设备。它读取实际渲染的视口，逐帧保存 PNG。整数倍率时还会抽取每个完全不透明源像素的中心，核对两侧的渲染颜色。缩小显示或半透明像素需要目检。
- `--compare` 核对两版的动作、顺序、尺寸、锚点和触地状态。检查失败时返回非零退出码。

## 开发与测试

浏览器入口直接读取 [src/](src/) 下的普通脚本。核心规则在 [core.js](src/core.js)，素材读写和 ZIP 导出在 [files.js](src/files.js)，原创角色和场景在 [art.js](src/art.js)。

```sh
npm test
npm ci
npx playwright install chromium
npm run test:browser
GODOT4=/path/to/godot SP_RENDER=1 npm run test:browser
```

核心及 CLI 测试覆盖 JSON 输出、退出码、保护规则、重复修正、换图和图集校验。设置 GODOT4 运行 npm test 可同时执行真实无头校验。npm run demo:report 会重新生成示例报告。

核心测试只需 Node.js 20+ 和 npm。浏览器测试另需 Playwright 与 `unzip`，通过本地文件入口实际导入、下载、重开、换图，并比较解码后的每个 RGBA 像素。可用 `SP_BROWSER=firefox` 运行已安装的 Playwright Firefox。省略 `SP_RENDER` 时只进行 Godot 无头检查，省略 `GODOT4` 时只运行浏览器部分。测试产物默认写入临时目录。

修改 Godot 查看器后执行 `npm run embed`，同步离线导出模板。修改样例后执行 `npm run examples`，重新生成示例 PNG 和查看器数据。

## 范围与限制

- 面向侧视站立与行走等短动作。检查基于透明度。武器、阴影、尾巴和特效可能低于脚底。贴边、孤立像素等证据不足的帧需要手调。距源图边缘不足 2 px 会提示裁边风险，已经裁掉的像素无法恢复。全透明帧保留帧位。
- 仅支持静态 PNG 帧和无间距规则网格。整个项目共用 1–30 FPS。最多 240 帧，单帧每边最多 2048 px，源图总计 1200 万像素，单次输入及项目文件上限 80 MiB。网格原图和输出图集每边最多 8192 px，图集最多 16,777,216 像素。锚点范围为 ±4096 px。
- 已实测 Chromium、Firefox 和 macOS 上的 Godot 4.5.1。其他 Godot 版本、Safari 和移动端真机尚未验证。

## 许可

本项目代码和随附的原创美术采用 [MIT 许可](LICENSE)。导入的素材归原权利人所有。外部测试素材由 Kenney 以 [CC0](bench/general/art/README.md) 提供。

CLI 附带 pngjs 7.0.0 同步模块，采用其原有 [MIT 许可](vendor/pngjs/LICENSE)。[来源与修改记录](vendor/pngjs/ORIGIN.md)。PNG 以 8 位 RGBA 处理，原文件保持不变。色彩配置、16 位精度和附加元数据不会原样保留。
