# 运动三关的 Mallow 复古像素立绘

选关图和关内立绘采用夜灯工坊的[正面造型](../mallow/idle.png)，保留蒲公英山丘的脸部特征。大头、短腿、宽胸、奶白额纹、画面右侧的深色眼斑、带一点方形高光的蓝眼睛和尖角围脖是校对重点。用深色阶梯线收边，大块平涂表现毛色和阴影。

## 生产素材

| 关卡 | 选关图 | 基础四姿 | 九个动作 | 收尾三姿 |
| --- | --- | --- | --- | --- |
| 肉垫节拍操 | [封面](aerobics.png) | [等拍、预备、命中、失误](aerobics-cat.png) | [动作表](aerobics-moves.png) | [第一行](sports-finale.png) |
| 极光雪道 | [封面](ski.png) | [等拍、预备、命中、失误](ski-cat.png) | [动作表](ski-moves.png) | [第二行](sports-finale.png) |
| 芒果湾冲浪 | [封面](surf.png) | [等拍、预备、命中、失误](surf-cat.png) | [动作表](surf-moves.png) | [第三行](sports-finale.png) |

每关 16 幅立绘，共 48 幅。图集按行从左到右读取。原动作参考和场景底图保存在上一级目录，详见[场景素材](../sports-prompts.md)和[动作原稿](../motion-prompts.md)。

运行 `npm run art` 可用已保存的 PNG 重制素材，无需重新生成图片。[打包脚本](../../scripts/pack-art.mjs)将封面缩到 640 × 360，保留七张透明图集的原始尺寸，将透明度以 128 为界处理为透明或不透明，再无损编码为 WebP。[裁切与锚点](../../src/sports-moves.ts)以猫爪、雪板和冲浪板定位各姿势。[场景绘制](../../src/sports-stage.ts)仅对猫猫关闭平滑插值。更换图集后请同步核对坐标，尤其是飞跃时分开的板子、雪粒和花朵。

## 内置 ImageGen 重绘提示词

初稿沿用上一级目录中同名图的姿势和构图，以夜灯工坊、蒲公英山丘的选关截图为角色参考。下面按实际输入顺序列出定稿提示词，共用段只列一次。提示词用于记录美术方向，打包采用本目录的定稿文件。

### 三张选关图

依次参考同场景初稿、夜灯工坊正面立绘、工坊与山丘的选关截图。使用下列两段，再追加对应场景段。

```text
Edit only the CAT in IMAGE 1, which is the existing WIDE 16:9 illustration. The final image must be IMAGE 1 from corner to corner, FULL SCENE at the same 16:9 ratio, with its central cat replaced by the ACTUAL CHARACTER of image 2, Mallow. Preserve the entire background, color balance, position, placement, framing, lighting, details and all other objects of IMAGE 1. No text or collage.
IMAGE 2 is THE EXACT GAME CHARACTER MODEL AND PIXEL TECHNIQUE REQUIRED. IMAGE 3 shows that exact same little kitten in two other levels of the game and is the authoritative in-game rendering and palette reference. We want this exact kitten, its face almost identical to the one in image 2 even at this angle. The pose and action must stay as in image 1. Keep the huge head heavy and broad, small squat chunky body, short paws and tail. Make the cat's pixel grid and outline FINER than in Image 1 so they are identical to image 2. Authentic detailed old 16-bit console pixel art, crisp thin near-black ONE-pixel contour, small visible square-pixel steps, flat filled colour blocks. Use 3 or 4 broad shades per material, NO fuzzy painterly strands and NO gradient rendering. No coarse black sticker outline. Very specifically transfer the following details from image 2: the deep cool dark chocolate contour and ears with muted dusty rose insides, broad milk coffee taupe cap with central arch, tall spiky ivory forehead blaze, broad DARK espresso patch wrapping right side eye as a large tilted diamond, two almost-black dark navy BLUE eyes with a blue bottom arc and tiny ivory square glint and pointed black corners. Tiny salmon triangular nose, tiny thin delicate mouth, short whisker ticks. Face wide, fluffy pointed cream cheeks and distinctive BIG long pointed ivory V-shaped ruff from image 2. Neutral warm ivory and muted darker cocoa-brown body with angular clustered shadows; less pink or red than image 1, no peach highlights on brown fur.
```

#### 肉垫节拍操

```text
Keep the original four-legged play bow with both full front paws extended forward to the right on the yellow and pink light up pads, hind paws on mint yoga mat and single bushy tail curled upward to the left. Head tilted a little, both eyes open and curious, looking towards the viewer. Keep the bunny, yellow chick, cassette player, mat, windows, disco ball, water bottle, yarn, notes, weights and all scenery intact. Preserve the camera and original cat size. Same dense vintage pixel-art detail as image 2. NO clothes, human posture, props or other changes.
```

