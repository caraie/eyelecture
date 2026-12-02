import { describe, it, expect } from 'vitest';
import { parseTranscript, timeLabel } from './transcript';

/**
 * The parser takes both WebVTT and SubRip, and takes them from real tools:
 * every captioning program writes the format slightly differently, and a
 * transcript that fails to load leaves the reader with an empty tab and no
 * idea why. So it skips what it does not understand rather than refusing the
 * file. See EYE-34.
 */
describe('parseTranscript', () => {
  it('reads a WebVTT file', () => {
    const cues = parseTranscript(
      [
        'WEBVTT',
        '',
        '00:00:01.000 --> 00:00:04.500',
        'Angle closure is a clinical diagnosis.',
        '',
        '00:00:04.500 --> 00:00:07.000',
        'The pupil is mid-dilated and fixed.',
      ].join('\n'),
    );

    expect(cues).toHaveLength(2);
    expect(cues[0].start).toBe(1);
    expect(cues[0].end).toBe(4.5);
    expect(cues[0].text).toBe('Angle closure is a clinical diagnosis.');
  });

  it('reads SubRip, numbering and comma decimals and all', () => {
    const cues = parseTranscript(
      ['1', '00:00:02,250 --> 00:00:05,000', 'Check the fellow eye.'].join('\n'),
    );

    expect(cues).toHaveLength(1);
    expect(cues[0].start).toBe(2.25);
    expect(cues[0].text).toBe('Check the fellow eye.');
  });

  it('takes an hourless timestamp', () => {
    const cues = parseTranscript('01:05.000 --> 01:07.000\nGonioscopy.');

    expect(cues[0].start).toBe(65);
  });

  it('joins a cue written over several lines', () => {
    const cues = parseTranscript(
      '00:00:01.000 --> 00:00:03.000\nIntraocular pressure\nis a risk factor.',
    );

    expect(cues[0].text).toBe('Intraocular pressure is a risk factor.');
  });

  it('drops the speaker and styling tags', () => {
    const cues = parseTranscript(
      '00:00:01.000 --> 00:00:03.000\n<v Dr Chen><i>Note</i> the cornea.',
    );

    expect(cues[0].text).toBe('Note the cornea.');
  });

  it('skips notes and styles instead of failing on them', () => {
    const cues = parseTranscript(
      [
        'WEBVTT',
        '',
        'NOTE recorded 2026-03-01',
        '',
        'STYLE',
        '::cue { color: white }',
        '',
        '00:00:01.000 --> 00:00:02.000',
        'One line survives.',
      ].join('\n'),
    );

    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('One line survives.');
  });

  it('puts the lines in time order whatever order the file is in', () => {
    const cues = parseTranscript(
      [
        '00:00:09.000 --> 00:00:10.000',
        'Second',
        '',
        '00:00:01.000 --> 00:00:02.000',
        'First',
      ].join('\n'),
    );

    expect(cues.map((cue) => cue.text)).toEqual(['First', 'Second']);
  });

  it('returns nothing for a file with no cues, rather than throwing', () => {
    expect(parseTranscript('WEBVTT\n\nnot a transcript')).toEqual([]);
    expect(parseTranscript('')).toEqual([]);
  });
});

describe('timeLabel', () => {
  it('leaves the hour out until there is one', () => {
    expect(timeLabel(65)).toBe('1:05');
    expect(timeLabel(3723)).toBe('1:02:03');
    expect(timeLabel(0)).toBe('0:00');
  });
});
