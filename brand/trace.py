"""
Their logo, rebuilt as vector. The same drawing, at any size.

Not a redesign. Nothing here decides what the logo should look like; it reads
what is in their file and writes it out as shapes.

The globe is the one place where it does not simply follow the edge. Their
earth came from a photograph, and tracing it faithfully meant tracing the
photograph's noise with it: white specks across the continents, a second
darker blue down one side, and a pale seam wherever two traced colours met
along the same blurred edge. So the ocean is drawn as what it is — a circle —
and the continents are laid on top of it. Nothing can show between them
because there is nothing between them.

    python3 trace.py
"""

import os
from collections import deque

import numpy as np
import potrace
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, "original", "eyelecture-original.jpg")
OUT = os.path.join(HERE, "eyelecture-logo.svg")

# Sampled from their file rather than chosen.
INK = {
    "navy": (8, 25, 49),       # the eye outline, and LECTURE
    "blue": (7, 87, 205),      # EYE, the two reflections, and the ocean
    "green": (113, 167, 70),   # the continents
}
PAPER = (252, 253, 253)

# The colours that are not colours: every edge in a JPEG is a ramp between two
# real ones, and a mid-grey ramp between navy and white sits closer to the
# green than to either end of itself. Left to a plain nearest-colour match that
# painted a green hairline along every dark edge. So the blends are named, and
# each is told which side of the edge it belongs to.
BLENDS = {
    (128, 126, 137): None,       # navy to paper, halfway
    (165, 184, 205): None,       # blue to paper, mostly paper
    (102, 147, 176): None,       # ocean to paper
    (69, 91, 102): "navy",       # navy, barely lifted
    (87, 115, 156): "blue",      # blue, barely lifted
    (133, 175, 56): "green",     # the lighter edge of the continents
    (24, 87, 170): "blue",       # the globe's shaded side, folded into the ocean
}

# Drawn back to front.
ORDER = ["blue", "green", "navy"]

# How big something has to be, at four times scale, before it counts as part of
# the drawing rather than as something the compression invented. The navy bar
# is high because everything real in that layer is enormous — the eye outline,
# the whole word — and the coastal flecks the photograph left there are not.
SPECK = {"blue": 260, "green": 900, "navy": 1400}

# How much each layer is allowed to be smoothed. potrace's own default is 0.2;
# at 1.4 the coastlines keep their shape and lose the pixel-level chatter a
# photograph leaves behind.
SMOOTH = {"blue": 0.2, "green": 1.4, "navy": 0.2}

UPSCALE = 4


def nearest(pixels: np.ndarray) -> np.ndarray:
    """Which of the colours each pixel is, with the blends resolved."""
    colours = [PAPER] + [INK[name] for name in ORDER] + list(BLENDS)
    resolves = [0] + list(range(1, len(ORDER) + 1)) + [
        0 if ink is None else ORDER.index(ink) + 1 for ink in BLENDS.values()
    ]

    # int32, not int16: a squared channel difference reaches 65 025, which
    # wraps negative in 16 bits and quietly files the white background as the
    # darkest ink in the set.
    palette = np.array(colours, dtype=np.int32)
    distance = ((pixels[:, :, None, :].astype(np.int32) - palette[None, None]) ** 2).sum(axis=3)
    return np.array(resolves, dtype=np.int32)[distance.argmin(axis=2)]


def component_containing(mask: np.ndarray, seeds: np.ndarray) -> np.ndarray:
    """The one connected piece of `mask` that the seeds sit in."""
    found = np.zeros_like(mask)
    queue: deque = deque()
    for y, x in zip(*np.where(seeds)):
        if not found[y, x]:
            found[y, x] = True
            queue.append((int(y), int(x)))

    height, width = mask.shape
    while queue:
        y, x = queue.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < height and 0 <= nx < width and mask[ny, nx] and not found[ny, nx]:
                found[ny, nx] = True
                queue.append((ny, nx))
    return found


def paths_for(mask: np.ndarray, turdsize: int, opttolerance: float) -> str:
    """One region, as SVG path data."""
    # Inverted on the way in: this potrace binding follows the zeros, so a mask
    # handed over the right way up traces the background instead.
    bitmap = potrace.Bitmap(~mask)
    path = bitmap.trace(
        turdsize=turdsize, alphamax=1.0, opticurve=True, opttolerance=opttolerance
    )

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

    # Trim the paper margin, so the SVG's box is the artwork.
    quantised = nearest(np.asarray(image))
    rows = np.where((quantised != 0).any(axis=1))[0]
    cols = np.where((quantised != 0).any(axis=0))[0]
    pad = 2
    image = image.crop(
        (
            max(int(cols[0]) - pad, 0),
            max(int(rows[0]) - pad, 0),
            min(int(cols[-1]) + 1 + pad, image.width),
            min(int(rows[-1]) + 1 + pad, image.height),
        )
    )

    big = image.resize((image.width * UPSCALE, image.height * UPSCALE), Image.LANCZOS)
    quantised = nearest(np.asarray(big))

    blue = quantised == ORDER.index("blue") + 1
    green = quantised == ORDER.index("green") + 1

    # The globe: the one piece of blue-and-green the continents sit in. Found
    # by growing out from the green rather than by guessing at a box — the two
    # reflections are blue as well, and they are not part of the earth.
    globe = component_containing(blue | green, green)
    ys, xs = np.where(globe)
    cx = (xs.min() + xs.max() + 1) / 2
    cy = (ys.min() + ys.max() + 1) / 2
    # From the width rather than the height: the lids cut across the top and
    # bottom of the earth, so only its width is a whole diameter.
    radius = (xs.max() - xs.min() + 1) / 2

    layers: list[str] = []

    red, grn, blu = INK["blue"]
    layers.append(
        f'  <circle fill="#{red:02X}{grn:02X}{blu:02X}" '
        f'cx="{cx / UPSCALE:.2f}" cy="{cy / UPSCALE:.2f}" r="{radius / UPSCALE:.2f}"/>'
    )

    grid_y, grid_x = np.ogrid[: quantised.shape[0], : quantised.shape[1]]
    inside = ((grid_x - cx) ** 2 + (grid_y - cy) ** 2) <= radius ** 2

    for index, name in enumerate(ORDER, start=1):
        own = quantised == index
        if name == "blue":
            own = own & ~globe          # everything blue except the ocean
        elif name == "green":
            own = own & inside          # a continent cannot be off the earth

        data = paths_for(own, SPECK[name], SMOOTH[name])
        if data:
            red, grn, blu = INK[name]
            layers.append(
                f'  <path fill="#{red:02X}{grn:02X}{blu:02X}" '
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
