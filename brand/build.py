"""
EyeLecture — refreshing the logo they were given, not replacing it.

What is kept, because it is theirs and it is the whole idea: an eye whose iris
is the earth, and a wordmark where EYE is said louder than LECTURE. What is
redrawn: the geometry, the colour and the type.

Everything here is constructed rather than traced. The eye is one vesica built
from two arcs of the same radius; the globe is a circle with its own equator
and meridian as ellipses on that circle; the wordmark is Instrument Sans
converted to outlines, which is the face the product itself is set in.

    python3 build.py            # writes the SVGs next to this file
"""

import math
import os

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "InstrumentSans-SemiBold.ttf")

# --- Colour -----------------------------------------------------------------
# Taken from the product's own tokens, so the logo and the app are the same
# blue rather than two blues that nearly match.
BLUE = "#1B4FD1"        # --el-blue-600, the app's primary
NAVY = "#0F172A"        # --el-n-900, the app's ink
GREEN = "#0A7D4C"       # --el-green-600, the land — their green, made to behave
WHITE = "#FFFFFF"

# --- The eye ----------------------------------------------------------------
# A vesica: two arcs of equal radius, meeting at a point at each end. The
# original's outline was a loose freehand almond with stray lashes beside it;
# this is the same silhouette with a rule behind it.
CX, CY = 128.0, 128.0
HALF_W = 112.0          # half the eye's width
SAG = 66.0              # how far each lid bows from the centre line
R_LID = (HALF_W ** 2 + SAG ** 2) / (2 * SAG)

LID_STROKE = 11.0       # one weight for the whole outline
GLOBE_R = 44.0          # the iris, with room to breathe inside the opening
PUPIL_R = 17.0


def eye_outline() -> str:
    """The almond, as two arcs. Drawn open so it can be stroked evenly."""
    left, right = CX - HALF_W, CX + HALF_W
    top, bottom = CY - SAG, CY + SAG
    return (
        f"M {left:.2f} {CY:.2f} "
        f"A {R_LID:.2f} {R_LID:.2f} 0 0 1 {right:.2f} {CY:.2f} "
        f"A {R_LID:.2f} {R_LID:.2f} 0 0 1 {left:.2f} {CY:.2f} Z"
    )


def meridian(ratio: float) -> str:
    """
    A line of longitude: an ellipse the width of the globe times `ratio`.

    Two of these and an equator say "globe" at sizes where a drawn coastline
    is three grey pixels. The original's continents were a photograph of the
    earth shrunk until they were noise.
    """
    rx = GLOBE_R * ratio
    return (
        f"M {CX:.2f} {CY - GLOBE_R:.2f} "
        f"A {rx:.2f} {GLOBE_R:.2f} 0 0 1 {CX:.2f} {CY + GLOBE_R:.2f} "
        f"A {rx:.2f} {GLOBE_R:.2f} 0 0 1 {CX:.2f} {CY - GLOBE_R:.2f} Z"
    )


def land() -> str:
    """
    Two landmasses, where the original had Africa and the Americas.

    Blobs on purpose: recognisable as land at 64 px, a pleasant texture at 16,
    and never pretending to be a map. The original shrank a photograph of the
    earth until its continents were three grey pixels of noise.
    """
    return (
        # Africa and Europe, right of centre
        "M 136 98 "
        "C 146 96, 155 102, 156 111 "
        "C 157 120, 151 124, 147 130 "
        "C 143 137, 144 147, 138 152 "
        "C 132 157, 128 150, 129 142 "
        "C 130 132, 126 126, 128 116 "
        "C 130 107, 131 99, 136 98 Z "
        # The Americas, left of it
        "M 113 101 "
        "C 120 102, 122 109, 120 116 "
        "C 118 123, 111 124, 108 130 "
        "C 105 137, 106 146, 101 147 "
        "C 96 149, 95 141, 97 133 "
        "C 100 124, 103 117, 105 109 "
        "C 107 103, 109 100, 113 101 Z"
    )


# --- The wordmark -----------------------------------------------------------
def outline(text: str, size: float, tracking: float = 0.0) -> tuple[str, float]:
    """
    One word as a path, plus its advance width.

    Converted to outlines rather than left as live text: a logo that depends on
    a font being installed is a logo that renders as Times on half the machines
    it lands on.
    """
    font = TTFont(FONT)
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    units = font["head"].unitsPerEm
    scale = size / units

    parts: list[str] = []
    x = 0.0
    for character in text:
        name = cmap[ord(character)]
        pen = SVGPathPen(glyphs)
        glyphs[name].draw(pen)
        commands = pen.getCommands()
        if commands:
            # y is flipped: font space counts up from the baseline, SVG counts
            # down from the top.
            parts.append(
                f'<path d="{commands}" transform="translate({x:.2f} 0) '
                f'scale({scale:.5f} {-scale:.5f})"/>'
            )
        x += glyphs[name].width * scale + tracking
    return "".join(parts), x - tracking


