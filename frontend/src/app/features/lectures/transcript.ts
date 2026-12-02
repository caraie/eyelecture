/** One line of the transcript, with the moment it was said. */
export interface Cue {
  /** Seconds from the start of the video. */
  start: number;
  end: number;
  text: string;
}

/**
 * `00:01:23.456`, `01:23.456`, `00:01:23,456` — hours optional, and SubRip
 * writes the fraction with a comma where WebVTT writes a point.
 */
const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

const seconds = (stamp: string): number | null => {
  const found = TIME.exec(stamp.trim());
  if (!found) return null;
  const [, hours, minutes, secs, fraction] = found;
  return (
    Number(hours ?? 0) * 3600 +
    Number(minutes) * 60 +
    Number(secs) +
    Number(fraction.padEnd(3, '0')) / 1000
  );
};

/** Tags WebVTT allows inside a cue — <v Speaker>, <i>, <00:00:01.000>. */
const stripTags = (text: string): string =>
  text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/**
 * Read a WebVTT or SubRip file into timed lines.
 *
 * One parser for both, because the two formats differ in almost nothing that
 * matters here: a header line, a numbering line, and a comma instead of a
 * point in the timestamps. Telling them apart by file extension and keeping
 * two readers would be two things to get wrong instead of one.
 *
 * Anything that is not a cue — the WEBVTT header, NOTE blocks, STYLE blocks,
 * SubRip's numbering — is skipped rather than refused. A transcript with one
 * odd block in it should still be readable; failing the whole file over a
 * stray line would leave the reader with nothing.
 */
export const parseTranscript = (source: string): Cue[] => {
  const cues: Cue[] = [];
  const blocks = source
    .replace(/\r\n?/g, '\n')
    .replace(/^﻿/, '')
    .split(/\n{2,}/);

  for (const block of blocks) {
    const lines = block.split('\n').filter((line) => line.trim() !== '');
    if (!lines.length) continue;

    const at = lines.findIndex((line) => line.includes('-->'));
    if (at === -1) continue;

    const [from, to] = lines[at].split('-->');
    const start = seconds(from ?? '');
    const end = seconds((to ?? '').split(/\s+/).filter(Boolean)[0] ?? '');
    if (start === null || end === null) continue;

    const text = stripTags(lines.slice(at + 1).join(' '));
    if (!text) continue;

    cues.push({ start, end, text });
  }

  return cues.sort((a, b) => a.start - b.start);
};

/** `1:05`, or `1:02:03` once there is an hour to show. */
export const timeLabel = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours
    ? `${hours}:${pad(minutes)}:${pad(secs)}`
    : `${minutes}:${pad(secs)}`;
};
