"""
eMotion Manim Studio Scenes (Manim Community v0.22+)
100% free, open-source mathematical animation scenes supporting 16:9 and 9:16.
"""

from __future__ import annotations

import json
import math
import os
import shutil
from pathlib import Path
from typing import Any

from manim import (
    BLUE_C,
    DOWN,
    LEFT,
    RIGHT,
    UP,
    Axes,
    Arrow,
    Circle,
    Create,
    DashedLine,
    Dot,
    FadeIn,
    FadeOut,
    GrowArrow,
    Line,
    MathTex,
    NumberPlane,
    RoundedRectangle,
    Scene,
    Text,
    Transform,
    ValueTracker,
    VGroup,
    Write,
    always_redraw,
    config,
)

EMOTION_PALETTE = {
    "bg": "#090E1A",
    "surface": "#111827",
    "primary": "#38BDF8",
    "secondary": "#A855F7",
    "emerald": "#22C55E",
    "amber": "#FACC15",
    "coral": "#F43F5E",
    "text": "#F8FAFC",
    "muted": "#94A3B8",
}

EMOTION_ACCENTS = {
    "neutral": "#38BDF8",
    "happy": "#22C55E",
    "excited": "#38BDF8",
    "warm": "#FB923C",
    "curious": "#2DD4BF",
    "sad": "#60A5FA",
    "angry": "#F43F5E",
    "dramatic": "#E11D48",
    "surprised": "#FACC15",
    "thinking": "#A855F7",
    "skeptical": "#FB923C",
    "whisper": "#94A3B8",
    "worried": "#F59E0B",
}


def has_latex_toolchain() -> bool:
    """Return True only if both latex and dvisvgm are available for MathTex."""
    return bool(shutil.which("latex") and shutil.which("dvisvgm"))


def load_studio_props() -> dict[str, Any]:
    raw = os.environ.get("EMOTION_MANIM_PROPS", "").strip()
    if not raw:
        return {}
    if not raw.startswith(("{", "[")) and len(raw) < 1024:
        try:
            p = Path(raw)
            if p.exists() and p.is_file():
                return json.loads(p.read_text(encoding="utf-8"))
        except OSError:
            pass
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {}


def configure_aspect_ratio(ratio: str) -> bool:
    """Configure Manim camera dimensions for 16:9 or 9:16. Returns True if portrait."""
    is_portrait = ratio.strip() == "9:16"
    if is_portrait:
        config.frame_width = 8.0
        config.frame_height = 14.222222
    else:
        config.frame_width = 14.222222
        config.frame_height = 8.0
    config.background_color = EMOTION_PALETTE["bg"]
    return is_portrait


def make_equation(tex_str: str, unicode_str: str, color: str, font_size: int = 34):
    """Use MathTex when TeX+dvisvgm exist; otherwise clean Unicode Pango Text."""
    if has_latex_toolchain():
        try:
            return MathTex(tex_str, color=color, font_size=font_size + 6)
        except Exception:
            pass
    return Text(unicode_str, color=color, font_size=font_size, weight="BOLD")


def build_caption_pill(props: dict[str, Any], accent: str, is_portrait: bool):
    """Create a high-contrast safe-area caption pill matching Motion Canvas / Remotion."""
    raw = str(props.get("captionText") or props.get("text") or "").strip()
    if not raw:
        return None
    words = raw.split()
    lines: list[str] = []
    cur = ""
    max_chars = 32 if is_portrait else 46
    for w in words:
        cand = f"{cur} {w}".strip()
        if len(cand) <= max_chars or not cur:
            cur = cand
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)

    label = Text(
        "\n".join(lines),
        color=EMOTION_PALETTE["text"],
        font_size=24 if is_portrait else 25,
        weight="BOLD",
        line_spacing=0.95,
    )
    pad_x = 0.75
    pad_y = 0.34
    max_w = (config.frame_width * 0.84)
    min_w = 4.6 if is_portrait else 6.8
    pill_w = min(max_w, max(min_w, label.width + pad_x))
    if label.width > pill_w - 0.45:
        label.scale_to_fit_width(pill_w - 0.45)
    pill_h = max(0.76, label.height + pad_y)

    box = RoundedRectangle(
        corner_radius=0.2,
        width=pill_w,
        height=pill_h,
        fill_color="#020617",
        fill_opacity=0.94,
        stroke_color=accent,
        stroke_width=2.6,
    )
    label.move_to(box.get_center())
    pill = VGroup(box, label)
    pill.to_edge(DOWN, buff=1.35 if is_portrait else 0.58)
    pill.set_z_index(20)
    return pill


