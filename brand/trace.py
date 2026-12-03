"""
Their logo, traced to vector. The same drawing, at any size.

What this is not: a redraw. Nothing here decides what the logo should look
like. It separates the artwork into its own four colours, follows the edge of
each one, and writes those edges out as paths. Wobbles, uneven lids, the two
little reflections beside the earth — all of it comes through, because the
tracer has no opinion about any of it.

What it fixes is the thing a 1024 px JPEG cannot fix by being resized: the
compression halo around the dark edges, and the fact that it goes soft the
moment it is printed at any size.

    python3 trace.py
"""

import os

import numpy as np
import potrace
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, "original", "eyelecture-original.jpg")
OUT = os.path.join(HERE, "eyelecture-logo.svg")

# Sampled from their file rather than chosen. Each is the centre of one of the
# four clusters the artwork actually contains.
INK = {
    "navy": (8, 25, 49),       # the outline and LECTURE
    "blue": (7, 87, 205),      # EYE, and the ocean
    "green": (113, 167, 70),   # the continents
}
PAPER = (252, 253, 253)

# The colours that are not colours: every edge in a JPEG is a ramp between two
# of the real ones, and a mid-grey ramp between navy and white sits closer to
# the green than to either end of itself. Left to a plain nearest-colour match
# that paints a green hairline along every dark edge. So the blends are named,
# and each one is told which side of the edge it belongs to.
BLENDS = {
    (128, 126, 137): None,       # navy to paper, halfway
    (165, 184, 205): None,       # blue to paper, mostly paper
    (102, 147, 176): None,       # ocean to paper
    (69, 91, 102): "navy",       # navy, barely lifted
    (87, 115, 156): "blue",      # blue, barely lifted
    (133, 175, 56): "green",     # the lighter edge of the continents
    # The globe in the original was shaded: a second, darker blue down one
    # side, left over from the photograph it was traced off. At logo size it
    # reads as a smudge rather than as light, so it joins the ocean it is
    # part of and the globe becomes one blue.
    (24, 87, 170): "blue",
}

# Drawn back to front, so the outline sits over the fill it encloses rather
# than being eaten by it.
ORDER = ["blue", "green", "navy"]

# How big something has to be, at four times scale, before it counts as part
# of the drawing. The navy layer gets a much higher bar than the rest: it holds
# the eye outline and the whole word, which are enormous, and also the coastal
# flecks the photograph left scattered over the continents, which are not
# shapes anybody drew. Nothing legitimate in that layer is small — the smallest
# real thing in it is the counter of the R.
SPECK = {"blue": 260, "green": 260, "navy": 1400}

# How far each layer reaches under the ones drawn after it. Three pixels at
# four times scale is three quarters of one pixel of the original — enough to
# close the seam, far too little to change a shape. The last layer grows by
# nothing: there is nothing above it to hide the extra.
GROW = {"blue": 3, "green": 3, "navy": 0}

# Four times up before tracing. The tracer follows a staircase of pixels; at
# four times the size the staircase is four times finer and the curve it fits
# is that much closer to the line somebody drew.
UPSCALE = 4


def nearest(pixels: np.ndarray) -> np.ndarray:
    """
    Which of the five colours each pixel is closest to.

    The JPEG has smeared every edge into a gradient between two colours and
    sprayed a halo of near-white around the dark ones. Snapping each pixel to
    the nearest real colour is what throws that away: a pixel is either ink or
    paper, and the halo is nothing else.
    """
    # int32, not int16: a squared channel difference reaches 65 025, which
    # wraps negative in 16 bits and quietly files the white background as the
    # darkest ink in the set.
    colours = [PAPER] + [INK[name] for name in ORDER] + list(BLENDS)
    # Where each entry ends up: 0 is paper, 1..4 are the inks, and every blend
    # resolves to whichever of those it is part of.
    resolves = [0] + list(range(1, len(ORDER) + 1)) + [
        0 if ink is None else ORDER.index(ink) + 1 for ink in BLENDS.values()
    ]

    palette = np.array(colours, dtype=np.int32)
    distance = ((pixels[:, :, None, :].astype(np.int32) - palette[None, None]) ** 2).sum(axis=3)
    return np.array(resolves, dtype=np.int32)[distance.argmin(axis=2)]


