"""
The lockup the product wears: their eye, our word.

Their file sets EYELECTURE in a face nobody here has, at a size that makes the
eye an afterthought beside it — in a 26px app bar the word is what you see and
the earth is a smudge. This keeps the earth, which is the good part, and sets
the word in Instrument Sans, which is the face the whole product is already
set in and which we have a licence to use in a mark.

Three decisions, and they are all about the eye rather than the word:

  * the box is the eye's own ink, so `height: 24px` in CSS means an eye 24px
    tall and nothing has to be guessed at the other end
  * the cap height of the word is half the eye's height, which is where it
    stopped reading as a label stuck next to a picture
  * the word is centred on the eye, not sat on its baseline — the eye is a
    horizontal almond and its optical centre is its middle

    python3 lockup.py
"""

import os
import re

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "InstrumentSans-SemiBold.ttf")
SOURCE = os.path.join(HERE, "eyelecture-logo.svg")

BLUE = "#0757CD"
NAVY = "#081931"
WHITE = "#FFFFFF"

# Of the eye's height, and settled by looking at it at the size an app bar
# actually uses: a lockup that only works at 200px is a picture.
#
# The eye is a wide almond, so its height is small for how much room it takes
# up, and a word set at half of it reads as a caption under a picture rather
# than as the other half of a mark. Near parity is what makes it one thing.
CAP_RATIO = 0.92
GAP_RATIO = 0.26


def eye() -> tuple[str, float, float, float, float]:
    """Their eye, with the box it actually occupies."""
    import importlib.util

    spec = importlib.util.spec_from_file_location(
        "variants", os.path.join(HERE, "variants.py")
    )
    variants = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(variants)

    x0, y0, x1, y1 = variants.mark_box()
    art = open(SOURCE).read()
    body = art.split("<title>EyeLecture</title>")[1].rsplit("</svg>", 1)[0]
    return body, x0, y0, x1 - x0, y1 - y0


def word(text: str, size: float) -> tuple[str, float]:
    """One word as paths. No live text in a mark: a mark is not prose."""
    font = TTFont(FONT)
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    scale = size / font["head"].unitsPerEm

    parts: list[str] = []
    x = 0.0
    for character in text:
        name = cmap[ord(character)]
        pen = SVGPathPen(glyphs)
        glyphs[name].draw(pen)
        commands = pen.getCommands()
        if commands:
            parts.append(
                f'<path d="{commands}" transform="translate({x:.2f} 0) '
                f'scale({scale:.5f} {-scale:.5f})"/>'
            )
        x += glyphs[name].width * scale
    return "".join(parts), x


def cap_height(size: float) -> float:
    font = TTFont(FONT)
    reported = getattr(font["OS/2"], "sCapHeight", 0) or 0
    if not reported:
        # Measure it: the top of a capital E is the cap height by definition.
        glyphs = font.getGlyphSet()
        pen = SVGPathPen(glyphs)
        glyphs[font.getBestCmap()[ord("E")]].draw(pen)
        tops = [float(n) for n in re.findall(r"-?\d+(?:\.\d+)?", pen.getCommands())]
        reported = max(tops)
    return size * reported / font["head"].unitsPerEm


def descender(size: float) -> float:
    """
    How far below the baseline the word actually goes.

    The y of Eye, and nothing else in EyeLecture goes below the line. Measured
    rather than taken from the font's own descender metric, which allows for
    glyphs this word does not contain and would leave a band of air under the
    mark that nothing is standing in.
    """
    font = TTFont(FONT)
    glyphs = font.getGlyphSet()
    pen = SVGPathPen(glyphs)
    glyphs[font.getBestCmap()[ord("y")]].draw(pen)
    # Odd-numbered values in the path are the y coordinates.
    numbers = [float(n) for n in re.findall(r"-?\d+(?:\.\d+)?", pen.getCommands())]
    lowest = min(numbers[1::2])
    return max(0.0, -lowest) * size / font["head"].unitsPerEm


def one_colour(body: str) -> str:
    """
    The eye in white, with the continents knocked out of the earth.

    For the sign-in panel and anything else on the brand blue. Lifting only
    the navy is not enough there: EYE and the ocean are that same blue and
    sink into the background, so half the mark disappears and the other half
    looks fine, which is the worst of both. See brand/README.md.
    """
    import importlib.util

    spec = importlib.util.spec_from_file_location(
        "variants", os.path.join(HERE, "variants.py")
    )
    variants = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(variants)

    wrapped = f"<svg>\n  <title>EyeLecture</title>\n{body}</svg>"
    return (
        variants.reversed_cut(wrapped)
        .split("<title>EyeLecture</title>\n", 1)[1]
        .rsplit("</svg>", 1)[0]
    )


def build(name: str, lid: str, first: str, rest: str, reverse: bool = False) -> None:
    art, x0, y0, eye_w, eye_h = eye()

    cap = eye_h * CAP_RATIO
    # Solve for the point size that gives that cap height.
    size = cap / (cap_height(1000.0) / 1000.0)
    gap = eye_h * GAP_RATIO

    eye_path, eye_w_text = word("Eye", size)
    rest_path, rest_w = word("Lecture", size)

    text_x = eye_w + gap
    total = text_x + eye_w_text + rest_w

    # The box is the taller of the two, not the eye on its own: with the word
    # set near the eye's own height, its cap and the tail of the y together
    # reach past the almond, and a box cut to the eye would clip them.
    drop = descender(size)
    box_h = max(eye_h, cap + drop)
    eye_y = (box_h - eye_h) / 2
    baseline = (box_h - (cap + drop)) / 2 + cap

    body = (
        one_colour(art) if reverse else art.replace(f'fill="{NAVY}"', f'fill="{lid}"')
    )

    with open(os.path.join(HERE, name), "w") as handle:
        handle.write(
            f'<svg xmlns="http://www.w3.org/2000/svg" '
            f'viewBox="0 0 {total:.2f} {box_h:.2f}" '
            f'width="{total:.0f}" height="{box_h:.0f}" '
            f'role="img" aria-label="EyeLecture">\n'
            f"  <title>EyeLecture</title>\n"
            # Clipped, not cropped. The artwork is the whole lockup — their
            # word is in there too, a few hundred units to the right — and the
            # old viewBox was the only thing keeping it out of frame. This box
            # is wide enough for our own word, so without a clip theirs comes
            # back and the two print on top of each other.
            f'  <clipPath id="eye"><rect x="{x0:.2f}" y="{y0:.2f}" '
            f'width="{eye_w:.2f}" height="{eye_h:.2f}"/></clipPath>\n'
            f'  <g clip-path="url(#eye)" '
            f'transform="translate({-x0:.2f} {eye_y - y0:.2f})">'
            f"{body}</g>\n"
            f'  <g transform="translate({text_x:.2f} {baseline:.2f})">'
            f'<g fill="{first}">{eye_path}</g>'
            f'<g fill="{rest}" transform="translate({eye_w_text:.2f} 0)">{rest_path}</g>'
            f"</g>\n"
            f"</svg>\n"
        )
    print(f"{name}: eye {eye_w:.0f}×{eye_h:.0f}, word at {size:.1f}, box {total:.0f}")


if __name__ == "__main__":
    # The navy becomes white on a dark background, and so does the word. The
    # blue and the green stay as they are: they read on both.
    build("eyelecture-lockup.svg", NAVY, BLUE, NAVY)
    build("eyelecture-lockup-dark.svg", WHITE, BLUE, WHITE)
    build("eyelecture-lockup-reverse.svg", WHITE, WHITE, WHITE, reverse=True)
