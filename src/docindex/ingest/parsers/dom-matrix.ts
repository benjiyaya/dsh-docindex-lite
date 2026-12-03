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

const IDENTITY: Matrix2DValues = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/** Read a 6-element (2-D) or 16-element (4x4, `m11`..`m44`) matrix sequence. */
function fromSequence(values: readonly number[]): Matrix2DValues {
  if (values.length === 6) {
    return {
      a: values[0] ?? 1,
      b: values[1] ?? 0,
      c: values[2] ?? 0,
      d: values[3] ?? 1,
      e: values[4] ?? 0,
      f: values[5] ?? 0,
    };
  }
  if (values.length === 16) {
    // Column-major: a=m11, b=m12, c=m21, d=m22, e=m41, f=m42.
    return {
      a: values[0] ?? 1,
      b: values[1] ?? 0,
      c: values[4] ?? 0,
      d: values[5] ?? 1,
      e: values[12] ?? 0,
      f: values[13] ?? 0,
    };
  }
  return { ...IDENTITY };
}

function readInit(init: Matrix2DValues | readonly number[] | null | undefined): Matrix2DValues {
  if (init === null || init === undefined) return { ...IDENTITY };
  if (Array.isArray(init)) return fromSequence(init as readonly number[]);
  const values = init as Matrix2DValues;
  return {
    a: values.a ?? 1,
    b: values.b ?? 0,
    c: values.c ?? 0,
    d: values.d ?? 1,
    e: values.e ?? 0,
    f: values.f ?? 0,
  };
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Affine 2-D matrix with the mutable `DOMMatrix` surface pdfjs can touch.
 * Every `*Self` method mutates and returns `this`; every non-`Self` method
 * returns a new matrix, matching the DOM spec shape.
 */
export class DOMMatrix2D implements Matrix2DValues {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;

  constructor(init?: Matrix2DValues | readonly number[] | null) {
    const values = readInit(init);
    this.a = values.a;
    this.b = values.b;
    this.c = values.c;
    this.d = values.d;
    this.e = values.e;
    this.f = values.f;
  }

  /** This shim only models the 2-D case. */
  get is2D(): boolean {
    return true;
  }

  get isIdentity(): boolean {
    return (
      this.a === 1 && this.b === 0 && this.c === 0 && this.d === 1 && this.e === 0 && this.f === 0
    );
  }

  multiplySelf(other: Matrix2DValues): this {
    const { a, b, c, d, e, f } = this;
    this.a = a * other.a + c * other.b;
    this.b = b * other.a + d * other.b;
    this.c = a * other.c + c * other.d;
    this.d = b * other.c + d * other.d;
    this.e = a * other.e + c * other.f + e;
    this.f = b * other.e + d * other.f + f;
    return this;
  }

  multiply(other: Matrix2DValues): DOMMatrix2D {
    return new DOMMatrix2D(this).multiplySelf(other);
  }

  /** Replace this matrix with `other × this`. Snapshot first: assignment mutates. */
  preMultiplySelf(other: Matrix2DValues): this {
    const { a, b, c, d, e, f } = this;
    this.a = other.a * a + other.c * b;
    this.b = other.b * a + other.d * b;
    this.c = other.a * c + other.c * d;
    this.d = other.b * c + other.d * d;
    this.e = other.a * e + other.c * f + other.e;
    this.f = other.b * e + other.d * f + other.f;
    return this;
  }

  translate(tx = 0, ty = 0): DOMMatrix2D {
    return new DOMMatrix2D(this).translateSelf(tx, ty);
  }

  translateSelf(tx = 0, ty = 0): this {
    return this.multiplySelf({ a: 1, b: 0, c: 0, d: 1, e: tx, f: ty });
  }

  scale(sx = 1, sy = sx, _sz = 1, _ox = 0, _oy = 0, _oz = 0): DOMMatrix2D {
    return new DOMMatrix2D(this).scaleSelf(sx, sy);
  }

  scaleSelf(sx = 1, sy = sx, _sz = 1, _ox = 0, _oy = 0, _oz = 0): this {
    return this.multiplySelf({ a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 });
  }

  rotate(deg = 0): DOMMatrix2D {
    return new DOMMatrix2D(this).rotateSelf(deg);
  }

  rotateSelf(deg = 0): this {
    const radians = toRadians(deg);
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    return this.multiplySelf({ a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 });
  }

  invertSelf(): this {
    const { a, b, c, d, e, f } = this;
    const determinant = a * d - b * c;
    // A singular matrix has no inverse; the spec yields NaN in that case.
    if (determinant === 0) {
      this.a = Number.NaN;
      this.b = Number.NaN;
      this.c = Number.NaN;
      this.d = Number.NaN;
      this.e = Number.NaN;
      this.f = Number.NaN;
      return this;
    }
    const inverse = 1 / determinant;
    this.a = d * inverse;
    this.b = -b * inverse;
    this.c = -c * inverse;
    this.d = a * inverse;
    this.e = (c * f - d * e) * inverse;
    this.f = (b * e - a * f) * inverse;
    return this;
  }

  inverse(): DOMMatrix2D {
    return new DOMMatrix2D(this).invertSelf();
  }

  transformPoint(point: { x?: number; y?: number } = {}): { x: number; y: number; z: number; w: number } {
    const x = point.x ?? 0;
    const y = point.y ?? 0;
    return { x: this.a * x + this.c * y + this.e, y: this.b * x + this.d * y + this.f, z: 0, w: 1 };
  }

  toFloat32Array(): Float32Array {
    const { a, b, c, d, e, f } = this;
    return new Float32Array([a, b, 0, 0, c, d, 0, 0, 0, 0, 1, 0, e, f, 0, 1]);
  }

  toFloat64Array(): Float64Array {
    const { a, b, c, d, e, f } = this;
    return new Float64Array([a, b, 0, 0, c, d, 0, 0, 0, 0, 1, 0, e, f, 0, 1]);
  }

  toJSON(): Record<string, number | boolean> {
    const { a, b, c, d, e, f } = this;
    return { a, b, c, d, e, f, is2D: true, isIdentity: this.isIdentity };
  }

  toString(): string {
    return `matrix(${this.a}, ${this.b}, ${this.c}, ${this.d}, ${this.e}, ${this.f})`;
  }
}

type DomMatrixGlobal = typeof globalThis & { DOMMatrix?: unknown };

/** Install the shim only when no real `DOMMatrix` is available. */
export function installDOMMatrixShim(): void {
  const scope = globalThis as DomMatrixGlobal;
  if (typeof scope.DOMMatrix === "function") return;
  scope.DOMMatrix = DOMMatrix2D;
}

installDOMMatrixShim();
