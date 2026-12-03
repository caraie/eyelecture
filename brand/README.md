# EyeLecture — the logo, refreshed

Their mark, redrawn. Nothing about the idea changed: an eye whose iris is the
earth, and a wordmark where EYE is said louder than LECTURE. That is what they
designed and it is a good idea — a platform that teaches ophthalmology to the
world has no business inventing a different metaphor.

What changed is the execution.

| | Before | After |
| --- | --- | --- |
| Eye outline | Freehand almond with three loose lashes beside it | One vesica from two arcs of the same radius; the lashes are gone |
| Globe | A shrunk photograph of the earth — noise below 48 px | A circle with its own equator and meridian; land as two shapes, not a map |
| Type | A default serif, loosely spaced | Instrument Sans, the face the product is set in, tightened |
| Colour | Blue, green and navy that did not belong together | The app's own tokens: `#1B4FD1`, `#0A7D4C`, `#0F172A` |
| Small sizes | Illegible under about 64 px | Reads at 28 px; the one-colour cut reads at 16 |

## The files

| File | Use it for |
| --- | --- |
| `concept-a-lockup.svg` | The logo. Full colour, horizontal, on light backgrounds |
| `concept-a-symbol.svg` | The eye on its own — avatar, app icon, a corner of a slide |
| `concept-b-lockup.svg` | One colour. Embroidery, a fax, a stamp, anything printed badly |
| `concept-b-symbol.svg` | The favicon, and anywhere under about 32 px |
| `concept-c-*.svg` | Kept for the record. See below |
| `eyelecture-*.png` | The same artwork for pasting into slides and messages |

B is not an alternative to A, it is A's other half. Every identity needs a cut
that survives one colour, and asking a three-colour mark to be a 16 px favicon
is how you get a blue smudge.

C pushed further — the lids and the meridians drawn from the same curves — and
it is the one to drop. It is more refined and it does not earn the distance it
puts between itself and what they handed over. Showing it is useful; shipping
it would be answering a question nobody asked.

## Rebuilding

```sh
python3 build.py
```

Everything is constructed from numbers in `build.py` rather than drawn by hand,
so a change to the eye's width or the globe's radius is one edit and not an
afternoon. The wordmark is converted to outlines from the bundled Instrument
Sans (SIL Open Font License, which permits this), because a logo that depends
on a font being installed renders as Times on half the machines it lands on.

## Before this is used anywhere public

The mark is derived from one they already own, so the idea is theirs and the
drawing is ours — but neither of us has run a trademark search. Worth a
professional clearance check before it goes on anything printed.
