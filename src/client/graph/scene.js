/**
 * The knowledge graph's geometry: a 3D force layout, a pinhole camera, and a
 * depth-sorted painter's renderer, drawn on an ordinary 2D canvas.
 *
 * Why not three.js: a plugin bundle resolves only the shell's frozen module table,
 * which has no three in it, so adding it means either vendoring ~350 KB into the
 * bundle or pulling a script off a CDN — blocked by the page's content security
 * policy and pointless for a few hundred spheres anyway. Everything a legible 3D
 * graph needs is a rotation matrix, a perspective divide, and z-sorted fills;
 * that is a few hundred lines with no dependency, no extra download, and no
 * WebGL context to lose.
 *
 * The simulation settles on its own (`alpha` decays and the layout freezes), after
 * which the only per-frame work is projecting and painting — so orbiting a 900-node
 * graph costs about as much as redrawing it.
 */

const REPULSION = 2600;
const SPRING = 0.055;
const GRAVITY = 0.0016;
const SHELL = 0.02;
const DAMPING = 0.86;
const ALPHA_DECAY = 0.978;
const ALPHA_STOP = 0.006;
const MAX_VELOCITY = 12;

export class GraphScene {
  /**
   * @param {Array} nodes - `{id, kind, doc_id, parent, weight, depth, label}`.
   * @param {Array} edges - `{source, target, kind, weight}` with node ids.
   */
  constructor(nodes, edges) {
    this.nodes = nodes;
    this.index = new Map();
    nodes.forEach((node, i) => this.index.set(node.id, i));

    const n = nodes.length;
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.z = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.vz = new Float32Array(n);
    this.mass = new Float32Array(n);
    this.radius = new Float32Array(n);
    this.alpha = 1;

    /** Screen-space projection of each node, rebuilt every frame. */
    this.sx = new Float32Array(n);
    this.sy = new Float32Array(n);
    this.sz = new Float32Array(n);
    this.ss = new Float32Array(n);
    this.order = new Int32Array(n);

    this.links = edges
      .map((edge) => ({
        a: this.index.get(edge.source),
        b: this.index.get(edge.target),
        kind: edge.kind,
        weight: edge.weight,
      }))
      .filter((link) => link.a !== undefined && link.b !== undefined);

    /** Rest length per edge kind: hierarchy hugs, similarity keeps its distance. */
    this.rest = { containment: 34, similar: 190 };

    this.seed();
  }

  /**
   * Initial positions.
   *
   * Documents go on a Fibonacci sphere so nothing starts inside anything else,
   * and every section starts near its own document with a deterministic jitter.
   * Starting from a plausible shape is the difference between a layout that
   * converges in half a second and one that spends it untangling a hairball.
   */
  seed() {
    const docs = this.nodes.filter((node) => node.kind === 'doc');
    const docPos = new Map();
    const golden = Math.PI * (3 - Math.sqrt(5));
    const radius = 130 + docs.length * 9;
    docs.forEach((node, i) => {
      const y = docs.length === 1 ? 0 : 1 - (i / (docs.length - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      const at = this.index.get(node.id);
      this.x[at] = Math.cos(theta) * r * radius;
      this.y[at] = y * radius;
      this.z[at] = Math.sin(theta) * r * radius;
      docPos.set(node.id, [this.x[at], this.y[at], this.z[at]]);
    });

    for (const node of this.nodes) {
      const at = this.index.get(node.id);
      this.mass[at] = node.kind === 'doc' ? 7 : 1;
      this.radius[at] =
        node.kind === 'doc' ? 7.5 + Math.min(9, Math.log10(1 + (node.node_count || 1)) * 4) : 1.9 + Math.min(3.4, (node.weight || 1) * 0.5);

      const anchor = docPos.get(node.doc_id) || [0, 0, 0];
      if (node.kind === 'doc') continue;
      const spin = (at * 2.399963) % (Math.PI * 2);
      const shell = 30 + (node.depth || 1) * 34;
      this.x[at] = anchor[0] + Math.cos(spin) * shell;
      this.y[at] = anchor[1] + (((at * 7919) % 61) / 61 - 0.5) * shell * 1.4;
      this.z[at] = anchor[2] + Math.sin(spin) * shell;
    }
  }

  get settled() {
    return this.alpha < ALPHA_STOP;
  }

  /** One integration step. Cheap, and skipped entirely once the layout is cold. */
  tick() {
    if (this.settled) return false;
    const { x, y, z, vx, vy, vz, mass, nodes } = this;
    const n = nodes.length;
    const alpha = this.alpha;

    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        let dx = x[j] - x[i];
        let dy = y[j] - y[i];
        let dz = z[j] - z[i];
        let d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 62500) continue; // 250 units: beyond this the push is noise
        if (d2 < 0.02) {
          dx = ((i * 13 - j * 7) % 11) * 0.05;
          dy = ((i * 5 + j * 3) % 9) * 0.05;
          dz = ((i + j * 11) % 7) * 0.05;
          d2 = 0.02;
        }
        const inv = 1 / Math.sqrt(d2);
        const force = (REPULSION * alpha) / d2;
        const fx = dx * inv * force;
        const fy = dy * inv * force;
        const fz = dz * inv * force;
        vx[i] -= fx / mass[i];
        vy[i] -= fy / mass[i];
        vz[i] -= fz / mass[i];
        vx[j] += fx / mass[j];
        vy[j] += fy / mass[j];
        vz[j] += fz / mass[j];
      }
    }

