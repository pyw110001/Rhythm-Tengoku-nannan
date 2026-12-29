# milk 的角色与标题原稿

角色参考 [mallow-desktop 的琥珀](https://github.com/pyw110001/mallow-desktop/tree/1e0fe390c11a2371be661eaf74b79475d5debd81/Resources)。欢迎动作参照 `AmberMotion.png`、`Amber.png` 和 `AmberPlay.png`。游戏头像和选择菜单保留角色名 `milk`，欢迎招牌与夜灯工坊的木牌使用首字母大写的 Milk。

## 欢迎页

七张透明原稿由内置 ImageGen 按现有动作逐组重绘。每张包含四个姿势。打包时按脚底对齐，播放时序见 [milk-motion.ts](../../src/milk-motion.ts)。

| 原稿 | 姿势 | 图集索引，从 0 开始 |
| --- | --- | --- |
| [sit](welcome/sit.png) | 坐姿、眨眼、微笑、仰头 | 0、1、2、3 |
| [lean](welcome/lean.png) | 轻提爪子、坐好、俯身、屈膝 | 5、10、11、12 |
| [wave](welcome/wave.png) | 招手时一只前爪着地 | 6、7、8、9 |
| [rest](welcome/rest.png) | 趴下、双爪并拢入睡、睁眼、抬头 | 13、14、15、16 |
| [leap](welcome/leap.png) | 缩爪、起身、露出肉垫、侧望 | 17、18、19、21 |
| [cozy](welcome/cozy.png) | 蜷睡、舔爪、打哈欠 | 20、22、23、24 |
| [stretch](welcome/stretch.png) | 伸展、趴下、歪头 | 25、26、27、28 |

高清图集每格 640 × 600，轻量版每格 320 × 300。两版均为 6 列 5 行，保留空格 4 和 29。切换角色时，首页会连同 [招牌](wordmark.png) 一起加载。工坊沿用欢迎图集里的坐姿和表情，另有 [木牌](title-plaque.png) 和完整的 1254 × 1254 敲击图集。

重绘时要求每一帧保留原来的视角、头身比例、目光和爪子落点，白色长毛、琥珀眼、粉色耳朵和鼻尖，右侧蓬松尾巴。挥爪时由尾巴遮住远侧后脚。保持透明留白，避免毛尖跨帧。

## 关卡

工坊有 18 帧敲击与反馈，山丘有 13 帧持花动作。三项运动各有 13 帧动作，并共用 9 帧收尾图集。节拍操揉眼帧和冲浪追花帧经过单独校正。

在项目根目录执行 `npm run art:milk`，以 Node.js 24 与 FFmpeg 从 PNG 生成运行时 WebP。默认角色的头像需要已有的 `public/art/greeting.webp`。五张 `card-*.webp` 是从游戏画布采集的 1280 × 720 实景图，单独保存在 [public/art/milk](../../public/art/milk/)。
