// True WebGL Rounded-Edge 3D d6 Dice Renderer
// Zero external dependencies: procedural chamfered rounded-box mesh, Blinn-Phong tabletop lighting,
// crisp vector canvas face atlases, and dynamic height-coupled felt drop shadows.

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
  precision mediump float;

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

    // Warm overhead tavern lamp + soft cool side fill
    vec3 L1 = normalize(vec3(-0.32, 0.42, 0.85));
    vec3 L2 = normalize(vec3(0.58, -0.34, 0.54));

    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);

    vec3 H1 = normalize(L1 + V);
    float spec1 = pow(max(dot(N, H1), 0.0), 46.0);
    vec3 H2 = normalize(L2 + V);
    float spec2 = pow(max(dot(N, H2), 0.0), 22.0);

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

    vec4 tex = texture2D(uAtlas, vUv);
    vec3 baseCol = tex.rgb;

    // Rich satin-resin illumination with warm lamp specular on rounded corners
    vec3 lit = baseCol * (0.44 + 0.62 * diff1 + 0.20 * diff2);
    lit += vec3(1.0, 0.96, 0.86) * spec1 * 0.48;
    lit += vec3(0.82, 0.9, 1.0) * spec2 * 0.10;
    lit += mix(baseCol, vec3(1.0, 0.95, 0.84), 0.45) * fresnel * 0.16;

    // Special landing / hover / boss-flare emissive rim & face glow
    if (uGlowStrength > 0.001) {
      float rimBoost = 0.42 + 0.58 * fresnel;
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
    // Rounded-square soft shadow shape matching a rounded d6 footprint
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
 * across all 12 rounded edges and 8 spherical corners, UV-mapped to a 3x2 face atlas.
 */
function buildRoundedCubeGeometry(cornerRadius = 0.24, segs = 12) {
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

  const padU = 0.01;
  const padV = 0.018;
  const cellW = 0.25; // 256 / 1024 power-of-two atlas for native WebGL1 mipmaps
  const cellH = 0.5; // 256 / 512

  let vertBase = 0;
  for (const f of faceSpecs) {
    for (let iy = 0; iy <= segs; iy++) {
      const ty = iy / segs; // 0..1
      const sv = ty * 2 - 1; // -1..1
      for (let ix = 0; ix <= segs; ix++) {
        const tx = ix / segs; // 0..1
        const su = tx * 2 - 1; // -1..1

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

        // Map into 3x2 atlas with safety padding (tx: left->right, 1-ty: top->bottom)
        const uCell = f.col * cellW + padU + tx * (cellW - 2 * padU);
        const vCell = f.row * cellH + padV + (1 - ty) * (cellH - 2 * padV);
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

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawVectorFaceSymbol(ctx, cx, cy, face, fgColor) {
  ctx.save();
  ctx.fillStyle = fgColor;
  ctx.strokeStyle = fgColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (face === 'hit') {
    // Crisp crossed twin swords icon
    for (const sign of [-1, 1]) {
      ctx.save();
      ctx.translate(cx, cy - 8);
      ctx.rotate(sign * (Math.PI / 4));
      // Blade
      ctx.beginPath();
      ctx.moveTo(0, -44);
      ctx.lineTo(8, -28);
      ctx.lineTo(6, 18);
      ctx.lineTo(-6, 18);
      ctx.lineTo(-8, -28);
      ctx.closePath();
      ctx.fill();
      // Crossguard
      ctx.fillRect(-16, 15, 32, 7);
      // Handle & pommel
      ctx.fillRect(-4, 22, 8, 16);
      ctx.beginPath();
      ctx.arc(0, 41, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.font = '900 42px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HIT', cx, cy + 62);
  } else if (face === 'block') {
    // Crisp heraldic kite shield emblem
    ctx.save();
    ctx.translate(cx, cy - 14);
    ctx.beginPath();
    ctx.moveTo(0, -46);
    ctx.lineTo(38, -32);
    ctx.lineTo(34, 4);
    ctx.quadraticCurveTo(28, 32, 0, 46);
    ctx.quadraticCurveTo(-28, 32, -34, 4);
    ctx.lineTo(-38, -32);
    ctx.closePath();
    ctx.fill();

    // Engraved inner shield ridge
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(0, 33);
    ctx.moveTo(-24, -12);
    ctx.lineTo(24, -12);
    ctx.stroke();
    ctx.restore();

    ctx.font = '900 36px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BLOCK', cx, cy + 62);
  } else if (face === 'injury') {
    // Bold sharp danger X mark
    ctx.save();
    ctx.translate(cx, cy - 12);
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(-32, -32);
    ctx.lineTo(32, 32);
    ctx.moveTo(32, -32);
    ctx.lineTo(-32, 32);
    ctx.stroke();
    ctx.restore();

    ctx.font = '900 34px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('INJURY', cx, cy + 62);
  } else {
    // Blank face: clean engraved center pip + legible BLANK label
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.arc(cx, cy - 12, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '800 32px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BLANK', cx, cy + 54);
    ctx.restore();
  }

  ctx.restore();
}

function buildFaceAtlasCanvas(color, faces, { rerolled = false, bonusFromBlueMage = false, modified = false } = {}) {
  const def = DICE_DEFS[color] || DICE_DEFS.black;
  const cell = 256;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Fill entire atlas with solid die resin color (ensures rounded bevels match cleanly)
  ctx.fillStyle = def.color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const ordered = [
    { face: faces.top, col: 0, row: 0, isTop: true },
    { face: faces.bottom, col: 1, row: 0, isTop: false },
    { face: faces.right, col: 2, row: 0, isTop: false },
    { face: faces.left, col: 0, row: 1, isTop: false },
    { face: faces.front, col: 1, row: 1, isTop: false },
    { face: faces.back, col: 2, row: 1, isTop: false },
  ];

  const isLightBody = color === 'yellow';

  for (const item of ordered) {
    const ox = item.col * cell;
    const oy = item.row * cell;
    const cx = ox + cell * 0.5;
    const cy = oy + cell * 0.5;

    // Subtle recessed d6 face dish inside the rounded border
    const dishPad = 30;
    const dishSize = cell - dishPad * 2;
    drawRoundedRectPath(ctx, ox + dishPad, oy + dishPad, dishSize, dishSize, 42);
    const dishGrad = ctx.createRadialGradient(cx - 20, cy - 24, 10, cx, cy, dishSize * 0.7);
    if (isLightBody) {
      dishGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      dishGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.04)');
      dishGrad.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
    } else {
      dishGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      dishGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.06)');
      dishGrad.addColorStop(1, 'rgba(0, 0, 0, 0.24)');
    }
    ctx.fillStyle = dishGrad;
    ctx.fill();

    // Subtle dish rim highlight
    ctx.lineWidth = item.isTop && modified ? 8 : 3;
    ctx.strokeStyle =
      item.isTop && modified
        ? '#ffe082'
        : isLightBody
          ? 'rgba(70, 48, 8, 0.24)'
          : 'rgba(255, 255, 255, 0.18)';
    ctx.stroke();

    // Vector face icon + caption
    drawVectorFaceSymbol(ctx, cx, cy, item.face, def.textColor);

    // Optional subtle corner pip markers on top face
    if (item.isTop && rerolled) {
      ctx.save();
      ctx.fillStyle = '#ffe58f';
      ctx.font = '800 32px Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText('↻', ox + cell - 38, oy + 36);
      ctx.restore();
    }
    if (item.isTop && bonusFromBlueMage) {
      ctx.save();
      ctx.fillStyle = '#9be8ff';
      ctx.font = '800 30px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('✦', ox + 38, oy + 36);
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
  // Uniform scale -> normalized upper 3x3 is exact normal matrix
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
    this.textures = new Map();
    this.lastW = 0;
    this.lastH = 0;
    this.lastDpr = 1;
    this._init();
  }

  _init() {
    let gl = null;
    try {
      gl = this.canvas.getContext('webgl', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      gl = null;
    }
    if (!gl) return;
    this.gl = gl;

    try {
      this.dieProg = createProgram(gl, VERT_DIE, FRAG_DIE);
      this.shadowProg = createProgram(gl, VERT_SHADOW, FRAG_SHADOW);
    } catch (e) {
      console.warn('WebGLDiceBoxRenderer init failed, falling back to CSS 3D:', e);
      this.gl = null;
      return;
    }

    // Rounded d6 cube geometry
    const geom = buildRoundedCubeGeometry(0.24, 12);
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

    // Shadow quad [-1..1]
    this.shadowBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]),
      gl.STATIC_DRAW
    );

    // Cache uniform & attribute locations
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
  }

  attachToTray(trayEl) {
    if (!this.supported || !trayEl) return false;
    if (this.canvas.parentElement !== trayEl) {
      trayEl.prepend(this.canvas);
    }
    trayEl.classList.add('has-webgl-dice');
    return true;
  }

  _getAtlasTexture(color, faces, flags) {
    const key = `${color}|${faces.top},${faces.bottom},${faces.right},${faces.left},${faces.front},${faces.back}|${flags.rerolled ? 1 : 0}${flags.bonusFromBlueMage ? 1 : 0}${flags.modified ? 1 : 0}`;
    const existing = this.textures.get(key);
    if (existing) return existing;

    const gl = this.gl;
    const atlasCanvas = buildFaceAtlasCanvas(color, faces, flags);
    const tex = gl.createTexture();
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
      gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, maxAniso));
    }

    if (this.textures.size > 48) {
      const firstKey = this.textures.keys().next().value;
      const oldTex = this.textures.get(firstKey);
      if (oldTex) gl.deleteTexture(oldTex);
      this.textures.delete(firstKey);
    }
    this.textures.set(key, tex);
    return tex;
  }

  renderFrame(w, h, items) {
    if (!this.supported || !this.gl || w < 20 || h < 20) return false;
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bw = Math.max(1, Math.round(w * dpr));
    const bh = Math.max(1, Math.round(h * dpr));

    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
      this.lastW = w;
      this.lastH = h;
      this.lastDpr = dpr;
    }

    gl.viewport(0, 0, bw, bh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (!items || items.length === 0) return true;

    // Pixel-calibrated perspective camera: 1 world unit === 1 CSS px on the z=0 felt plane
    const fovRad = (32 * Math.PI) / 180;
    const camDist = (h * 0.5) / Math.tan(fovRad * 0.5);
    const proj = mat4Perspective(fovRad, w / h, Math.max(10, camDist * 0.15), camDist * 3.0);
    const view = mat4Translate(0, 0, -camDist);
    const vp = mat4Multiply(proj, view);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 1. Pass 1: Soft grounded felt drop shadows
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
      // Offset opposite key lamp (-0.32, +0.42) -> shadow shifts +X, -Y on felt
      const shX = wx + 2.4 + hopZ * 0.32;
      const shY = wy - 3.4 - hopZ * 0.42;
      const shRad = half * (1.28 + hopZ * 0.0085) * (item.scale || 1);
      const shAlpha = Math.max(0.16, Math.min(0.62, 0.58 - hopZ * 0.0072)) * (item.opacity ?? 1);
      gl.uniform2f(this.shadowLoc.uCenter, shX, shY);
      gl.uniform1f(this.shadowLoc.uRadius, shRad);
      gl.uniform1f(this.shadowLoc.uYawRad, -((item.yaw || 0) * Math.PI) / 180);
      gl.uniform1f(this.shadowLoc.uAlpha, shAlpha);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // 2. Pass 2: True 3D rounded-edge d6 dice meshes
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

    // Draw lower dice first so transparent fading dice blend cleanly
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

      // World-space rolling order: T * RotX(-rx) * RotY(ry) * RotZ(-yaw) * Scale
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

    return true;
  }
}
