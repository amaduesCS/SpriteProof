# SpriteProof RC3 选帧与图像泛化实测

[English](#english) · [逐题数据](transfer-scores.csv) · [中文与英文题目](../bench/general/transfer.cjs) · [规划命令](harness.md)

**在最后留出的 120 道题上，1.7B 的方向选择模式三轮完全正确率为 70.0%，比纯规则高 30.83 个百分点。** 正常抬脚和手调点受程序保护，但模型仍会误解“先别动”的表达。只检查时请使用 `inspect`，所有 `plan` 结果都要核对后再 `apply`。

![两种模型的离线交互报告截图](generalization.png)

## 如何看这组数字

任务是把用户指定的、已经标注接地且像素证据可靠的帧选出来。程序按实际像素测偏差、决定锚点，模型不会接触图片。只改了运行时的规则、提示和可选输出空间，模型权重保持不变。

| 路径 | Qwen3 1.7B，3 轮 | Qwen4 35B，1 轮 | 行为 |
| --- | ---: | ---: | --- |
| `model` | 14/360 · 3.9% | 101/120 · 84.2% | RC1 严格 JSON 条件生成 |
| `local` | 141/360 · 39.2% | 47/120 · 39.2% | 纯规则，处理不了就交回人工 |
| `hybrid` | 103/360 · 28.6% | **109/120 · 90.8%** | 规则优先，其他请求调用条件生成 |
| `small` | **252/360 · 70.0%** | 99/120 · 82.5% | 规则优先，适合的单动作描述交给模型做方向选择 |

- 1.7B 的三轮成绩依次为 85、83、84 / 120，83 道三轮全对。按题号配对、将重复轮次一起保留，重采样 10,000 次。方向选择比纯规则高 30.83 个百分点，95% 区间为 21.94 至 40.00。相较 RC1 高 66.11 个百分点，区间为 56.67 至 75.00。RC1 有 157 次格式、范围或停止状态不合法，极低基线包含接口失败的影响。
- 单独补测 CLI 默认温度 0，沿用同一批题。1.7B 四组分别为 5、47、35、85 / 120。该轮未并入前面三轮的区间。
- Qwen4 35B 的默认混合模式比 RC1 高 6.67 个百分点，区间为 1.67 至 11.67。方向选择模式比 RC1 低 1.67 个百分点，区间为 −11.67 至 8.33。大模型单轮的结果不能证明跨轮稳定性。
- 1.7B 与 35B 的推理实现、温度和轮次不同。应在同一模型内比较路径。1.7B 采用 [MLX 4-bit](https://huggingface.co/mlx-community/Qwen3-1.7B-4bit)，模型修订为 `3b1b1768f8f8cf8351c712464f906e86c2b8269e`。35B 的名称来自推理服务返回的 `Qwen4-35B-A3B-Uncensored-oQ4e-mtp`，没有核验远端权重。

## 模型贡献和失败代价

每轮 27 条由本地规则生成计划，6 条由明确的复核条件拦截。方向选择模式把 65 条交给模型，剩下 22 条因范围不明或超出能力而转人工。实际推理请求只包含分类说明和把已识别动作名替换成 `[CLIP]` 的规范化文本。模型只能返回一个字母，决策限定在这个动作里。

| 1.7B 方向选择 | 完全正确 | 含多选的提案 | 解释 |
| --- | ---: | ---: | --- |
| 脚底偏高 | 29/60 | 23 | 角色偏高和应该往下移容易混淆 |
| 脚底偏低 | 54/60 | 6 | 陷入地形的描述表现较好 |
| 双向修正 | 34/60 | 0 | 只识别一个方向会漏帧 |
| 不应修改 | 54/60 | 6 | 两种间接表达连续三轮误选 |
| 数字条件 | 39/60 | 0 | 未解析条件交回人工 |
| 多条件组合 | 42/60 | 0 | 复杂例外或部分动作可能漏选 |
| 中文 | 117/180 | 19 | 中英文题目内容不同 |
| 英文 | 135/180 | 16 | 无法据此归因于语言本身 |

**只看要求实际改帧的 100 道题**，方向选择三轮答对 198/300，纯规则 81/300。只取交给方向模型的 195 次，模型答对 141 次，纯规则因选择不动而答对 30 次。需要实际调整且发给模型的 165 次中，方向模型答对 117 次。

- 对比纯规则，方向选择 117 胜、6 负、237 平。多选提案共 35 次，包含“先发我统计，等评审过后再动”和“我来自己修……你先列个清单”两题各三轮。在三组布局和三轮累计的 139,275 个帧位中，方向选择多选 1,349 个、漏选 5,443 个，受保护帧写入为零。多选帧虽然符合接地规则，仍违背用户范围。
- `hybrid` 在 1.7B 上有 118 次无效回包，成绩低于纯规则。方向选择有 195 次调用，全部返回一个合法字母，并不保证语义正确。输出 token 共 195 个，RC1 的 360 次共 14,328 个。两者调用次数不同，不能把这个差值直接折算为延迟或费用。
- 真实 CLI 另接临时本机 MLX 服务试了三次。英文 “Fix the boots hovering over the floor in Walk.” 正确预览 7 帧，逐个核对后另存并验证导出。中文描述“鞋底悬在地面上方”选了双向，本例碰巧只有正偏差，帧集正确。描述“鞋底没碰到地面……往下移”误选下沉，生成空计划。三次演示没有并入主成绩。
- 最终按题号顺序为两个模型各取首个非空本地计划与方向计划，运行三套布局。12 个文件往返共 1,110 帧，全部通过另存、重新打开、重复提案零变更和 PNG 图集像素核对。其中只有 9 个计划语义正确。导出验证无法判断自然语言理解，未将其计入选帧正确率。本轮未启动 Godot 渲染。

## 素材和像素检查

[86 张 Kenney CC0 PNG](../bench/general/art/README.md) 来自 [Arcade 3.3.2](https://api.arcade.academy/en/3.3.2/api_docs/resources.html)。83 张图已有像素贴边，未标注原图没有自动修正。受控检查使用加留白的副本。54 张人形、12 张其他生物和 7 张原创像素狐狸分别生成三组布局。其余 20 张也参与了最终的轮廓压力测试，包括跳跃姿势。它们只用于测底边，不能据此推断实际接地。

开发集一共有 5,110 个可控变体。511 个干净位移全部准确对齐。初版 RC2 的固定不透明度门槛误挡半透明角色，随后改为相对整帧的不透明度与随高度变化的向上连通深度。在开发期另 3,650 项压力测试中，整体透明度变化通过数从 RC2 的 219/365 恢复到 353/365，与 RC1 相同。贴脚阴影拦截从 RC1 的 438，经过 RC2 的 1,332，提高到 RC3 的 2,293 / 2,628。

| 冻结 RC3 后设计的图像测试 | 正确行为 | RC1 | RC3 |
| --- | --- | ---: | ---: |
| 斜向独立色块 | 拦截 | 60/558 | 558/558 |
| 贴脚渐变阴影 | 拦截 | 572/2,232 | 1,343/2,232 |
| 整体透明度变化 | 对准原底边 | 514/651 | 514/651 |
| 标注腾空 | 保留 | 93/93 | 93/93 |

3,534 个新变体共用 93 张轮廓。渐变阴影仍有 889 例误放行。武器、尾巴、硬阴影等有可能与主体连续，建议进入工作台人工检查。每个变体的真值来自预先记录的像素位移或人工保护状态。图像变体不能当成数千名独立角色。

## 数据划分与可复现性

1. [开发组](../bench/general/requests.cjs) 有 120 条指令。[第二组](../bench/general/fresh.cjs) 有 72 条，在 RC2 代码锁定后编写。共计 880 份回包。RC2 对 72 题的 1.7B 温度 0 单轮为 42/72，Qwen4 为 61/72。另有 AEON4 的 40 题子样本，从 RC1 的 29/40 到 RC2 的 35/40。观察失败后，RC3 改进了共享条件的名称列表、撤回保护和像素门槛。重放前两组时，1.7B 和 Qwen4 的 RC3 混合模式分别到 48/72 和 65/72。这两组均视为开发数据。
2. 锁定 [RC3 核心代码和比较方法](../bench/general/freeze.json) 后另写 [120 条指令](../bench/general/transfer.cjs)，中英各 60 条，2–6 个动作，每个 24–38 帧。主测 740 份回答，包含 480 份旧路径和 260 份方向选择。默认温度补测另 185 份。三阶段合计 1,805 份，312 条不同指令。同一作者写题、写规则并评分，缺少外部盲测和真实用户分布。时间戳来自本地记录，散列用于检测版本变化。
3. 参考答案由预写谓词和注入的偏移、状态计算。每条题在三套布局的实际像素上运行选帧与修正，任一布局多一帧、少一帧、锚点错或回复无效都算错。复核或拒绝仅在预期空集合时得分。所有路径检查候选资格与受保护帧。RC1 和 RC3 在语言组的候选资格逐帧核对为相同。旧路径复用 RC1 原始提示、校验和选帧程序。混合模式复用完全相同的旧路径答复，方向模式需要改提示的地方另做推理。
4. 312 条题合计 936 套布局、98,934 个帧位，最后验收占 360 套布局、46,425 个帧位。每题的三套布局、多个模型和三次采样均不作为独立题目。模型按题号固定打乱顺序。主测 1.7B 为 MLX 批量 12，随机种子 271828，温度 0.45。35B 为回环接口，温度 0。输出预算为 512 token，关闭思考。暂时的接口错误可限次重试，不重抽解析或语义错误。最终主测没有缺失回复。

### 离线重算与新实验

解压证据包和其中的 RC3 源码包，在源码目录使用 Node.js 20+。下例的上级目录含 `final/`、`greedy/` 和 `runs/`。每次选择新的结果路径。只重算无需模型与网络。

```sh
node bench/general/score.cjs ../final ./check
node bench/general/roundtrip.cjs ../final ./roundtrip.json
node bench/general/score.cjs ../greedy ./check-zero
node bench/general/score.cjs .. ./check-earlier ../final/freeze.json
node bench/general/report.cjs ../final ./preview.html
```

报告主体可单文件打开。CSV 与 JSON 链接指向报告旁边的 `results/` 和 `roundtrip.json`。证据包根目录的首轮 `results/` 对应 `frozen-rc2.zip`。用其中的评分程序重算首轮。

需要产生新答复时，可选择自己的模型。下例固定复测套件名，先生成本地 MLX 请求，再用显式配置的回环兼容服务跑另一组。MLX 部分只在 Apple Silicon 上测试，使用已装好 `mlx-lm` 的环境与已下载的本地权重。实验使用 0.32.3.dev8，脚本会校验权重文件散列。MLX 是可选依赖，安装 CLI 不含权重或服务。新推理结果可能受硬件和推理库版本影响。

```sh
mkdir -p experiment/runs
cp bench/general/freeze.json experiment/
node bench/general/collect.cjs experiment/runs/qwen17 transfer mlx 3
python3 bench/general/collect_mlx.py experiment/runs/qwen17 /path/to/Qwen3-1.7B-4bit
# Configure SPRITEPROOF_BASE_URL and SPRITEPROOF_MODEL before this command.
node bench/general/collect.cjs experiment/runs/qwen4 transfer api 1 1
node bench/general/score.cjs experiment experiment/results
node bench/general/roundtrip.cjs experiment experiment/roundtrip.json
node bench/general/report.cjs experiment experiment/index.html
```

## English

The intervention changes the SpriteProof harness. Model weights stay fixed. Run `plan --strategy small` on an annotated project to try the one-letter direction prompt. For a larger model, use the default `hybrid` planner. Use `local` for offline rules, `model` for the original strict model path and `inspect` for read-only work. Check the exact preview before applying. [Setup and examples](harness.md#english).

The last 120 authored requests were written after freezing RC3, with 60 Chinese and 60 English items, two to six actions, and three pixel layouts per item. A pass requires the exact intended set and anchor on all three. Invalid replies fail. Review counts as correct only for an empty target. One author wrote the software and the test cases. The results cover this task distribution and do not establish unaided contact recognition or general model improvement.

Qwen3 1.7B 4-bit at temperature 0.45 scored 85, 83 and 84 out of 120. Direction mode achieved 252/360 against 141/360 for rules alone, a gain of 30.83 percentage points with a paired 95% bootstrap interval of 21.94 to 40.00. All repeats stayed in their instruction cluster. Of 300 requests needing edits, 198 passed. At temperature zero an extra single run scored 85/120. Six of 60 no-edit requests produced unwanted proposals. For 35B, the default hybrid scored 109/120 compared with 101/120 for strict generation, on one run. Each model has a different runtime and temperature.

The model sees text only. Visual checks use [CC0 fixtures](../bench/general/art/README.md) and planted shifts. The held-out shape tests rejected 558/558 detached wedges and 1,343/2,232 tapered shadows. Review art with attached effects manually. Twelve sampled save, reopen and atlas comparisons passed, including three with incorrect semantic selection. The verification checks file integrity and rendering geometry. No engine rendering was performed for this experiment.

The commands above replay stored responses or collect a fresh test run. The evidence bundle includes prompts or their reproducible generators, response digests, per-frame selections, CSV, a standalone HTML inspector and the frozen sources. Its directory `final/` contains the main comparison and `greedy/` contains the temperature-zero replication.
