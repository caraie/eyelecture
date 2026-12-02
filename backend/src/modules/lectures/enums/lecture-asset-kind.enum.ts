/**
 * The files a lecture can carry. One of each at most, which is why the unique
 * index is on (lectureId, kind): replacing a file overwrites the row rather
 * than leaving two presentations and no way to say which is current.
 *
 * The transcript is the spoken words with their timings. Captions, jumping to
 * a moment, reading the lecture instead of watching it, and searching what was
 * actually said all come from this one file. See EYE-34.
 */
export enum LectureAssetKind {
  PRESENTATION = 'presentation',
  VIDEO = 'video',
  TILE = 'tile',
  TRANSCRIPT = 'transcript',
}
