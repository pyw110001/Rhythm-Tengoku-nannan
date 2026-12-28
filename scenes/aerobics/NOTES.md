# 肉垫节拍操 · 晨光练习室

在 Blender 5.1 中打开 `aerobics.blend` 后切换到 `CAM_REFERENCE`，用渲染预览查看打包的美术贴图。文件按建筑、窗景、软装、镜球、地面与垫子、音响、运动器材分组。

## 重建

在项目根目录执行以下命令。它会从原画和脚本重新生成模型，手动编辑过的版本请先另存。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.1/blender.exe' --background --factory-startup --python-exit-code 1 --python scenes/aerobics/build.py
```

源图为 `art-source/aerobics-bg.png`，尺寸 1672 × 941。主机位按游戏的 16:9 画幅校准，垫子后缘在原图 y=684，前沿在 y=864。场景将原画作为一张共享 UV 贴图，分别投到有进深的地板、带厚度的垫子、拱窗、帘布、灯饰和器材。遮挡处按相邻色块推断。固定视角中的地板倒影与日光属于美术贴图。

## 运行

`public/worlds/aerobics.glb` 使用 KHR_materials_unlit。独立 GLB 保持静态，Three.js 通过 `src/worlds/aerobics.ts` 以绝对时间、节拍和命中情况驱动球灯、星灯、窗帘、藤叶、窗外与扬声器。减少动态效果时复原参考状态。

单图推断只覆盖正面有限视角，建议以相机前方 5.8 为焦点，左右位移不超过 0.16，上下不超过 0.08。偏移到边缘时，窗框和器材的遮挡交界可能出现细窄的补色线。没有推断整间练习室的背面。
