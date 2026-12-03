/**
 * Document similarity, in one place.
 *
 * Two features ask the same question — "do these two documents cover the same
 * ground?" — from different sides: the ingest path asks it about a document that
 * has not been stored yet (is this a duplicate?), and the knowledge-base page
 * asks it about the documents that have (draw the edges, flag the near-copies).
 *
 * Both use the same arithmetic, so a number means the same thing in both places.
 * It is also the arithmetic the retrieval cache already makes available: every
 * section in the base keeps its tokenized title + body in `docindex_bm25`, so a
 * document profile costs one indexed read and no model call.
 *
 * Why tf-idf cosine rather than an embedding: DocIndex has no vector store by
 * design, and this measures exactly what a reader means by "the same content" —
 * shared vocabulary, discounted by how much of the base shares it. It is
 * deterministic, inspectable, and free.
 *
 * Measured on a real base (17 documents, 1,690 sections), comparing freshly
 * parsed text against an existing document's profile:
 *
 *   90.5%  a Markdown file vs the same file already indexed
 *   90.3%  a .docx vs the .md it was generated from            ← a true duplicate
 *   89.5%  a converted PDF vs its own stored row
 *   60.2%  two screenshots of the same application             ← the highest NON-duplicate
 *   49.6%  a deck rendered to PDF vs the deck's Markdown source
 *   18.6%  unrelated papers
 *
 * The bands therefore sit at 0.85 (refuse) and 0.70 (warn): above every
 * non-duplicate observed, below every duplicate observed, with the gap between
 * them reserved for the re-render case, where the same content legitimately
 * scores in the 80s.
 *
 * @module docindex/retrieve/similarity
 */

/** Raw term counts for one document. */
export type TermCounts = Map<string, number>;

/** Terms discounted by how many documents they appear in. */
export type WeightedTerms = Map<string, number>;

/** One document's weighted profile with its magnitude pre-computed. */
export interface Profile {
  readonly id: string;
  readonly terms: WeightedTerms;
  readonly norm: number;
}

/** Minimum term length, matching the BM25 tokenizer so profiles are comparable. */
const MIN_TERM_LENGTH = 3;

/**
 * Term counts over a token list.
 *
 * Tokens arrive already lowercased and stopword-filtered by the BM25 tokenizer;
 * the length floor is re-applied here because a profile built from a different
 * source (a raw parse, a cache row written by an older build) may not be.
 */
export function termCounts(tokens: Iterable<string>): TermCounts {
  const counts: TermCounts = new Map();
  for (const token of tokens) {
    if (typeof token !== "string" || token.length < MIN_TERM_LENGTH) continue;
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

/**
 * Turn term counts into comparable profiles.
 *
 * Weighting is the classic pair the retriever already relies on: a sublinear term
 * frequency, so a document that repeats a word forty times does not outrank one
 * that means it once, and an inverse document frequency over the corpus, so words
 * every document contains — "model", "agent", "the" — carry almost no signal.
 *
 * @param countsByDoc - term counts per document id. The corpus IS this map: idf is
 *   computed from it, which is why a candidate document must be passed in as one
 *   more entry only if it should also influence the weighting.
 */
export function buildProfiles(countsByDoc: Map<string, TermCounts>): Map<string, Profile> {
  const total = Math.max(countsByDoc.size, 1);
  const documentFrequency = new Map<string, number>();
  for (const counts of countsByDoc.values()) {
    for (const term of counts.keys()) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }

  const profiles = new Map<string, Profile>();
  for (const [id, counts] of countsByDoc) {
    const terms: WeightedTerms = new Map();
    let sum = 0;
    for (const [term, count] of counts) {
      const weight =
        (1 + Math.log(count)) * Math.log(1 + total / (1 + (documentFrequency.get(term) ?? 0)));
      terms.set(term, weight);
      sum += weight * weight;
    }
    profiles.set(id, { id, terms, norm: Math.sqrt(sum) || 1 });
  }
  return profiles;
}

/**
 * Cosine similarity of two profiles: the angle between them, not the distance.
 *
 * Length is deliberately ignored — a 153-page technical report and its 12-page
 * excerpt share their vocabulary, and a metric that punished the shorter one would
 * report a genuine duplicate as unrelated.
 */
export function cosine(a: Profile, b: Profile): number {
  const [smaller, larger] = a.terms.size <= b.terms.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [term, weight] of smaller.terms) {
    const other = larger.terms.get(term);
    if (other !== undefined) dot += weight * other;
  }
  if (dot <= 0) return 0;
  return dot / (a.norm * b.norm);
}

/**
 * The most similar documents to `candidate`, best first.
 *
 * @param candidate - profile of the document being asked about.
 * @param corpus - profiles of the documents to compare against.
 * @param limit - how many to return.
 * @param minScore - matches below this are dropped; a caller that wants the whole
 *   ranking passes 0.
 * @param exclude - ids to skip, most importantly the document itself when a
 *   re-ingest updates a document in place.
 */
export function mostSimilar(
  candidate: Profile,
  corpus: Iterable<Profile>,
  limit = 5,
  minScore = 0,
  exclude?: Iterable<string>,
): Array<{ id: string; score: number }> {
  const skipped = new Set(exclude ?? []);
  const hits: Array<{ id: string; score: number }> = [];
  for (const profile of corpus) {
    if (skipped.has(profile.id) || profile.id === candidate.id) continue;
    const score = cosine(candidate, profile);
    if (score < minScore) continue;
    hits.push({ id: profile.id, score });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}