class EmotionShowcaseScene(Scene):
    """Animated harmonic graph, tangent vector, and equation explainer."""

    def construct(self) -> None:
        props = load_studio_props()
        ratio = str(props.get("ratio") or os.environ.get("EMOTION_RATIO", "16:9"))
        is_portrait = configure_aspect_ratio(ratio)

        emotion = str(props.get("emotion", "excited")).lower()
        accent = str(props.get("accentColor") or EMOTION_ACCENTS.get(emotion, EMOTION_PALETTE["primary"]))
        title_text = str(props.get("title") or "eMotion Math Engine")
        subtitle_text = str(props.get("subtitle") or "Damped Harmonic Motion & Vector Field")

        # Background grid plane
        plane = NumberPlane(
            x_range=[-6, 6, 1],
            y_range=[-5, 5, 1],
            background_line_style={
                "stroke_color": EMOTION_PALETTE["muted"],
                "stroke_width": 1,
                "stroke_opacity": 0.14,
            },
            axis_config={"stroke_opacity": 0.22},
        )
        self.add(plane)

        caption_pill = build_caption_pill(props, accent, is_portrait)
        if caption_pill is not None:
            self.add(caption_pill)

        # Header badge + title
        title = Text(title_text, color=EMOTION_PALETTE["text"], font_size=34 if is_portrait else 38, weight="BOLD")
        subtitle = Text(subtitle_text, color=EMOTION_PALETTE["muted"], font_size=20 if is_portrait else 22)
        header = VGroup(title, subtitle).arrange(DOWN, buff=0.14)
        header.to_edge(UP, buff=0.45 if is_portrait else 0.32)

        eq_card = RoundedRectangle(
            corner_radius=0.2,
            width=6.8 if is_portrait else 7.6,
            height=0.96,
            fill_color=EMOTION_PALETTE["surface"],
            fill_opacity=0.88,
            stroke_color=accent,
            stroke_width=2.2,
        )
        eq_mob = make_equation(
            r"y(t) = A e^{-\zeta t} \sin(\omega t)",
            "y(t) = A · e^(-ζt) · sin(ωt)",
            color=accent,
            font_size=28 if is_portrait else 32,
        )
        eq_mob.move_to(eq_card.get_center())
        eq_group = VGroup(eq_card, eq_mob)
        eq_group.next_to(header, DOWN, buff=0.25)

        # Coordinate axes for plotted curve + vector
        axes = Axes(
            x_range=[0, 8, 1],
            y_range=[-1.4, 1.4, 0.5],
            x_length=6.6 if is_portrait else 10.4,
            y_length=4.0 if is_portrait else 2.95,
            axis_config={"color": EMOTION_PALETTE["muted"], "include_tip": True},
        )
        axes.shift(DOWN * (0.65 if is_portrait else 0.72))

        phase = ValueTracker(0.2)
        damping = 0.22
        omega = 2.6

        def damped_fn(x: float) -> float:
            return math.exp(-damping * x) * math.sin(omega * x + phase.get_value())

        curve = always_redraw(
            lambda: axes.plot(
                damped_fn,
                x_range=[0, 7.6, 0.04],
                color=accent,
                stroke_width=4,
            )
        )

        probe_x = ValueTracker(1.2)
        tracer_dot = always_redraw(
            lambda: Dot(
                axes.c2p(probe_x.get_value(), damped_fn(probe_x.get_value())),
                color=EMOTION_PALETTE["amber"],
                radius=0.11,
            )
        )
        tangent_vec = always_redraw(
            lambda: Arrow(
                start=axes.c2p(probe_x.get_value(), 0),
                end=axes.c2p(probe_x.get_value(), damped_fn(probe_x.get_value())),
                buff=0,
                color=EMOTION_PALETTE["secondary"],
                stroke_width=5,
                max_tip_length_to_length_ratio=0.22,
            )
        )

        # Animate scene sequence scaled to target durationSeconds
        target_dur = max(2.6, float(props.get("durationSeconds") or 3.8))
        intro_t = 0.35
        axes_t = 0.65
        dot_t = 0.35
        tail_t = 0.25
        sweep_t = max(0.8, target_dur - (intro_t + axes_t + dot_t + tail_t))

        self.play(FadeIn(header, shift=DOWN * 0.15), FadeIn(eq_group, shift=UP * 0.1), run_time=intro_t)
        self.play(Create(axes), Create(curve), run_time=axes_t)
        self.play(FadeIn(tracer_dot), GrowArrow(tangent_vec), run_time=dot_t)
        self.play(
            probe_x.animate.set_value(6.4),
            phase.animate.set_value(2.8),
            run_time=sweep_t,
        )
        self.wait(tail_t)