#### 极光雪道

```text
Keep the original quadrupedal pose with snow resting on head, tail and back. The stubby four paws stay firmly on the original two red skis at the same angle. The calm gentle cat face looking slightly towards us, little mouth just barely smiling. Preserve both ski poles with paw-print flags on slope, gondolas and penguin, cabin, snow spray and aurora. Preserve the camera and original cat size. Same dense vintage pixel-art detail as image 2. NO clothes, human posture, props or other changes.
```

#### 芒果湾冲浪

```text
Stay low in a four-legged feline surfing balance, body facing right and three-quarter face looking to the right. Tail streaming to the left. All four short paws planted exactly on the existing yellow surfboard; keep its hibiscus and stripes. Bright gentle inquisitive look. Preserve every wave, trail of golden stars, the sky and the sea, the turtle, jumping fish and dolphin, the entire beach and the lighthouse. Preserve the camera and original cat size. Same dense vintage pixel-art detail as image 2. NO clothes, human posture, props or other changes.
```

### 七张透明动作图集

依次参考对应的初稿图集、夜灯工坊正面立绘、该关定稿封面。收尾图集同时参考三张定稿封面，顺序为健美操、滑雪、冲浪。将画布段、共用角色段和具体动作段按顺序拼接。

#### 画布段

健美操基础四姿

```text
Edit IMAGE 1 the transparent sprite sheet, redraw the character to match IMAGE 2 while keeping every gesture and facial expression of image 1 in place. Return a production game sprite sheet with EXACTLY 2 columns and 2 rows = 4 full-body sprites on a TRANSPARENT background. SQUARE canvas. Each of the poses must be entirely separate from all the others, leave a visible clear gap between the sprites on every side, with complete paws, tail and ears inside each cell.
```

滑雪与冲浪基础四姿

```text
Edit IMAGE 1 the transparent sprite sheet, redraw the character to match IMAGE 2 while keeping every gesture and facial expression of image 1 in place. Return a production game sprite sheet with EXACTLY 2 columns and 2 rows = 4 full-body sprites on a TRANSPARENT background. Landscape 3:2 canvas. Each of the poses must be entirely separate from all the others, leave a visible clear gap between the sprites on every side, with complete paws, tail and ears inside each cell.
```

健美操九姿

```text
Edit IMAGE 1 the transparent sprite sheet, redraw the character to match IMAGE 2 while keeping every gesture and facial expression of image 1 in place. Return a production game sprite sheet with EXACTLY 3 columns and 3 rows = 9 full-body sprites on a TRANSPARENT background. SQUARE canvas. Each of the poses must be entirely separate from all the others, leave a visible clear gap between the sprites on every side, with complete paws, tail and ears inside each cell.
```

滑雪九姿、冲浪九姿和三关收尾

```text
Edit IMAGE 1 the transparent sprite sheet, redraw the character to match IMAGE 2 while keeping every gesture and facial expression of image 1 in place. Return a production game sprite sheet with EXACTLY 3 columns and 3 rows = 9 full-body sprites on a TRANSPARENT background. Landscape 3:2 canvas. Each of the poses must be entirely separate from all the others, leave a visible clear gap between the sprites on every side, with complete paws, tail and ears inside each cell.
```

#### 共用角色段

```text
IMAGE 2 is THE EXACT GAME CHARACTER MODEL AND PIXEL TECHNIQUE REQUIRED. IMAGE 3 is the final in-game illustration of the same cat in action and is the authoritative in-game rendering and palette reference. We want this exact kitten, its face almost identical to the one in image 2 even at this angle. The pose and action must stay as in image 1. Keep the huge head heavy and broad, small squat chunky body, short paws and tail. Make the cat's pixel grid and outline FINER than in Image 1 so they are identical to image 2. Authentic detailed old 16-bit console pixel art, crisp thin near-black ONE-pixel contour, small visible square-pixel steps, flat filled colour blocks. Use 3 or 4 broad shades per material, NO fuzzy painterly strands and NO gradient rendering. No coarse black sticker outline. Very specifically transfer the following details from image 2: the deep cool dark chocolate contour and ears with muted dusty rose insides, broad milk coffee taupe cap with central arch, tall spiky ivory forehead blaze, broad DARK espresso patch wrapping right side eye as a large tilted diamond, two almost-black dark navy BLUE eyes with a blue bottom arc and tiny ivory square glint and pointed black corners. Tiny salmon triangular nose, tiny thin delicate mouth, short whisker ticks. Face wide, fluffy pointed cream cheeks and distinctive BIG long pointed ivory V-shaped ruff from image 2. Neutral warm ivory and muted darker cocoa-brown body with angular clustered shadows; less pink or red than image 1, no peach highlights on brown fur.
```

#### 具体动作段

`aerobics-cat.png`

