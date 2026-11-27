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

打开工坊，选择「开始练习」或「正式挑战」。[本地工坊](http://127.0.0.1:4177/)

- `Space` 拍铜钮。`Esc` 或右上角按钮暂停，切出页面也会暂停。
- 「延迟校准」用 12 拍测量输入偏差，结果保存在当前浏览器。
- 基础型和半拍型各有一次示范、三次跟练。练习结算提供四组复奏跟练。

## 正式挑战

| 小节 | 出手规则 | 工坊演出 |
| --- | --- | --- |
| 1–8 | 听两声提示，第二声后一拍出手。 | 台灯逐渐照暖桌面，玻璃罐亮起星点。 |
| 9–12 | 听一小节木铃，在下一小节原样复奏。按钮闪光提示目标拍。 | 左珠跟随木铃，右珠和低音标记答句起点。 |
| 13–24 | 靠听觉复奏切分、连打和留白。第 22 小节先空半拍。 | 小号与单簧管随双色灯光登场。答句收弱动效，末拍金光随实际亮窗数进入结算。 |

全曲共 29 个目标拍，单拍命中窗口为 ±100 毫秒。复奏需要整句打齐并保持留白才点亮一扇窗。Mallow 用表情和动作回应命中与失误，结算给出各拍型成绩和对应重练入口。动效会响应系统的「减少动态效果」设置。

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
- Mallow 源自同名 Codex 宠物。角色图集由四张透明关键帧和表情对照烘焙，每格为 128 × 120 像素。[Mallow 原始素材](https://github.com/pyw110001/mallow-codex-pet)

使用 Node.js 24 和 FFmpeg 可重制角色图集。

```sh
node scripts/bake-mallow-atlas.mjs art-source/mallow/idle.png art-source/mallow/low.png art-source/mallow/poised.png art-source/mallow/contact.png art-source/mallow/expressions.png
```
