"""
The cuts the app needs, made from the traced logo rather than drawn again.

  eyelecture-logo.svg        the lockup, as traced
  eyelecture-logo-dark.svg   the same with the navy lifted to white, for dark
                             backgrounds — the only change is a colour swap
  eyelecture-mark.svg        the eye on its own, for the favicon and anywhere
                             the word will not fit

The eye is found rather than measured by hand: the ink is projected onto the x
axis and the first wide gap is where the symbol ends and the word begins.

    python3 variants.py
"""

import os
import re

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
LOCKUP = os.path.join(HERE, "eyelecture-logo.svg")

NAVY = "#081931"
PAPER_ON_DARK = "#FFFFFF"


def mark_box() -> tuple[float, float, float, float]:
    """
    Where the eye is, in the SVG's own units.

    Found from the artwork: the eye outline is the one piece of navy that
    wraps around the globe, so the navy region connected to the globe's own
    neighbourhood is the eye and its bounding box is the symbol. Measuring the
    gap before the word turned out not to work — the compression left enough
    stray ink between the two that there is no clean gap to find.
    """
    import importlib.util

    spec = importlib.util.spec_from_file_location("trace", os.path.join(HERE, "trace.py"))
    trace = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(trace)

    image = Image.open(trace.SOURCE).convert("RGB")
    quantised = trace.nearest(np.asarray(image))

    # Same trim as the trace, so the coordinates agree with the SVG's.
    rows = np.where((quantised != 0).any(axis=1))[0]
    cols = np.where((quantised != 0).any(axis=0))[0]
    pad = 2
    top, left = max(int(rows[0]) - pad, 0), max(int(cols[0]) - pad, 0)
    quantised = quantised[top:int(rows[-1]) + 1 + pad, left:int(cols[-1]) + 1 + pad]

    blue = quantised == trace.ORDER.index("blue") + 1
    green = quantised == trace.ORDER.index("green") + 1

    globe = trace.component_containing(blue | green, green)
    ys, xs = np.where(globe)
    centre_x = (xs.min() + xs.max() + 1) / 2

    # The eye is symmetric about the earth, and it is the leftmost thing in the
    # artwork, so its left tip is the first column of ink and its right tip is
    # the same distance on the other side. Measuring the outline directly does
    # not work: the compression breaks it into pieces, and the piece touching
    # the globe is one short arc.
    first_ink = int(np.where((quantised != 0).any(axis=0))[0][0])
    half = centre_x - first_ink

    top = int(np.where((quantised != 0).any(axis=1))[0][0])
    bottom = int(np.where((quantised != 0).any(axis=1))[0][-1])
    return float(first_ink), float(top), float(centre_x + half), float(bottom + 1)


def reversed_cut(art: str) -> str:
    """
    The whole logo in white, for placing on a saturated colour.

    Swapping the navy for white is enough on a dark grey or black, and not
    enough on the brand blue: EYE and the ocean are that same blue and sink
    into it. A one-colour cut is the standard answer, and the only part that
    needs thinking about is the earth — a white disc with white continents on
    it is a white disc. So the continents become holes in the disc, and
    whatever is behind the logo shows through them as the land.
    """
    circle = re.search(
        r'<circle fill="[^"]*" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/>', art
    )
    cx, cy, r = (float(value) for value in circle.groups())
    # Not [^d]*: fill-rule="evenodd" has a d in it, and the lazy match would
    # stop at the wrong attribute.
    green = re.search(r'<path fill="#71A746"[^>]*?\sd="([^"]*)"', art).group(1)

    # The disc and the land in one path, with evenodd turning the overlap into
    # holes rather than into more white.
    disc = (
        f"M{cx - r:.2f},{cy:.2f}"
        f"a{r:.2f},{r:.2f} 0 1,0 {2 * r:.2f},0"
        f"a{r:.2f},{r:.2f} 0 1,0 {-2 * r:.2f},0Z"
    )

    art = art.replace(circle.group(0), "")
    art = re.sub(r'<path fill="#71A746"[^/]*/>', "", art)
    art = re.sub(r'fill="#(081931|0757CD)"', f'fill="{PAPER_ON_DARK}"', art)
    art = art.replace(
        "  <title>EyeLecture</title>\n",
        f'  <title>EyeLecture</title>\n'
        f'  <path fill="{PAPER_ON_DARK}" fill-rule="evenodd" d="{disc}{green}"/>\n',
    )
    return art


def main() -> None:
    source = open(LOCKUP).read()

    dark = source.replace(f'fill="{NAVY}"', f'fill="{PAPER_ON_DARK}"')
    with open(os.path.join(HERE, "eyelecture-logo-dark.svg"), "w") as handle:
        handle.write(dark)

    # The symbol is the same artwork with the box pulled in around the eye.
    # Nothing is moved or redrawn; the word simply falls outside the frame.
    x0, y0, x1, y1 = mark_box()
    # Square, with a little air, and centred on the eye rather than on its box
    # — a favicon that touches its own edges looks cramped at 16 px.
    side = max(x1 - x0, y1 - y0) * 1.14
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    mark = re.sub(
        r'viewBox="0 0 [\d.]+ [\d.]+" width="[\d.]+" height="[\d.]+"',
        f'viewBox="{cx - side / 2:.2f} {cy - side / 2:.2f} {side:.2f} {side:.2f}" '
        f'width="{side:.0f}" height="{side:.0f}"',
        source,
        count=1,
    )
    with open(os.path.join(HERE, "eyelecture-mark.svg"), "w") as handle:
        handle.write(mark)

    # The eye's outline is the navy, so on a dark background the symbol loses
    # its outline entirely unless it gets the same swap as the word.
    with open(os.path.join(HERE, "eyelecture-mark-dark.svg"), "w") as handle:
        handle.write(mark.replace(f'fill="{NAVY}"', f'fill="{PAPER_ON_DARK}"'))

    for name, art in (("eyelecture-logo-reverse.svg", source),
                      ("eyelecture-mark-reverse.svg", mark)):
        with open(os.path.join(HERE, name), "w") as handle:
            handle.write(reversed_cut(art))

    print(f"the eye is {x1 - x0:.0f} × {y1 - y0:.0f}; wrote the dark lockup and the mark")


if __name__ == "__main__":
    main()
