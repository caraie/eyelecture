import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { LectureNote } from '../models/lecture.model';

/**
 * The signed-in learner's own notes on a lecture.
 *
 * One sheet per lecture, read and written whole. There is no call here that
 * reads anybody else's, and no call that lists them: notes are private, and
 * the only person who ever asks for them is the person who wrote them.
 */
@Injectable({ providedIn: 'root' })
export class LectureNotesService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  read(lectureId: string): Observable<LectureNote> {
    return this.http.get<LectureNote>(
      `${this.api}/lectures/${lectureId}/notes`,
    );
  }

  save(lectureId: string, body: string): Observable<LectureNote> {
    return this.http.put<LectureNote>(
      `${this.api}/lectures/${lectureId}/notes`,
      { body },
    );
  }
}