class EmotionVectorScene(Scene):
    """Animated 2D basis vectors, resultant sum, and unit circle projection."""

    def construct(self) -> None:
        props = load_studio_props()
        ratio = str(props.get("ratio") or os.environ.get("EMOTION_RATIO", "16:9"))
        is_portrait = configure_aspect_ratio(ratio)
        emotion = str(props.get("emotion", "thinking")).lower()
        accent = str(props.get("accentColor") or EMOTION_ACCENTS.get(emotion, EMOTION_PALETTE["primary"]))

        title = Text(
            str(props.get("title") or "Vector Composition"),
            color=EMOTION_PALETTE["text"],
            font_size=36,
            weight="BOLD",
        ).to_edge(UP, buff=0.35)

        plane = NumberPlane(
            x_range=[-5, 5, 1],
            y_range=[-5, 5, 1],
            background_line_style={
                "stroke_color": EMOTION_PALETTE["muted"],
                "stroke_width": 1.2,
                "stroke_opacity": 0.24,
            },
        )
        plane.scale(0.60 if is_portrait else 0.64).shift(DOWN * 0.12)

        theta = ValueTracker(0.35)
        radius = 1.95 * (0.60 if is_portrait else 0.64)
        origin = plane.c2p(0, 0)

        circle = Circle(radius=radius, color=EMOTION_PALETTE["muted"], stroke_opacity=0.45).move_to(origin)

        vec_r = always_redraw(
            lambda: Arrow(
                origin,
                origin + RIGHT * radius * math.cos(theta.get_value()) + UP * radius * math.sin(theta.get_value()),
                buff=0,
                color=EMOTION_PALETTE["primary"],
                stroke_width=5,
            )
        )
        proj_x = always_redraw(
            lambda: DashedLine(
                origin + RIGHT * radius * math.cos(theta.get_value()),
                origin + RIGHT * radius * math.cos(theta.get_value()) + UP * radius * math.sin(theta.get_value()),
                color=EMOTION_PALETTE["emerald"],
            )
        )
        eq = make_equation(
            r"\vec{v}(\theta) = (\cos\theta, \sin\theta)",
            "v(θ) = (cos θ, sin θ)",
            color=EMOTION_PALETTE["amber"],
            font_size=28,
        ).next_to(title, DOWN, buff=0.2)

        caption_pill = build_caption_pill(props, accent, is_portrait)
        if caption_pill is not None:
            self.add(caption_pill)

        target_dur = max(2.4, float(props.get("durationSeconds") or 3.6))
        intro_t = 0.4
        arrow_t = 0.45
        outro_t = 0.25
        orbit_t = max(1.0, target_dur - (intro_t + arrow_t + outro_t))

        self.add(plane, circle)
        self.play(Write(title), FadeIn(eq), run_time=intro_t)
        self.play(GrowArrow(vec_r), Create(proj_x), run_time=arrow_t)
        self.play(theta.animate.set_value(math.tau + 0.35), run_time=orbit_t)
        self.play(FadeOut(proj_x), run_time=outro_t)
