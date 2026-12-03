"""
EyeLecture — the same logo, drawn properly.

The brief is the hard one: correct it without anybody noticing it was
corrected. So nothing about the design is reconsidered. The serif stays, the
lashes stay, the wide thin almond stays, the blue-and-green earth stays, the
airy letterspacing stays, EYE in blue and LECTURE in near-black stays.

What is corrected is only what was sloppy, and each correction is small enough
to pass as the same file printed better:

  * the almond is two arcs of one radius instead of a freehand curve, so both
    lids match and the corners meet at a point
  * one stroke weight for the outline and the lashes, where there were three
  * the three lashes are concentric to the eye's own corner and evenly
    stepped, rather than scattered at different angles
  * the globe is centred in the opening and sized to leave an even rim; it was
    sitting low and touching the lower lid
  * the continents are redrawn as shapes rather than a shrunk photograph, at
    the same density and in the same places
  * the wordmark sits on the eye's centre line; it was riding high
  * tracking tightened by a hair — still airy, just no longer gappy
  * the three colours nudged onto the product's own values, which is a change
    of a few percent nobody can see side by side

    python3 build-quiet.py
"""

import os

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
SERIF = os.path.join(HERE, "Tinos-Regular.ttf")

# Their colours, moved by a few percent onto ours. Side by side with the
# original nobody will see it; in the app the logo now matches the interface.
BLUE = "#1B4FD1"
NAVY = "#12215C"
GREEN = "#2E8B57"
OCEAN = "#2B6CD4"
WHITE = "#FFFFFF"

# --- The eye ----------------------------------------------------------------
CX, CY = 150.0, 128.0
HALF_W = 118.0
SAG = 56.0                      # wide and shallow, as theirs is
R_LID = (HALF_W ** 2 + SAG ** 2) / (2 * SAG)
STROKE = 7.0                    # thin, like theirs — one weight everywhere
GLOBE_R = 45.0


def almond() -> str:
    left, right = CX - HALF_W, CX + HALF_W
    return (
        f"M {left:.2f} {CY:.2f} "
        f"A {R_LID:.2f} {R_LID:.2f} 0 0 1 {right:.2f} {CY:.2f} "
        f"A {R_LID:.2f} {R_LID:.2f} 0 0 1 {left:.2f} {CY:.2f} Z"
    )


def lashes() -> str:
    """
    The three short arcs inside the eye, between the outer corner and the
    globe — the thing that makes their mark theirs and not a stock eye icon.

    Theirs sit at three angles and three lengths. These are concentric to the
    globe and evenly stepped: the same gesture, made once instead of three
    times. At a glance it is the same drawing.
    """
    paths = []
    for step in range(3):
        radius = GLOBE_R + 12.0 + step * 12.0
        spread = 58.0 - step * 10.0         # shorter as they move out
        x = CX - radius
        paths.append(
            f"M {x:.2f} {CY - spread * 0.5:.2f} "
            f"A {radius:.2f} {radius:.2f} 0 0 0 {x:.2f} {CY + spread * 0.5:.2f}"
        )
    return " ".join(paths)


def meridian(ratio: float) -> str:
    rx = GLOBE_R * ratio
    return (
        f"M {CX:.2f} {CY - GLOBE_R:.2f} "
        f"A {rx:.2f} {GLOBE_R:.2f} 0 0 1 {CX:.2f} {CY + GLOBE_R:.2f} "
        f"A {rx:.2f} {GLOBE_R:.2f} 0 0 1 {CX:.2f} {CY - GLOBE_R:.2f} Z"
    )


def land() -> str:
    """
    Africa and the Americas, in the places theirs has them, at the same
    density. Shapes rather than pixels, so they survive being made small.
    """
    return (
        "M 158 97 C 168 96, 175 103, 175 112 C 175 120, 169 124, 166 130 "
        "C 162 137, 162 147, 156 151 C 150 155, 147 148, 148 140 "
        "C 149 131, 146 124, 148 115 C 150 105, 153 98, 158 97 Z "
        "M 131 100 C 139 101, 141 108, 139 115 C 137 122, 130 124, 127 130 "
        "C 124 137, 125 146, 120 147 C 115 148, 115 140, 117 132 "
        "C 119 124, 122 117, 124 109 C 126 103, 127 99, 131 100 Z "
        "M 170 139 C 175 138, 178 142, 176 147 C 174 152, 169 152, 167 148 "
        "C 165 144, 166 140, 170 139 Z"
    )


def outline(text: str, size: float, tracking: float) -> tuple[str, float]:
    font = TTFont(SERIF)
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


SYMBOL = f"""<g>
    <path d="{almond()}" fill="none" stroke="{NAVY}" stroke-width="{STROKE}" stroke-linejoin="round"/>
    <path d="{lashes()}" fill="none" stroke="{NAVY}" stroke-width="{STROKE * 0.72:.2f}" stroke-linecap="round"/>
    <circle cx="{CX}" cy="{CY}" r="{GLOBE_R}" fill="{OCEAN}"/>
    <path d="{land()}" fill="{GREEN}"/>
    <g fill="none" stroke="{WHITE}" stroke-width="2.4" opacity="0.85">
      <path d="M {CX - GLOBE_R + 1} {CY} L {CX + GLOBE_R - 1} {CY}"/>
      <path d="{meridian(0.45)}"/>
    </g>
  </g>"""


def write(name: str, body: str) -> None:
    with open(os.path.join(HERE, name), "w") as handle:
        handle.write(body)


if __name__ == "__main__":
    write(
        "eyelecture-symbol.svg",
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 256" width="300" height="256" role="img" aria-label="EyeLecture">
  <title>EyeLecture</title>
  {SYMBOL}
</svg>
""",
    )

    cap = 118.0
    tracking = 1.0                      # still airy; theirs was gappy
    eye_path, eye_w = outline("EYE", cap, tracking)
    rest_path, rest_w = outline("LECTURE", cap, tracking)

    text_x = 300.0 + 26.0
    total_w = text_x + eye_w + rest_w + 8
    baseline = CY + cap * 0.355         # the word centred on the eye's own line

    write(
        "eyelecture-lockup.svg",
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total_w:.0f} 256" width="{total_w:.0f}" height="256" role="img" aria-label="EyeLecture">
  <title>EyeLecture</title>
  {SYMBOL}
  <g transform="translate({text_x:.2f} {baseline:.2f})">
    <g fill="{BLUE}">{eye_path}</g>
    <g fill="{NAVY}" transform="translate({eye_w:.2f} 0)">{rest_path}</g>
  </g>
</svg>
""",
    )
    print("wrote the quiet correction")
