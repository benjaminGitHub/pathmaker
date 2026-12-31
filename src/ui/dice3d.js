// True WebGL Rounded-Edge 3D d6 Dice Renderer
// Zero external dependencies: procedural chamfered rounded-box mesh, matte-satin tabletop lighting,
// dead-centered high-DPI vector icon face atlases, and dynamic height-coupled felt drop shadows.

import { DICE_DEFS } from '../data/cards.js';

const VERT_DIE = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  attribute vec2 aUv;

  uniform mat4 uProj;
  uniform mat4 uModel;
  uniform mat3 uNormalMat;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(uNormalMat * aNormal);
    vUv = aUv;
    gl_Position = uProj * wp;
  }
`;

const FRAG_DIE = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
  #else
    precision mediump float;
  #endif

  uniform sampler2D uAtlas;
  uniform vec3 uCamPos;
  uniform float uOpacity;
  uniform vec3 uGlowColor;
  uniform float uGlowStrength;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCamPos - vWorldPos);

    // Raking side-overhead tabletop light: illuminates rounded bevel edges cleanly
    // without blowing out the flat top face with milky glare
    vec3 L1 = normalize(vec3(-0.58, 0.62, 0.52));
    vec3 L2 = normalize(vec3(0.55, -0.45, 0.70));

    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float topLight = max(N.z, 0.0);

    // Subtle satin sheen tightly focused on curved edges (strictly guard pow() bases > 0
    // so mobile GLES/Vulkan drivers never produce NaN -> black flat faces when N == V)
    vec3 H1 = normalize(L1 + V);
    float ndh = clamp(dot(N, H1), 0.0, 1.0);
    float spec1 = ndh > 0.001 ? pow(ndh, 68.0) : 0.0;
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float oneMinusNdv = clamp(1.0 - ndv, 0.0, 1.0);
    float fresnel = oneMinusNdv > 0.001 ? pow(oneMinusNdv, 3.6) : 0.0;

    vec4 tex = texture2D(uAtlas, vUv);
    vec3 baseCol = tex.rgb;

    // Clean matte-satin acrylic shading: rich true color on top, crisp shading on curved sides
    float shade = 0.50 + 0.28 * topLight + 0.24 * diff1 + 0.10 * diff2;
    vec3 lit = baseCol * shade;
    lit += vec3(1.0, 0.97, 0.90) * spec1 * 0.20;
    lit += mix(baseCol, vec3(1.0, 0.96, 0.88), 0.35) * fresnel * 0.08;

    // Special landing / hover / boss-flare emissive rim & face glow
    if (uGlowStrength > 0.001) {
      float rimBoost = 0.38 + 0.62 * fresnel;
      lit += uGlowColor * uGlowStrength * rimBoost;
    }

    gl_FragColor = vec4(lit, tex.a * uOpacity);
  }
`;

const VERT_SHADOW = `
  attribute vec2 aQuad;
  uniform mat4 uProj;
  uniform vec2 uCenter;
  uniform float uRadius;
  uniform float uYawRad;

  varying vec2 vLocal;

  void main() {
    vLocal = aQuad;
    float c = cos(uYawRad);
    float s = sin(uYawRad);
    vec2 rot = vec2(aQuad.x * c - aQuad.y * s, aQuad.x * s + aQuad.y * c) * uRadius;
    vec4 wp = vec4(uCenter + rot, 0.15, 1.0);
    gl_Position = uProj * wp;
  }
`;

const FRAG_SHADOW = `
  precision mediump float;
  uniform float uAlpha;
  varying vec2 vLocal;

  void main() {
    vec2 q = abs(vLocal) - vec2(0.42);
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float a = (1.0 - smoothstep(-0.08, 0.56, d)) * uAlpha;
    gl_FragColor = vec4(0.02, 0.03, 0.02, a);
  }
`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const err = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`WebGL shader error: ${err}`);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const err = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`WebGL link error: ${err}`);
  }
  return prog;
}

