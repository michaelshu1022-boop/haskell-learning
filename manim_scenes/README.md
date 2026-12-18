# Manim Community Haskell 教学动画源码

本目录包含面向「Haskell 交互式学习平台」的三部零 LaTeX（Zero-LaTeX）Manim Community 教学动画脚本，视觉色板严格对齐主站暖纸张编辑部主题（`#F7F5F0` / `#181A1F` / `#1E5A50` / `#A85722` / `#266A4A` / `#2D5A88`），仅使用系统 Pango 字体（`Noto Sans CJK SC` + `JetBrains Mono`）与几何图元渲染，无需安装 TeXLive / LaTeX。

## 场景清单

| 脚本 | 场景类名 | 输出视频 | 内容摘要 |
| --- | --- | --- | --- |
| `fold_reduction.py` | `FoldReductionScene` | `public/animations/fold_reduction.mp4` | 对比 `foldl` Thunk 堆空间堆积、`foldl'` `seq` 严格 `O(1)` 归约，以及 `foldr` 外向内惰性流式构造 |
| `functor_applicative_monad.py` | `FunctorApplicativeMonadScene` | `public/animations/functor_applicative_monad.mp4` | 三幕演进：`fmap (+3) (Just 5)`、`Just (+3) <*> Just 5`、`Just 5 >>= safeHalf` 与 `join` 展平双层 `Maybe` |
| `zipper_navigation.py` | `ZipperNavigationScene` | `public/animations/zipper_navigation.mp4` | 二叉树 Zipper 焦点下潜（`goLeft` / `goRight`）、`Breadcrumbs` 压栈、`O(1)` 不可变修改与 `goUp` 结构共享重建 |

## 本地重新渲染（720p30）

```bash
manim -qm manim_scenes/fold_reduction.py FoldReductionScene
manim -qm manim_scenes/functor_applicative_monad.py FunctorApplicativeMonadScene
manim -qm manim_scenes/zipper_navigation.py ZipperNavigationScene
```

导出面向 Web HTML5 `<video>` 的 `yuv420p + faststart` 封装：

```bash
ffmpeg -y -i input.mp4 -c:v libx264 -pix_fmt yuv420p -crf 22 -movflags +faststart -an public/animations/output.mp4
```
