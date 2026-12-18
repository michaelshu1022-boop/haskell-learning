"""Shared visual design tokens and zero-LaTeX helpers for Haskell Manim scenes.

Matches the web application's Warm Editorial Paper aesthetic:
  - Background: #F7F5F0
  - Primary Ink: #181A1F
  - Deep Botanical Teal Accent: #1E5A50
  - Semantic Warn / Ok / Info: #A85722 / #266A4A / #2D5A88

NEVER uses Tex / MathTex (no LaTeX required on host). Uses Pango Text / MarkupText
with installed system fonts (Noto Sans CJK SC + JetBrains Mono).
"""

from manim import (
    DOWN,
    LEFT,
    RIGHT,
    UP,
    Line,
    RoundedRectangle,
    Text,
    VGroup,
    config,
)

# Palette tokens (1:1 match with src/styles/tokens.css)
BG_CANVAS = "#F7F5F0"
BG_SURFACE = "#FFFFFF"
BG_ELEVATED = "#EFECE5"
BG_CODE = "#1B1E24"

INK_PRIMARY = "#181A1F"
INK_SECONDARY = "#525866"
INK_MUTED = "#7C8290"
INK_CODE = "#E6EAF0"

BORDER_SUBTLE = "#D8D4CB"
BORDER_STRONG = "#AEAAA0"

ACCENT = "#1E5A50"
ACCENT_SOFT = "#E3EFEA"

WARN = "#A85722"
WARN_SOFT = "#F6E7DC"

OK = "#266A4A"
OK_SOFT = "#E2F0E8"

INFO = "#2D5A88"
INFO_SOFT = "#E3EDF5"

# System fonts verified via fc-list
FONT_SANS = "Noto Sans CJK SC"
FONT_MONO = "JetBrains Mono"


# Ensure background is warm editorial paper at import time
config.background_color = BG_CANVAS


def configure_editorial_canvas(scene=None) -> None:
    """Apply shared editorial background color to both global config and active camera."""
    config.background_color = BG_CANVAS
    if scene is not None:
        scene.camera.background_color = BG_CANVAS


def sans(
    text: str,
    size: float = 24,
    color: str = INK_PRIMARY,
    weight: str = "NORMAL",
) -> Text:
    """Create crisp sans-serif (CJK + Latin) text without LaTeX."""
    return Text(text, font=FONT_SANS, font_size=size, color=color, weight=weight)


def mono(
    text: str,
    size: float = 22,
    color: str = INK_PRIMARY,
    weight: str = "NORMAL",
) -> Text:
    """Create crisp monospace Haskell code text without LaTeX."""
    return Text(text, font=FONT_MONO, font_size=size, color=color, weight=weight)


def make_header(kicker: str, title: str, badge_text: str | None = None) -> VGroup:
    """Editorial top header bar with subtle horizontal rule."""
    kicker_mob = mono(kicker, size=15, color=ACCENT, weight="BOLD")
    title_mob = sans(title, size=28, color=INK_PRIMARY, weight="BOLD")
    left_group = VGroup(kicker_mob, title_mob).arrange(DOWN, aligned_edge=LEFT, buff=0.08)
    left_group.to_corner(UP + LEFT, buff=0.42)

    rule = Line(
        start=[-6.5, 2.52, 0],
        end=[6.5, 2.52, 0],
        color=BORDER_SUBTLE,
        stroke_width=1.6,
    )

    items = [left_group, rule]
    if badge_text:
        badge_label = mono(badge_text, size=16, color=ACCENT, weight="MEDIUM")
        badge_bg = RoundedRectangle(
            corner_radius=0.12,
            width=badge_label.width + 0.42,
            height=badge_label.height + 0.24,
            fill_color=ACCENT_SOFT,
            fill_opacity=1.0,
            stroke_color=ACCENT,
            stroke_width=1.4,
        )
        badge = VGroup(badge_bg, badge_label)
        badge_label.move_to(badge_bg.get_center())
        badge.to_corner(UP + RIGHT, buff=0.45)
        badge.align_to(title_mob, DOWN)
        items.append(badge)

    return VGroup(*items)


def make_caption_bar(text: str, accent_color: str = ACCENT) -> VGroup:
    """Bottom editorial takeaway pill anchored at y = -3.32."""
    label = sans(text, size=19, color=INK_PRIMARY, weight="MEDIUM")
    width = min(max(label.width + 0.72, 6.2), 12.6)
    bg = RoundedRectangle(
        corner_radius=0.14,
        width=width,
        height=0.62,
        fill_color=BG_SURFACE,
        fill_opacity=1.0,
        stroke_color=BORDER_SUBTLE,
        stroke_width=1.5,
    )
    dot = RoundedRectangle(
        corner_radius=0.05,
        width=0.12,
        height=0.34,
        fill_color=accent_color,
        fill_opacity=1.0,
        stroke_width=0,
    )
    dot.move_to(bg.get_left() + RIGHT * 0.28)
    label.next_to(dot, RIGHT, buff=0.2)
    # Re-center pair inside pill if spacious
    inner = VGroup(dot, label)
    inner.move_to(bg.get_center())
    bar = VGroup(bg, inner)
    bar.move_to([0, -3.32, 0])
    return bar


def make_pill(
    text: str,
    fill_color: str = BG_SURFACE,
    stroke_color: str = BORDER_STRONG,
    text_color: str = INK_PRIMARY,
    font_size: float = 20,
    use_mono: bool = True,
    pad_x: float = 0.36,
    pad_y: float = 0.24,
    radius: float = 0.14,
    stroke_width: float = 2.0,
    min_width: float = 0.0,
    min_height: float = 0.0,
) -> VGroup:
    """Create a rounded card/pill with centered label."""
    lbl = (
        mono(text, size=font_size, color=text_color, weight="MEDIUM")
        if use_mono
        else sans(text, size=font_size, color=text_color, weight="MEDIUM")
    )
    w = max(lbl.width + pad_x, min_width)
    h = max(lbl.height + pad_y, min_height)
    rect = RoundedRectangle(
        corner_radius=radius,
        width=w,
        height=h,
        fill_color=fill_color,
        fill_opacity=1.0,
        stroke_color=stroke_color,
        stroke_width=stroke_width,
    )
    lbl.move_to(rect.get_center())
    return VGroup(rect, lbl)
