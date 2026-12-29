# SpriteProof 0.3.0-rc.3 · Ember

[完整 JSON / Full JSON](inspect-demo.json) · [接地配置 / Input](../examples/ember.json)

从 `inspect @demo` 到 `align @demo --ground`，12 帧中修正了 7 帧。偏差为正表示悬空。第 4 张行走帧保留了刻意的腾空高度。

The CLI aligned 7 of 12 frames. Positive gaps are above the baseline. Walk frame 04 keeps its intentional lift.

| 动作 / Action | 帧 / ID | 状态 / State | 原偏差 / Gap (px) | 修正后 / Result (px) | 锚点 / X,Y | 处理 / Decision |
| --- | --- | --- | ---: | ---: | --- | --- |
| Idle | idle_01.png | ground | 0 | 0 | 48, 98 | OK |
| Idle | idle_02.png | ground | 0 | 0 | 49, 98 | Keep manual |
| Idle | idle_03.png | ground | 0 | 0 | 48, 98 | OK |
| Idle | idle_04.png | ground | 0 | 0 | 48, 98 | OK |
| Walk | walk_01.png | ground | 12 | 0 | 48, 86 | Align |
| Walk | walk_02.png | ground | 12 | 0 | 48, 86 | Align |
| Walk | walk_03.png | ground | 12 | 0 | 48, 86 | Align |
| Walk | walk_04.png | air | 5 | 5 | 48, 86 | Keep lift |
| Walk | walk_05.png | ground | 12 | 0 | 48, 86 | Align |
| Walk | walk_06.png | ground | 12 | 0 | 48, 86 | Align |
| Walk | walk_07.png | ground | 12 | 0 | 48, 86 | Align |
| Walk | walk_08.png | ground | 12 | 0 | 48, 86 | Align |

`inspect` → fail (1) · `align` → pass (0)
