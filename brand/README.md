# EyeLecture — the logo

Their drawing. Nothing about it has been redesigned.

What they sent was a 1024 px JPEG: fine on a screen, soft the moment it is
printed, and with a compression halo around every dark edge — the "pixels
around it". That is not something resizing can fix, because the detail is not
in the file to begin with.

So it is traced. The artwork is separated into its own four colours, the edge
of each one is followed, and those edges are written out as curves. The tracer
has no opinion: the uneven lids, the two little reflections beside the earth,
the shape of each continent all come through as they are. What does not come
through is the halo, because a curve has no halo, and the size limit, because
a curve has no size.

| File | What it is |
| --- | --- |
| `eyelecture-logo.svg` | The logo. Vector — use this one wherever it is possible |
| `eyelecture-logo.png` | 2048 px wide, transparent, for places that will not take an SVG |
| `original/eyelecture-logo-NNN.png` | Ready-made sizes down to 32 px, from the vector |
| `original/eyelecture-original.jpg` | Exactly what they sent, kept so there is always something to compare against |
| `trace.py` | How the SVG was made, so it can be redone if they send a better original |

## Their colours

Sampled from their file rather than chosen, so anything we build matches the
logo instead of the logo being asked to match us.

| | Hex | Where |
| --- | --- | --- |
| Blue | `#0757CD` | EYE, and the ocean |
| Navy | `#081931` | LECTURE, the eye outline |
| Green | `#71A747` | The continents |

Three, not four. Their globe carried a second, darker blue down one side —
shading left over from the photograph it was traced off. At logo size that
reads as a smudge rather than as light, so it has been folded into the ocean
it is part of.

The app's blue is `#1B4FD1`, close enough to sit beside this without clashing.
If the two ever have to agree, move the app.

## What was simplified

The trace is faithful by default, which means it faithfully copies the
compression noise as well as the drawing. Three things were taken out, all of
them artefacts rather than decisions:

- the scatter of white dots across the continents
- the dark flecks along the coastlines
- the second, darker blue shading one side of the globe

Nothing that was drawn on purpose was touched. The threshold for "this is
noise" is set per layer, and it is high on the navy because everything real in
that layer — the eye outline, the whole word — is enormous, while everything
the photograph left behind there is tiny.

One more thing had to be dealt with. Each colour is traced on its own, so two
colours that touch in the artwork end up as two outlines fitted to opposite
sides of the same blurred edge — and the blur between them, belonging to
neither, showed through as a white seam around every continent. Each layer now
reaches three quarters of a pixel under the one drawn after it, and only into
pixels that layer will cover: enough to close the seam, and never far enough
to peek out past an outline into the white of the eye.

## Two things worth knowing

**A trace is a copy, not a recovery.** It reproduces what is in the JPEG,
including the places where the original drawing was imperfect. At any normal
size it is indistinguishable from their file and considerably cleaner; under a
microscope it is still a copy of a copy.

**Their vector would still be better.** Whoever drew this has an `.ai`, `.eps`
or `.svg`. Asking for it costs nothing, changes nothing about the design, and
gives the real curves instead of curves fitted to pixels. This trace is what to
use until then — and if it never arrives, it is enough.

## Rebuilding

```sh
python3 trace.py
```
