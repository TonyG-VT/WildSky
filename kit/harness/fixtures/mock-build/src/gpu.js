// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's renderer. Flat-shaded triangles through
// WebGPU, or WebGL2 when WebGPU is missing or ?m1-gpu=webgl2 asks for it. One static vertex buffer (the
// solids, uploaded once per device) and one dynamic buffer refilled every frame (the moving bodies, the
// perches' glow, the tally). Each vertex is position, normal and colour: 9 floats.

const LIGHT = (() => {
  const v = [0.35, 0.85, 0.4];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

const WGSL = `
struct U { vp: mat4x4<f32>, light: vec4<f32> };
@group(0) @binding(0) var<uniform> u: U;
struct VO { @builtin(position) pos: vec4<f32>, @location(0) col: vec3<f32> };
@vertex fn vs(@location(0) p: vec3<f32>, @location(1) n: vec3<f32>, @location(2) c: vec3<f32>) -> VO {
  var o: VO;
  o.pos = u.vp * vec4<f32>(p, 1.0);
  let l = abs(dot(normalize(n), u.light.xyz));
  o.col = c * (0.42 + 0.58 * l);
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4<f32> { return vec4<f32>(i.col, 1.0); }
`;

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec3 c;
uniform mat4 vp; uniform vec3 light;
out vec3 col;
void main() { gl_Position = vp * vec4(p, 1.0); float l = abs(dot(normalize(n), light)); col = c * (0.42 + 0.58 * l); }`;
const FS = `#version 300 es
precision mediump float;
in vec3 col; out vec4 o;
void main() { o = vec4(col, 1.0); }`;

/** Builds a vertex array of flat-shaded triangles. */
export class MeshBuilder {
  constructor(cap = 4096) {
    this.data = new Float32Array(cap * 9);
    this.n = 0;
  }

  grow(more) {
    if ((this.n + more) * 9 <= this.data.length) return;
    const next = new Float32Array(Math.max(this.data.length * 2, (this.n + more) * 9));
    next.set(this.data.subarray(0, this.n * 9));
    this.data = next;
  }

  /** Adds triangles (9 numbers each) in one colour. */
  tris(t, color) {
    const count = Math.floor(t.length / 9);
    this.grow(count * 3);
    const d = this.data;
    for (let i = 0; i < count; i++) {
      const b = i * 9;
      const e1x = t[b + 3] - t[b];
      const e1y = t[b + 4] - t[b + 1];
      const e1z = t[b + 5] - t[b + 2];
      const e2x = t[b + 6] - t[b];
      const e2y = t[b + 7] - t[b + 1];
      const e2z = t[b + 8] - t[b + 2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      for (let k = 0; k < 3; k++) {
        const o = this.n * 9;
        d[o] = t[b + k * 3];
        d[o + 1] = t[b + k * 3 + 1];
        d[o + 2] = t[b + k * 3 + 2];
        d[o + 3] = nx;
        d[o + 4] = ny;
        d[o + 5] = nz;
        d[o + 6] = color[0];
        d[o + 7] = color[1];
        d[o + 8] = color[2];
        this.n++;
      }
    }
  }

  /** A flat quad from four corners. */
  quad(a, b, c, d, color) {
    this.tris([...a, ...b, ...c, ...a, ...c, ...d], color);
  }

  reset() {
    this.n = 0;
  }

  view() {
    return this.data.subarray(0, this.n * 9);
  }
}

// ---- WebGPU ------------------------------------------------------------------------------------------------

async function makeWebGpu(canvas, onLost) {
  if (!navigator.gpu) return null;
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  const ctx = canvas.getContext('webgpu');
  if (!ctx) {
    device.destroy();
    return null;
  }
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: 'opaque' });
  const module = device.createShaderModule({ code: WGSL });
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module,
      entryPoint: 'vs',
      buffers: [{ arrayStride: 36, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x3' }] }],
    },
    fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
  });
  const ubuf = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });
  let depth = null;
  let staticBuf = null;
  let staticCount = 0;
  let dynBuf = null;
  let dynCap = 0;
  let gone = false;
  const g = {
    kind: 'webgpu',
    zeroToOne: true,
    setStatic(verts) {
      staticBuf?.destroy();
      staticBuf = device.createBuffer({ size: Math.max(36, verts.byteLength), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(staticBuf, 0, verts);
      staticCount = verts.length / 9;
    },
    draw(vp, dyn, sky) {
      if (gone) return;
      if (!depth || depth.width !== canvas.width || depth.height !== canvas.height) {
        depth?.destroy();
        depth = device.createTexture({ size: [canvas.width, canvas.height], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
      }
      device.queue.writeBuffer(ubuf, 0, new Float32Array([...vp, ...LIGHT, 0]));
      if (dyn.byteLength > dynCap) {
        dynBuf?.destroy();
        dynCap = Math.max(dyn.byteLength, dynCap * 2, 36 * 3 * 1024);
        dynBuf = device.createBuffer({ size: dynCap, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      }
      if (dyn.byteLength) device.queue.writeBuffer(dynBuf, 0, dyn);
      const enc = device.createCommandEncoder();
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: ctx.getCurrentTexture().createView(), clearValue: { r: sky[0], g: sky[1], b: sky[2], a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind);
      if (staticBuf && staticCount) {
        pass.setVertexBuffer(0, staticBuf);
        pass.draw(staticCount);
      }
      if (dyn.length) {
        pass.setVertexBuffer(0, dynBuf);
        pass.draw(dyn.length / 9);
      }
      pass.end();
      device.queue.submit([enc.finish()]);
    },
    lose() {
      device.destroy();
    },
    dispose() {
      gone = true;
    },
  };
  device.lost.then((info) => {
    gone = true;
    onLost(g, info && info.reason ? String(info.reason) : 'unknown');
  });
  return g;
}

// ---- WebGL2 ------------------------------------------------------------------------------------------------

function makeWebGl2(canvas, onLost, onRestored) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) return null;
  const ext = gl.getExtension('WEBGL_lose_context');
  let prog = null;
  let loc = null;
  let staticBuf = null;
  let staticCount = 0;
  let staticVerts = null;
  let dynBuf = null;
  let vao = null;
  let lost = false;
  const setup = () => {
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    loc = { p: gl.getAttribLocation(prog, 'p'), n: gl.getAttribLocation(prog, 'n'), c: gl.getAttribLocation(prog, 'c'), vp: gl.getUniformLocation(prog, 'vp'), light: gl.getUniformLocation(prog, 'light') };
    vao = gl.createVertexArray();
    staticBuf = gl.createBuffer();
    dynBuf = gl.createBuffer();
    gl.enable(gl.DEPTH_TEST);
    if (staticVerts) {
      gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
      gl.bufferData(gl.ARRAY_BUFFER, staticVerts, gl.STATIC_DRAW);
    }
  };
  const bindAttribs = (buf) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (const [k, off] of [['p', 0], ['n', 12], ['c', 24]]) {
      if (loc[k] < 0) continue;
      gl.enableVertexAttribArray(loc[k]);
      gl.vertexAttribPointer(loc[k], 3, gl.FLOAT, false, 36, off);
    }
  };
  setup();
  const g = {
    kind: 'webgl2',
    zeroToOne: false,
    setStatic(verts) {
      staticVerts = verts;
      staticCount = verts.length / 9;
      if (lost) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    },
    draw(vp, dyn, sky) {
      if (lost) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(sky[0], sky[1], sky[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(loc.vp, false, new Float32Array(vp));
      gl.uniform3fv(loc.light, LIGHT);
      gl.bindVertexArray(vao);
      if (staticCount) {
        bindAttribs(staticBuf);
        gl.drawArrays(gl.TRIANGLES, 0, staticCount);
      }
      if (dyn.length) {
        bindAttribs(dynBuf);
        gl.bufferData(gl.ARRAY_BUFFER, dyn, gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, dyn.length / 9);
      }
    },
    lose() {
      if (ext) ext.loseContext();
    },
    restore() {
      // a context the browser lost (a GPU process crash) comes back by itself; asking only sets a GL error
      try {
        if (ext) ext.restoreContext();
      } catch {
        /* the browser restores it */
      }
    },
    dispose() {},
  };
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    onLost(g, 'context-lost');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    setup();
    onRestored(g);
  });
  return g;
}

/**
 * The renderer: WebGPU first unless only WebGL2 is wanted. onLost(g, reason) runs on a loss of either kind;
 * onRestored(g) when a WebGL2 context comes back.
 */
export async function makeRenderer(canvas, { webgl2Only, onLost, onRestored }) {
  if (!webgl2Only) {
    try {
      const g = await makeWebGpu(canvas, onLost);
      if (g) return g;
    } catch {
      /* fall back to WebGL2 */
    }
  }
  return makeWebGl2(canvas, onLost, onRestored);
}

export { makeWebGpu };
