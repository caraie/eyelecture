/* EyeLecture — what changed this round. Built on the EyeLecture design system;
   tokens taken verbatim from frontend/src/styles/_tokens.scss and _components.scss.
   Every screenshot is the deployed app, not a mockup. */

const pptxgen = require('pptxgenjs');
const path = require('path');
const { execSync } = require('child_process');

const SHOTS = path.join(__dirname, 'screenshots');
const OUT = path.join(__dirname, 'EyeLecture-whats-new-2026-12.pptx');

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
pres.title = 'EyeLecture — what changed';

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
      { text: 'The lecture is ', options: {} },
      { text: 'the talk', options: { italic: true, color: BLUE_300 } },
    ],
    {
      x: 0.95, y: 2.1, w: 11.4, h: 0.95, margin: 0, isTextBox: true,
      fontFace: DISPLAY, fontSize: 44, bold: true, color: N_25, charSpacing: -1.5,
    }
  );
  s.addText('What changed this round, screen by screen', {
    x: 0.98, y: 3.15, w: 11, h: 0.45, margin: 0, isTextBox: true,
    fontFace: BODY, fontSize: 18, color: 'A7B2C6',
  });
  s.addText(
    [
      { text: 'eyelecture-d.next2.ai', options: { fontFace: MONO, color: N_25 } },
      { text: '     2 December 2026     a first pass — expect more changes', options: { fontFace: BODY, color: '7E8CA3' } },
    ],
    { x: 0.98, y: 4.05, w: 11, h: 0.3, margin: 0, isTextBox: true, fontSize: 12.5 }
  );
}

// ================================================================ what moved
pointsSlide({
  section: 'The short version',
  title: 'One correction, and everything follows from it',
  caption: 'The deck had been standing in for the lecture. It is a handout; the lecture is the talk.',
  points: [
    {
      t: 'Only the video is required to publish',
      b: 'Slides, a transcript and a tile are optional. The order of the upload slots says the same thing.',
      accent: BLUE_600,
    },
    {
      t: 'The lecture page opens on the lecture',
      b: 'Video first, at the width it is given; the objectives sit beside it in a panel that folds away.',
      accent: BLUE_600,
    },
    {
      t: 'Objectives are a list, keywords are gone',
      b: 'One bullet per line instead of a box each author filled with their own dashes. Search replaces the tags.',
      accent: GREEN_600,
    },
    {
      t: 'The author is the name on the title slide',
      b: 'Typed in, not inferred from whoever uploaded the file. Most people credited here have no account.',
      accent: GREEN_600,
    },
    {
      t: 'Shelves are dragged into order',
      b: 'A grip on every row, and the arrows stay for anyone without a mouse.',
      accent: VIOLET_500,
    },
  ],
  footnote: 'Every screenshot that follows is the deployed app on the test environment, not a mockup.',
});

// ================================================================ 01 finding
divider({
  number: '01',
  title: 'Finding a lecture',
  blurb: 'The bank, and asking it a question instead of guessing a keyword.',
  accent: BLUE_300,
});

shotSlide({
  section: 'Lecture bank',
  title: 'The library, with a search box',
  caption: 'A card shows its tile, who wrote it, and what it carries — slides, a video, how many quiz questions.',
  image: '01-bank.jpg',
  notes: 'The tile here is the lecture’s own title slide.',
});

shotSlide({
  section: 'Lecture bank',
  sectionColor: GREEN_600,
  title: 'Search is a question, not a tag',
  caption:
    'Each published lecture is broken into passages — title, objectives, transcript, and the text inside the deck — and ranked by what it is about.',
  image: '02-search.jpg',
  notes:
    'Ranking by meaning needs an embedding key in Secret Manager. Until that is in, this falls back to matching words, which is what the screenshot shows.',
});

// ================================================================ 02 reading
divider({
  number: '02',
  title: 'Taking a lecture',
  blurb: 'The video, the slides, and the room to watch them in.',
  accent: GREEN_300,
});

shotSlide({
  section: 'The lecture',
  sectionColor: GREEN_600,
  title: 'The video first, the objectives beside it',
  caption:
    'Title and author are read without clicking anything. The switcher above the player says which part of the lecture is on screen.',
  image: '03-lecture.jpg',
});

shotSlide({
  section: 'The lecture',
  sectionColor: GREEN_600,
  title: 'The slides share the same place',
  caption: 'Not a tab strip below the video — one stage, and a control that says what is on it.',
  image: '04-slides.jpg',
  notes:
    'The player stays in the page behind the slides, so switching back does not lose where you were. The deck downloads as the PowerPoint it was uploaded as.',
});

shotSlide({
  section: 'The lecture',
  sectionColor: GREEN_600,
  title: 'Fold the panel away and the video takes the width',
  caption: 'The choice is remembered, so somebody who wants the width has it on every lecture.',
  image: '05-panel-hidden.jpg',
});

shotSlide({
  section: 'The lecture',
  sectionColor: GREEN_600,
  title: 'Wide mode hides the navigation as well',
  caption: 'Not full screen — the controls and the switcher stay. Full screen is still there for watching.',
  image: '06-wide.jpg',
});

