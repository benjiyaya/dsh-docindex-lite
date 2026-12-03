/**
 * The read model behind the DocIndex page: everything the browser shows about
 * the knowledge base, computed from SQLite in one pass per request.
 *
 * Two constraints shape this file.
 *
 *   - **No schema change.** The KB file is user data, and `KbDatabase` rejects a
 *     file stamped with another schema version rather than migrating it. So
 *     "file size" is not a column: it is derived per request from the source
 *     file on disk (`source_bytes`) plus the document's own footprint inside the
 *     database (`kb_bytes` — tree JSON + cached page text + BM25 rows). Both are
 *     honest numbers, and neither needs a migration.
 *
 *   - **A document's tree can be megabytes.** One 53-page paper stores a 6.3 MB
 *     `structure` blob. Parsing that on every poll would be silly, so the tree is
 *     projected once per (doc_id, updated_at) and the projection — node count,
 *     depth, compact nodes — is kept in memory. `updated_at` moves only on
 *     re-ingest, which makes the cache key exact rather than time-based.
 *
 * @module plugin/read-model
 */
import { stat } from "node:fs/promises";
import { TABLES } from "../collections.js";
/**
 * A tiny exact-key cache of tree projections.
 *
 * Keys are `doc_id` and freshness comes from the row's `updated_at`, so an entry
 * is never stale and never needs eviction on correctness grounds. The size cap
 * only bounds memory when a user points the plugin at a huge corpus: evicting is
 * always safe because a projection can be rebuilt from the database.
 */
class ProjectionCache {
    capacity;
    entries = new Map();
    constructor(capacity) {
        this.capacity = capacity;
    }
    get(docId, stamp) {
        const hit = this.entries.get(docId);
        if (hit === undefined || hit.stamp !== stamp)
            return undefined;
        // Refresh recency for the eviction victim.
        this.entries.delete(docId);
        this.entries.set(docId, hit);
        return hit.value;
    }
    set(docId, stamp, value) {
        this.entries.set(docId, { stamp, value });
        while (this.entries.size > this.capacity) {
            const oldest = this.entries.keys().next();
            if (oldest.done === true)
                break;
            this.entries.delete(oldest.value);
        }
    }
    delete(docId) {
        this.entries.delete(docId);
    }
    clear() {
        this.entries.clear();
    }
}
/** Walk a tree once, counting nodes and flattening them with their parents. */
function projectTree(structure) {
    const sections = [];
    let depth = 0;
    const visit = (node, parentId, level) => {
        if (level > depth)
            depth = level;
        const text = node.text ?? node.summary ?? "";
        sections.push({
            node_id: node.node_id,
            doc_id: "",
            parent_id: parentId,
            title: node.title,
            depth: level,
            ...(node.summary !== undefined && node.summary.length > 0
                ? { summary: clip(node.summary, 180) }
                : {}),
            start_index: node.start_index,
            end_index: node.end_index,
            weight: text.length,
        });
        for (const child of node.nodes ?? [])
            visit(child, node.node_id, level + 1);
    };
    for (const root of structure)
        visit(root, null, 1);
    return { nodeCount: sections.length, depth: Math.max(depth, sections.length > 0 ? 1 : 0), sections };
}
// ── Source-file size ───────────────────────────────────────────────────────
/**
 * Short-lived memo for `stat()` calls.
 *
 * The page polls the overview every few seconds; re-stating a hundred source
 * files each time is pure waste. Deletions show up at most `ttlMs` late, which
 * is invisible next to a knowledge base that changes on the order of minutes.
 */
class SizeMemo {
    ttlMs;
    hits = new Map();
    constructor(ttlMs) {
        this.ttlMs = ttlMs;
    }
    async size(path) {
        const now = Date.now();
        const hit = this.hits.get(path);
        if (hit !== undefined && now - hit.at < this.ttlMs)
            return hit.size;
        const info = await stat(path).catch(() => undefined);
        const size = info !== undefined && info.isFile() ? info.size : null;
        this.hits.set(path, { at: now, size });
        if (this.hits.size > 4096)
            this.hits.clear();
        return size;
    }
    forget(path) {
        this.hits.delete(path);
    }
}
// ── Cross-document similarity ──────────────────────────────────────────────
/**
 * Weighted term vectors for similarity edges, with no embeddings involved.
 *
 * `docindex_bm25` already stores one row per section holding the tokenized
 * title + summary. Term frequency from that, discounted by the usual inverse
 * document frequency, gives a per-document profile whose cosine with another
 * document's profile is a useful "these two cover similar ground" signal. It is
 * exact arithmetic over data the plugin already keeps, so it costs no model
 * calls and no new storage.
 */
