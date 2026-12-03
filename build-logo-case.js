/* EyeLecture — the case for redrawing the logo. Built on the EyeLecture design
   system, which is also the argument: the deck and the proposed mark come from
   the same tokens. Every image is rendered from the real files in brand/. */

const pptxgen = require('pptxgenjs');
const path = require('path');
const { execSync } = require('child_process');

const SHOTS = path.join(__dirname, 'brand', 'case');
const OUT = path.join(__dirname, 'EyeLecture-logo-proposal.pptx');

// ---- Reference palette (--el-*) -------------------------------------------
const BLUE_50 = 'EEF3FE';
const BLUE_600 = '1B4FD1';
const BLUE_800 = '12327F';
const GREEN_600 = '0A7D4C';
const GREEN_800 = '075334';
const VIOLET_500 = '6E4BEF';
const VIOLET_700 = '4E31C0';
const AMBER_500 = 'D98A00';
const AMBER_700 = '9A6100';
const AMBER_SURFACE = 'FCE9C4';
const AMBER_ON = '7A4E00';
const N_0 = 'FFFFFF';
const N_25 = 'FBFCFE';
const N_50 = 'F6F8FB';
const N_200 = 'DFE5EE';
const N_400 = '97A3B6';
const N_500 = '6B7789';
const N_600 = '4B5566';
const N_900 = '0F172A';
const BLUE_300 = '8AA8F5';
const GREEN_300 = '5FD09E';
const VIOLET_300 = 'A793F7';

// ---- Type (--font-display / --font-body / --font-mono) --------------------
const DISPLAY = 'Instrument Sans';
const BODY = 'Geist';
const MONO = 'Geist Mono';

// ---- Shape scale: corner-lg 16px = 0.167in, corner-full ------------------
const R_LG = 0.167;
const R_SM = 0.083;

// Elevation 3: 0 6px 16px rgba(15,23,42,.10)
const ELEV_3 = { type: 'outer', color: N_900, opacity: 0.1, blur: 16, offset: 6, angle: 90 };

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5
pres.author = 'EyeLecture';
pres.title = 'EyeLecture — the logo, revisited';

/* sips rather than a Python imaging library: it ships with macOS, so the deck
   builds on a clean machine without anything being installed first. */
function size(file) {
  const out = execSync(
    `sips -g pixelWidth -g pixelHeight ${JSON.stringify(path.join(SHOTS, file))}`
  ).toString();
  const w = /pixelWidth:\s*(\d+)/.exec(out);
  const h = /pixelHeight:\s*(\d+)/.exec(out);
  if (!w || !h) throw new Error(`Could not measure ${file}`);
  return { w: +w[1], h: +h[1] };
}

function fit(file, box) {
  const s = size(file);
  const scale = Math.min(box.w / s.w, box.h / s.h);
  const w = s.w * scale;
  const h = s.h * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y, w, h };
}

/* .el-overline — 11px, 600, uppercase, 0.08em tracking, muted.
   Same page-head pattern the app uses above every headline. */
function overline(slide, text, color) {
  slide.addText(text.toUpperCase(), {
    x: 0.6, y: 0.46, w: 9, h: 0.24, margin: 0, isTextBox: true,
    fontFace: BODY, fontSize: 11, bold: true, color: color || N_500, charSpacing: 0.9,
  });
}

/* .el-headline — Instrument Sans 600, -0.02em */
function headline(slide, text, y) {
  slide.addText(text, {
    x: 0.6, y: y || 0.76, w: 12.2, h: 0.52, margin: 0, isTextBox: true,
    fontFace: DISPLAY, fontSize: 27, bold: true, color: N_900, charSpacing: -0.5,
  });
}

/* .el-lede — 15.5px, on-surface-variant */
function lede(slide, text, y) {
  slide.addText(text, {
    x: 0.6, y: y || 1.3, w: 12.15, h: 0.3, margin: 0, isTextBox: true,
    fontFace: BODY, fontSize: 13.5, color: N_600,
  });
}

function shotSlide({ section, sectionColor, title, caption, image, notes }) {
  const slide = pres.addSlide();
  slide.background = { color: N_50 }; // --md-sys-color-background
  overline(slide, section, sectionColor);
  headline(slide, title);
  if (caption) lede(slide, caption);
  const box = { x: 0.6, y: caption ? 1.76 : 1.46, w: 12.15, h: caption ? 5.3 : 5.6 };
  const p = fit(image, box);
  // The screenshot sits on an .el-card: surface, 1px outline-variant, corner-lg.
  slide.addShape(pres.ShapeType.roundRect, {
    x: p.x - 0.09, y: p.y - 0.09, w: p.w + 0.18, h: p.h + 0.18,
    fill: { color: N_0 }, rectRadius: R_LG,
    line: { color: N_200, width: 1 },
    shadow: { ...ELEV_3 },
  });
  slide.addImage({ path: path.join(SHOTS, image), x: p.x, y: p.y, w: p.w, h: p.h });
  if (notes) slide.addNotes(notes);
  return slide;
}

