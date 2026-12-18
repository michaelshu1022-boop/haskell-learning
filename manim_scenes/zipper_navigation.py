"""Manim Community scene: Binary Tree Zipper Navigation & Breadcrumbs Stack.

Visualizes:
  1. Initial binary tree with teal Focus frame on Root (8) and empty Breadcrumbs []
  2. goLeft  -- focus descends to subtree (3), detaching ancestor 8 & sibling subtree (10) into LeftCrumb
  3. goRight -- focus descends to leaf (6), detaching ancestor 3 & sibling leaf (1) into RightCrumb
  4. O(1) immutable update (6 -> 99) at focus
  5. goUp x2 -- pops crumbs from Breadcrumbs stack to reconstruct the tree with structural sharing

Render (720p30):
  manim -qm manim_scenes/zipper_navigation.py ZipperNavigationScene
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
    Circle,
    FadeIn,
    FadeOut,
    FadeTransform,
    Indicate,
    Line,
    ReplacementTransform,
    RoundedRectangle,
    Scene,
    UpdateFromAlphaFunc,
    VGroup,
    smooth,
)
from theme import (
    ACCENT,
    ACCENT_SOFT,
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
    configure_editorial_canvas,
    make_caption_bar,
    make_header,
    make_pill,
    mono,
)


def make_tree_node(
    label: str,
    pos: list[float],
    radius: float = 0.36,
    fill_color: str = BG_SURFACE,
    stroke_color: str = BORDER_STRONG,
    text_color: str = INK_PRIMARY,
) -> VGroup:
    circle = Circle(
        radius=radius,
        fill_color=fill_color,
        fill_opacity=1.0,
        stroke_color=stroke_color,
        stroke_width=2.3,
    )
    txt = mono(label, size=20, color=text_color, weight="BOLD")
    grp = VGroup(circle, txt)
    grp.move_to(pos)
    grp.set_z_index(5)
    return grp


def make_tree_edge(p_start: list[float], p_end: list[float], buff: float = 0.37) -> Line:
    edge = Line(p_start, p_end, buff=buff, color=BORDER_STRONG, stroke_width=2.2)
    edge.set_z_index(2)
    return edge


def make_crumb_card(title: str, detail: str, accent: str, soft: str) -> VGroup:
    rect = RoundedRectangle(
        corner_radius=0.13,
        width=4.35,
        height=0.92,
        fill_color=soft,
        fill_opacity=1.0,
        stroke_color=accent,
        stroke_width=2.0,
    )
    t1 = mono(title, size=17, color=accent, weight="BOLD")
    t2 = mono(detail, size=15, color=INK_SECONDARY)
    txt = VGroup(t1, t2).arrange(DOWN, aligned_edge=LEFT, buff=0.07)
    txt.move_to(rect.get_center())
    card = VGroup(rect, txt)
    card.set_z_index(6)
    return card


def make_arc_flight(
    mob: VGroup,
    arc: ArcBetweenPoints,
    start_scale: float,
    end_scale: float,
    fade_mode: str = "in",
) -> UpdateFromAlphaFunc:
    """Fly a crumb card along an arc while smoothly interpolating scale and opacity.

    Drives position, scale, and opacity inside a single UpdateFromAlphaFunc so
    Manim never runs conflicting Transform / MoveAlongPath animations on the same
    mobject. Scales from an immutable full-size snapshot to avoid compounding.
    """
    base = mob.copy()
    z_idx = mob.z_index

    def _opacity(alpha: float) -> float:
        if fade_mode == "in":
            return min(1.0, 0.25 + (alpha / 0.35) * 0.75)
        if fade_mode == "out":
            return 1.0 if alpha < 0.55 else max(0.0, 1.0 - (alpha - 0.55) / 0.45)
        return 1.0

    def _apply(m: VGroup, alpha: float) -> None:
        scale = start_scale + (end_scale - start_scale) * alpha
        target = base.copy()
        target.scale(scale)
        target.move_to(arc.point_from_proportion(alpha))
        target.set_z_index(z_idx)
        m.become(target)
        m.set_z_index(z_idx)
        m.set_opacity(_opacity(alpha))

    _apply(mob, 0.0)
    return UpdateFromAlphaFunc(mob, _apply, rate_func=smooth)


class ZipperNavigationScene(Scene):
    def construct(self) -> None:
        configure_editorial_canvas(self)

        header = make_header(
            "FUNCTIONAL DATA STRUCTURES · ZIPPER",
            "二叉树 Zipper 焦点移动与 Breadcrumbs",
            "goLeft · goRight · goUp",
        )
        self.play(FadeIn(header, shift=DOWN * 0.12), run_time=0.5)

        # Left stage: Binary Tree container (x in [-6.35, 0.85], y in [-2.68, 2.24])
        tree_panel = RoundedRectangle(
            corner_radius=0.18,
            width=7.2,
            height=4.9,
            fill_color=BG_SURFACE,
            fill_opacity=1.0,
            stroke_color=BORDER_SUBTLE,
            stroke_width=1.6,
        )
        tree_panel.move_to([-2.75, -0.22, 0]).set_z_index(0)
        tree_kicker = mono("BINARY TREE · FOCUS VIEW", size=13, color=INK_MUTED, weight="BOLD")
        tree_kicker.move_to([-4.78, 1.94, 0]).set_z_index(6)

        # Right stage: Breadcrumbs Stack container
        stack_panel = RoundedRectangle(
            corner_radius=0.18,
            width=5.15,
            height=4.9,
            fill_color=BG_SURFACE,
            fill_opacity=1.0,
            stroke_color=BORDER_SUBTLE,
            stroke_width=1.6,
        )
        stack_panel.move_to([3.82, -0.22, 0]).set_z_index(0)
        stack_kicker = mono("BREADCRUMBS STACK :: [Crumb Int]", size=13, color=INK_MUTED, weight="BOLD")
        stack_kicker.move_to([3.82, 1.94, 0]).set_z_index(6)
        empty_stack_lbl = mono("[]  (位于根节点)", size=17, color=INK_MUTED)
        empty_stack_lbl.move_to([3.82, -0.25, 0]).set_z_index(4)

        # Node coordinates shifted cleanly below panel header strip (y <= 0.88)
        p8 = [-2.75, 0.82, 0]
        p3 = [-4.35, -0.45, 0]
        p10 = [-1.15, -0.45, 0]
        p1 = [-5.25, -1.82, 0]
        p6 = [-3.45, -1.82, 0]
        p9 = [-1.85, -1.82, 0]
        p14 = [-0.45, -1.82, 0]

        # Shortened edges (never cross node numbers!)
        e_8_3 = make_tree_edge(p8, p3, buff=0.37)
        e_8_10 = make_tree_edge(p8, p10, buff=0.37)
        e_3_1 = make_tree_edge(p3, p1, buff=0.36)
        e_3_6 = make_tree_edge(p3, p6, buff=0.36)
        e_10_9 = make_tree_edge(p10, p9, buff=0.36)
        e_10_14 = make_tree_edge(p10, p14, buff=0.36)
        edges = VGroup(e_8_3, e_8_10, e_3_1, e_3_6, e_10_9, e_10_14)

        # Nodes
        n8 = make_tree_node("8", p8, radius=0.36)
        n3 = make_tree_node("3", p3, radius=0.36)
        n10 = make_tree_node("10", p10, radius=0.36)
        n1 = make_tree_node("1", p1, radius=0.34)
        n6 = make_tree_node("6", p6, radius=0.34)
        n9 = make_tree_node("9", p9, radius=0.34)
        n14 = make_tree_node("14", p14, radius=0.34)
        nodes = VGroup(n8, n3, n10, n1, n6, n9, n14)

        # Teal Focus Frame cleanly below top header strip (top y = 1.38 < 1.94)
        focus_frame = RoundedRectangle(
            corner_radius=0.2,
            width=6.05,
            height=3.65,
            fill_color=ACCENT_SOFT,
            fill_opacity=0.22,
            stroke_color=ACCENT,
            stroke_width=2.6,
        )
        focus_frame.move_to([-2.85, -0.52, 0]).set_z_index(1)
        focus_tag = make_pill("Focus", ACCENT, ACCENT, BG_SURFACE, 13, pad_x=0.22, pad_y=0.09)
        focus_tag.move_to(focus_frame.get_top() + LEFT * 2.35).set_z_index(6)

        action_badge = make_pill("初始焦点: Root 8", ACCENT_SOFT, ACCENT, ACCENT, 15, use_mono=False, pad_x=0.28, pad_y=0.13)
        action_badge.move_to([-0.85, 1.94, 0]).set_z_index(6)

        caption = make_caption_bar("Zipper = (当前子树 Focus, 沿途记录 Breadcrumbs)，初始焦点位于根节点 8", ACCENT)

        self.play(
            FadeIn(VGroup(tree_panel, tree_kicker, stack_panel, stack_kicker, empty_stack_lbl)),
            FadeIn(edges),
            FadeIn(nodes),
            FadeIn(VGroup(focus_frame, focus_tag)),
            FadeIn(action_badge),
            FadeIn(caption, shift=UP * 0.1),
            run_time=0.85,
        )
        self.wait(0.6)

        # =====================================================================
        # STEP 1: goLeft -> focus on subtree 3, push LeftCrumb 8 (Tree 10)
        # =====================================================================
        b_left = make_pill("goLeft · 下潜左子树", INFO_SOFT, INFO, INFO, 15, use_mono=False, pad_x=0.28, pad_y=0.13)
        b_left.move_to(action_badge).set_z_index(6)
        cap_left = make_caption_bar("goLeft: 焦点下潜至子树 3，原根节点 8 与右子树 10 压入 LeftCrumb", INFO)

        focus_left = RoundedRectangle(
            corner_radius=0.18,
            width=2.92,
            height=2.42,
            fill_color=ACCENT_SOFT,
            fill_opacity=0.28,
            stroke_color=ACCENT,
            stroke_width=2.6,
        )
        focus_left.move_to([-4.35, -1.14, 0]).set_z_index(1)
        focus_tag_left = focus_tag.copy().move_to(focus_left.get_top() + LEFT * 0.88).set_z_index(6)

        slot_bottom = [3.82, -1.25, 0]
        slot_top = [3.82, 0.25, 0]

        crumb_left = make_crumb_card("LeftCrumb 8", "right = Node 10 (9) (14)", INFO, INFO_SOFT)
        arc_to_stack1 = ArcBetweenPoints(p8, slot_bottom, angle=-0.35)

        detached_right = VGroup(n8, n10, n9, n14, e_8_3, e_8_10, e_10_9, e_10_14)

        self.play(
            FadeTransform(action_badge, b_left),
            FadeTransform(caption, cap_left),
            ReplacementTransform(focus_frame, focus_left),
            ReplacementTransform(focus_tag, focus_tag_left),
            detached_right.animate.set_opacity(0.30),
            FadeOut(empty_stack_lbl),
            run_time=0.9,
        )
        action_badge, caption, focus_frame, focus_tag = b_left, cap_left, focus_left, focus_tag_left

        self.play(
            make_arc_flight(crumb_left, arc_to_stack1, start_scale=0.42, end_scale=1.0, fade_mode="in"),
            run_time=0.9,
        )
        self.wait(0.55)

        # =====================================================================
        # STEP 2: goRight -> focus on leaf 6, push RightCrumb 3 (Leaf 1)
        # =====================================================================
        b_right = make_pill("goRight · 下潜右叶子 6", ACCENT_SOFT, ACCENT, ACCENT, 15, use_mono=False, pad_x=0.28, pad_y=0.13)
        b_right.move_to(action_badge).set_z_index(6)
        cap_right = make_caption_bar("goRight: 焦点落到叶子 6，父节点 3 与左兄弟 1 压入栈顶 RightCrumb", ACCENT)

        focus_leaf = RoundedRectangle(
            corner_radius=0.18,
            width=1.18,
            height=1.18,
            fill_color=ACCENT_SOFT,
            fill_opacity=0.32,
            stroke_color=ACCENT,
            stroke_width=2.8,
        )
        focus_leaf.move_to(p6).set_z_index(1)
        focus_tag_leaf = focus_tag.copy().move_to(focus_leaf.get_top() + UP * 0.04).set_z_index(6)

        crumb_right = make_crumb_card("RightCrumb 3", "left = Leaf 1", ACCENT, ACCENT_SOFT)
        crumb_right.move_to(slot_top)
        stack_head_lbl = mono("TOP (栈顶)", size=13, color=ACCENT, weight="BOLD").next_to(crumb_right, UP, buff=0.14).set_z_index(6)

        arc_to_stack2 = ArcBetweenPoints(p3, slot_top, angle=-0.3)

        detached_mid = VGroup(n3, n1, e_3_1, e_3_6)

        self.play(
            FadeTransform(action_badge, b_right),
            FadeTransform(caption, cap_right),
            ReplacementTransform(focus_frame, focus_leaf),
            ReplacementTransform(focus_tag, focus_tag_leaf),
            detached_mid.animate.set_opacity(0.30),
            run_time=0.9,
        )
        action_badge, caption, focus_frame, focus_tag = b_right, cap_right, focus_leaf, focus_tag_leaf

        self.play(
            make_arc_flight(crumb_right, arc_to_stack2, start_scale=0.42, end_scale=1.0, fade_mode="in"),
            run_time=0.9,
        )
        self.play(FadeIn(stack_head_lbl, shift=DOWN * 0.08), run_time=0.35)

        # Quick O(1) immutable modification at focus: 6 -> 99
        b_mod = make_pill("modify: 6 -> 99 (O(1))", OK_SOFT, OK, OK, 15, pad_x=0.28, pad_y=0.13)
        b_mod.move_to(action_badge).set_z_index(6)
        n99 = make_tree_node("99", p6, radius=0.36, fill_color=OK_SOFT, stroke_color=OK, text_color=OK)
        self.play(
            FadeTransform(action_badge, b_mod),
            FadeTransform(n6, n99),
            Indicate(focus_frame, color=OK, scale_factor=1.08),
            run_time=0.85,
        )
        action_badge, n6 = b_mod, n99
        self.wait(0.55)

        # =====================================================================
        # STEP 3: goUp x2 -> Pop Breadcrumbs to reconstruct tree immutably
        # =====================================================================
        b_up1 = make_pill("goUp #1 · 弹出 RightCrumb", OK_SOFT, OK, OK, 15, use_mono=False, pad_x=0.28, pad_y=0.13)
        b_up1.move_to(action_badge).set_z_index(6)
        cap_up = make_caption_bar("goUp 沿 Breadcrumbs 逐层回溯重建，未改动兄弟子树直接共享内存", OK)

        focus_back_3 = RoundedRectangle(
            corner_radius=0.18,
            width=2.92,
            height=2.42,
            fill_color=OK_SOFT,
            fill_opacity=0.25,
            stroke_color=OK,
            stroke_width=2.6,
        )
        focus_back_3.move_to([-4.35, -1.14, 0]).set_z_index(1)
        focus_tag_3 = focus_tag.copy().move_to(focus_back_3.get_top() + LEFT * 0.88).set_z_index(6)

        arc_back1 = ArcBetweenPoints(slot_top, p3, angle=0.3)
        self.play(
            FadeTransform(action_badge, b_up1),
            FadeTransform(caption, cap_up),
            FadeOut(stack_head_lbl),
            make_arc_flight(crumb_right, arc_back1, start_scale=1.0, end_scale=0.42, fade_mode="out"),
            run_time=0.95,
        )
        self.remove(crumb_right)
        action_badge, caption = b_up1, cap_up
        detached_mid_rest = VGroup(n3[1], n1, e_3_1, e_3_6)
        self.play(
            detached_mid_rest.animate.set_opacity(1.0),
            n3[0].animate.set_fill(BG_SURFACE, opacity=1.0).set_stroke(OK, width=2.8, opacity=1.0),
            ReplacementTransform(focus_frame, focus_back_3),
            ReplacementTransform(focus_tag, focus_tag_3),
            run_time=0.7,
        )
        focus_frame, focus_tag = focus_back_3, focus_tag_3

        # goUp #2 -> pop LeftCrumb 8, reconstruct full root with shared right subtree
        b_up2 = make_pill("goUp #2 · 无损重建整树", OK_SOFT, OK, OK, 15, use_mono=False, pad_x=0.28, pad_y=0.13)
        b_up2.move_to(action_badge).set_z_index(6)

        focus_root_final = RoundedRectangle(
            corner_radius=0.2,
            width=6.05,
            height=3.65,
            fill_color=OK_SOFT,
            fill_opacity=0.2,
            stroke_color=OK,
            stroke_width=2.6,
        )
        focus_root_final.move_to([-2.85, -0.52, 0]).set_z_index(1)
        focus_tag_final = focus_tag.copy().move_to(focus_root_final.get_top() + LEFT * 2.35).set_z_index(6)

        arc_back2 = ArcBetweenPoints(slot_bottom, p8, angle=0.35)
        self.play(
            FadeTransform(action_badge, b_up2),
            make_arc_flight(crumb_left, arc_back2, start_scale=1.0, end_scale=0.42, fade_mode="out"),
            run_time=0.95,
        )
        self.remove(crumb_left)

        done_stack_lbl = make_pill("[] · 重建完成 (结构共享)", OK_SOFT, OK, OK, 16, use_mono=False, pad_x=0.3, pad_y=0.2)
        done_stack_lbl.move_to([3.82, -0.25, 0]).set_z_index(6)

        detached_right_rest = VGroup(n8[1], n10, n9, n14, e_8_3, e_8_10, e_10_9, e_10_14)
        self.play(
            detached_right_rest.animate.set_opacity(1.0),
            n8[0].animate.set_fill(BG_SURFACE, opacity=1.0).set_stroke(OK, width=2.8, opacity=1.0),
            ReplacementTransform(focus_frame, focus_root_final),
            ReplacementTransform(focus_tag, focus_tag_final),
            FadeIn(done_stack_lbl, shift=UP * 0.12),
            run_time=0.75,
        )
        self.wait(1.3)
