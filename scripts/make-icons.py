#!/usr/bin/env python3
"""Draw the home-screen icon and iPhone launch images."""

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
INDEX = ROOT / "index.html"

BG = (43, 39, 35)
ICON_BG = (53, 48, 43)
ACCENT = (201, 163, 106, 255)
TRACK = (90, 80, 68, 255)

# CSS points, pixel ratio. Portrait image is points × ratio.
DEVICES = [
    (440, 956, 3),
    (420, 912, 3),
    (402, 874, 3),
    (430, 932, 3),
    (393, 852, 3),
    (428, 926, 3),
    (390, 844, 3),
    (375, 812, 3),
    (414, 896, 3),
    (414, 896, 2),
    (375, 667, 2),
    (320, 568, 2),
]


def draw_ring(base, cx, cy, radius, width, start=-90, end=214):
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    box = [cx - radius, cy - radius, cx + radius, cy + radius]
    draw.arc(box, 0, 360, fill=TRACK, width=width)
    draw.arc(box, start, end, fill=ACCENT, width=width)
    for angle in (start, end):
        rad = math.radians(angle)
        x = cx + radius * math.cos(rad)
        y = cy + radius * math.sin(rad)
        cap = width / 2
        draw.ellipse((x - cap, y - cap, x + cap, y + cap), fill=ACCENT)
    dot = width * 0.38
    draw.ellipse((cx - dot, cy - dot, cx + dot, cy + dot), fill=ACCENT)
    return Image.alpha_composite(base.convert("RGBA"), overlay).convert("RGB")


def make_icon(size, inset):
    scale = 4
    side = size * scale
    image = Image.new("RGB", (side, side), ICON_BG)
    radius = (side / 2) * (1 - inset * 2)
    width = max(4, int(side * (0.12 if size <= 48 else 0.078)))
    image = draw_ring(image, side / 2, side / 2, radius, width)
    return image.resize((size, size), Image.Resampling.LANCZOS)


def make_splash(width, height):
    scale = 2
    image = Image.new("RGB", (width * scale, height * scale), BG)
    short = min(width, height) * scale
    radius = short * 0.155
    stroke = max(8, int(short * 0.026))
    image = draw_ring(
        image,
        width * scale / 2,
        height * scale / 2 - short * 0.02,
        radius,
        stroke,
    )
    return image.resize((width, height), Image.Resampling.LANCZOS)


def splash_links():
    lines = []
    seen = set()
    for css_w, css_h, ratio in DEVICES:
        portrait = (css_w * ratio, css_h * ratio)
        landscape = (css_h * ratio, css_w * ratio)
        for orientation, (w, h) in (("portrait", portrait), ("landscape", landscape)):
            key = (w, h, css_w, css_h, ratio, orientation)
            if key in seen:
                continue
            seen.add(key)
            href = f"%BASE_URL%splash/{w}x{h}.png"
            media = (
                f"(device-width: {css_w}px) and (device-height: {css_h}px) "
                f"and (-webkit-device-pixel-ratio: {ratio}) and (orientation: {orientation})"
            )
            lines.append(
                f'    <link rel="apple-touch-startup-image" media="{media}" href="{href}">'
            )
    return "\n".join(lines)


def main():
    PUBLIC.mkdir(exist_ok=True)
    splash_dir = PUBLIC / "splash"
    splash_dir.mkdir(exist_ok=True)
    make_icon(32, 0.12).save(PUBLIC / "favicon.png", optimize=True)
    make_icon(180, 0.15).save(PUBLIC / "apple-touch-icon.png", optimize=True)
    make_icon(192, 0.15).save(PUBLIC / "icon-192.png", optimize=True)
    make_icon(512, 0.15).save(PUBLIC / "icon-512.png", optimize=True)
    make_icon(512, 0.24).save(PUBLIC / "icon-512-maskable.png", optimize=True)

    sizes = set()
    for css_w, css_h, ratio in DEVICES:
        sizes.add((css_w * ratio, css_h * ratio))
        sizes.add((css_h * ratio, css_w * ratio))
    for width, height in sorted(sizes):
        path = splash_dir / f"{width}x{height}.png"
        make_splash(width, height).save(path, optimize=True)

    html = INDEX.read_text(encoding="utf-8")
    start = "<!-- splash:start -->"
    end = "<!-- splash:end -->"
    if start not in html or end not in html:
        raise SystemExit("index.html is missing splash markers")
    before, rest = html.split(start, 1)
    _, after = rest.split(end, 1)
    INDEX.write_text(
        f"{before}{start}\n{splash_links()}\n    {end}{after}",
        encoding="utf-8",
    )
    print(f"wrote icons and {len(sizes)} launch images")


if __name__ == "__main__":
    main()