    for (const link of this.links) {
      const { a, b, kind } = link;
      const rest = this.rest[kind] ?? 40;
      const dx = x[b] - x[a];
      const dy = y[b] - y[a];
      const dz = z[b] - z[a];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3;
      const pull = SPRING * (dist - rest) * alpha * (kind === 'similar' ? link.weight : 1);
      const fx = (dx / dist) * pull;
      const fy = (dy / dist) * pull;
      const fz = (dz / dist) * pull;
      vx[a] += fx / mass[a];
      vy[a] += fy / mass[a];
      vz[a] += fz / mass[a];
      vx[b] -= fx / mass[b];
      vy[b] -= fy / mass[b];
      vz[b] -= fz / mass[b];
    }

    // Sections drift onto a shell around their own document, which is what makes
    // one document read as one cluster instead of a smear across the field.
    for (let i = 0; i < n; i += 1) {
      const node = nodes[i];
      if (node.kind !== 'section' || node.parent === undefined) continue;
      const anchor = this.index.get(node.parent);
      if (anchor === undefined) continue;
      const want = 26 + (node.depth || 1) * 26;
      const dx = x[i] - x[anchor];
      const dy = y[i] - y[anchor];
      const dz = z[i] - z[anchor];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3;
      const shift = (want - dist) * SHELL * alpha;
      vx[i] += (dx / dist) * shift;
      vy[i] += (dy / dist) * shift;
      vz[i] += (dz / dist) * shift;
    }

    for (let i = 0; i < n; i += 1) {
      vx[i] -= x[i] * GRAVITY * alpha * mass[i];
      vy[i] -= y[i] * GRAVITY * alpha * mass[i];
      vz[i] -= z[i] * GRAVITY * alpha * mass[i];

      vx[i] *= DAMPING;
      vy[i] *= DAMPING;
      vz[i] *= DAMPING;

      x[i] += clampStep(vx[i]);
      y[i] += clampStep(vy[i]);
      z[i] += clampStep(vz[i]);
    }

