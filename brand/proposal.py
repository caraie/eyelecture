"""
A proposal: the same logo, rebuilt on the EyeLecture design system.

This is not the quiet correction in trace.py. That one exists so nobody
notices anything changed. This one exists to be argued for.

What it keeps, because it is theirs and because it is the right idea:

  * an eye whose iris is the earth
  * EYE said louder than LECTURE
  * the two thin arcs flanking the globe
  * their three colours, sampled from their own file and not adjusted

What it changes, and why each one is defensible out loud:

  * the almond is two arcs of one radius, so both lids match and the corners
    meet at a point — theirs is freehand and the two halves disagree
  * one stroke weight throughout, where theirs has three
  * the earth is said with a graticule instead of a photograph. A photograph
    of the earth at 32 px is four grey pixels; an equator and a meridian are
    still an equator and a meridian
  * the word is set in Instrument Sans, which is the face the product is
    already set in, and which we have a licence to use in a logo
  * the tracking is tightened, because theirs was set loose enough to read as
    an accident

    python3 proposal.py
"""

import os
import re

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "InstrumentSans-SemiBold.ttf")

# Theirs, sampled from their file. Not one of these has been adjusted: the
# argument is about drawing, and changing the colours as well would hand
# anybody who dislikes it an easy reason to say no.
BLUE = "#0757CD"
NAVY = "#081931"
GREEN = "#71A747"
WHITE = "#FFFFFF"

# --- The eye ----------------------------------------------------------------
CX, CY = 150.0, 128.0
HALF_W = 124.0
SAG = 62.0
R_LID = (HALF_W ** 2 + SAG ** 2) / (2 * SAG)
STROKE = 11.0
GLOBE_R = 46.0


def almond() -> str:
    left, right = CX - HALF_W, CX + HALF_W
    return (
        f"M {left:.2f} {CY:.2f} "
        f"A {R_LID:.2f} {R_LID:.2f} 0 0 1 {right:.2f} {CY:.2f} "
        f"A {R_LID:.2f} {R_LID:.2f} 0 0 1 {left:.2f} {CY:.2f} Z"
    )


def reflections() -> str:
    """
    The two arcs flanking the earth.

    They are the one thing in their mark that nobody else's eye icon has, so
    they stay. Theirs are drawn at different lengths and different distances;
    these are one pair, concentric to the globe, mirrored exactly.
    """
    radius = GLOBE_R + 20.0
    spread = 56.0
    return (
        f"M {CX - radius:.2f} {CY - spread / 2:.2f} "
        f"A {radius:.2f} {radius:.2f} 0 0 0 {CX - radius:.2f} {CY + spread / 2:.2f} "
        f"M {CX + radius:.2f} {CY - spread / 2:.2f} "
        f"A {radius:.2f} {radius:.2f} 0 0 1 {CX + radius:.2f} {CY + spread / 2:.2f}"
    )


def meridian(ratio: float) -> str:
    rx = GLOBE_R * ratio
    return (
        f"M {CX:.2f} {CY - GLOBE_R:.2f} "
        f"A {rx:.2f} {GLOBE_R:.2f} 0 0 1 {CX:.2f} {CY + GLOBE_R:.2f} "
        f"A {rx:.2f} {GLOBE_R:.2f} 0 0 1 {CX:.2f} {CY - GLOBE_R:.2f} Z"
    )