```text
The stocky cat has a very large head wearing no clothes. Absolutely retain the geometry and the specific emotions of every pose of image 1 in the same order, center and scale. Keep all joyful, tearful and happy expressions, including closed eyes, tongue, teardrops and winks where they occur in image 1. The only objects on the transparent page are the four-legged kitten poses. No props, no shadows, no mats, pads or backgrounds. Keep tail and paws entirely INSIDE their separate cells. Maintain the EXACT SAME deep stretch play bow as the FIRST image in all four cells. Top left neutral curious, top right far paw raised, looking down. Bottom left happy eyes closed, bottom right sad with folded ears and tears. One thick curled plume tail above the rump on the left in each sprite. Do not include the surrounding scenery of the reference model. Transparent background, no floor, no shadow or text or borders, no solid background or drawn grid.
```

`ski-cat.png`

```text
The stocky cat has a very large head wearing no clothes. Absolutely retain the geometry and the specific emotions of every pose of image 1 in the same order, center and scale. Keep all joyful, tearful and happy expressions, including closed eyes, tongue, teardrops and winks where they occur in image 1. Keep both red parallel skis in every cell, their fine golden stripes, and a few dots of snow on top in each frame. Maintain all the individual paw positions and the ski angles of the poses as drawn in image 1. No other props. No sitting, every cat is actually skiing. Top left calm, on four paws, looking forward as in image 1, top right compressed, determined crouch, bottom left happy carve banking to turn, eyes closed and tongue out; bottom right drooping sad face and ears folded down. Do not include the surrounding scenery of the reference model. Transparent background, no floor, no shadow or text or borders, no solid background or drawn grid.
```

`surf-cat.png`

```text
The stocky cat has a very large head wearing no clothes. Absolutely retain the geometry and the specific emotions of every pose of image 1 in the same order, center and scale. Keep all joyful, tearful and happy expressions, including closed eyes, tongue, teardrops and winks where they occur in image 1. Keep entire bright yellow board with its scarlet hibiscus and red white stripes in each cell. Keep the cat crouched or reaching or jumping exactly as in image 1. No waves or props. Bottom left head held high smiling with closed eyes, tail streaming out left, on four paws as in image 1. Top left calm, balanced, on four paws looking forward to the right. Top right head low, determined crouch. Bottom right dripping wet tail down, droopy sad eyes, ears down with a few blue drops of water on fur. Do not include the surrounding scenery of the reference model. Transparent background, no floor, no shadow or text or borders, no solid background or drawn grid.
```

`aerobics-moves.png`

```text
The stocky cat has a very large head wearing no clothes. Absolutely retain the geometry and the specific emotions of every pose of image 1 in the same order, center and scale. Keep all joyful, tearful and happy expressions, including closed eyes, tongue, teardrops and winks where they occur in image 1. The only objects on the transparent page are the four-legged kitten poses. No props, no shadows, no mats, pads or backgrounds. Keep tail and paws entirely INSIDE their separate cells. Nine different full body poses EXACTLY as in image 1. Row 1 arch on four paws, look down with lifted pink paw pad, winking forward stretch; Row 2 very low prowl, airborne bound looking up, happy bow stretched out. Row 3 head tilt with crossed front paws, sad flopped flat on tummy with TEARS, happy leap in the air to right with one paw lifted high showing pink pad. Maintain separation inside each of the nine cells especially for stretched poses. No shadows. Do not include the surrounding scenery of the reference model. Transparent background, no floor, no shadow or text or borders, no solid background or drawn grid.
```

`ski-moves.png`

```text
The stocky cat has a very large head wearing no clothes. Absolutely retain the geometry and the specific emotions of every pose of image 1 in the same order, center and scale. Keep all joyful, tearful and happy expressions, including closed eyes, tongue, teardrops and winks where they occur in image 1. Keep both red parallel skis in every cell, their fine golden stripes, and a few dots of snow on top in each frame. Maintain all the individual paw positions and the ski angles of the poses as drawn in image 1. No other props. Keep all nine different postures in image 1 including the open eyes during the sniff, back glance, jump and snow-covered sad miss; the wink, sharp banking and celebration. Keep all snow accents and each pair of skis completely in frame. In the jumping pose in middle right, both ski tips point upwards to right exactly as in this cell of image 1. Do not include the surrounding scenery of the reference model. Transparent background, no floor, no shadow or text or borders, no solid background or drawn grid.
```

`surf-moves.png`

