/**
 * Minimal `DOMMatrix` shim so `pdfjs-dist` 6 can be imported under Node.
 *
 * pdfjs-dist keeps an *optional* `@napi-rs/canvas` dependency and takes
 * `DOMMatrix`/`Path2D` from it. When that native binding is missing — the
 * normal case on a machine where the platform-specific package was never
 * installed — pdfjs still evaluates `const SCALE_MATRIX = new DOMMatrix()` at
 * module scope, so the bare `import` throws `ReferenceError: DOMMatrix is not
 * defined` before any of our code runs:
 *
 *   const SCALE_MATRIX = new DOMMatrix();   // pdfjs-dist/legacy/build/pdf.mjs
 *
 * DocIndex never renders a page: text items come from `getTextContent` and
 * images from the operator list, so nothing consumes the matrix beyond
 * construction. A plain affine 2-D matrix is therefore enough, and it avoids
 * forcing a native canvas dependency onto every platform.
 *
 * Load this module *before* pdfjs (ESM evaluates imports in source order); it
 * installs the global as a side effect and never replaces an existing one, so a
 * real canvas implementation always wins.
 *
 * @module docindex/ingest/parsers/dom-matrix
 */
/** The six meaningful members of a 2-D affine matrix. */
export interface Matrix2DValues {
    a: number;
    b: number;
    c: number;
    d: number;
    e: number;
    f: number;
}
/**
 * Affine 2-D matrix with the mutable `DOMMatrix` surface pdfjs can touch.
 * Every `*Self` method mutates and returns `this`; every non-`Self` method
 * returns a new matrix, matching the DOM spec shape.
 */
export declare class DOMMatrix2D implements Matrix2DValues {
    a: number;
    b: number;
    c: number;
    d: number;
    e: number;
    f: number;
    constructor(init?: Matrix2DValues | readonly number[] | null);
    /** This shim only models the 2-D case. */
    get is2D(): boolean;
    get isIdentity(): boolean;
    multiplySelf(other: Matrix2DValues): this;
    multiply(other: Matrix2DValues): DOMMatrix2D;
    /** Replace this matrix with `other × this`. Snapshot first: assignment mutates. */
    preMultiplySelf(other: Matrix2DValues): this;
    translate(tx?: number, ty?: number): DOMMatrix2D;
    translateSelf(tx?: number, ty?: number): this;
    scale(sx?: number, sy?: number, _sz?: number, _ox?: number, _oy?: number, _oz?: number): DOMMatrix2D;
    scaleSelf(sx?: number, sy?: number, _sz?: number, _ox?: number, _oy?: number, _oz?: number): this;
    rotate(deg?: number): DOMMatrix2D;
    rotateSelf(deg?: number): this;
    invertSelf(): this;
    inverse(): DOMMatrix2D;
    transformPoint(point?: {
        x?: number;
        y?: number;
    }): {
        x: number;
        y: number;
        z: number;
        w: number;
    };
    toFloat32Array(): Float32Array;
    toFloat64Array(): Float64Array;
    toJSON(): Record<string, number | boolean>;
    toString(): string;
}
/** Install the shim only when no real `DOMMatrix` is available. */
export declare function installDOMMatrixShim(): void;
//# sourceMappingURL=dom-matrix.d.ts.map