class SimilarityIndex {
    ttlMs;
    vectors;
    builtAt = 0;
    signature = "";
    /**
     * Pair results are cached too, keyed by the same signature.
     *
     * The vectors change only when the corpus changes, but the page re-reads the
     * whole table every few seconds; recomputing an O(documents²) ranking on each
     * poll would make the cost grow with the square of a number the user cannot
     * see. Same signature, same answer, no second pass.
     */
    pairCache = new Map();
    constructor(ttlMs) {
        this.ttlMs = ttlMs;
    }
    /** Invalidate when the corpus changed, so a delete does not leave ghost edges. */
    invalidate() {
        this.vectors = undefined;
        this.builtAt = 0;
        this.pairCache.clear();
    }
    build(db, namespace) {
        const rows = db
            .prepare(`SELECT doc_id, tokens FROM ${TABLES.BM25} WHERE namespace = ?`)
            .all(namespace);
        const raw = new Map();
        const df = new Map();
        for (const row of rows) {
            let terms = raw.get(row.doc_id);
            if (terms === undefined)
                raw.set(row.doc_id, (terms = new Map()));
            let tokens;
            try {
                tokens = JSON.parse(row.tokens);
            }
            catch {
                continue;
            }
            if (!Array.isArray(tokens))
                continue;
            for (const token of tokens) {
                if (typeof token !== "string" || token.length < 3)
                    continue;
                terms.set(token, (terms.get(token) ?? 0) + 1);
            }
            // One document-frequency hit per (doc, term) pair, corrected below.
        }
        // Recompute document frequency exactly: a term counts once per document.
        for (const terms of raw.values()) {
            for (const term of terms.keys())
                df.set(term, (df.get(term) ?? 0) + 1);
        }
        const total = Math.max(raw.size, 1);
        const vectors = new Map();
        for (const [docId, terms] of raw) {
            const weighted = new Map();
            for (const [term, tf] of terms) {
                const idf = Math.log(1 + total / (1 + (df.get(term) ?? 0)));
                weighted.set(term, (1 + Math.log(tf)) * idf);
            }
            vectors.set(docId, weighted);
        }
        return vectors;
    }
    /**
     * The top `limit` most similar pairs, by cosine of the tf-idf profiles.
     * Terms that appear in every document carry no information, and the idf above
     * already flattens them; a minimum score keeps the graph readable.
     */
    pairs(db, namespace, limit, minScore) {
        const counts = db
            .prepare(`SELECT COUNT(DISTINCT doc_id) AS n, MAX(updated_at) AS stamp ` +
            `FROM ${TABLES.BM25} WHERE namespace = ?`)
            .get(namespace);
        const signature = `${namespace}:${Number(counts.n ?? 0)}:${String(counts.stamp ?? "")}`;
        const now = Date.now();
        if (this.vectors === undefined ||
            this.signature !== signature ||
            now - this.builtAt > this.ttlMs) {
            this.vectors = this.build(db, namespace);
            this.signature = signature;
            this.builtAt = now;
        }
        const docs = [...this.vectors.entries()];
        const norms = new Map();
        for (const [docId, terms] of docs) {
            let sum = 0;
            for (const w of terms.values())
                sum += w * w;
            norms.set(docId, Math.sqrt(sum) || 1);
        }
        const out = [];
        for (let i = 0; i < docs.length; i += 1) {
            const [idA, a] = docs[i];
            for (let j = i + 1; j < docs.length; j += 1) {
                const [idB, b] = docs[j];
                const [small, large] = a.size <= b.size ? [a, b] : [b, a];
                let dot = 0;
                for (const [term, wa] of small) {
                    const wb = large.get(term);
                    if (wb !== undefined)
                        dot += wa * wb;
                }
                if (dot <= 0)
                    continue;
                const score = dot / ((norms.get(idA) ?? 1) * (norms.get(idB) ?? 1));
                if (score >= minScore)
                    out.push({ a: idA, b: idB, score });
            }
        }
        out.sort((x, y) => y.score - x.score);
        return out.slice(0, limit);
    }
    /**
     * The single closest document to each one, above `minScore`.
     *
     * This is what turns "these two are alike" into a table badge: a duplicate is
     * a property of a row, and the page needs it per row rather than as an edge
     * list it would have to re-rank.
     */
    bestMatches(db, namespace, minScore) {
        const key = `${namespace}|${minScore}`;
        const counts = db
            .prepare(`SELECT COUNT(DISTINCT doc_id) AS n, MAX(updated_at) AS stamp ` +
            `FROM ${TABLES.BM25} WHERE namespace = ?`)
            .get(namespace);
        const signature = `${namespace}:${Number(counts.n ?? 0)}:${String(counts.stamp ?? "")}`;
        const cached = this.pairCache.get(key);
        // The signature is folded into the vector cache's own invalidation, so a
        // stale pair list can only survive as long as a stale vector set — which is
        // never, because build() re-runs on any signature change.
        if (cached !== undefined && this.signature.startsWith(signature)) {
            return bestFrom(cached);
        }
        const pairs = this.pairs(db, namespace, 500, minScore);
        this.pairCache.set(key, pairs);
        return bestFrom(pairs);
    }
}
/** For each document, its strongest partner. */
function bestFrom(pairs) {
    const best = new Map();
    for (const pair of pairs) {
        for (const [self, other] of [[pair.a, pair.b], [pair.b, pair.a]]) {
            const hit = best.get(self);
            if (hit === undefined || pair.score > hit.score) {
                best.set(self, { doc_id: other, score: pair.score });
            }
        }
    }
    return best;
}
const DOC_COLUMNS = `doc_id, namespace, doc_name, doc_description, type, page_count,
  line_count, source_path, source_url, tags, status, error_message,
  parser_used, ingest_cost, created_at, updated_at`;