def grow(mask: np.ndarray, by: int) -> np.ndarray:
    """
    Push a layer out by a few pixels.

    Each colour is traced on its own, so two layers that touch in the artwork
    end up as two outlines fitted to opposite sides of the same blurred edge —
    and the blur between them, which belongs to neither, shows through as a
    white seam. Growing every layer under the one above closes the seam from
    below: the extra is covered by what is drawn on top of it, and all that
    remains visible is that the two colours now meet.
    """
    if by <= 0:
        return mask

    grown = mask
    for _ in range(by):
        padded = np.pad(grown, 1, constant_values=False)
        grown = (
            padded[1:-1, 1:-1]
            | padded[:-2, 1:-1] | padded[2:, 1:-1]
            | padded[1:-1, :-2] | padded[1:-1, 2:]
        )
    return grown


def paths_for(mask: np.ndarray, turdsize: int) -> str:
    """One colour's region, as SVG path data."""
    # Inverted on the way in: this potrace binding treats the zeros as the
    # shape to follow, so handing it the mask the right way up traces the
    # background and hands back the image border as the first contour.
    bitmap = potrace.Bitmap(~mask)
    # turdsize drops speckles. How big a speckle is depends on the layer —
    # see SPECK.
    path = bitmap.trace(turdsize=turdsize, alphamax=1.0, opticurve=True, opttolerance=0.2)

    out: list[str] = []
    for curve in path:
        start = curve.start_point
        out.append(f"M{start.x / UPSCALE:.2f},{start.y / UPSCALE:.2f}")
        for segment in curve:
            end = segment.end_point
            if segment.is_corner:
                corner = segment.c
                out.append(f"L{corner.x / UPSCALE:.2f},{corner.y / UPSCALE:.2f}")
                out.append(f"L{end.x / UPSCALE:.2f},{end.y / UPSCALE:.2f}")
            else:
                one, two = segment.c1, segment.c2
                out.append(
                    f"C{one.x / UPSCALE:.2f},{one.y / UPSCALE:.2f}"
                    f" {two.x / UPSCALE:.2f},{two.y / UPSCALE:.2f}"
                    f" {end.x / UPSCALE:.2f},{end.y / UPSCALE:.2f}"
                )
        out.append("Z")
    return "".join(out)


def main() -> None:
    image = Image.open(SOURCE).convert("RGB")

    # Trim the paper margin first, so the SVG's box is the artwork and not the
    # whitespace that happened to be around it.
    quantised = nearest(np.asarray(image))
    rows = np.where((quantised != 0).any(axis=1))[0]
    cols = np.where((quantised != 0).any(axis=0))[0]
    pad = 2
    box = (
        max(int(cols[0]) - pad, 0),
        max(int(rows[0]) - pad, 0),
        min(int(cols[-1]) + 1 + pad, image.width),
        min(int(rows[-1]) + 1 + pad, image.height),
    )
    image = image.crop(box)

    big = image.resize(
        (image.width * UPSCALE, image.height * UPSCALE), Image.LANCZOS
    )
    quantised = nearest(np.asarray(big))

    layers = []
    for index, name in enumerate(ORDER, start=1):
        own = quantised == index
        # Only into pixels that something drawn later will cover. Grown into
        # paper instead, a layer peeks out past the outline above it — which
        # is a worse fault than the seam it was fixing.
        covered = np.isin(quantised, list(range(index + 1, len(ORDER) + 1)))
        data = paths_for(own | (grow(own, GROW[name]) & covered), SPECK[name])
        if data:
            red, green, blue = INK[name]
            layers.append(
                f'  <path fill="#{red:02X}{green:02X}{blue:02X}" '
                f'fill-rule="evenodd" d="{data}"/>'
            )

    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" '
        f'viewBox="0 0 {image.width} {image.height}" '
        f'width="{image.width}" height="{image.height}" '
        f'role="img" aria-label="EyeLecture">\n'
        f"  <title>EyeLecture</title>\n"
        + "\n".join(layers)
        + "\n</svg>\n"
    )
    with open(OUT, "w") as handle:
        handle.write(svg)
    print(f"wrote {OUT} — {len(svg) // 1024} KB, {image.width}×{image.height}")


if __name__ == "__main__":
    main()