function divider({ number, title, blurb, accent }) {
  const slide = pres.addSlide();
  slide.background = { color: N_900 }; // --md-sys-color-inverse-surface
  slide.addText(number, {
    x: 0.95, y: 2.0, w: 3, h: 1.5, margin: 0, isTextBox: true,
    fontFace: DISPLAY, fontSize: 84, bold: true, color: accent, charSpacing: -3,
  });
  slide.addText(title, {
    x: 0.95, y: 3.55, w: 11, h: 0.85, margin: 0, isTextBox: true,
    fontFace: DISPLAY, fontSize: 40, bold: true, color: N_25, charSpacing: -1.2,
  });
  slide.addText(blurb, {
    x: 0.98, y: 4.5, w: 9.6, h: 1.2, margin: 0, isTextBox: true,
    fontFace: BODY, fontSize: 15, color: 'A7B2C6', lineSpacing: 23,
  });
  return slide;
}

/* A slide that is only words: a lede plus a stack of labelled points. Used where a
   screenshot would just be a picture of a sentence. */
function pointsSlide({ section, sectionColor, title, caption, points, footnote }) {
  const s = pres.addSlide();
  s.background = { color: N_50 };
  overline(s, section, sectionColor);
  headline(s, title);
  if (caption) lede(s, caption);

  // The card is sized from how many there are, and the label gets the full width
  // rather than a column — a two-line heading was landing on the body under it.
  const cardH = points.length >= 5 ? 0.86 : 0.94;
  const step = cardH + 0.12;
  let y = 1.98;

  points.forEach((p) => {
    s.addShape(pres.ShapeType.roundRect, {
      x: 0.6, y, w: 12.15, h: cardH, fill: { color: N_0 }, rectRadius: R_LG,
      line: { color: N_200, width: 1 },
    });
    s.addShape(pres.ShapeType.roundRect, {
      x: 0.6, y, w: 0.055, h: cardH, fill: { color: p.accent || BLUE_600 },
      rectRadius: R_SM, line: { width: 0 },
    });
    s.addText(p.t, {
      x: 0.95, y: y + 0.11, w: 11.5, h: 0.28, margin: 0, isTextBox: true,
      fontFace: DISPLAY, fontSize: 14, bold: true, color: N_900, charSpacing: -0.2,
    });
    s.addText(p.b, {
      x: 0.95, y: y + 0.4, w: 11.5, h: cardH - 0.48, margin: 0, isTextBox: true,
      fontFace: BODY, fontSize: 12.5, color: N_600, lineSpacing: 17,
    });
    y += step;
  });

  if (footnote) {
    s.addText(footnote, {
      x: 0.6, y: y + 0.12, w: 12.15, h: 0.38, margin: 0, isTextBox: true,
      fontFace: BODY, fontSize: 12, italic: true, color: N_500,
    });
  }
  return s;
}

// ================================================================ title
{
  const s = pres.addSlide();
  s.background = { color: N_900 };
  s.addText('EYELECTURE', {
    x: 0.95, y: 1.72, w: 8, h: 0.26, margin: 0, isTextBox: true,
    fontFace: BODY, fontSize: 11, bold: true, color: BLUE_300, charSpacing: 1.1,
  });
  s.addText(
    [
      { text: 'The same logo, ', options: {} },
      { text: 'drawn properly', options: { italic: true, color: BLUE_300 } },
    ],
    {
      x: 0.95, y: 2.1, w: 11.4, h: 0.95, margin: 0, isTextBox: true,
      fontFace: DISPLAY, fontSize: 44, bold: true, color: N_25, charSpacing: -1.5,
    }
  );
  s.addText('A proposal. Nothing about the idea changes.', {
    x: 0.98, y: 3.15, w: 11, h: 0.45, margin: 0, isTextBox: true,
    fontFace: BODY, fontSize: 18, color: 'A7B2C6',
  });
}

// ================================================================ what stays
pointsSlide({
  section: 'The proposal in one page',
  title: 'Everything that makes it yours, stays',
  caption: 'This is not a new logo. It is the one you have, with the drawing tidied and the type replaced.',
  points: [
    {
      t: 'The idea stays',
      b: 'An eye whose iris is the earth. A platform teaching ophthalmology to the world has no business inventing a different metaphor.',
      accent: GREEN_600,
    },
    {
      t: 'The earth stays, exactly as it is',
      b: 'Your continents, your blue, your green — lifted from your file and not redrawn. Two attempts at improving it were both worse. It is the best part of the artwork.',
      accent: GREEN_600,
    },
    {
      t: 'EYE louder than LECTURE stays, and so do the two arcs',
      b: 'The arcs beside the earth are the one thing in your mark that no other eye icon has.',
      accent: GREEN_600,
    },
    {
      t: 'The colours stay, to the hex',
      b: '#0757CD, #081931, #71A747 — sampled from your file, not adjusted. The argument here is about drawing, not taste.',
      accent: GREEN_600,
    },
  ],
});

