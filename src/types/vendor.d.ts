/**
 * Ambient declarations for untyped dependencies.
 *
 * `wink-bm25-text-search` ships no types and has no `@types/` package. The
 * surface below is the subset DocIndex actually calls, transcribed from the
 * package README, so the BM25 index keeps real type checking at its call sites
 * instead of degrading to `any`.
 *
 * @module types/vendor
 */

declare module "wink-bm25-text-search" {
  /** Field weighting + token-preparation configuration. */
  export interface BM25Config {
    fldWeights: Record<string, number>;
    bm25Params?: { k1?: number; b?: number; k?: number };
    ovFldNames?: string[];
  }

  /** One search result: `[docId, score]`. */
  export type BM25Result = [string, number];

  export interface BM25Engine {
    /** Set field weights and BM25 parameters. Call before adding documents. */
    defineConfig(config: BM25Config): number;
    /**
     * Register the token-preparation pipeline applied to both documents and
     * queries (e.g. tokenize → lowercase → remove stop words → stem).
     */
    definePrepTasks(tasks: Array<(text: string) => string | string[]>): number;
    /** Add one document under a caller-chosen id. */
    addDoc(doc: Record<string, string>, id: string): number;
    /**
     * Compute corpus-wide statistics. Must be called after the last `addDoc`
     * and before `search`; throws if the corpus is too small.
     */
    consolidate(): void;
    /** Query the index, returning `[id, score]` pairs ranked by relevance. */
    search(text: string, limit?: number): BM25Result[];
    /** Serialise the whole index to JSON. */
    exportJSON(): string;
    /** Restore an index previously produced by {@link exportJSON}. */
    importJSON(json: string): number;
    /** Discard all documents and statistics. */
    reset(): number;
  }

  /** Create a fresh BM25 engine instance. */
  export default function bm25(): BM25Engine;
}
