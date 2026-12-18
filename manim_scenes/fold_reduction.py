"""Manim Community scene: Fold Reduction Trees & Thunk Space Evolution.

Visualizes:
  Act 1: foldl (+) 0 [1, 2, 3]  -- builds a left-nested Thunk stack O(n) before collapsing
  Act 2: foldl' (+) 0 [1, 2, 3] -- forces WHNF at each step via seq in O(1) space
  Act 3: foldr (:) [] [1, 2, 3] -- constructs right-nested lazy structure from outside in

Render (720p30):
  manim -qm manim_scenes/fold_reduction.py FoldReductionScene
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
    Arrow,
    Create,
    DashedVMobject,
    FadeIn,
    FadeOut,
    FadeTransform,
    Indicate,
    LaggedStart,
    Line,
    ReplacementTransform,
    RoundedRectangle,
    Scene,
    VGroup,
    Write,
)
from theme import (
    ACCENT,
    ACCENT_SOFT,
    BG_ELEVATED,
    BG_SURFACE,
    BORDER_STRONG,
    BORDER_SUBTLE,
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


def make_dashed_card(
    tag: str,
    expr: str,
    width: float,
    height: float = 1.08,
    stroke_color: str = WARN,
    fill_color: str = BG_SURFACE,
) -> VGroup:
    """Create a dashed-border Thunk card with small tag and monospace expression."""
    tag_mob = mono(tag, size=14, color=stroke_color, weight="BOLD")
    expr_mob = mono(expr, size=20, color=INK_PRIMARY, weight="MEDIUM")
    text_group = VGroup(tag_mob, expr_mob).arrange(DOWN, buff=0.1)
    box_width = max(width, text_group.width + 0.56)
    box_height = max(height, text_group.height + 0.34)
    base = RoundedRectangle(
        corner_radius=0.14,
        width=box_width,
        height=box_height,
        fill_color=fill_color,
        fill_opacity=1.0,
        stroke_width=0,
    )
    border = DashedVMobject(
        RoundedRectangle(
            corner_radius=0.14,
            width=box_width,
            height=box_height,
            fill_opacity=0,
            stroke_color=stroke_color,
            stroke_width=2.2,
        ),
        num_dashes=26,
    )
    text_group.move_to(base.get_center())
    return VGroup(base, border, text_group)


def make_heap_meter(level: int, max_level: int = 3, mode: str = "warn") -> VGroup:
    """Right-side compact Heap Space Gauge showing O(n) vs O(1) slots."""
    color = WARN if mode == "warn" else (OK if mode == "ok" else INFO)
    soft = WARN_SOFT if mode == "warn" else (OK_SOFT if mode == "ok" else INFO_SOFT)

    panel = RoundedRectangle(
        corner_radius=0.16,
        width=2.55,
        height=3.65,
        fill_color=BG_SURFACE,
        fill_opacity=1.0,
        stroke_color=BORDER_SUBTLE,
        stroke_width=1.6,
    )
    heading = mono("HEAP SPACE", size=14, color=INK_MUTED, weight="BOLD")
    heading.move_to(panel.get_top() + DOWN * 0.34)

    slots = VGroup()
    for i in range(max_level):
        filled = i < level
        slot = RoundedRectangle(
            corner_radius=0.1,
            width=1.95,
            height=0.58,
            fill_color=soft if filled else BG_ELEVATED,
            fill_opacity=1.0,
            stroke_color=color if filled else BORDER_SUBTLE,
            stroke_width=2.0 if filled else 1.2,
        )
        label_txt = (
            f"Thunk #{i + 1}"
            if (filled and mode == "warn")
            else ("WHNF 1 slot" if (filled and mode == "ok") else ("Lazy tail" if filled else "空槽位"))
        )
        lbl = (
            mono(label_txt, size=14, color=color if filled else INK_MUTED, weight="BOLD")
            if filled
            else sans(label_txt, size=14, color=INK_MUTED)
        )
        lbl.move_to(slot.get_center())
        slots.add(VGroup(slot, lbl))

    # Stack grows from bottom to top
    slots.arrange(UP, buff=0.18)
    slots.move_to(panel.get_center() + DOWN * 0.04)

    footer_txt = (
        f"深度 {level} · O(n)"
        if mode == "warn"
        else ("恒定 1 · O(1)" if mode == "ok" else "按需展开 · 流式")
    )
    footer = sans(footer_txt, size=15, color=color, weight="BOLD")
    footer.move_to(panel.get_bottom() + UP * 0.36)

    return VGroup(panel, heading, slots, footer)


class FoldReductionScene(Scene):
    def construct(self) -> None:
        configure_editorial_canvas(self)

        # Persistent Editorial Header
        header = make_header(
            "HASKELL EVALUATION · FOLD",
            "Fold 归约树与 Thunk 空间演化",
            "foldl vs foldl' vs foldr",
        )
        self.play(FadeIn(header, shift=DOWN * 0.12), run_time=0.5)

        # =====================================================================
        # ACT 1: foldl (+) 0 [1, 2, 3] — Thunk Pileup & Late Collapse (~6.4s)
        # =====================================================================
        act1_tag = make_pill(
            "ACT 1 · foldl (+) 0 [1, 2, 3]",
            fill_color=WARN_SOFT,
            stroke_color=WARN,
            text_color=WARN,
            font_size=18,
            pad_x=0.38,
            pad_y=0.2,
        )
        act1_tag.move_to([-3.65, 2.02, 0])

        queue_label = sans("剩余列表:", size=17, color=INK_SECONDARY)
        queue_pill = make_pill("[1, 2, 3]", BG_ELEVATED, BORDER_STRONG, INK_PRIMARY, 18, pad_x=0.32, pad_y=0.16)
        queue_group = VGroup(queue_label, queue_pill).arrange(RIGHT, buff=0.18)
        queue_group.move_to([0.9, 2.02, 0])

        meter = make_heap_meter(0, mode="warn")
        meter.move_to([5.15, -0.35, 0])

        caption = make_caption_bar("foldl 惰性遍历列表，每一步都在堆上叠加未求值的 Thunk 闭包", WARN)

        self.play(
            FadeIn(act1_tag, shift=RIGHT * 0.15),
            FadeIn(queue_group),
            FadeIn(meter, shift=LEFT * 0.15),
            FadeIn(caption, shift=UP * 0.1),
            run_time=0.55,
        )

        # Build 3 nested Thunks across left-center stage (x in [-6.1, 3.5])
        t1 = make_dashed_card("Thunk #1", "(0 + 1)", width=2.25)
        t1.move_to([-4.9, 0.35, 0])

        t2 = make_dashed_card("Thunk #2", "((0 + 1) + 2)", width=2.95)
        t2.move_to([-1.6, 0.35, 0])

        t3 = make_dashed_card("Thunk #3", "(((0 + 1) + 2) + 3)", width=3.55, fill_color=WARN_SOFT)
        t3.move_to([1.95, -1.25, 0])

        arr12 = Arrow(t1.get_right(), t2.get_left(), buff=0.1, color=WARN, stroke_width=2.4, tip_length=0.18)
        arr23 = Arrow(
            t2.get_bottom() + RIGHT * 0.4,
            t3.get_top() + LEFT * 0.5,
            buff=0.12,
            color=WARN,
            stroke_width=2.4,
            tip_length=0.18,
        )

        # Step 1 -> Thunk #1
        q1 = make_pill("[2, 3]", BG_ELEVATED, BORDER_STRONG, INK_PRIMARY, 18, pad_x=0.32, pad_y=0.16).move_to(queue_pill)
        m1 = make_heap_meter(1, mode="warn").move_to(meter)
        self.play(
            FadeIn(t1, shift=UP * 0.18),
            ReplacementTransform(queue_pill, q1),
            ReplacementTransform(meter, m1),
            run_time=0.65,
        )
        queue_pill, meter = q1, m1

        # Step 2 -> Thunk #2
        q2 = make_pill("[3]", BG_ELEVATED, BORDER_STRONG, INK_PRIMARY, 18, pad_x=0.32, pad_y=0.16).move_to(queue_pill)
        m2 = make_heap_meter(2, mode="warn").move_to(meter)
        self.play(
            Create(arr12),
            FadeIn(t2, shift=UP * 0.18),
            ReplacementTransform(queue_pill, q2),
            ReplacementTransform(meter, m2),
            run_time=0.65,
        )
        queue_pill, meter = q2, m2

        # Step 3 -> Thunk #3 (peak pileup)
        q3 = make_pill("[] (耗尽)", BG_ELEVATED, WARN, WARN, 17, pad_x=0.32, pad_y=0.16).move_to(queue_pill)
        m3 = make_heap_meter(3, mode="warn").move_to(meter)
        self.play(
            Create(arr23),
            FadeIn(t3, shift=UP * 0.18),
            ReplacementTransform(queue_pill, q3),
            ReplacementTransform(meter, m3),
            run_time=0.65,
        )
        queue_pill, meter = q3, m3

        # Emphasize Thunk chain collapse
        warn_note = sans("列表末尾才从内向外强行坍缩求值！", size=18, color=WARN, weight="BOLD")
        warn_note.move_to([-3.35, -1.25, 0])
        self.play(FadeIn(warn_note, shift=RIGHT * 0.1), Indicate(t3, color=WARN, scale_factor=1.04), run_time=0.65)
        self.wait(0.25)

        # Collapse Thunk chain into final value 6
        collapse_steps = make_pill(
            "((0+1)+2)+3  ->  (1+2)+3  ->  3+3  ->  6",
            fill_color=OK_SOFT,
            stroke_color=OK,
            text_color=OK,
            font_size=19,
            pad_x=0.45,
            pad_y=0.28,
        )
        collapse_steps.move_to([-1.35, -0.35, 0])
        act1_nodes = VGroup(t1, t2, t3, arr12, arr23, warn_note)
        self.play(ReplacementTransform(act1_nodes, collapse_steps), run_time=0.85)
        self.wait(0.55)

        # Clear Act 1
        self.play(
            FadeOut(VGroup(act1_tag, queue_label, queue_pill, collapse_steps, meter, caption)),
            run_time=0.4,
        )

        # =====================================================================
        # ACT 2: foldl' (+) 0 [1, 2, 3] — Strict O(1) WHNF (~4.8s)
        # =====================================================================
        act2_tag = make_pill(
            "ACT 2 · foldl' (+) 0 [1, 2, 3]",
            fill_color=OK_SOFT,
            stroke_color=OK,
            text_color=OK,
            font_size=18,
            pad_x=0.38,
            pad_y=0.2,
        )
        act2_tag.move_to([-3.55, 2.02, 0])

        seq_badge = make_pill(
            "Data.List.foldl' · 每步 seq 强制 WHNF",
            fill_color=ACCENT_SOFT,
            stroke_color=ACCENT,
            text_color=ACCENT,
            font_size=16,
            use_mono=False,
            pad_x=0.36,
            pad_y=0.18,
        )
        seq_badge.move_to([1.25, 2.02, 0])

        meter2 = make_heap_meter(1, mode="ok")
        meter2.move_to([5.15, -0.35, 0])

        caption2 = make_caption_bar("foldl' 在递归前用 seq 立即计算累加器，堆空间恒定 O(1)", OK)

        self.play(
            FadeIn(act2_tag, shift=RIGHT * 0.15),
            FadeIn(seq_badge),
            FadeIn(meter2, shift=LEFT * 0.15),
            FadeIn(caption2, shift=UP * 0.1),
            run_time=0.5,
        )

        # Four step cells showing strict progression: 0 -> 1 -> 3 -> 6
        s0 = make_pill("acc = 0", BG_SURFACE, OK, OK, 19, pad_x=0.3, pad_y=0.28, min_width=1.68)
        s1 = make_pill("acc' = 1", OK_SOFT, OK, OK, 19, pad_x=0.3, pad_y=0.28, min_width=1.68)
        s2 = make_pill("acc' = 3", OK_SOFT, OK, OK, 19, pad_x=0.3, pad_y=0.28, min_width=1.68)
        s3 = make_pill("WHNF: 6", ACCENT, ACCENT, BG_SURFACE, 19, pad_x=0.3, pad_y=0.28, min_width=1.76)

        strict_row = VGroup(s0, s1, s2, s3).arrange(RIGHT, buff=0.66)
        strict_row.move_to([-1.35, 0.05, 0])

        a01 = Arrow(s0.get_right(), s1.get_left(), buff=0.07, color=ACCENT, stroke_width=2.4, tip_length=0.15)
        a12 = Arrow(s1.get_right(), s2.get_left(), buff=0.07, color=ACCENT, stroke_width=2.4, tip_length=0.15)
        a23 = Arrow(s2.get_right(), s3.get_left(), buff=0.07, color=ACCENT, stroke_width=2.4, tip_length=0.15)

        op1 = mono("+1 · seq", size=14, color=OK, weight="BOLD").move_to(a01.get_center() + UP * 0.62)
        op2 = mono("+2 · seq", size=14, color=OK, weight="BOLD").move_to(a12.get_center() + UP * 0.62)
        op3 = mono("+3 · seq", size=14, color=OK, weight="BOLD").move_to(a23.get_center() + UP * 0.62)

        sub_note2 = sans("旧累加器立即释放，永远只保留 1 个已求值数值槽位", size=18, color=INK_SECONDARY)
        sub_note2.move_to([-1.35, -1.25, 0])

        self.play(FadeIn(s0, shift=UP * 0.12), FadeIn(sub_note2), run_time=0.45)
        self.play(Create(a01), FadeIn(op1), FadeIn(s1, shift=RIGHT * 0.15), run_time=0.6)
        self.play(Create(a12), FadeIn(op2), FadeIn(s2, shift=RIGHT * 0.15), run_time=0.6)
        self.play(Create(a23), FadeIn(op3), FadeIn(s3, shift=RIGHT * 0.15), run_time=0.6)
        self.play(Indicate(s3[0], color=OK, scale_factor=1.06), run_time=0.45)
        self.wait(0.65)

        self.play(
            FadeOut(VGroup(act2_tag, seq_badge, strict_row, a01, a12, a23, op1, op2, op3, sub_note2, meter2, caption2)),
            run_time=0.4,
        )

        # =====================================================================
        # ACT 3: foldr (:) [] [1, 2, 3] — Right-Nested Lazy Stream (~4.8s)
        # =====================================================================
        act3_tag = make_pill(
            "ACT 3 · foldr (:) [] [1, 2, 3]",
            fill_color=INFO_SOFT,
            stroke_color=INFO,
            text_color=INFO,
            font_size=18,
            pad_x=0.38,
            pad_y=0.2,
        )
        act3_tag.move_to([-3.5, 2.02, 0])

        lazy_badge = make_pill(
            "从外向内构造 · 支持无限列表 [1..] 与短路",
            fill_color=ACCENT_SOFT,
            stroke_color=ACCENT,
            text_color=ACCENT,
            font_size=16,
            use_mono=False,
            pad_x=0.36,
            pad_y=0.18,
        )
        lazy_badge.move_to([1.3, 2.02, 0])

        meter3 = make_heap_meter(1, mode="info")
        meter3.move_to([5.15, -0.35, 0])

        caption3 = make_caption_bar("foldr 立刻暴露外层构造子 (:) —— 调用方只需 take 1 即可流式消费", INFO)

        self.play(
            FadeIn(act3_tag, shift=RIGHT * 0.15),
            FadeIn(lazy_badge),
            FadeIn(meter3, shift=LEFT * 0.15),
            FadeIn(caption3, shift=UP * 0.1),
            run_time=0.5,
        )

        # Outside-in cons cells
        c1 = make_pill("1 :", ACCENT, ACCENT, BG_SURFACE, 22, pad_x=0.42, pad_y=0.3, min_width=1.45)
        c2 = make_pill("2 :", ACCENT_SOFT, ACCENT, ACCENT, 22, pad_x=0.42, pad_y=0.3, min_width=1.45)
        c3 = make_pill("3 :", INFO_SOFT, INFO, INFO, 22, pad_x=0.42, pad_y=0.3, min_width=1.45)
        cnil = make_pill("[]", BG_SURFACE, BORDER_STRONG, INK_PRIMARY, 22, pad_x=0.4, pad_y=0.3, min_width=1.15)

        tail1 = make_dashed_card("Lazy Tail", "foldr (:) [] [2,3]", width=3.0, height=0.92, stroke_color=INFO)
        tail2 = make_dashed_card("Lazy Tail", "foldr (:) [] [3]", width=2.8, height=0.92, stroke_color=INFO)

        c1.move_to([-5.0, 0.35, 0])
        tail1.move_to([-1.8, 0.35, 0])
        r_arr1 = Arrow(c1.get_right(), tail1.get_left(), buff=0.1, color=ACCENT, stroke_width=2.4, tip_length=0.16)

        whnf_tag = sans("立即可见 WHNF!", size=15, color=ACCENT, weight="BOLD").next_to(c1, UP, buff=0.18)

        self.play(FadeIn(c1, shift=DOWN * 0.12), FadeIn(whnf_tag), Create(r_arr1), FadeIn(tail1), run_time=0.7)

        # Unfold tail1 -> c2 + tail2
        c2.move_to([-2.55, 0.35, 0])
        tail2.move_to([0.65, 0.35, 0])
        r_arr1_b = Arrow(c1.get_right(), c2.get_left(), buff=0.1, color=ACCENT, stroke_width=2.4, tip_length=0.16)
        r_arr2 = Arrow(c2.get_right(), tail2.get_left(), buff=0.1, color=INFO, stroke_width=2.4, tip_length=0.16)

        self.play(
            ReplacementTransform(r_arr1, r_arr1_b),
            ReplacementTransform(tail1, VGroup(c2, r_arr2, tail2)),
            run_time=0.75,
        )

        # Unfold tail2 -> c3 -> []
        c3.move_to([-0.15, 0.35, 0])
        cnil.move_to([2.25, 0.35, 0])
        r_arr2_b = Arrow(c2.get_right(), c3.get_left(), buff=0.1, color=ACCENT, stroke_width=2.4, tip_length=0.16)
        r_arr3 = Arrow(c3.get_right(), cnil.get_left(), buff=0.1, color=INFO, stroke_width=2.4, tip_length=0.16)

        self.play(
            ReplacementTransform(r_arr2, r_arr2_b),
            ReplacementTransform(tail2, VGroup(c3, r_arr3, cnil)),
            run_time=0.75,
        )

        # Final 3-badge comparison strip
        sum1 = make_pill("foldl: O(n) Thunk 堆积", WARN_SOFT, WARN, WARN, 16, use_mono=False, pad_x=0.3, pad_y=0.18)
        sum2 = make_pill("foldl': O(1) 严格数值归约", OK_SOFT, OK, OK, 16, use_mono=False, pad_x=0.3, pad_y=0.18)
        sum3 = make_pill("foldr: 惰性结构构造与短路", INFO_SOFT, INFO, INFO, 16, use_mono=False, pad_x=0.3, pad_y=0.18)
        summary_row = VGroup(sum1, sum2, sum3).arrange(RIGHT, buff=0.28)
        summary_row.move_to([-1.35, -1.45, 0])

        self.play(LaggedStart(*(FadeIn(s, shift=UP * 0.14) for s in summary_row), lag_ratio=0.18), run_time=0.9)
        self.wait(1.1)
