# 局部修正与小模型评测

英文说明见 [English](#english)。

SpriteProof 处理已经有接地标注的 2D 侧视精灵。本地规则或模型把“只修 Run 里下沉超过 3 px 的帧”翻译成条件，程序在各动作内从 1 开始编号，按包含首尾的区间、偏移方向和绝对值筛选。它再做接地、手调和图像质量检查，最后把获选帧的 Y 锚点设在可见像素下沿。始终保留 X、RGBA、顺序和原接地标注。

## 选择规划方式

| `--strategy` | 规则无法处理时 | 网络 |
| --- | --- | --- |
| `local` | 返回 `review`，不生成计划 | 无 |
| `hybrid`（默认） | 让模型返回筛选条件，接受合法 JSON 或单一明确 JSON 代码块 | 配置的回环地址 |
| `small` | 仅在点名一个动作且未发现区间、例外等限制时尝试四选一，其他情况复核 | 只发送替换了所匹配动作名的规范化请求及分类说明 |
| `model` | 直接按 RC1 的严格格式请求模型，绕过本地语言规则 | 配置的回环地址 |

三种优先用规则的方式会尝试处理相似动作名、绝对值和方向、首尾相对帧、排除区间、奇偶数及固定步长。规则不理解所有自然语言。明确撤回、越界或部分不支持的请求会转复核。小模型输出仅接受单个大写字母 A、B、C、D，分别表示偏高、偏低、双向修正和交回人工。所有非空提案均需检查，尤其要看是否误选动作、范围和方向。不要将 `plan` 与 `apply` 无人值守串联。只读检查使用 `inspect`。见 [中英文泛化评测](generalization.md)。

## 实际操作

安装 Node.js 20+，在完整项目根目录执行。已有本地兼容 Chat Completions 的端点时，把下面两个示例变量换成本机配置。使用明确的回环 HTTP 地址。CLI 不会自动选择其他模型或修改机器配置。

```sh
export SPRITEPROOF_BASE_URL=http://127.0.0.1:8080/v1
export SPRITEPROOF_MODEL=your-model-id
node bin/spriteproof plan @demo --strategy local --request '只修 Walk 里悬空超过 3 像素的接地帧' --out plan.json --json
```

查看报告的 `changes`，确认动作、帧与新坐标符合请求。内置样例应有 7 处变化。此时输入仍有 7 处偏差，`plan` 预期返回 1。确认计划后再执行以下命令。

```sh
node bin/spriteproof apply @demo --plan plan.json --out fixed.spriteproof.json --json
node bin/spriteproof export fixed.spriteproof.json --out atlas
node bin/spriteproof verify atlas --against fixed.spriteproof.json --json
```

- 只有 `plan` 可能请求模型。`hybrid` 和 `model` 推理时发送请求文字、动作名、动作序号和各动作的总帧数。不会发送图片、路径、帧名或凭证。用户选择的网关可能转发到其他机器。其他命令和编辑器保持离线。素材或动作名来自不可信来源时，应先检查名称，避免混入指令。
- 无可修改帧时零调用返回空计划。规则命中时零调用。推理默认一次请求，温度 0。仅 `model`、`hybrid` 支持 `--consensus`，实际推理时发出三次请求，温度 0.5，至少两份有效回复必须选中完全相同的一组帧。分歧时返回 `review`，不生成计划。三次答案可能产生相同错误，执行前仍要核对。
- 模型没有命令执行权限。未知字段、越界、无效 JSON、截断或 API 故障会关闭相关执行路径。单次解析失败返回 2。多次核对允许一份无效回答，其他两份必须一致。人工确认后才用 `apply`，该命令只使用本地文件。计划绑定输入的顺序、像素、状态、尺寸、锚点和变更清单。重新导入、改名或重新编辑后应重做计划。校验值用于发现变动，无法证明文件出处。
- `--config` 或 `--grid` 要给两条命令传相同选项。裸图默认待复核。没有可靠标注时，先在网页确认接地、腾空状态并保存项目。空计划不写新项目。非空计划只写入新路径。
- `plan` 的状态和退出码反映原始项目，查看 `plannedFrames`、`afterPreview`、`changes`、`voting` 和 `output` 了解预览。局部修正后仍可能有未处理帧，`apply`、`export` 和 `verify` 也可能返回 1。图集结构与源像素的一致性看 `verification.ok`，全项目无问题才返回 0。只需全量校正时，直接用 `align --ground`，无需模型。

### 小模型示例

仅在显式配置模型后尝试。期望只选 7 张 Walk 接地帧，方向为 `float`。如果实际结果不同，停止并改用上面的明确条件。可看 `route` 和 `voting.calls` 确认实际是否调用模型。

```sh
node bin/spriteproof plan @demo --strategy small --request 'Fix the boots hovering over the floor in Walk.' --json
```

## 如何复测早期实验

下列程序仅使用随包的原创 PNG 和合成任务。按需设置上面的环境变量。请在有空余算力时运行，每次指定新目录。正式跑分会发送大量模型请求，`npm test` 不会启动跑分。

```sh
node bench/run.cjs trial 3 1
node bench/score.cjs trial results
node bench/vote.cjs trial
node bench/holdout.cjs run holdoutA
node bench/holdout.cjs score holdoutA holdoutA-results
```

主测 36 条指令 × 3 组 × 3 轮，共 324 个测试位。最后一个参数是并发，默认 1。复测每个模型另用 24 条新指令 × 2 组，共 48 个测试位。切换本地模型后另跑一次复测，第二个目录命名为 `holdoutB`。以下命令在本地读已有回答，生成可双击打开的离线 HTML、CSV、逐帧答案与统计 JSON，无需模型服务。

```sh
node bench/report.cjs trial holdoutA holdoutB report
```

模型名称以服务返回的 `reply.model` 为准。回放程序按题号、版本和提示词校验值匹配原始回复。

### 对照与计分

1. `tasks.cjs` 用固定随机种子移动狐狸原始图层，注入有符号偏差以及待确认、手调、透明空帧、离散像素与贴边情形。预期修改集合由预写条件和已知偏移生成。评分不使用模型裁判。多组动作是测试分组，使用同一套狐狸动作的变体。
2. `direct` 收到每帧精确偏差、接地状态、手调标志和图像风险，输出帧号列表。`shortlist` 已拿到筛好的全部候选及精确偏差，也输出帧号。`scope` 只拿到动作名、长度和请求，输出范围、排除区间、方向及大小。条件交给本地程序执行。各组都由程序计算新 Y。纯规则组 `all` 调用原有的全量安全对齐，不读取文本。已知完整结构化条件时直接执行规则就足够。
3. 每题要求选中帧的集合完全正确。模型回复在统一的 512 token 输出预算内，只允许 JSON 或整条包在一个代码块内。无效回答、缺失正文、传输失败都计错，不重抽不合格答案。只有短暂网络故障或限流按上限重试。另列 `lenientCorrect` 作为敏感性分析，尝试提取最后一个可解析的 JSON，包括被截断回答中的完整对象。该宽松策略不会用于产品执行。
4. 对照组按提案和加上同一保护规则后的结果分别评分。受保护帧的提案与实际写入分开统计。所有合法条件计划还会重新加载、另存、重开、生成图集、回读并核对源像素。基准即使对空计划也会在临时目录做回读。文件一致不代表理解正确或没有未决问题。
5. 主测温度 0.5、轮内随机交错，复测温度 0，交替变更调用顺序。复测替换了候选组的提示，移除可能干扰阈值判断的示例，并明确小偏差也要考虑。时间是共享设备的实测请求时间，缓存、负载和生成长度有影响。没有成绩可以直接外推到其他模型或真实美术分布。
6. 主要比较为 `scope` 对 `direct`。预设目标为每轮严格胜出，按指令配对重采样的 95% 区间下界大于零，且零受保护帧写入。重采样 10,000 次，同一题的三轮始终成组保留。主测额外提供更强的候选组比较。复测只有一轮。三次核对是观察错误后增加的探索性回放，结果与事先设计的单次分数分开。

## English

See [the new transfer tests](generalization.md#english). The local grammar or an optional model translates an edit request into a bounded selection over actions, one-based inclusive frame intervals, exclusions, direction and absolute gap limits. The CLI computes each anchor. It never promotes unknown contacts or unlocks protected frames. A positive gap means floating above ground. A negative gap means sinking.

Use a loopback HTTP Chat Completions base URL in `SPRITEPROOF_BASE_URL` and set `SPRITEPROOF_MODEL`. Use `--strategy local` for offline rules. The default `hybrid` first attempts the same rules, with an optional model fallback. `model` bypasses the grammar and keeps strict RC1 parsing. `small` attempts a masked single-clip direction question after local rules. It accepts only A (floating), B (sinking), C (both) or D (review). Use `inspect` for read-only requests. Review every proposal and check `voting.calls`. The first example previews the seven grounded Walk offsets larger than three pixels. Inspect the exact proposed changes before applying the saved plan. Only the planning request can reach a model. The ordinary model prompt includes action names, counts, indices and your request. The direction prompt masks the matched clip name and omits the metadata list. A local gateway may forward these elsewhere. Untrusted action names can affect a model's interpretation. Plain PNGs still need trusted annotations. Never infer pose from the lowest pixel alone.

A model call takes one sample at temperature 0. For hybrid and model modes consensus takes three at 0.5 and requires two identical valid frame sets. No candidates means no model calls. No agreement produces a review report without a plan. Offline apply rejects changes to the source or saved preview and never overwrites. An empty plan creates no edited project. The source findings determine the preview exit code, so 1 is expected on the demo. After a partial fix, remaining findings also return 1 even when the export matches its source.

The benchmark commands above use only synthetic changes to the included fox. They compare exact per-frame decisions with safe shortlist selection and compiled predicates. A separate control aligns every eligible frame without reading the request. The fresh 24-task replication uses a stronger baseline prompt. Every task must match the entire reference set. Malformed or missing answers count as failures. The scorer checks real project and atlas round trips and reports paired bootstrap intervals clustered by instruction. Voting is a post-hoc replay. Results measure conditional frame selection on labeled data, with no evidence of unaided image understanding or automatic contact recognition.