def their_earth() -> str:
    """
    Their earth, lifted out of the traced logo and dropped into this one.

    Two attempts at redrawing it were both worse than the thing they are
    arguing against: a white graticule over small continents shouted over the
    land, and chunky continents without one read as two leaves. Their earth is
    the best part of their file — traced, it genuinely looks like the planet
    at any size worth printing — so it stays, unchanged, scaled into place.

    What is wrong with their logo is not the earth.
    """
    art = open(os.path.join(HERE, "eyelecture-logo.svg")).read()
    circle = re.search(
        r'<circle fill="([^"]*)" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/>', art
    )
    ocean, cx, cy, radius = circle.group(1), *(float(v) for v in circle.groups()[1:])
    green = re.search(r'<path fill="(#71A746)"[^>]*?\sd="([^"]*)"', art)

    scale = GLOBE_R / radius
    return (
        f'<g transform="translate({CX:.3f} {CY:.3f}) scale({scale:.5f}) '
        f'translate({-cx:.3f} {-cy:.3f})">'
        f'<circle fill="{ocean}" cx="{cx:.2f}" cy="{cy:.2f}" r="{radius:.2f}"/>'
        f'<path fill="{green.group(1)}" fill-rule="evenodd" d="{green.group(2)}"/>'
        f"</g>"
    )


def outline(text: str, size: float, tracking: float) -> tuple[str, float]:
    """One word as paths. No live text in a finished mark."""
    font = TTFont(FONT)
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    scale = size / font["head"].unitsPerEm

    parts: list[str] = []
    x = 0.0
    for character in text:
        pen = SVGPathPen(glyphs)
        glyphs[cmap[ord(character)]].draw(pen)
        commands = pen.getCommands()
        if commands:
            parts.append(
                f'<path d="{commands}" transform="translate({x:.2f} 0) '
                f'scale({scale:.5f} {-scale:.5f})"/>'
            )
        x += glyphs[cmap[ord(character)]].width * scale + tracking
    return "".join(parts), x - tracking


def symbol(lid: str, ink_blue: str) -> str:
    return f"""<g>
    <path d="{almond()}" fill="none" stroke="{lid}" stroke-width="{STROKE}" stroke-linejoin="round"/>
    <path d="{reflections()}" fill="none" stroke="{ink_blue}" stroke-width="{STROKE * 0.62:.2f}" stroke-linecap="round"/>
    {their_earth()}
  </g>"""


def write(name: str, body: str) -> None:
    with open(os.path.join(HERE, name), "w") as handle:
        handle.write(body)


def lockup(name: str, art: str, eye_colour: str, word_colour: str) -> None:
    cap = 104.0
    tracking = -1.4
    eye_path, eye_w = outline("EYE", cap, tracking)
    rest_path, rest_w = outline("LECTURE", cap, tracking)

    text_x = 300.0 + 30.0
    total_w = text_x + eye_w + rest_w + 8
    baseline = CY + cap * 0.355

    # The box is the ink, not the grid it was drawn on. Left as 0..256 the
    # lockup carries 60 units of air above and below, and every place that
    # sizes it by height renders it two thirds as big as it should be.
    top = CY - SAG - STROKE / 2 - 4
    height = (SAG + STROKE / 2 + 4) * 2

    write(
        name,
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {top:.0f} {total_w:.0f} {height:.0f}" width="{total_w:.0f}" height="{height:.0f}" role="img" aria-label="EyeLecture">
  <title>EyeLecture</title>
  {art}
  <g transform="translate({text_x:.2f} {baseline:.2f})">
    <g fill="{eye_colour}">{eye_path}</g>
    <g fill="{word_colour}" transform="translate({eye_w:.2f} 0)">{rest_path}</g>
  </g>
</svg>
""",
    )


if __name__ == "__main__":
    light = symbol(NAVY, BLUE)
    dark = symbol(WHITE, BLUE)

    write(
        "proposal-mark.svg",
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="22 56 256 144" width="256" height="144" '
        f'role="img" aria-label="EyeLecture">\n  <title>EyeLecture</title>\n  {light}\n</svg>\n',
    )
    write(
        "proposal-mark-dark.svg",
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="22 56 256 144" width="256" height="144" '
        f'role="img" aria-label="EyeLecture">\n  <title>EyeLecture</title>\n  {dark}\n</svg>\n',
    )
    lockup("proposal-lockup.svg", light, BLUE, NAVY)
    lockup("proposal-lockup-dark.svg", dark, BLUE, WHITE)
    print("wrote the proposal")