/**
 * Generates a closed, smooth rounded-edge d6 mesh with exact analytic vertex normals
 * across all 12 rounded edges and 8 spherical corners.
 * UVs are derived directly from the projected 3D position on each face's tangent plane
 * so face icons sit 100% geometrically centered without corner warp.
 */
function buildRoundedCubeGeometry(cornerRadius = 0.25, segs = 14) {
  const inner = 1.0 - cornerRadius;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  // 6 faces with CCW outward winding (cross(u, v) === n)
  const faceSpecs = [
    // 0: top (+Z), col 0 row 0
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], col: 0, row: 0 },
    // 1: bottom (-Z), col 1 row 0
    { n: [0, 0, -1], u: [1, 0, 0], v: [0, -1, 0], col: 1, row: 0 },
    // 2: right (+X), col 2 row 0
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], col: 2, row: 0 },
    // 3: left (-X), col 0 row 1
    { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], col: 0, row: 1 },
    // 4: back (+Y), col 1 row 1
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], col: 1, row: 1 },
    // 5: front (-Y), col 2 row 1
    { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], col: 2, row: 1 },
  ];

  // Power-of-two atlas: 2048x1024 (each cell is 512x512 -> cellW = 0.25, cellH = 0.5)
  const padU = 0.004;
  const padV = 0.008;
  const cellW = 0.25;
  const cellH = 0.5;

  let vertBase = 0;
  for (const f of faceSpecs) {
    for (let iy = 0; iy <= segs; iy++) {
      const ty = iy / segs;
      const sv = ty * 2 - 1;
      for (let ix = 0; ix <= segs; ix++) {
        const tx = ix / segs;
        const su = tx * 2 - 1;

        const px = f.n[0] + su * f.u[0] + sv * f.v[0];
        const py = f.n[1] + su * f.u[1] + sv * f.v[1];
        const pz = f.n[2] + su * f.u[2] + sv * f.v[2];

        const cx = Math.max(-inner, Math.min(inner, px));
        const cy = Math.max(-inner, Math.min(inner, py));
        const cz = Math.max(-inner, Math.min(inner, pz));

        const dx = px - cx;
        const dy = py - cy;
        const dz = pz - cz;
        const dlen = Math.hypot(dx, dy, dz);

        let rx, ry, rz, nx, ny, nz;
        if (dlen > 1e-6) {
          nx = dx / dlen;
          ny = dy / dlen;
          nz = dz / dlen;
          rx = cx + nx * cornerRadius;
          ry = cy + ny * cornerRadius;
          rz = cz + nz * cornerRadius;
        } else {
          rx = px;
          ry = py;
          rz = pz;
          nx = f.n[0];
          ny = f.n[1];
          nz = f.n[2];
        }

        positions.push(rx, ry, rz);
        normals.push(nx, ny, nz);

        // Planar UV projection from actual rounded 3D position -> exact geometric centering on flat face
        const projU = rx * f.u[0] + ry * f.u[1] + rz * f.u[2]; // [-1..1]
        const projV = rx * f.v[0] + ry * f.v[1] + rz * f.v[2]; // [-1..1]
        const u01 = Math.max(0, Math.min(1, projU * 0.5 + 0.5));
        const v01 = Math.max(0, Math.min(1, 0.5 - projV * 0.5));

        const uCell = f.col * cellW + padU + u01 * (cellW - 2 * padU);
        const vCell = f.row * cellH + padV + v01 * (cellH - 2 * padV);
        uvs.push(uCell, vCell);
      }
    }

    const rowStride = segs + 1;
    for (let iy = 0; iy < segs; iy++) {
      for (let ix = 0; ix < segs; ix++) {
        const a = vertBase + iy * rowStride + ix;
        const b = a + 1;
        const c = a + rowStride;
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }
    vertBase += rowStride * rowStride;
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

function drawVectorFaceSymbol(ctx, cx, cy, face, fgColor, isLightBody) {
  ctx.save();
  ctx.fillStyle = fgColor;
  ctx.strokeStyle = fgColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Crisp subtle engraved drop shadow behind symbol for high-contrast legibility
  const shadowCol = isLightBody ? 'rgba(255, 245, 200, 0.45)' : 'rgba(0, 0, 0, 0.45)';

  if (face === 'hit') {
    // Dead-centered bold crossed twin swords (pure crisp vector icon, zero fuzzy micro-text)
    const drawSwords = (ox, oy, col) => {
      ctx.save();
      ctx.fillStyle = col;
      for (const sign of [-1, 1]) {
        ctx.save();
        ctx.translate(cx + ox, cy + oy);
        ctx.rotate(sign * (Math.PI / 4));
        // Symmetrical blade & hilt balanced around y=0
        ctx.beginPath();
        ctx.moveTo(0, -118);
        ctx.lineTo(19, -82);
        ctx.lineTo(14, 34);
        ctx.lineTo(-14, 34);
        ctx.lineTo(-19, -82);
        ctx.closePath();
        ctx.fill();
        // Crossguard
        ctx.beginPath();
        ctx.roundRect(-42, 30, 84, 18, 6);
        ctx.fill();
        // Grip
        ctx.fillRect(-10, 46, 20, 40);
        // Pommel
        ctx.beginPath();
        ctx.arc(0, 96, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    };
    drawSwords(0, 6, shadowCol);
    drawSwords(0, 0, fgColor);
  } else if (face === 'block') {
    // Dead-centered bold heraldic kite shield
    const drawShield = (ox, oy, col) => {
      ctx.save();
      ctx.translate(cx + ox, cy + oy);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -110);
      ctx.lineTo(92, -74);
      ctx.lineTo(82, 12);
      ctx.quadraticCurveTo(64, 78, 0, 114);
      ctx.quadraticCurveTo(-64, 78, -82, 12);
      ctx.lineTo(-92, -74);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawShield(0, 6, shadowCol);
    drawShield(0, 0, fgColor);

    // Subtle engraved inner cross emblem on the shield
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = isLightBody ? 'rgba(212, 166, 42, 0.72)' : 'rgba(0, 0, 0, 0.38)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(0, -76);
    ctx.lineTo(0, 76);
    ctx.moveTo(-54, -22);
    ctx.lineTo(54, -22);
    ctx.stroke();
    ctx.restore();
  } else if (face === 'injury' || face === 'injury2') {
    // 3-talon beast claw icon (matches HP pending-injury claws)
    const drawSingleClaw = (tx, ty, sc, rot, col) => {
      ctx.save();
      ctx.translate(cx + tx, cy + ty);
      if (rot) ctx.rotate(rot);
      if (sc !== 1) ctx.scale(sc, sc);
      ctx.fillStyle = col;

      // Left talon
      ctx.beginPath();
      ctx.moveTo(-82, -97);
      ctx.bezierCurveTo(-101, -36, -90, 26, -61, 87);
      ctx.bezierCurveTo(-55, 31, -48, -20, -34, -74);
      ctx.closePath();
      ctx.fill();

      // Center talon (longest)
      ctx.beginPath();
      ctx.moveTo(-17, -112);
      ctx.bezierCurveTo(-28, -41, -21, 31, 4, 112);
      ctx.bezierCurveTo(18, 36, 26, -31, 31, -102);
      ctx.closePath();
      ctx.fill();

      // Right talon
      ctx.beginPath();
      ctx.moveTo(49, -92);
      ctx.bezierCurveTo(51, -31, 61, 26, 58, 82);
      ctx.bezierCurveTo(85, 26, 97, -31, 92, -79);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    };

    if (face === 'injury2') {
      // Double Claw: two unmistakable side-by-side 3-talon slashes with warm gilded-ivory highlight
      const dblColor = '#ffe9a8';
      drawSingleClaw(-78, -4, 0.68, -0.14, shadowCol);
      drawSingleClaw(78, 10, 0.68, 0.14, shadowCol);
      drawSingleClaw(-78, -11, 0.68, -0.14, dblColor);
      drawSingleClaw(78, 3, 0.68, 0.14, dblColor);
    } else {
      drawSingleClaw(0, 7, 1, 0, shadowCol);
      drawSingleClaw(0, 0, 1, 0, fgColor);
    }
  } else {
    // Blank face: clean empty tabletop die face with a whisper-subtle centered dimple
    ctx.save();
    ctx.fillStyle = isLightBody ? 'rgba(28, 22, 8, 0.22)' : 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function isCompactMobileViewport() {
  if (typeof window === 'undefined') return false;
  try {
    const w = window.innerWidth || 0;
    const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    return w <= 768 || (coarse && w <= 1024);
  } catch {
    return false;
  }
}

function buildFaceAtlasCanvas(
  color,
  faces,
  { rerolled = false, bonusFromBlueMage = false, modified = false, compact = false } = {}
) {
  const def = DICE_DEFS[color] || DICE_DEFS.black;
  const cell = 512;
  const scale = compact ? 0.5 : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(2048 * scale);
  canvas.height = Math.round(1024 * scale);
  const ctx = canvas.getContext('2d');
  if (scale !== 1) ctx.scale(scale, scale);

  // Solid matte-satin resin base across entire atlas (edges & corners match seamlessly)
  ctx.fillStyle = def.color;
  ctx.fillRect(0, 0, 2048, 1024);

  const ordered = [
    { face: faces.top, col: 0, row: 0, isTop: true },
    { face: faces.bottom, col: 1, row: 0, isTop: false },
    { face: faces.right, col: 2, row: 0, isTop: false },
    { face: faces.left, col: 0, row: 1, isTop: false },
    { face: faces.front, col: 1, row: 1, isTop: false },
    { face: faces.back, col: 2, row: 1, isTop: false },
  ];

  const isLightBody = false;

  for (const item of ordered) {
    const ox = item.col * cell;
    const oy = item.row * cell;
    const cx = ox + cell * 0.5;
    const cy = oy + cell * 0.5;

    // Subtle matte recessed circle/squircle kept WELL inside the flat center (never crosses the curved bevel!)
    const inset = 94;
    const size = cell - inset * 2;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(ox + inset, oy + inset, size, size, 64);
    ctx.fillStyle = isLightBody ? 'rgba(0, 0, 0, 0.04)' : 'rgba(0, 0, 0, 0.11)';
    ctx.fill();
    if (item.isTop && modified) {
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#ffe082';
      ctx.stroke();
    } else {
      ctx.lineWidth = 4;
      ctx.strokeStyle = isLightBody ? 'rgba(60, 42, 6, 0.14)' : 'rgba(255, 255, 255, 0.09)';
      ctx.stroke();
    }
    ctx.restore();

    // Dead-centered bold vector symbol
    drawVectorFaceSymbol(ctx, cx, cy, item.face, def.textColor, isLightBody);

    // Optional clean corner indicators inside the flat zone on top face
    if (item.isTop && rerolled) {
      ctx.save();
      ctx.fillStyle = '#ffe58f';
      ctx.font = '900 58px Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText('↻', ox + cell - 102, oy + 98);
      ctx.restore();
    }
    if (item.isTop && bonusFromBlueMage) {
      ctx.save();
      ctx.fillStyle = '#9be8ff';
      ctx.font = '900 56px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('✦', ox + 102, oy + 98);
      ctx.restore();
    }
  }

  return canvas;
}

// ---------- MINIMAL 4x4 MATRIX MATH (COLUMN-MAJOR FOR WEBGL) ----------

function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4Frustum(l, r, b, t, near, far) {
  const rl = r - l;
  const tb = t - b;
  const fn = far - near;
  const out = new Float32Array(16);
  out[0] = (2 * near) / rl;
  out[5] = (2 * near) / tb;
  out[8] = (r + l) / rl;
  out[9] = (t + b) / tb;
  out[10] = -(far + near) / fn;
  out[11] = -1;
  out[14] = -(2 * far * near) / fn;
  return out;
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function mat4Translate(tx, ty, tz) {
  const out = new Float32Array(16);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  return out;
}

function mat4Scale(s) {
  const out = new Float32Array(16);
  out[0] = s;
  out[5] = s;
  out[10] = s;
  out[15] = 1;
  return out;
}

function mat4RotX(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const out = new Float32Array(16);
  out[0] = 1;
  out[5] = c;
  out[6] = s;
  out[9] = -s;
  out[10] = c;
  out[15] = 1;
  return out;
}

function mat4RotY(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const out = new Float32Array(16);
  out[0] = c;
  out[2] = -s;
  out[5] = 1;
  out[8] = s;
  out[10] = c;
  out[15] = 1;
  return out;
}

function mat4RotZ(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const out = new Float32Array(16);
  out[0] = c;
  out[1] = s;
  out[4] = -s;
  out[5] = c;
  out[10] = 1;
  out[15] = 1;
  return out;
}

function mat3FromUpperMat4(m) {
  const sx = Math.hypot(m[0], m[1], m[2]) || 1;
  return new Float32Array([
    m[0] / sx, m[1] / sx, m[2] / sx,
    m[4] / sx, m[5] / sx, m[6] / sx,
    m[8] / sx, m[9] / sx, m[10] / sx,
  ]);
}

// ---------- REUSABLE WEBGL DICE BOX RENDERER ----------

export class WebGLDiceBoxRenderer {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'dice-box-webgl-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.gl = null;
    this.supported = false;
    this.contextLost = false;
    this.compactMode = isCompactMobileViewport();
    this.maxTextures = this.compactMode ? 16 : 48;
    this.textures = new Map();
    this.onContextRestored = null;
    this.attachedTrayEl = null;
    this.inOverlay = false;

    this._onContextLost = e => {
      e.preventDefault();
      this.contextLost = true;
      this.textures.clear();
      this.detachFromTray(null, { keepMounted: true });
    };
    this._onContextRestored = () => {
      this.contextLost = false;
      this.textures.clear();
      this._init();
      if (this.isReady()) {
        this.canvas.style.display = '';
      }
      if (typeof this.onContextRestored === 'function') {
        try {
          this.onContextRestored();
        } catch (_) {}
      }
    };
    this.canvas.addEventListener('webglcontextlost', this._onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);

    this._init();
  }

  isReady() {
    return Boolean(this.supported && this.gl && !this.contextLost && !this.gl.isContextLost());
  }

  detachFromTray(trayEl = null, { keepMounted = false } = {}) {
    const candidates = [trayEl, this.attachedTrayEl, this.canvas.parentElement];
    for (const el of candidates) {
      if (el && el !== document.body && el.classList) {
        el.classList.remove('has-webgl-dice');
      }
    }
    this.attachedTrayEl = null;
    this.inOverlay = false;
    this.canvas.classList.remove('is-flight-overlay');
    this.canvas.style.display = 'none';
    if (!keepMounted && this.canvas.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
  }

  _init() {
    this.supported = false;
    this.gl = null;
    this.textures.clear();
    this.compactMode = isCompactMobileViewport();
    this.maxTextures = this.compactMode ? 16 : 48;

    let gl = null;
    try {
      gl = this.canvas.getContext('webgl', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: false,
        powerPreference: this.compactMode ? 'default' : 'high-performance',
      });
    } catch {
      gl = null;
    }
    if (!gl || gl.isContextLost()) return;
    this.gl = gl;

    try {
      this.dieProg = createProgram(gl, VERT_DIE, FRAG_DIE);
      this.shadowProg = createProgram(gl, VERT_SHADOW, FRAG_SHADOW);
    } catch (e) {
      console.warn('WebGLDiceBoxRenderer init failed, falling back to CSS 3D:', e);
      this.gl = null;
      return;
    }

    const geom = buildRoundedCubeGeometry(0.25, this.compactMode ? 10 : 14);
    this.indexCount = geom.indices.length;

    this.posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geom.positions, gl.STATIC_DRAW);

    this.normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geom.normals, gl.STATIC_DRAW);

    this.uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geom.uvs, gl.STATIC_DRAW);

    this.idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.indices, gl.STATIC_DRAW);

    this.shadowBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]),
      gl.STATIC_DRAW
    );

    this.dieLoc = {
      aPos: gl.getAttribLocation(this.dieProg, 'aPos'),
      aNormal: gl.getAttribLocation(this.dieProg, 'aNormal'),
      aUv: gl.getAttribLocation(this.dieProg, 'aUv'),
      uProj: gl.getUniformLocation(this.dieProg, 'uProj'),
      uModel: gl.getUniformLocation(this.dieProg, 'uModel'),
      uNormalMat: gl.getUniformLocation(this.dieProg, 'uNormalMat'),
      uAtlas: gl.getUniformLocation(this.dieProg, 'uAtlas'),
      uCamPos: gl.getUniformLocation(this.dieProg, 'uCamPos'),
      uOpacity: gl.getUniformLocation(this.dieProg, 'uOpacity'),
      uGlowColor: gl.getUniformLocation(this.dieProg, 'uGlowColor'),
      uGlowStrength: gl.getUniformLocation(this.dieProg, 'uGlowStrength'),
    };

    this.shadowLoc = {
      aQuad: gl.getAttribLocation(this.shadowProg, 'aQuad'),
      uProj: gl.getUniformLocation(this.shadowProg, 'uProj'),
      uCenter: gl.getUniformLocation(this.shadowProg, 'uCenter'),
      uRadius: gl.getUniformLocation(this.shadowProg, 'uRadius'),
      uYawRad: gl.getUniformLocation(this.shadowProg, 'uYawRad'),
      uAlpha: gl.getUniformLocation(this.shadowProg, 'uAlpha'),
    };

    this.anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic');

    this.supported = true;
    this.contextLost = false;
  }

  attachToTray(trayEl) {
    if (!trayEl) return false;
    if (!this.isReady()) {
      this.detachFromTray(trayEl, { keepMounted: this.contextLost });
      return false;
    }
    if (this.attachedTrayEl && this.attachedTrayEl !== trayEl) {
      this.attachedTrayEl.classList.remove('has-webgl-dice');
    }
    this.attachedTrayEl = trayEl;
    this.inOverlay = false;
    this.canvas.classList.remove('is-flight-overlay');
    this.canvas.style.display = '';
    if (this.canvas.parentElement !== trayEl) {
      trayEl.prepend(this.canvas);
    }
    trayEl.classList.add('has-webgl-dice');
    return true;
  }

  attachToOverlay(trayEl) {
    if (!trayEl) return false;
    if (!this.isReady()) {
      this.detachFromTray(trayEl, { keepMounted: this.contextLost });
      return false;
    }
    if (this.attachedTrayEl && this.attachedTrayEl !== trayEl) {
      this.attachedTrayEl.classList.remove('has-webgl-dice');
    }
    this.attachedTrayEl = trayEl;
    this.inOverlay = true;
    this.canvas.classList.add('is-flight-overlay');
    this.canvas.style.display = '';
    if (this.canvas.parentElement !== document.body) {
      document.body.appendChild(this.canvas);
    }
    trayEl.classList.add('has-webgl-dice');
    return true;
  }

  _getAtlasTexture(color, faces, flags) {
    const key = `${this.compactMode ? 'c' : 'f'}|${color}|${faces.top},${faces.bottom},${faces.right},${faces.left},${faces.front},${faces.back}|${flags.rerolled ? 1 : 0}${flags.bonusFromBlueMage ? 1 : 0}${flags.modified ? 1 : 0}`;
    const existing = this.textures.get(key);
    if (existing) return existing;

    const gl = this.gl;
    if (!gl || gl.isContextLost()) return null;
    const atlasCanvas = buildFaceAtlasCanvas(color, faces, { ...flags, compact: this.compactMode });
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (this.anisoExt) {
      const maxAniso = gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
      gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(this.compactMode ? 4 : 8, maxAniso));
    }

    while (this.textures.size >= this.maxTextures) {
      const firstKey = this.textures.keys().next().value;
      const oldTex = this.textures.get(firstKey);
      if (oldTex) gl.deleteTexture(oldTex);
      this.textures.delete(firstKey);
    }
    this.textures.set(key, tex);
    return tex;
  }

  renderFrame(w, h, items, overlay = null) {
    if (!this.isReady()) {
      this.detachFromTray();
      return false;
    }
    if (w < 20 || h < 20) return false;
    const gl = this.gl;
    const useOverlay = Boolean(overlay && overlay.vw >= 40 && overlay.vh >= 40);
    const canvasW = useOverlay ? overlay.vw : w;
    const canvasH = useOverlay ? overlay.vh : h;

    // Cap DPR cleanly: in full-viewport overlay mode keep backbuffer lightweight for silky 60fps
    const rawDpr = window.devicePixelRatio || 1;
    const dpr = useOverlay
      ? this.compactMode
        ? Math.min(rawDpr, 2)
        : Math.min(rawDpr, 1.5)
      : this.compactMode
        ? Math.min(rawDpr, 2)
        : Math.max(2, Math.min(rawDpr, 3));
    const bw = Math.max(1, Math.round(canvasW * dpr));
    const bh = Math.max(1, Math.round(canvasH * dpr));

    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }

    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, bw, bh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (!items || items.length === 0) return true;

    // Gentle 22-deg tabletop overhead perspective anchored above the tray center.
    // In overlay mode, an off-axis frustum spans the full viewport while projecting every
    // pixel inside the tray identically to tray mode — zero snap on handoff!
    const fovRad = (22 * Math.PI) / 180;
    const camDist = (h * 0.5) / Math.tan(fovRad * 0.5);
    const near = Math.max(10, camDist * 0.12);
    const far = camDist * 3.2;
    let proj;
    if (useOverlay) {
      const trayCx = overlay.trayLeft + w * 0.5;
      const trayCy = overlay.trayTop + h * 0.5;
      const scale = near / camDist;
      proj = mat4Frustum(
        -trayCx * scale,
        (canvasW - trayCx) * scale,
        (trayCy - canvasH) * scale,
        trayCy * scale,
        near,
        far
      );
    } else {
      proj = mat4Perspective(fovRad, w / h, near, far);
    }
    const view = mat4Translate(0, 0, -camDist);
    const vp = mat4Multiply(proj, view);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 1. Pass 1: Soft grounded felt drop shadows (scissored strictly to the felt interior in overlay mode)
    if (useOverlay) {
      const scX = Math.max(0, Math.round(overlay.trayLeft * dpr));
      const scY = Math.max(0, Math.round((canvasH - (overlay.trayTop + h)) * dpr));
      const scW = Math.max(0, Math.min(bw - scX, Math.round(w * dpr)));
      const scH = Math.max(0, Math.min(bh - scY, Math.round(h * dpr)));
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(scX, scY, scW, scH);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(this.shadowLoc.uProj, false, vp);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf);
    gl.enableVertexAttribArray(this.shadowLoc.aQuad);
    gl.vertexAttribPointer(this.shadowLoc.aQuad, 2, gl.FLOAT, false, 0, 0);

    for (const item of items) {
      if ((item.opacity ?? 1) <= 0.02) continue;
      const half = (item.dieSize || 40) * 0.5;
      const hopZ = Math.max(0, item.hopZ || 0);
      const wx = item.x + half - w * 0.5;
      const wy = h * 0.5 - (item.y + half);
      const shX = wx + 2.8 + hopZ * 0.34;
      const shY = wy - 3.2 - hopZ * 0.4;
      const shRad = half * (1.24 + hopZ * 0.008) * (item.scale || 1);
      const shAlpha = Math.max(0.16, Math.min(0.60, 0.54 - hopZ * 0.007)) * (item.opacity ?? 1);
      gl.uniform2f(this.shadowLoc.uCenter, shX, shY);
      gl.uniform1f(this.shadowLoc.uRadius, shRad);
      gl.uniform1f(this.shadowLoc.uYawRad, -((item.yaw || 0) * Math.PI) / 180);
      gl.uniform1f(this.shadowLoc.uAlpha, shAlpha);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    if (useOverlay) {
      gl.disable(gl.SCISSOR_TEST);
    }

    // 2. Pass 2: True 3D rounded-edge d6 dice meshes (unclipped across tabletop during flight!)
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    gl.useProgram(this.dieProg);
    gl.uniformMatrix4fv(this.dieLoc.uProj, false, vp);
    gl.uniform3f(this.dieLoc.uCamPos, 0, 0, camDist);
    gl.uniform1i(this.dieLoc.uAtlas, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.enableVertexAttribArray(this.dieLoc.aPos);
    gl.vertexAttribPointer(this.dieLoc.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.normBuf);
    gl.enableVertexAttribArray(this.dieLoc.aNormal);
    gl.vertexAttribPointer(this.dieLoc.aNormal, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.enableVertexAttribArray(this.dieLoc.aUv);
    gl.vertexAttribPointer(this.dieLoc.aUv, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);

    const sorted = [...items].sort((a, b) => (a.hopZ || 0) - (b.hopZ || 0));

    for (const item of sorted) {
      const opacity = item.opacity ?? 1;
      if (opacity <= 0.02) continue;
      const half = (item.dieSize || 40) * 0.5;
      const sc = half * (item.scale || 1);
      const hopZ = Math.max(0, item.hopZ || 0);
      const wx = item.x + half - w * 0.5;
      const wy = h * 0.5 - (item.y + half);
      const wz = half + hopZ;

      const rxRad = -((item.rx || 0) * Math.PI) / 180;
      const ryRad = ((item.ry || 0) * Math.PI) / 180;
      const yawRad = -((item.yaw || 0) * Math.PI) / 180;

      let m = mat4Translate(wx, wy, wz);
      m = mat4Multiply(m, mat4RotX(rxRad));
      m = mat4Multiply(m, mat4RotY(ryRad));
      m = mat4Multiply(m, mat4RotZ(yawRad));
      m = mat4Multiply(m, mat4Scale(sc));

      const normalMat = mat3FromUpperMat4(m);
      const tex = this._getAtlasTexture(item.color, item.faces, {
        rerolled: Boolean(item.rerolled),
        bonusFromBlueMage: Boolean(item.bonusFromBlueMage),
        modified: Boolean(item.modified),
      });
      if (!tex) {
        this.detachFromTray();
        return false;
      }

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniformMatrix4fv(this.dieLoc.uModel, false, m);
      gl.uniformMatrix3fv(this.dieLoc.uNormalMat, false, normalMat);
      gl.uniform1f(this.dieLoc.uOpacity, opacity);

      const gc = item.glowColor || [0, 0, 0];
      gl.uniform3f(this.dieLoc.uGlowColor, gc[0], gc[1], gc[2]);
      gl.uniform1f(this.dieLoc.uGlowStrength, item.glowStrength || 0);

      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    if (gl.isContextLost()) {
      this.detachFromTray();
      return false;
    }

    return true;
  }
}
