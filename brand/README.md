# EyeLecture — the logo, corrected quietly

The brief was the hard one: fix it without anybody noticing it was fixed.

So nothing about the design is reconsidered. The serif stays. The three lashes
stay. The wide, thin almond stays. The blue-and-green earth stays. The airy
letterspacing stays, and EYE stays blue while LECTURE stays near-black. Put
this beside the file they sent and it is the same logo.

What changed is only what was sloppy, and each correction is small enough to
pass as the same artwork printed better.

| | Was | Is |
| --- | --- | --- |
| The almond | Freehand; the two lids did not match and the corners were soft | Two arcs of one radius, meeting at a point |
| Stroke weight | Three different weights between outline and lashes | One for the outline, one a shade thinner for the lashes |
| The lashes | Three angles, three lengths, scattered | Concentric to the globe, evenly stepped — the same gesture made once |
| The globe | Sitting low, touching the lower lid | Centred, with an even rim all round |
| The continents | A photograph of the earth shrunk until it was noise | Shapes, in the same places, at the same density |
| The wordmark | Riding above the eye's centre line | Sitting on it |
| Tracking | Gappy | Tightened by a hair; still airy |
| Colour | Three values that did not belong together | Nudged onto the product's own — a few percent, invisible side by side |

## Files

| File | Use it for |
| --- | --- |
| `eyelecture-lockup.svg` | The logo. This is the one that replaces theirs |
| `eyelecture-symbol.svg` | The eye on its own — avatar, favicon, a corner of a slide |
| `eyelecture-*.png` | The same, for pasting into slides and messages |

`concept-a-*` and `concept-b-*` are the earlier, bolder pass: our own
typography, the lashes dropped, a one-colour cut. They are better logos and
they are visibly not theirs, which is exactly what was not wanted. Kept in
case the conversation ever reopens.

## Rebuilding

```sh
python3 build-quiet.py
```

The geometry is numbers rather than drawing, so nudging the eye's width or the
globe's radius is one edit. The wordmark is Tinos — metrically the same as the
Times the original was set in, and licensed to be used this way — converted to
outlines, because a logo that needs a font installed renders as something else
on half the machines it reaches.

## Before it goes anywhere public

The drawing is derived from one they own. Neither of us has run a trademark
search; worth a professional check before it is printed on anything.
