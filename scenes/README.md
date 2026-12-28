# Mallow 的节奏小镇 · 三维背景

双击同目录的 `Mallow-Worlds.html`，用支持 WebGL 2 的浏览器离线查看三套动态背景。文件仅含场景和镜头控制。猫猫、配乐、可操作的节拍和判定属于游戏层，实机录像可在 `Mallow-3D-gameplay.mp4` 中查看。

- 拖动或用方向键观察，滚轮或双指缩放。双击或按 `R` 回到正面。
- 按 `0` 自动运镜，`1`、`2`、`3` 分别切换到左侧、右侧和上方，`4` 回到正面。
- 空格暂停环境运动，`F` 全屏，`H` 隐藏或恢复控制栏。

## 编辑模型

| 主题 | 打开 Blender 源文件 | 构图与重建说明 | 自含 GLB |
| --- | --- | --- | --- |
| 肉垫节拍操 | [aerobics.blend](aerobics/aerobics.blend) | [练习室](aerobics/NOTES.md) | [aerobics.glb](../public/worlds/aerobics.glb) |
| 极光雪道 | [ski.blend](ski/ski.blend) | [雪道](ski/NOTES.md) | [ski.glb](../public/worlds/ski.glb) |
| 芒果湾冲浪 | [surf.blend](surf/surf.blend) | [海湾](surf/NOTES.md) | [surf.glb](../public/worlds/surf.glb) |

三套模型以各自的正面像素原画为参考，地面、前景物件和部分远景有不同深度。背面和遮挡处按相邻区域补全，适合拖动小幅观察。斜看窗框、树梢或浪花附近偶尔会看到细缝。GLB 保存参考相机、网格和贴图。运动由 [Three.js](../src/worlds/) 根据时间、节拍和命中情况实时计算。离线预览沿用相同的代码，用谱面节拍模拟命中。

## 重建离线预览

在包含 `package.json` 的目录下，用 Node.js 24 运行以下命令。修改 Blender 工程后，需先将模型重新导出到对应的 `public/worlds/*.glb`，保留相机、网格名和物体原点。各场景的 `build.py` 从原画重新构建，会覆盖同名工程。

```sh
npm ci
npm run worlds
```

输出位置为 `scenes/Mallow-Worlds.html`。独立三维背景包只包含重建场景与离线预览所需的文件，完整游戏请在主项目中运行。
