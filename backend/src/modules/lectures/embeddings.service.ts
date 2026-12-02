import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** What the migration's `vector(1536)` column was sized for. */
export const EMBEDDING_MODEL = 'text-embedding-3-small';
export const EMBEDDING_DIMENSIONS = 1536;

/** Past what any one passage should be, and well inside the model's limit. */
const MAX_CHARS = 8000;

/** OpenAI takes a batch; sending one passage per request would be absurd. */
const BATCH = 96;

interface EmbeddingResponse {
  data: { index: number; embedding: number[] }[];
}

/**
 * Turns text into the vectors search compares.
 *
 * Deliberately able to be absent. Without an API key configured the service
 * reports itself unavailable and every caller falls back to matching words,
 * which is what search did before any of this existed. An environment with no
 * key — a developer's laptop, a test run, a deployment where somebody has not
 * yet put the secret in — should be a worse search, not a broken product.
 */
@Injectable()
export class EmbeddingsService {
  private readonly logger = new Logger(EmbeddingsService.name);
  private readonly apiKey: string | undefined;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('OPENAI_API_KEY')?.trim() || undefined;
    if (!this.apiKey) {
      this.logger.warn(
        'No OPENAI_API_KEY: lectures will not be indexed and search falls back to matching words.',
      );
    }
  }

  get isAvailable(): boolean {
    return this.apiKey !== undefined;
  }

  get model(): string {
    return EMBEDDING_MODEL;
  }

  /**
   * Embed several passages at once, in the order they were given.
   *
   * Returns null rather than throwing when there is no key, because "we cannot
   * index this" is an ordinary state here and not an error anybody can act on.
   * A failed call *is* thrown: that one is a key that has stopped working or a
   * quota that has run out, and it should be visible.
   */
  async embed(texts: string[]): Promise<number[][] | null> {
    if (!this.apiKey || !texts.length) return null;

    const vectors: number[][] = [];
    for (let at = 0; at < texts.length; at += BATCH) {
      const slice = texts
        .slice(at, at + BATCH)
        .map((text) => text.slice(0, MAX_CHARS));

      const response = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model: EMBEDDING_MODEL, input: slice }),
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(
          `Embedding request failed (${response.status}): ${detail.slice(0, 300)}`,
        );
      }

      const body = (await response.json()) as EmbeddingResponse;
      // Sorted by index rather than trusted to arrive in order: the batch is
      // matched back to passages positionally, and one swapped pair would file
      // a lecture's text under another lecture's meaning.
      for (const row of [...body.data].sort((a, b) => a.index - b.index)) {
        vectors.push(row.embedding);
      }
    }

    return vectors;
  }

  /** One passage, for a search query. */
  async embedOne(text: string): Promise<number[] | null> {
    const vectors = await this.embed([text]);
    return vectors?.[0] ?? null;
  }
}