    this.alpha *= ALPHA_DECAY;
    return true;
  }

  /** Reheat, so a filter change or a drag restarts relaxation from today's shape. */
  reheat(value = 0.55) {
    this.alpha = Math.max(this.alpha, value);
  }

  /** Run the layout forward without drawing, so the first frame is already a graph. */
  warm(steps = 45) {
    for (let i = 0; i < steps && !this.settled; i += 1) this.tick();
  }

  // ── Camera ───────────────────────────────────────────────────────────────

  camera() {
    return this.cam;
  }

  resetCamera() {
    let span = 1;
    for (let i = 0; i < this.nodes.length; i += 1) {
      const d = Math.hypot(this.x[i], this.y[i], this.z[i]);
      if (d > span) span = d;
    }
    this.cam = {
      yaw: 0.6,
      pitch: 0.32,
      distance: span * 2.4 + 120,
      focal: 900,
      tx: 0,
      ty: 0,
      tz: 0,
      zoom: 1,
    };
    this.span = span;
  }

  orbit(dx, dy) {
    this.cam.yaw += dx * 0.0055;
    this.cam.pitch = Math.max(-1.5, Math.min(1.5, this.cam.pitch + dy * 0.0055));
  }

  /** Wheel zoom around the point under the cursor, not around the screen centre. */
  zoomBy(factor, at) {
    const before = this.cam.distance;
    this.cam.distance = Math.max(60, Math.min(9000, before / factor));
    if (at) {
      const applied = before / this.cam.distance - 1;
      this.cam.tx += at.x * applied * 0.5;
      this.cam.ty += at.y * applied * 0.5;
    }
  }

  pan(dx, dy) {
    const scale = this.cam.distance / this.cam.focal;
    this.cam.tx -= dx * scale;
    this.cam.ty += dy * scale;
  }

  /** Smoothly aim at a node: the camera target lerps toward it over ticks. */
  focus(index) {
    if (index === undefined || index < 0) return;
    this.wantTarget = [this.x[index], this.y[index], this.z[index]];
    this.cam.distance = Math.max(180, Math.min(this.cam.distance, this.span * 1.2 + 160));
  }

  followCamera() {
    const want = this.wantTarget;
    if (want === undefined) return;
    this.cam.tx += (want[0] - this.cam.tx) * 0.12;
    this.cam.ty += (want[1] - this.cam.ty) * 0.12;
    this.cam.tz += (want[2] - this.cam.tz) * 0.12;
    if (Math.hypot(want[0] - this.cam.tx, want[1] - this.cam.ty, want[2] - this.cam.tz) < 1) {
      this.wantTarget = undefined;
    }
  }

  /**
   * Rotate world space into camera space and divide by depth.
   *
   * Yaw is applied about the vertical axis and pitch about the horizontal one,
   * which is the orbit a reader expects from dragging: the scene turns under the
   * cursor rather than the camera sliding around it.
   */
  project(width, height) {
    const { yaw, pitch, distance, focal, tx, ty, tz, zoom } = this.cam;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const cx = width / 2;
    const cyy = height / 2;
    const scale = zoom * Math.min(width, height) / 900;

    for (let i = 0; i < this.nodes.length; i += 1) {
      const ox = this.x[i] - tx;
      const oy = this.y[i] - ty;
      const oz = this.z[i] - tz;

      const ax = ox * cy - oz * sy;
      const az = ox * sy + oz * cy;
      const ay = oy * cp - az * sp;
      const back = oy * sp + az * cp;

      const depth = Math.max(24, distance - back);
      const k = (focal * scale) / depth;
      this.sx[i] = cx + ax * k;
      this.sy[i] = cyy - ay * k;
      this.sz[i] = back;
      this.ss[i] = k;
    }
    return scale;
  }

  /** Nearest node whose projected disc contains the pointer, front-most on a tie. */
  pick(px, py) {
    let best = -1;
    let bestDepth = -Infinity;
    for (let i = 0; i < this.nodes.length; i += 1) {
      const r = Math.max(6, this.radius[i] * this.ss[i] * 0.9);
      const dx = px - this.sx[i];
      const dy = py - this.sy[i];
      if (dx * dx + dy * dy > r * r) continue;
      if (this.sz[i] > bestDepth) {
        bestDepth = this.sz[i];
        best = i;
      }
    }
    return best;
  }

  /** Convert a pointer offset into a world-space direction for zoom-to-cursor. */
  unproject(px, py, width, height) {
    const { focal, zoom, distance } = this.cam;
    const scale = (zoom * Math.min(width, height)) / 900;
    const k = (focal * scale) / Math.max(24, distance);
    return { x: (px - width / 2) / k, y: -(py - height / 2) / k };
  }

  // ── Painting ─────────────────────────────────────────────────────────────

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{palette: object, labels: boolean, hovered: number, selected: number,
   *          dims: {edge: string, dim: string}}} options
   */
  render(ctx, options) {
    const { width, height, palette, labels = true } = options;
    const hovered = options.hovered ?? -1;
    const selected = options.selected ?? -1;
    const dpr = options.dpr ?? 1;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Painter's algorithm: far to near. Depth also drives opacity, which is what
    // gives a flat canvas its sense of distance. The index array is reused between
    // frames — a per-frame allocation here is 900 numbers 60 times a second.
    if (this.sorted === undefined || this.sorted.length !== this.nodes.length) {
      this.sorted = this.nodes.map((_, i) => i);
    }
    const sorted = this.sorted;
    const sz = this.sz;
    sorted.sort((a, b) => sz[a] - sz[b]);

    const near = this.cam.distance - this.span;
    const far = this.cam.distance + this.span;
    const fog = (i) => clamp01(1 - (this.sz[i] - near) / Math.max(1, far - near)) * 0.8 + 0.2;

    this.drawEdges(ctx, sorted, palette, options, fog, hovered, selected);
    this.drawNodes(ctx, sorted, palette, options, fog, hovered, selected);
    if (labels) this.drawLabels(ctx, sorted, palette, options, fog, hovered, selected);

    ctx.restore();
  }

  drawEdges(ctx, sorted, palette, options, fog, hovered, selected) {
    const emphasised = new Set();
    for (const focus of [hovered, selected]) {
      if (focus < 0) continue;
      for (const link of this.links) {
        if (link.a === focus || link.b === focus) emphasised.add(link);
      }
    }
    const styles = {
      containment: { color: palette.edge, width: 0.7, dash: undefined },
      similar: { color: palette.similarEdge, width: 1.1, dash: [6, 5] },
    };

    for (const kind of Object.keys(styles)) {
      const style = styles[kind];
      ctx.setLineDash(style.dash ?? []);
      ctx.lineWidth = style.width;
      ctx.strokeStyle = style.color;
      for (const link of this.links) {
        if (link.kind !== kind) continue;
        if (emphasised.size > 0 && !emphasised.has(link)) continue;
        ctx.globalAlpha = (kind === 'containment' ? 0.5 : 0.75) * Math.min(fog(link.a), fog(link.b));
        ctx.beginPath();
        ctx.moveTo(this.sx[link.a], this.sy[link.a]);
        ctx.lineTo(this.sx[link.b], this.sy[link.b]);
        ctx.stroke();
      }
      if (emphasised.size > 0) {
        // Draw the rest faintly underneath so context survives the highlight.
        ctx.setLineDash([]);
        ctx.strokeStyle = palette.edgeFaint;
        ctx.globalAlpha = 0.16;
        ctx.beginPath();
        for (const link of this.links) {
          if (link.kind === kind || emphasised.has(link)) continue;
          ctx.moveTo(this.sx[link.a], this.sy[link.a]);
          ctx.lineTo(this.sx[link.b], this.sy[link.b]);
        }
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  drawNodes(ctx, sorted, palette, options, fog, hovered, selected) {
    for (let position = sorted.length - 1; position >= 0; position -= 1) {
      const i = sorted[position];
      const node = this.nodes[i];
      const r = Math.max(1.2, this.radius[i] * this.ss[i]);
      const alpha = fog(i);
      const color = this.colorFor(node, palette);
      const isHot = i === hovered || i === selected;

      if (r > 2.2 && node.kind !== 'section') {
        // A soft halo, drawn additively, reads as light rather than as a sticker.
        const glow = ctx.createRadialGradient(this.sx[i], this.sy[i], 0, this.sx[i], this.sy[i], r * 3.4);
        glow.addColorStop(0, withAlpha(color, 0.34 * alpha));
        glow.addColorStop(1, withAlpha(color, 0));
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(this.sx[i], this.sy[i], r * 3.4, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }

      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(this.sx[i], this.sy[i], r, 0, TAU);
      ctx.fill();

      if (isHot) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = palette.ring;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(this.sx[i], this.sy[i], r + 5, 0, TAU);
        ctx.stroke();
      } else if (node.kind === 'doc') {
        ctx.globalAlpha = alpha * 0.8;
        ctx.strokeStyle = palette.ringSoft;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(this.sx[i], this.sy[i], r + 2.2, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawLabels(ctx, sorted, palette, options, fog, hovered, selected) {
    const showAll = this.nodes.length <= 90;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let position = sorted.length - 1; position >= 0; position -= 1) {
      const i = sorted[position];
      const node = this.nodes[i];
      const hot = i === hovered || i === selected;
      if (!hot && !(showAll && node.kind === 'doc')) continue;
      const r = Math.max(1.2, this.radius[i] * this.ss[i]);
      const size = hot ? 12 : 11;
      // A canvas font string cannot read a CSS variable, so the family is resolved
      // from the theme once and handed in with the palette.
      ctx.font = `${hot ? 600 : 500} ${size}px ${palette.font || 'ui-sans-serif, system-ui, sans-serif'}`;
      const label = node.label.length > 34 ? `${node.label.slice(0, 33)}…` : node.label;
      const width = ctx.measureText(label).width;
      const y = this.sy[i] + r + 6;
      ctx.globalAlpha = Math.min(1, fog(i) + 0.2);
      ctx.fillStyle = palette.scrim;
      roundRect(ctx, this.sx[i] - width / 2 - 4, y - 1, width + 8, size + 5, 3);
      ctx.fill();
      ctx.fillStyle = hot ? palette.ink : palette.inkSoft;
      ctx.fillText(label, this.sx[i], y + 1);
    }
    ctx.globalAlpha = 1;
  }

  colorFor(node, palette) {
    if (node.kind === 'section') {
      return node.depth === 1 ? palette.sectionTop : palette.section;
    }
    if (node.status === 'error') return palette.error;
    if (node.status === 'indexing') return palette.warn;
    return palette.docType?.[node.type] ?? palette.doc;
  }
}

const TAU = Math.PI * 2;

/**
 * Normalize any CSS colour to `#rrggbb` / `#rrggbbaa`.
 *
 * The browser resolves what it is given and hands back a form canvas gradients
 * accept, which is what lets the palette be pure theme tokens while the renderer
 * still gets to do arithmetic on its colours.
 */
export function toHexColor(ctx, color, fallback) {
  const before = ctx.fillStyle;
  try {
    ctx.fillStyle = color;
    const resolved = typeof ctx.fillStyle === 'string' ? ctx.fillStyle : '';
    if (/^#/.test(resolved)) return resolved;
    if (/^rgba?\(/.test(resolved)) {
      const parts = resolved.match(/[\d.]+/g) || [];
      const hex = (v) => Number(v).toString(16).padStart(2, '0');
      const alpha = parts.length > 3 ? hex(Math.round(Number(parts[3]) * 255)) : '';
      return `#${hex(parts[0])}${hex(parts[1])}${hex(parts[2])}${alpha}`;
    }
  } catch {
    // fall through to the caller's default
  } finally {
    ctx.fillStyle = before;
  }
  return fallback;
}

function clampStep(v) {
  if (v > MAX_VELOCITY) return MAX_VELOCITY;
  if (v < -MAX_VELOCITY) return -MAX_VELOCITY;
  return v;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * `#rrggbb` plus alpha, without pulling in a colour library.
 *
 * The palette is built from computed theme values, which are already hex or
 * `rgb()`/`oklch()` strings; anything non-hex is passed through untouched with a
 * `globalAlpha` applied by the caller instead.
 */
function withAlpha(color, alpha) {
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    const a = Math.round(clamp01(alpha) * 255)
      .toString(16)
      .padStart(2, '0');
    return `${color}${a}`;
  }
  return color;
}