// ================================================================ 03 making
divider({
  number: '03',
  title: 'Making a lecture',
  blurb: 'What the form asks for, and what it stopped asking for.',
  accent: VIOLET_300,
});

shotSlide({
  section: 'The editor',
  sectionColor: VIOLET_500,
  title: 'Video required, everything else optional',
  caption:
    'Objectives are typed one line at a time and reordered. The author is the name on the title slide. Keywords and the institution toggle are gone.',
  image: '07-editor.jpg',
  notes:
    'A PowerPoint is converted to a PDF for the viewer and the original is kept, which is what readers download.',
});

shotSlide({
  section: 'Shelves',
  sectionColor: VIOLET_500,
  title: 'Sections and subsections are dragged into order',
  caption:
    'The grip is what says a row can be moved. The up and down arrows stay, because this list decides the menu every learner browses by.',
  image: '08-shelves.jpg',
});

// ================================================================ 04 quiz
divider({
  number: '04',
  title: 'The quiz',
  blurb: 'Before and after, and a review that says what you got wrong and why.',
  accent: 'F7D89C',
});

shotSlide({
  section: 'The quiz',
  sectionColor: AMBER_700,
  title: 'Pre-lecture or post-lecture, decided for you',
  caption:
    'Taken before the lecture is marked as read it counts as pre; afterwards, post. My activity compares the best of each.',
  image: '09-quiz.jpg',
});

shotSlide({
  section: 'The quiz',
  sectionColor: AMBER_700,
  title: 'The score, and then every question',
  caption: 'Kept to yourself — an attempt is visible to the person who sat it.',
  image: '10-score.jpg',
});

shotSlide({
  section: 'The quiz',
  sectionColor: AMBER_700,
  title: 'Right and wrong said in words, not in colour',
  caption:
    'Lettered answers, a badge on the correct one and on the one you picked, and the explanation underneath. It still reads printed in grey.',
  image: '11-review.jpg',
});

// ================================================================ what is next
pointsSlide({
  section: 'Still open',
  sectionColor: AMBER_700,
  title: 'What is not done yet',
  caption: 'So nobody goes looking for these and concludes they are broken.',
  points: [
    {
      t: 'Search ranks by words until the key is in',
      b: 'The passages, the index and the ranking are all built. It needs an embedding API key put into Secret Manager by hand — Terraform makes the slot and is deliberately never told the value.',
      accent: AMBER_500,
    },
    {
      t: 'Transcripts can be uploaded, but none exist yet',
      b: 'A VTT or SRT gives captions, a clickable transcript and searchable speech. Producing and reviewing them is its own piece of work.',
      accent: AMBER_500,
    },
    {
      t: 'Downloads are not counted',
      b: 'The slides download; nothing records that they did. A table nobody reads is half a feature, so it waits for the screen that would show it.',
      accent: N_400,
    },
    {
      t: 'Peer review has no reviewers',
      b: 'The seal on the slides is printed inside the author’s own deck. When review is built, the rule is already written down: the seal is published, the names are not.',
      accent: N_400,
    },
  ],
});

// ================================================================ close
{
  const s = pres.addSlide();
  s.background = { color: N_900 };
  s.addText('A first pass', {
    x: 0.95, y: 1.9, w: 11, h: 0.8, margin: 0, isTextBox: true,
    fontFace: DISPLAY, fontSize: 38, bold: true, color: N_25, charSpacing: -1.1,
  });
  s.addText(
    'Everything here is deployed and can be used today. It is also the first time most of it has been seen, so expect to disagree with some of it — that is what this is for.',
    {
      x: 0.98, y: 2.85, w: 9.8, h: 1, margin: 0, isTextBox: true,
      fontFace: BODY, fontSize: 15.5, color: 'A7B2C6', lineSpacing: 24,
    }
  );

  [
    ['Try it', 'eyelecture-d.next2.ai — the lecture in these screenshots is published and open.'],
    ['Tell us', 'Anything that reads wrong, looks wrong or is in the wrong place. Tickets welcome on the board.'],
  ].forEach(([t, b], i) => {
    const x = 0.95 + i * 5.9;
    s.addShape(pres.ShapeType.roundRect, {
      x, y: 4.1, w: 5.5, h: 1.9, fill: { color: '15223D' }, rectRadius: R_LG,
      line: { color: '33405A', width: 1 },
    });
    s.addText(t, {
      x: x + 0.4, y: 4.42, w: 4.7, h: 0.35, margin: 0, isTextBox: true,
      fontFace: DISPLAY, fontSize: 18, bold: true, color: N_25, charSpacing: -0.4,
    });
    s.addText(b, {
      x: x + 0.4, y: 4.85, w: 4.7, h: 1, margin: 0, isTextBox: true,
      fontFace: BODY, fontSize: 13, color: 'A7B2C6', lineSpacing: 19,
    });
  });
}

pres.writeFile({ fileName: OUT }).then(() => console.log('wrote', OUT));