```text
The stocky cat has a very large head wearing no clothes. Absolutely retain the geometry and the specific emotions of every pose of image 1 in the same order, center and scale. Keep all joyful, tearful and happy expressions, including closed eyes, tongue, teardrops and winks where they occur in image 1. Keep entire bright yellow board with its scarlet hibiscus and red white stripes in each cell. Keep the cat crouched or reaching or jumping exactly as in image 1. No waves or props. Reproduce all nine individual gestures, including the paw reaching over the near rail in pose 1, the low crouch in 2, the wink in 3, looking over the shoulder in 4, leaping up with front paws together in 5, hugging the board chin down in 6, the lifted paw in 7, water dripping from fur and surprised eyes in 8, and horizontal airborne leap in 9. In that bottom right cell both the leaping kitten and the board underneath it with space between them MUST appear as in image 1. Do not include the surrounding scenery of the reference model. Transparent background, no floor, no shadow or text or borders, no solid background or drawn grid.
```

`sports-finale.png`

```text
The stocky cat has a very large head wearing no clothes. Absolutely retain the geometry and the specific emotions of every pose of image 1 in the same order, center and scale. Keep all joyful, tearful and happy expressions, including closed eyes, tongue, teardrops and winks where they occur in image 1. On ROW 1 retain just the three floor poses: sleeping on its side wiping face with one paw, rolling onto BACK with four PAWS IN THE AIR and laughing, then CUDDLED in tail asleep. On ROW 2 two full red skis with cream stripes, first startled with snowflake on nose, second sneezing with bits of snow, third licking paw on cheek on the skis. ROW 3 golden yellow hibiscus surfboard: sniffing a pink hibiscus on its nose, paw raised reaching for the floating flower, happy eyes closed with pink flower in fur at ear. References 3 through 5 show the specific big-headed cat for each row. Nine total poses. Each cat is a natural quadruped including when sitting on its haunches. Exactly one bushy tail per cell; each creature is shown whole. Never mix props between rows. Upper middle has all four little paws in the air; its head is sideways to the right and its tail is on the left. Do not include the surrounding scenery of the reference model. Transparent background, no floor, no shadow or text or borders, no solid background or drawn grid.
```

#### 收尾图集透明底修正

以收尾图集的重绘稿为唯一输入，保留分离的细小雪粒和花瓣。

```text
Transparent game sprite cutout edit. The only requested change to THIS IMAGE is to erase ALL background and shadow. Keep the full 3 by 3 grid of NINE separate retro pixel-art poses, EXACT SAME anatomy, actions, expressions, position and scale, colours, hard thin dark pixel outline and fur details, pink flowers and snow dots, pairs of red skis, yellow hibiscus-decorated surfboards. Eliminate the semi-transparent gray white haze and all shading or drop shadows outside the sprites. ALL space outside of and between silhouettes must have fully clear alpha ZERO. Entirely transparent RGBA. No checkerboard, opaque areas, vignette, floor, shadow, haze or light halos. Retain the same wide 3:2 canvas, evenly distributed with clear spacing, ears, paws, tail and boards intact. Preserve all interior character pixel artwork. No captions or borders. Nine crisply isolated game sprites on empty transparent canvas.
```

### 滑雪收尾修正

`ski-groom.png` 是以 `sports-finale.png` 为参考的透明修正稿。打包时仅替换第二排最右侧的舔爪姿势，保留一只承重前爪和一只抬起的前爪。

```text
Precise-object-edit, create ONE corrected transparent pixel game sprite from this sheet. Copy ONLY the middle row RIGHTMOST sprite at (x1065–1462, y329–660) of the supplied image. Enlarge that exact little portrait to fill a landscape canvas with 5% transparent clear padding around ALL sides. One single sitting Mallow kitten on two parallel red skis. Keep exactly the fluffy dark brown curled tail on the left, snow clumps on head and back, blue-white snow sparkle, brown bicolor mask and white muzzle and chest, smiling eyes shut, little red tongue licking the raised paw, under a light brown pointy ear. Keep the chubby natural seated body facing front and to viewer right and the precise two red ski shapes angled down towards bottom right with curved tips and cream stripes. IMPORTANT ANATOMY FIX. The middle-right original sprite has a duplicate small foot directly underneath the paw it is licking. Completely DELETE that small far-right planted foot, between the vertical supporting leg and the bottom of the raised foreleg. Clean transparent negative space there, expose the unbroken back ski below. There must be EXACTLY THREE visible paws TOTAL: one big rounded tucked rear haunch with its paw on the left under the tail, ONE straight weight bearing front leg with one foot in the center, ONE raised front paw against its mouth on the right. The far hind leg is completely occluded. No other feet. The view behind the raised paw must be empty transparent air. Precise 16-bit retro hard pixel edges dark single contour, flat limited pixel color clusters, crisp chunky staircase shapes, NO airbrushing, no smooth vector, same large head and proportions and dark outline and lighting as that specific reference. Show entire fluffy tail, both complete skis with both red tips and entire body. No ground, no floor, no border, no text, no extra sprites, no copy of the grid, no scenery. Transparent PNG sprite for a game.
```