// ================================================================ side by side
shotSlide({
  section: 'Side by side',
  title: 'Yours above, the proposal below',
  caption: 'At the same size, on the same background. Look at the lids, the spacing of the word, and how the two arcs sit.',
  image: '01-side-by-side.png',
});

// ================================================================ the drawing
pointsSlide({
  section: 'What changes',
  sectionColor: BLUE_600,
  title: 'Three things, and each has a reason you can say out loud',
  points: [
    {
      t: 'The almond is two arcs of one radius',
      b: 'Yours is drawn freehand: the upper lid and the lower lid are different curves, the corners are soft, and the stroke changes weight along its length. Above a certain size that reads as a sketch rather than as a mark.',
      accent: BLUE_600,
    },
    {
      t: 'One stroke weight, and the arcs are a matched pair',
      b: 'Yours has three weights between the outline and the arcs, and the two arcs are different lengths at different distances from the earth. They are meant to be a reflection, and a reflection is symmetrical.',
      accent: BLUE_600,
    },
    {
      t: 'The word is set in the typeface the product is set in',
      b: 'Yours is a default serif at loose tracking. The proposal uses Instrument Sans: already the face of every screen in EyeLecture, holds together at small sizes, and licensed for use in a logo.',
      accent: BLUE_600,
    },
  ],
});

shotSlide({
  section: 'The word',
  sectionColor: BLUE_600,
  title: 'The same name, twice',
  caption:
    'The serif is a system font set wide enough that the letters read as separate things. The sans is the voice the product already speaks in.',
  image: '03-wordmark.png',
});

// ================================================================ small
shotSlide({
  section: 'Where logos are actually used',
  sectionColor: VIOLET_500,
  title: '96, 48, 32 and 16 pixels',
  caption:
    'A favicon, an avatar, a browser tab, the corner of a slide. Yours above, the proposal below.',
  image: '02-sizes.png',
  notes:
    'Neither version keeps real continents at 16 px; nothing does. A small-size cut of the mark is the usual answer and is a separate, small piece of work.',
});

shotSlide({
  section: 'On colour',
  sectionColor: VIOLET_500,
  title: 'On the brand blue, and on near-black',
  caption:
    'Any logo needs a cut for saturated backgrounds. Yours had none, so one was made: all white, with the continents knocked out of the earth.',
  image: '04-backgrounds.png',
});

// ================================================================ honest
pointsSlide({
  section: 'Being straight about it',
  sectionColor: AMBER_700,
  title: 'What this proposal does not claim',
  points: [
    {
      t: 'Your earth is better than anything drawn to replace it',
      b: 'Two goes at redrawing the globe — a graticule, then simplified continents — were both worse than tracing yours. That is here as an argument for keeping it, not against it.',
      accent: AMBER_500,
    },
    {
      t: 'A serif is a defensible choice, just not this serif',
      b: 'A serif says scholarship, which is right for a peer-reviewed library. If the serif matters, the answer is one chosen for the job and spaced properly — not the system default.',
      accent: AMBER_500,
    },
    {
      t: 'Nobody has run a trademark search',
      b: 'Neither version has been cleared. Worth a professional check before either goes on anything printed.',
      accent: N_400,
    },
  ],
  footnote: 'Everything here was rendered from the real files, at the real sizes. Nothing is a mockup.',
});

// ================================================================ close
{
  const s = pres.addSlide();
  s.background = { color: N_900 };
  s.addText('Either way, you keep the logo', {
    x: 0.95, y: 2.2, w: 11, h: 0.8, margin: 0, isTextBox: true,
    fontFace: DISPLAY, fontSize: 36, bold: true, color: N_25, charSpacing: -1.1,
  });
  s.addText(
    'If the answer is no, the traced version of your original is already in the product and stays there — same drawing, clean edges, any size. This proposal exists only because the drawing can be tidied without the idea being touched.',
    {
      x: 0.98, y: 3.2, w: 10, h: 1.3, margin: 0, isTextBox: true,
      fontFace: BODY, fontSize: 15.5, color: 'A7B2C6', lineSpacing: 24,
    }
  );
}

pres.writeFile({ fileName: OUT }).then(() => console.log('wrote', OUT));