/**
 * Reads the knowledge base for the browser page.
 *
 * One instance lives per plugin fiber; it owns only derived caches, never data,
 * so disposing it loses nothing.
 */
export class ReadModel {
    openDb;
    options;
    projections = new ProjectionCache(64);
    sizes = new SizeMemo(15_000);
    similarity = new SimilarityIndex(120_000);
    /**
     * @param openDb - the shared database handle, opened on demand. The knowledge
     * base opens lazily on first use, and a page that is merely polling the
     * overview must not be the thing that creates the file — so this takes the
     * opener rather than a handle.
     */
    constructor(openDb, options) {
        this.openDb = openDb;
        this.options = options;
    }
    /** Drop every derived cache. Called after an ingest or a delete. */
    invalidate(docId) {
        this.similarity.invalidate();
        if (docId === undefined)
            this.projections.clear();
        else
            this.projections.delete(docId);
    }
    forgetSource(path) {
        this.sizes.forget(path);
    }
    /** The documents table, newest first, with sizes and node counts. */
    async documents(filter = {}, active) {
        const db = await this.openDb();
        const rows = db
            .prepare(`SELECT ${DOC_COLUMNS} FROM ${TABLES.DOCS} WHERE namespace = ?`)
            .all(this.options.namespace);
        const foot = this.footprints(db);
        const near = this.similarity.bestMatches(db, this.options.namespace, this.options.nearDuplicateThreshold ?? 0.7);
        const names = new Map(rows.map((r) => [r.doc_id, r.doc_name]));
        const out = [];
        for (const row of rows) {
            const projection = await this.projection(db, row);
            const f = foot.get(row.doc_id) ?? emptyFootprint();
            const sourceBytes = row.source_path === null ? null : await this.sizes.size(row.source_path);
            const match = near.get(row.doc_id);
            out.push(withNearDuplicate(toRow(row, projection, f, sourceBytes, active), match === undefined
                ? undefined
                : {
                    doc_id: match.doc_id,
                    doc_name: names.get(match.doc_id) ?? match.doc_id,
                    similarity: match.score,
                }));
        }
        const query = filter.query?.trim().toLowerCase() ?? "";
        return out
            .filter((d) => {
            if (filter.status !== undefined && filter.status !== "all" && d.status !== filter.status) {
                return false;
            }
            if (filter.type !== undefined && filter.type !== "all" && d.type !== filter.type) {
                return false;
            }
            if (query.length === 0)
                return true;
            return (d.doc_name.toLowerCase().includes(query) ||
                d.description.toLowerCase().includes(query) ||
                d.doc_id.toLowerCase().includes(query) ||
                (d.source_path ?? "").toLowerCase().includes(query) ||
                d.tags.some((tag) => tag.toLowerCase().includes(query)));
        })
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    }
    /** Header totals: row counts, bytes, and per-type rollups. */
    async overview(active) {
        const documents = await this.documents({}, active);
        const byType = new Map();
        let sourceBytes = 0;
        let cost = 0;
        let indexed = 0;
        let indexing = 0;
        let errors = 0;
        let nodes = 0;
        let stored = 0;
        for (const doc of documents) {
            if (doc.status === "indexed")
                indexed += 1;
            else if (doc.status === "indexing")
                indexing += 1;
            else
                errors += 1;
            nodes += doc.node_count;
            stored += doc.kb_bytes;
            sourceBytes += doc.source_bytes ?? 0;
            cost += doc.ingest_cost ?? 0;
            const bucket = byType.get(doc.type) ?? { count: 0, bytes: 0 };
            bucket.count += 1;
            bucket.bytes += doc.kb_bytes;
            byType.set(doc.type, bucket);
        }
        const fileBytes = await this.sizes.size(this.options.databasePath);
        return {
            stats: {
                database_path: this.options.databasePath,
                database_bytes: fileBytes ?? 0,
                namespace: this.options.namespace,
                documents: documents.length,
                indexed,
                indexing,
                errors,
                nodes,
                stored_bytes: stored,
                source_bytes: sourceBytes,
                total_cost: cost,
                by_type: [...byType.entries()]
                    .map(([type, v]) => ({ type, ...v }))
                    .sort((a, b) => b.count - a.count),
            },
            documents,
        };
    }
    /** One document's row, for the response to its own ingest or a detail open. */
    async row(docId, active) {
        const db = await this.openDb();
        const record = db
            .prepare(`SELECT ${DOC_COLUMNS} FROM ${TABLES.DOCS} WHERE namespace = ? AND doc_id = ?`)
            .get(this.options.namespace, docId);
        if (record === undefined)
            return undefined;
        const projection = await this.projection(db, record);
        const sourceBytes = record.source_path === null ? null : await this.sizes.size(record.source_path);
        return toRow(record, projection, this.footprintFor(db, docId), sourceBytes, active);
    }
    /** One document's outline with per-section sizes, for the detail drawer. */
    async outline(docId) {
        const rows = await this.documents();
        return rows.find((d) => d.doc_id === docId);
    }
    /** Flat section list for one document, depth-limited by the caller. */
    async sections(docId, maxDepth) {
        const db = await this.openDb();
        const row = db
            .prepare(`SELECT ${DOC_COLUMNS} FROM ${TABLES.DOCS} WHERE namespace = ? AND doc_id = ?`)
            .get(this.options.namespace, docId);
        if (row === undefined)
            return [];
        const projection = await this.projection(db, row);
        return projection.sections.filter((s) => s.depth <= maxDepth);
    }
    /** The whole knowledge base as a graph the browser can lay out in 3D. */
    async graph(input = {}) {
        const namespace = this.options.namespace;
        const depth = clamp(input.depth ?? 2, 1, 6);
        const cap = clamp(input.maxNodes ?? 400, 10, this.options.maxGraphNodes);
        const wantSimilar = input.includeSimilarity !== false;
        const onlyDoc = input.docId !== undefined && input.docId.length > 0 ? input.docId : undefined;
        const db = await this.openDb();
        const docs = db
            .prepare(`SELECT ${DOC_COLUMNS} FROM ${TABLES.DOCS} WHERE namespace = ?`)
            .all(namespace);
        const selected = onlyDoc === undefined ? docs : docs.filter((d) => d.doc_id === onlyDoc);
        const foot = this.footprints(db);
        const nodes = [];
        const edges = [];
        let sectionTotal = 0;
        for (const row of selected) {
            const projection = await this.projection(db, row);
            sectionTotal += projection.nodeCount;
        }
        // Documents first: they anchor the layout and survive any section budget.
        for (const row of selected) {
            const f = foot.get(row.doc_id) ?? emptyFootprint();
            const docProjection = await this.projection(db, row);
            nodes.push({
                id: `doc:${row.doc_id}`,
                kind: "doc",
                label: row.doc_name,
                doc_id: row.doc_id,
                type: row.type,
                status: row.status,
                bytes: f.tree_bytes + f.page_bytes + f.bm25_bytes,
                node_count: docProjection.nodeCount,
                summary: row.doc_description || undefined,
                weight: 6 + Math.min(10, Math.log10(1 + f.tree_bytes)),
            });
        }
        // Sections breadth-first per document, so a capped budget stays shallow and
        // connected rather than deep and orphaned.
        let budget = cap;
        let truncated = false;
        for (const row of selected) {
            if (budget <= 0) {
                truncated = true;
                break;
            }
            const projection = await this.projection(db, row);
            const eligible = projection.sections.filter((s) => s.depth <= depth);
            if (eligible.length > budget)
                truncated = true;
            const taken = eligible.slice(0, budget);
            budget -= taken.length;
            const keep = new Set(taken.map((s) => s.node_id));
            for (const section of taken) {
                nodes.push({
                    id: `sec:${row.doc_id}:${section.node_id}`,
                    kind: "section",
                    label: section.title,
                    doc_id: row.doc_id,
                    parent: section.parent_id !== null && keep.has(section.parent_id)
                        ? `sec:${row.doc_id}:${section.parent_id}`
                        : `doc:${row.doc_id}`,
                    depth: section.depth,
                    ...(section.summary !== undefined ? { summary: section.summary } : {}),
                    weight: 1 + Math.min(6, Math.log10(1 + section.weight)),
                });
                const parent = nodes[nodes.length - 1].parent;
                edges.push({
                    source: parent,
                    target: `sec:${row.doc_id}:${section.node_id}`,
                    kind: "containment",
                    weight: 1,
                });
            }
        }
        let similarityPairs = 0;
        if (wantSimilar && nodes.length > 0) {
            try {
                const pairs = this.similarity.pairs(db, namespace, this.options.maxSimilarityEdges, this.options.minSimilarity);
                const present = new Set(nodes.map((n) => n.id));
                for (const pair of pairs) {
                    const a = `doc:${pair.a}`;
                    const b = `doc:${pair.b}`;
                    if (!present.has(a) || !present.has(b))
                        continue;
                    edges.push({ source: a, target: b, kind: "similar", weight: pair.score });
                    similarityPairs += 1;
                }
            }
            catch {
                // Similarity is decoration: an empty edge set must never cost the user
                // the graph they asked for.
                similarityPairs = 0;
            }
        }
        return {
            nodes,
            edges,
            meta: {
                namespace,
                document_count: selected.length,
                section_count: nodes.filter((n) => n.kind === "section").length,
                section_total: sectionTotal,
                depth,
                truncated,
                similarity_pairs: similarityPairs,
                generated_at: new Date().toISOString(),
            },
        };
    }
    /** Storage footprint of one document, without scanning the whole base. */
    footprintFor(db, docId) {
        const out = emptyFootprint();
        const ns = this.options.namespace;
        const tree = db
            .prepare(`SELECT LENGTH(structure) AS tree_bytes, LENGTH(pages) AS page_bytes
         FROM ${TABLES.TREES} WHERE namespace = ? AND doc_id = ?`)
            .get(ns, docId);
        if (tree !== undefined) {
            out.tree_bytes = tree.tree_bytes ?? 0;
            out.page_bytes = tree.page_bytes ?? 0;
        }
        const bm25 = db
            .prepare(`SELECT COUNT(*) AS rows_,
                COALESCE(SUM(LENGTH(tokens) + LENGTH(title)), 0) AS bytes
         FROM ${TABLES.BM25} WHERE namespace = ? AND doc_id = ?`)
            .get(ns, docId);
        out.bm25_rows = bm25.rows_;
        out.bm25_bytes = bm25.bytes;
        return out;
    }
    /** Row counts and byte totals per table, keyed by document. */
    footprints(db) {
        const out = new Map();
        const ensure = (docId) => {
            let hit = out.get(docId);
            if (hit === undefined)
                out.set(docId, (hit = emptyFootprint()));
            return hit;
        };
        for (const row of db
            .prepare(`SELECT doc_id, LENGTH(structure) AS tree_bytes, LENGTH(pages) AS page_bytes
         FROM ${TABLES.TREES} WHERE namespace = ?`)
            .all(this.options.namespace)) {
            const f = ensure(row.doc_id);
            f.tree_bytes = row.tree_bytes ?? 0;
            f.page_bytes = row.page_bytes ?? 0;
        }
        for (const row of db
            .prepare(`SELECT doc_id, COUNT(*) AS rows_, COALESCE(SUM(LENGTH(tokens) + LENGTH(title)), 0) AS bytes
         FROM ${TABLES.BM25} WHERE namespace = ? GROUP BY doc_id`)
            .all(this.options.namespace)) {
            const f = ensure(row.doc_id);
            f.bm25_rows = row.rows_;
            f.bm25_bytes = row.bytes;
        }
        return out;
    }
    /** Cached projection of one document's tree, parsing its JSON at most once. */
    async projection(db, row) {
        const cached = this.projections.get(row.doc_id, row.updated_at);
        if (cached !== undefined)
            return cached;
        const built = this.readTree(db, row.doc_id);
        this.projections.set(row.doc_id, row.updated_at, built);
        return built;
    }
    /**
     * Parse and flatten one tree. Only reached on a cache miss, which in practice
     * means the first look after an ingest — `updated_at` is part of the key.
     */
    readTree(db, docId) {
        const row = db
            .prepare(`SELECT structure FROM ${TABLES.TREES} WHERE namespace = ? AND doc_id = ?`)
            .get(this.options.namespace, docId);
        if (row === undefined)
            return { nodeCount: 0, depth: 0, sections: [] };
        let parsed;
        try {
            parsed = JSON.parse(row.structure);
        }
        catch {
            return { nodeCount: 0, depth: 0, sections: [] };
        }
        if (!Array.isArray(parsed))
            return { nodeCount: 0, depth: 0, sections: [] };
        const projection = projectTree(parsed);
        for (const section of projection.sections)
            section.doc_id = docId;
        return projection;
    }
}
// ── helpers ────────────────────────────────────────────────────────────────
function emptyFootprint() {
    return {
        tree_bytes: 0,
        page_bytes: 0,
        bm25_rows: 0,
        bm25_bytes: 0,
    };
}
function toRow(row, projection, foot, sourceBytes, active) {
    let tags = [];
    try {
        const parsed = JSON.parse(row.tags ?? "[]");
        if (Array.isArray(parsed)) {
            tags = parsed.filter((t) => typeof t === "string");
        }
    }
    catch {
        tags = [];
    }
    const live = active?.get(row.doc_id) ??
        (row.source_path !== null ? active?.get(`path:${row.source_path}`) : undefined);
    return {
        doc_id: row.doc_id,
        doc_name: row.doc_name,
        type: row.type,
        status: live !== undefined && row.status === "indexing" ? "indexing" : row.status,
        description: row.doc_description || row.doc_name,
        ...(row.error_message !== null ? { error_message: row.error_message } : {}),
        ...(row.parser_used !== null ? { parser_used: row.parser_used } : {}),
        ...(row.source_path !== null ? { source_path: row.source_path } : {}),
        ...(row.source_url !== null ? { source_url: row.source_url } : {}),
        tags,
        source_bytes: sourceBytes,
        source_exists: row.source_path === null ? false : sourceBytes !== null,
        node_count: projection.nodeCount,
        bm25_rows: foot.bm25_rows,
        tree_depth: projection.depth,
        kb_bytes: foot.tree_bytes + foot.page_bytes + foot.bm25_bytes,
        tree_bytes: foot.tree_bytes,
        page_bytes: foot.page_bytes,
        bm25_bytes: foot.bm25_bytes,
        ...(row.page_count !== null ? { page_count: row.page_count } : {}),
        ...(row.line_count !== null ? { line_count: row.line_count } : {}),
        ...(row.ingest_cost !== null ? { ingest_cost: row.ingest_cost } : {}),
        created_at: row.created_at,
        updated_at: row.updated_at,
        ...(live !== undefined
            ? { active: { started_at: new Date(live.startedAt).toISOString(), via: live.via } }
            : {}),
    };
}
/** Attach the near-duplicate badge without disturbing the other fields. */
function withNearDuplicate(row, match) {
    if (match === undefined)
        return row;
    return { ...row, near_duplicate: match };
}
function clip(text, max) {
    const flat = text.replace(/\s+/g, " ").trim();
    return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}
function clamp(value, low, high) {
    if (!Number.isFinite(value))
        return low;
    return Math.min(high, Math.max(low, Math.round(value)));
}
//# sourceMappingURL=read-model.js.map