def lockup(name: str, *, symbol_body: str, one_colour: bool = False) -> None:
    """Symbol on the left, EYELECTURE on the right, sitting on one baseline."""
    cap = 92.0                     # cap height of the wordmark
    tracking = -1.6                # tightened: the original's was loose and airy
    eye_path, eye_w = outline("EYE", cap, tracking)
    rest_path, rest_w = outline("LECTURE", cap, tracking)

    gap = 46.0                     # between symbol and word, set by eye not by rule
    symbol_w = 256.0
    text_x = symbol_w + gap
    total_w = text_x + eye_w + rest_w + 6

    # The wordmark's cap height is centred on the symbol's centre line.
    baseline = CY + cap * 0.355

    blue = BLUE if not one_colour else BLUE
    ink = NAVY if not one_colour else BLUE

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total_w:.0f} 256" width="{total_w:.0f}" height="256" role="img" aria-label="EyeLecture">
  <title>EyeLecture</title>
  {symbol_body}
  <g transform="translate({text_x:.2f} {baseline:.2f})">
    <g fill="{blue}">{eye_path}</g>
    <g fill="{ink}" transform="translate({eye_w:.2f} 0)">{rest_path}</g>
  </g>
</svg>
"""
    with open(os.path.join(HERE, name), "w") as handle:
        handle.write(svg)


# --- A: their mark, redrawn -------------------------------------------------
SYMBOL_A = f"""<g>
    <path d="{eye_outline()}" fill="none" stroke="{NAVY}" stroke-width="{LID_STROKE}" stroke-linejoin="round"/>
    <circle cx="{CX}" cy="{CY}" r="{GLOBE_R}" fill="{BLUE}"/>
    <path d="{land()}" fill="{GREEN}"/>
    <g fill="none" stroke="{WHITE}" stroke-width="4" stroke-linecap="round">
      <path d="M {CX - GLOBE_R + 2} {CY} L {CX + GLOBE_R - 2} {CY}"/>
      <path d="{meridian(0.44)}"/>
    </g>
  </g>"""

# --- B: one colour ----------------------------------------------------------
# The same drawing with the land knocked out of the globe instead of coloured
# in. Survives a fax, an embroidery hoop and a 16 px favicon.
SYMBOL_B = f"""<g>
    <path d="{eye_outline()}" fill="none" stroke="{BLUE}" stroke-width="{LID_STROKE}" stroke-linejoin="round"/>
    <circle cx="{CX}" cy="{CY}" r="{GLOBE_R}" fill="{BLUE}"/>
    <g fill="none" stroke="{WHITE}" stroke-width="5" stroke-linecap="round">
      <path d="M {CX - GLOBE_R + 2} {CY} L {CX + GLOBE_R - 2} {CY}"/>
      <path d="{meridian(0.44)}"/>
    </g>
  </g>"""

# --- C: the eye is the world ------------------------------------------------
# The lids and the globe share their curves: the meridians are drawn at the
# same radius as the lids, so the two halves of the idea are one construction.
# Furthest from what they handed over, and the one that would survive longest.
SYMBOL_C = f"""<g>
    <path d="{eye_outline()}" fill="none" stroke="{NAVY}" stroke-width="{LID_STROKE}" stroke-linejoin="round"/>
    <circle cx="{CX}" cy="{CY}" r="{GLOBE_R}" fill="none" stroke="{BLUE}" stroke-width="{LID_STROKE}"/>
    <g fill="none" stroke="{BLUE}" stroke-width="7">
      <path d="M {CX - GLOBE_R} {CY} L {CX + GLOBE_R} {CY}"/>
      <path d="{meridian(0.46)}"/>
    </g>
    <circle cx="{CX}" cy="{CY}" r="{PUPIL_R}" fill="{BLUE}"/>
  </g>"""


def symbol(name: str, body: str) -> None:
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" role="img" aria-label="EyeLecture">
  <title>EyeLecture</title>
  {body}
</svg>
"""
    with open(os.path.join(HERE, name), "w") as handle:
        handle.write(svg)


if __name__ == "__main__":
    for letter, body in (("a", SYMBOL_A), ("b", SYMBOL_B), ("c", SYMBOL_C)):
        symbol(f"concept-{letter}-symbol.svg", body)
        lockup(f"concept-{letter}-lockup.svg", symbol_body=body)
    print("wrote six files in", HERE)
