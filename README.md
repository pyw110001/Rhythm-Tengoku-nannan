# Rhythm Tengoku nannan

**Mallow 的夜灯工坊**是一款原创像素风 PC 网页节奏游戏。按空格跟着 Mallow 拍铜钮，在 110 BPM 的 24 小节里点亮 16 扇窗。

![第 13 小节的工坊实机画面，双色灯光照出小号与单簧管剪影](docs/stage-preview.png)

## 本地试玩

使用 Node.js 24 或更高版本，以及支持 WebGL 2 的桌面 Chrome 或 Edge。

```sh
git clone https://github.com/pyw110001/Rhythm-Tengoku-nannan.git
cd Rhythm-Tengoku-nannan
npm ci
npm run dev -- --port 4177
```

打开工坊，选择「开始练习」或在「正式挑战」里选择难度。[本地工坊](http://127.0.0.1:4177/)

- `Space` 拍铜钮。`Esc` 或右上角按钮暂停，切出页面也会暂停。
- 「延迟校准」用 12 拍测量输入偏差，结果保存在当前浏览器。
- 基础型和半拍型各有一次示范、三次跟练。练习结算可以进入整句复奏和短接力练习。

## 正式挑战

两档共用 110 BPM、24 小节和 16 扇窗。**轻松**有 24 个目标拍，后半始终听一小节、接两下，拍点提前显示。**进阶**有 29 个目标拍，后半交替整句复奏和同小节短接力。引导从第 19 小节起聚焦接手、拍数和留白。

| 小节 | 出手规则 | 工坊演出 |
| --- | --- | --- |
| 1–8 | 听两声提示，第二声后一拍出手。 | 台灯逐渐照暖桌面，玻璃罐亮起星点。 |
| 9–12 | 听一小节木铃，在下一小节原样复奏。看桌沿的金圈收拢来对准拍点。 | 左珠跟随木铃，右珠和低音标记接手。 |
| 13–16 | 轻松练两拍间隔。进阶第 15 小节看 Mallow 示范同小节接拍，第 16 小节听铜扣声接手。 | 远云滑过窗后。铜管登场，光从窗框落到台面。 |
| 17–24 | 轻松交替一拍与两拍间隔。进阶第 22 小节随空心右珠等半拍，第 23–24 小节连续短接力。 | 屋脊飘烟，远处提灯经过。末拍金光扫过实际点亮的窗，Mallow 按成绩谢幕。 |

空格左边的 16 扇小窗对应整首曲子，白框标出当前乐句。右边的蓝灯跟着提示音亮，复奏时每一格记录一次出手。金色对勾表示命中，红叉表示漏拍。如果多按，桌沿会提示次数。

有逐拍引导时，金圈提前 250 毫秒出现。每拍命中窗口为 ±100 毫秒，整组打齐并保持留白才点亮一扇窗。结算按难度显示拍型和对应重练入口。满分时窗外会划过一颗流星。动效响应系统的「减少动态效果」设置。

## 开发与构建

项目使用 TypeScript、Three.js、WebGL 2、Web Audio 和 Vite。谱面、输入判定和演出共用音频时钟。

```sh
npm test
npm run build
npm run preview -- --port 4177
```

构建结果位于 `dist/`。工坊画面、角色图集、字体和正式关音乐一同打包。

| 路径 | 内容 |
| --- | --- |
| `src/rhythm.ts`、`src/audio.ts` | 谱面、判定、校准与音频播放 |
| `src/guidance.ts`、`src/main.ts` | 听拍、等待、接手与桌沿逐拍反馈 |
| `src/show.ts`、`src/show-art.ts`、`src/stage.ts` | 按小节采样的灯光、像素特效和场景渲染 |
| `src/mallow.ts`、`src/motion.ts` | 角色图集、连拍动作和表情 |
| `public/`、`art-source/mallow/` | 游戏素材和 Mallow 动画关键帧 |

## 提取 MP3 节拍

使用 Python 3.10 或更高版本、librosa 和 FFmpeg 在本机分析音频。时间从原曲开头计，保留前奏和实际拍距。

```sh
python -m pip install "librosa==0.11.0"
python scripts/extract-beats.py "./song.mp3" --out-dir "./song-beats"
```

脚本生成 `song-beats.csv` 和 `song-clicks.mp3`。确认首拍和拍号后，可加 `--downbeat-ms 1250 --beats-per-bar 4` 区分小节首拍和普通拍。恒速曲目可用 `--bpm` 指定已确认的曲速。

## 素材署名

- 正式关配乐为 Kevin MacLeod 的《The Show Must Be Go》，ISRC `USUAN1500068`。游戏使用原曲 `00:34.921–01:27.285` 的 24 小节剪辑，并在游戏内播放提示及触键音效。[原曲与署名](https://incompetech.com/music/royalty-free/index.html?Search=Search&isrc=USUAN1500068) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Mallow 源自同名 Codex 宠物。角色图集从四张透明关键帧和表情对照烘焙，加入醒来、侧听、伏身、连打和谢幕的整猫帧。每格为 128 × 120 像素。[Mallow 原始素材](https://github.com/pyw110001/mallow-codex-pet)

使用 Node.js 24 和 FFmpeg 可重制角色图集。

```sh
node scripts/bake-mallow-atlas.mjs art-source/mallow/idle.png art-source/mallow/low.png art-source/mallow/poised.png art-source/mallow/contact.png art-source/mallow/expressions.png
```
