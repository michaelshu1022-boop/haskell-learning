"""Manim Community scene: Functor / Applicative / Monad Morphism Evolution.

Three acts:
  Act 1: Functor      -- fmap (+3) (Just 5)       -> pure function lifted into context box -> Just 8
  Act 2: Applicative  -- Just (+3) <*> Just 5     -> wrapped function box meets wrapped value box -> Just 8
  Act 3: Monad        -- Just 5 >>= safeHalf      -> value enters Kleisli arrow (a -> m b), showing why
                                                     fmap creates double-box Just (Just 2.5) and how
                                                     join flattens it into single-layer Just 2.5

Render (720p30):
  manim -qm manim_scenes/functor_applicative_monad.py FunctorApplicativeMonadScene
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from manim import (
    DOWN,
    LEFT,
    RIGHT,
    UP,
    ArcBetweenPoints,
    Arrow,
    Create,
    DashedVMobject,
    FadeIn,
    FadeOut,
    FadeTransform,
    Indicate,
    MoveAlongPath,
    ReplacementTransform,
    RoundedRectangle,
    Scene,
    VGroup,
)
from theme import (
    ACCENT,
    ACCENT_SOFT,
    BG_ELEVATED,
    BG_SURFACE,
    BORDER_STRONG,
    INFO,
    INFO_SOFT,
    INK_MUTED,
    INK_PRIMARY,
    INK_SECONDARY,
    OK,
    OK_SOFT,
    WARN,
    WARN_SOFT,
    configure_editorial_canvas,
    make_caption_bar,
    make_header,
    make_pill,
    mono,
    sans,
)


def make_context_box(
    wrapper_label: str,
    inner_text: str,
    width: float = 2.65,
    height: float = 1.65,
    stroke_color: str = ACCENT,
    fill_color: str = BG_SURFACE,
    inner_fill: str = ACCENT_SOFT,
    inner_stroke: str = ACCENT,
    inner_color: str = INK_PRIMARY,
) -> VGroup:
    """Create a labeled Context Box (e.g. Just [ 5 ]) with crisp inner tile."""
    outer = RoundedRectangle(
        corner_radius=0.18,
        width=width,
        height=height,
        fill_color=fill_color,
        fill_opacity=1.0,
        stroke_color=stroke_color,
        stroke_width=2.4,
    )
    tag = mono(wrapper_label, size=15, color=stroke_color, weight="BOLD")
    tag.move_to(outer.get_top() + DOWN * 0.28)

    inner_tile = make_pill(
        inner_text,
        fill_color=inner_fill,
        stroke_color=inner_stroke,
        text_color=inner_color,
        font_size=24,
        pad_x=0.45,
        pad_y=0.24,
        radius=0.12,
        stroke_width=1.8,
        min_width=1.45,
    )
    inner_tile.move_to(outer.get_center() + DOWN * 0.16)
    return VGroup(outer, tag, inner_tile)


class FunctorApplicativeMonadScene(Scene):
    def construct(self) -> None:
        configure_editorial_canvas(self)

        header = make_header(
            "TYPECLASS HIERARCHY · MORPHISMS",
            "Functor · Applicative · Monad 态射演化",
            "fmap -> (<*>) -> (>>=)",
        )
        self.play(FadeIn(header, shift=DOWN * 0.12), run_time=0.5)

        # =====================================================================
        # ACT 1: Functor — fmap (+3) (Just 5) ==> Just 8 (~5.2s)
        # =====================================================================
        act1_pill = make_pill("ACT 1 · Functor", ACCENT_SOFT, ACCENT, ACCENT, 17, pad_x=0.34, pad_y=0.16)
        act1_sig = mono("fmap :: (a -> b) -> f a -> f b", size=18, color=INK_SECONDARY)
        act1_bar = VGroup(act1_pill, act1_sig).arrange(RIGHT, buff=0.35)
        act1_bar.move_to([0, 2.0, 0])

        cap1 = make_caption_bar("Functor 将纯函数 (+3) 提升进入上下文盒内部运算，保持外层容器不变", ACCENT)

        box_in = make_context_box("Just", "5", width=2.7, height=1.75)
        box_in.move_to([-3.9, -0.35, 0])

        fn_pill = make_pill("(+3)", INFO_SOFT, INFO, INFO, 22, pad_x=0.42, pad_y=0.22, min_width=1.35)
        fn_pill.move_to([0.0, 0.95, 0])
        fn_type = mono("a -> b", size=14, color=INFO).next_to(fn_pill, UP, buff=0.12)

        op_badge1 = make_pill("fmap", ACCENT, ACCENT, BG_SURFACE, 20, pad_x=0.45, pad_y=0.24)
        op_badge1.move_to([0.0, -0.35, 0])

        arr1_l = Arrow(box_in.get_right(), op_badge1.get_left(), buff=0.14, color=ACCENT, stroke_width=2.4, tip_length=0.18)

        box_out = make_context_box("Just", "8", width=2.7, height=1.75, stroke_color=OK, inner_fill=OK_SOFT, inner_stroke=OK, inner_color=OK)
        box_out.move_to([3.9, -0.35, 0])
        arr1_r = Arrow(op_badge1.get_right(), box_out.get_left(), buff=0.14, color=OK, stroke_width=2.4, tip_length=0.18)

        self.play(
            FadeIn(act1_bar, shift=DOWN * 0.1),
            FadeIn(cap1, shift=UP * 0.1),
            FadeIn(box_in, shift=RIGHT * 0.15),
            FadeIn(VGroup(fn_pill, fn_type), shift=DOWN * 0.15),
            run_time=0.65,
        )

        # Lift (+3) arcing cleanly into the context box via fmap
        self.play(Create(arr1_l), FadeIn(op_badge1, scale=0.9), run_time=0.5)

        lift_arc = ArcBetweenPoints(fn_pill.get_center(), box_in[2].get_top() + UP * 0.25, angle=0.55)
        fn_copy = fn_pill.copy()
        self.play(MoveAlongPath(fn_copy, lift_arc), run_time=0.8)

        mid_tile = make_pill("5 + 3", INFO_SOFT, INFO, INFO, 22, pad_x=0.38, pad_y=0.22, min_width=1.45)
        mid_tile.move_to(box_in[2].get_center())
        self.play(
            FadeOut(fn_copy, scale=0.6),
            ReplacementTransform(box_in[2], mid_tile),
            Indicate(box_in[0], color=ACCENT, scale_factor=1.03),
            run_time=0.65,
        )
        box_in = VGroup(box_in[0], box_in[1], mid_tile)

        self.play(Create(arr1_r), FadeIn(box_out, shift=RIGHT * 0.2), run_time=0.65)
        self.play(Indicate(box_out[0], color=OK_SOFT, scale_factor=1.04), run_time=0.45)
        self.wait(0.6)

        self.play(
            FadeOut(VGroup(act1_bar, cap1, box_in, fn_pill, fn_type, op_badge1, arr1_l, arr1_r, box_out)),
            run_time=0.45,
        )

        # =====================================================================
        # ACT 2: Applicative — Just (+3) <*> Just 5 ==> Just 8 (~5.0s)
        # =====================================================================
        act2_pill = make_pill("ACT 2 · Applicative", INFO_SOFT, INFO, INFO, 17, pad_x=0.34, pad_y=0.16)
        act2_sig = mono("(<*>) :: f (a -> b) -> f a -> f b", size=18, color=INK_SECONDARY)
        act2_bar = VGroup(act2_pill, act2_sig).arrange(RIGHT, buff=0.35)
        act2_bar.move_to([0, 2.0, 0])

        cap2 = make_caption_bar("Applicative 协调两个盒子：包裹的函数 Just (+3) 与包裹的值 Just 5 同步应用", INFO)

        box_fn = make_context_box(
            "Just · f (a -> b)",
            "(+3)",
            width=3.15,
            height=1.48,
            stroke_color=INFO,
            inner_fill=INFO_SOFT,
            inner_stroke=INFO,
            inner_color=INFO,
        )
        box_fn.move_to([-4.05, 0.52, 0])

        box_val = make_context_box(
            "Just · f a",
            "5",
            width=3.15,
            height=1.48,
            stroke_color=ACCENT,
            inner_fill=ACCENT_SOFT,
            inner_stroke=ACCENT,
            inner_color=INK_PRIMARY,
        )
        box_val.move_to([-4.05, -1.28, 0])

        ap_badge = make_pill("<*>", ACCENT, ACCENT, BG_SURFACE, 26, pad_x=0.52, pad_y=0.36, min_width=1.65)
        ap_badge.move_to([0.0, -0.38, 0])

        arr2_top = Arrow(box_fn.get_right(), ap_badge.get_left() + UP * 0.16, buff=0.14, color=INFO, stroke_width=2.3, tip_length=0.16)
        arr2_bot = Arrow(box_val.get_right(), ap_badge.get_left() + DOWN * 0.16, buff=0.14, color=ACCENT, stroke_width=2.3, tip_length=0.16)

        box_res2 = make_context_box(
            "Just · f b",
            "8",
            width=2.95,
            height=1.75,
            stroke_color=OK,
            inner_fill=OK_SOFT,
            inner_stroke=OK,
            inner_color=OK,
        )
        box_res2.move_to([4.05, -0.38, 0])
        arr2_out = Arrow(ap_badge.get_right(), box_res2.get_left(), buff=0.16, color=OK, stroke_width=2.5, tip_length=0.18)

        self.play(
            FadeIn(act2_bar, shift=DOWN * 0.1),
            FadeIn(cap2, shift=UP * 0.1),
            FadeIn(box_fn, shift=RIGHT * 0.18),
            FadeIn(box_val, shift=RIGHT * 0.18),
            run_time=0.65,
        )
        self.play(Create(arr2_top), Create(arr2_bot), FadeIn(ap_badge, scale=0.88), run_time=0.65)

        # Two inner pills glide into <*> to combine
        ghost_fn = box_fn[2].copy()
        ghost_val = box_val[2].copy()
        self.play(
            ghost_fn.animate.scale(0.65).move_to(ap_badge.get_center() + LEFT * 0.2),
            ghost_val.animate.scale(0.65).move_to(ap_badge.get_center() + RIGHT * 0.2),
            run_time=0.75,
        )
        self.play(
            FadeOut(VGroup(ghost_fn, ghost_val)),
            Indicate(ap_badge, color=ACCENT, scale_factor=1.08),
            Create(arr2_out),
            FadeIn(box_res2, shift=RIGHT * 0.18),
            run_time=0.85,
        )
        self.wait(0.75)

        self.play(
            FadeOut(VGroup(act2_bar, cap2, box_fn, box_val, arr2_top, arr2_bot, ap_badge, arr2_out, box_res2)),
            run_time=0.45,
        )

        # =====================================================================
        # ACT 3: Monad — Just 5 >>= safeHalf (Double-Box Trap + join Flatten) (~7.8s)
        # =====================================================================
        act3_pill = make_pill("ACT 3 · Monad", WARN_SOFT, WARN, WARN, 17, pad_x=0.34, pad_y=0.16)
        act3_sig = mono("(>>=) :: m a -> (a -> m b) -> m b", size=18, color=INK_SECONDARY)
        act3_bar = VGroup(act3_pill, act3_sig).arrange(RIGHT, buff=0.35)
        act3_bar.move_to([0, 2.0, 0])

        cap3a = make_caption_bar("Kleisli 箭头 safeHalf :: Double -> Maybe Double 自带一层盒子，直接 fmap 会双层嵌套！", WARN)

        m_in = make_context_box("Just", "5", width=2.25, height=1.55)
        m_in.move_to([-4.9, -0.25, 0])

        kleisli = make_pill("fmap safeHalf", WARN_SOFT, WARN, WARN, 18, pad_x=0.35, pad_y=0.22, min_width=2.5)
        kleisli.move_to([-1.55, -0.25, 0])
        kleisli_sub = mono("a -> Maybe b", size=14, color=INK_MUTED).next_to(kleisli, DOWN, buff=0.14)

        arr3_1 = Arrow(m_in.get_right(), kleisli.get_left(), buff=0.12, color=WARN, stroke_width=2.3, tip_length=0.16)

        # Double-boxed Maybe (Maybe Double): outer dashed amber frame around inner Just 2.5
        inner_just = make_context_box(
            "Just",
            "2.5",
            width=2.45,
            height=1.36,
            stroke_color=OK,
            inner_fill=OK_SOFT,
            inner_stroke=OK,
            inner_color=OK,
        )
        outer_bg = RoundedRectangle(
            corner_radius=0.22,
            width=3.65,
            height=2.35,
            fill_color=WARN_SOFT,
            fill_opacity=1.0,
            stroke_width=0,
        )
        outer_dash = DashedVMobject(
            RoundedRectangle(
                corner_radius=0.22,
                width=3.65,
                height=2.35,
                fill_opacity=0,
                stroke_color=WARN,
                stroke_width=2.8,
            ),
            num_dashes=28,
        )
        outer_tag = mono("外层 Just ( ... )", size=15, color=WARN, weight="BOLD")
        outer_tag.move_to(outer_bg.get_top() + DOWN * 0.28)
        inner_just.move_to(outer_bg.get_center() + DOWN * 0.22)
        double_box = VGroup(outer_bg, outer_dash, outer_tag, inner_just)
        double_box.move_to([2.95, -0.25, 0])

        trap_lbl = sans("Maybe (Maybe Double) 双层嵌套!", size=15, color=WARN, weight="BOLD")
        trap_lbl.next_to(double_box, DOWN, buff=0.16)

        arr3_2 = Arrow(kleisli.get_right(), double_box.get_left(), buff=0.14, color=WARN, stroke_width=2.3, tip_length=0.16)

        self.play(
            FadeIn(act3_bar, shift=DOWN * 0.1),
            FadeIn(cap3a, shift=UP * 0.1),
            FadeIn(m_in, shift=RIGHT * 0.15),
            run_time=0.6,
        )
        self.play(Create(arr3_1), FadeIn(VGroup(kleisli, kleisli_sub)), run_time=0.55)
        self.play(
            Create(arr3_2),
            FadeIn(double_box, scale=0.94),
            FadeIn(trap_lbl),
            run_time=0.75,
        )
        self.play(Indicate(outer_dash, color=WARN, scale_factor=1.05), run_time=0.45)
        self.wait(0.6)

        # Now apply join / >>= to dissolve outer amber box and flatten!
        bind_pill = make_pill(">>= safeHalf", ACCENT, ACCENT, BG_SURFACE, 18, pad_x=0.35, pad_y=0.22, min_width=2.5)
        bind_pill.move_to(kleisli.get_center())
        join_sub = mono("= join . fmap safeHalf", size=14, color=ACCENT, weight="BOLD").next_to(bind_pill, DOWN, buff=0.14)

        cap3b = make_caption_bar("Monad (>>=) = join (fmap f m) —— join 压平双层外盒，始终保持单层 m b", OK)

        join_badge = make_pill("join 展平!", OK, OK, BG_SURFACE, 17, use_mono=False, pad_x=0.32, pad_y=0.16)
        join_badge.next_to(double_box, UP, buff=0.15)

        self.play(
            FadeTransform(kleisli, bind_pill),
            FadeTransform(kleisli_sub, join_sub),
            FadeTransform(cap3a, cap3b),
            arr3_1.animate.set_color(ACCENT),
            arr3_2.animate.set_color(OK),
            FadeIn(join_badge, shift=DOWN * 0.12),
            run_time=0.75,
        )

        # Outer amber wrapper shrinks/dissolves while inner Just 2.5 expands cleanly
        single_box = make_context_box(
            "Just · 单层 Maybe",
            "2.5",
            width=3.15,
            height=1.78,
            stroke_color=OK,
            fill_color=BG_SURFACE,
            inner_fill=OK_SOFT,
            inner_stroke=OK,
            inner_color=OK,
        )
        single_box.move_to(double_box.get_center())
        ok_lbl = mono("m >>= f  ==  join (fmap f m)", size=16, color=OK, weight="BOLD")
        ok_lbl.next_to(single_box, DOWN, buff=0.22)

        self.play(
            FadeOut(VGroup(outer_bg, outer_dash, outer_tag, join_badge), scale=0.72),
            ReplacementTransform(inner_just, single_box),
            ReplacementTransform(trap_lbl, ok_lbl),
            run_time=1.05,
        )
        self.play(Indicate(single_box, color=OK, scale_factor=1.04), run_time=0.55)
        self.wait(1.15)
