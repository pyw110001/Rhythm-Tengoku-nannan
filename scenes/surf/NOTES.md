# 芒果湾冲浪

用 Blender 5.1 打开 `surf.blend`，切换到 `MangoBayCamera` 的渲染视图。五个集合分别管理天空、岬角、海浪、动物和珊瑚。模型和两张贴图已打包。

## 构图

`art-source/surf-bg.png` 为 1670 × 941。海平线在 y≈387，左侧浪弧最深处约为 (220, 335)，浪尖右缘约为 (703, 142)，灯塔顶部约为 (1216, 266)，最低海岸线在右侧 y≈436。参考相机对齐游戏 16:9 画幅。

海面由视线与水平面的交点向外铺展，再叠加起伏。卷浪沿弧线回卷，浪冠向镜头探出。其余主要物体根据原图轮廓细分，沿视线补出厚度。遮挡图集用邻近的海水与天空延伸到移动物体身后。正面采用原画绘制的明暗，GLB 使用 KHR_materials_unlit。

单图只覆盖正面有限视角。建议焦点在相机前方 7 米，水平移动不超过 ±0.16 米，竖直移动不超过 ±0.08 米。物体深度和背面为推测，镜头接近边界时可能看到局部纹理接缝。

## 重新生成

在项目根目录运行以下命令。脚本使用 Blender 自带的 Python 和 NumPy，覆盖 `scenes/surf/surf.blend` 和 `public/worlds/surf.glb`。如需保留手工修改，先另存一份。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.1/blender.exe' --background --factory-startup --python-exit-code 1 --python scenes/surf/build.py
```

## 运行与检查

独立 GLB 展示静态构图。`src/worlds/surf.ts` 使用绝对时间和音乐节拍控制卷浪、海面、鱼群、海龟、海鸥、花瓣、椰树和灯塔。角色、冲浪板、海豚、星光与水花由游戏层叠加。

模型含 31 个网格、70,416 个三角面。已重新打开 Blender 文件并渲染。Chromium WebGL 2 的固定机位实测 RGB 平均绝对误差约为 0.70 / 255。测试包含左右高低视角和 1.45 倍放大。跳回同一时刻和开启减弱动态后的不同时间截图分别逐像素一致。
