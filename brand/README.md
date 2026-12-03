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

## The globe

Their earth came from a photograph, and a faithful trace traces the
photograph's noise along with the drawing: white specks across the continents,
a second darker blue shading one side, and a pale seam wherever two traced
colours met along the same blurred edge.

Chasing those one at a time made it worse each time. So the globe is not
traced as a picture. The ocean is drawn as what it is — a circle — and the
continents are laid on top of it, with their coastlines smoothed enough to
lose the pixel chatter and not enough to lose their shape. Nothing can show
between the two because there is nothing between them.

Everything else is still followed edge for edge: the eye outline with its
uneven lids, the two reflections beside the earth, every letter of the word.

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
