// The live watercolour telescope page: builds the telescope model, draws it with WebGL in four kinds of pass (see
// shaders.ts), and reads the controls. State (the view, the colours, the clock) lives here at the edge; model.ts and
// mesh.ts are pure.
import { buildTelescope, type Telescope } from './model.js';
import { buildMesh, VERTEX_FLOATS } from './mesh.js';
import { GEOMETRY_VS, GEOMETRY_FS, SCREEN_VS, PAINT_FS, BLUR_FS, PAPER_FS } from './shaders.js';

const WIDTH = 1000, HEIGHT = 700;

/** The inks, in the order of the paint's four channels and of the rows of the ink table. */
const INKS = ['pink', 'wine', 'teal', 'amber'] as const;
type Ink = typeof INKS[number];
/** Which ink the tube is washed in and which the eyepiece and bolts, each with how much of it lies on the upper side
 *  and how much underneath. The cap, mount, glass and stand are always wine. */
interface Colours { readonly label: string; readonly tube: Ink; readonly tubeTone: readonly [number, number]; readonly accent: Ink; readonly accentTone: readonly [number, number]; }
const COLOURS: Readonly<Record<string, Colours>> = {
  wine: { label: 'Wine only', tube: 'wine', tubeTone: [0.5, 1.0], accent: 'wine', accentTone: [0.2, 0.45] },
  teal: { label: 'Teal tube', tube: 'teal', tubeTone: [0.6, 1.4], accent: 'wine', accentTone: [0.2, 0.45] },
  pixel: { label: 'Teal tube, amber eyepiece', tube: 'teal', tubeTone: [0.6, 1.4], accent: 'amber', accentTone: [0.7, 1.5] },
};

interface View { tilt: number; spin: number; zoom: number; } // degrees, degrees, scale
interface Settings { view: View; colours: string; flow: number; playing: boolean; }
type InkTables = { paperLin: number[] } & Record<Ink, number[]>;
interface Target { fbo: WebGLFramebuffer; textures: WebGLTexture[]; }

function fail(message: string): never {
  const el = document.getElementById('message');
  if (el) el.textContent = message;
  throw new Error(message);
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const make = (type: number, src: string): WebGLShader => {
    const sh = gl.createShader(type) ?? fail('Could not create a shader');
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) fail('Shader did not compile: ' + gl.getShaderInfoLog(sh));
    return sh;
  };
  const p = gl.createProgram() ?? fail('Could not create a program');
  gl.attachShader(p, make(gl.VERTEX_SHADER, vs)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) fail('Program did not link: ' + gl.getProgramInfoLog(p));
  return p;
}

function target(gl: WebGL2RenderingContext, count: number, depth: boolean): Target {
  const fbo = gl.createFramebuffer() ?? fail('Could not create a framebuffer');
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  const textures: WebGLTexture[] = [];
  for (let i = 0; i < count; i++) {
    const t = gl.createTexture() ?? fail('Could not create a texture');
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, WIDTH, HEIGHT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    textures.push(t);
  }
  if (depth) {
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, WIDTH, HEIGHT);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  }
  gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) fail('This browser cannot draw to the textures the watercolour needs');
  return { fbo, textures };
}

async function start(): Promise<void> {
  const canvas = document.getElementById('picture') as HTMLCanvasElement | null ?? fail('No canvas on the page');
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true }) ?? fail('This browser has no WebGL 2');
  if (!gl.getExtension('EXT_color_buffer_float')) fail('This browser cannot draw to float textures (EXT_color_buffer_float)');
  const tables = await (await fetch('ink-luts.json')).json() as InkTables;

  const geometry = program(gl, GEOMETRY_VS, GEOMETRY_FS), paint = program(gl, SCREEN_VS, PAINT_FS), blur = program(gl, SCREEN_VS, BLUR_FS), paper = program(gl, SCREEN_VS, PAPER_FS);
  const where = target(gl, 2, true), painted = target(gl, 1, false), temp = target(gl, 1, false), core = target(gl, 1, false), wide = target(gl, 1, false);

  // the ink tables as one small texture, one row per ink
  const inkTex = gl.createTexture();
  const rows = new Float32Array(1025 * INKS.length * 4);
  INKS.forEach((name, row) => { const t = tables[name]; for (let q = 0; q < 1025; q++) { const o = (row * 1025 + q) * 4; rows[o] = t[q * 3]; rows[o + 1] = t[q * 3 + 1]; rows[o + 2] = t[q * 3 + 2]; rows[o + 3] = 1; } });
  gl.bindTexture(gl.TEXTURE_2D, inkTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1025, INKS.length, 0, gl.RGBA, gl.FLOAT, rows);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  // the mesh: the telescope does not move, so it is built and sent to the graphics card once
  const telescope: Telescope = buildTelescope(), mesh = buildMesh(telescope);
  const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  const stride = VERTEX_FLOATS * 4;
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 28);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  const screenVao = gl.createVertexArray();

  const settings: Settings = { view: { tilt: 0, spin: 0, zoom: 1 }, colours: 'wine', flow: 1, playing: true };
  let clock = 0, last = performance.now(), frames = 0, fpsSince = last;

  const uni = (p: WebGLProgram, name: string): WebGLUniformLocation | null => gl.getUniformLocation(p, name);
  const bind = (unit: number, tex: WebGLTexture | null, p: WebGLProgram, name: string): void => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(uni(p, name), unit); };
  const screenPass = (to: WebGLFramebuffer | null): void => { gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, WIDTH, HEIGHT); gl.bindVertexArray(screenVao); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const blurInto = (from: WebGLTexture, to: Target, radius: number): void => {
    gl.useProgram(blur); gl.uniform1i(uni(blur, 'uRadius'), radius);
    bind(0, from, blur, 'uTex'); gl.uniform2i(uni(blur, 'uStep'), 1, 0); screenPass(temp.fbo);
    bind(0, temp.textures[0], blur, 'uTex'); gl.uniform2i(uni(blur, 'uStep'), 0, 1); screenPass(to.fbo);
  };

  const draw = (): void => {
    const v = settings.view, colours = COLOURS[settings.colours] ?? COLOURS.wine;
    // 1. geometry: where on the telescope each pixel is
    gl.bindFramebuffer(gl.FRAMEBUFFER, where.fbo); gl.viewport(0, 0, WIDTH, HEIGHT);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.useProgram(geometry);
    gl.uniform3f(uni(geometry, 'uPivot'), telescope.middle[0], telescope.middle[1], telescope.middle[2]); gl.uniform2f(uni(geometry, 'uSize'), WIDTH, HEIGHT);
    gl.uniform1f(uni(geometry, 'uSpin'), v.spin * Math.PI / 180); gl.uniform1f(uni(geometry, 'uTilt'), v.tilt * Math.PI / 180); gl.uniform1f(uni(geometry, 'uZoom'), v.zoom);
    gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
    gl.disable(gl.DEPTH_TEST);
    // 2. paint: how much of each ink
    gl.useProgram(paint);
    bind(0, where.textures[0], paint, 'uWhere0'); bind(1, where.textures[1], paint, 'uWhere1');
    gl.uniform1f(uni(paint, 'uTime'), clock); gl.uniform1f(uni(paint, 'uFlow'), settings.flow); gl.uniform1f(uni(paint, 'uLength'), telescope.tube.length);
    gl.uniform1i(uni(paint, 'uTubeInk'), INKS.indexOf(colours.tube)); gl.uniform2f(uni(paint, 'uTubeTone'), colours.tubeTone[0], colours.tubeTone[1]);
    gl.uniform1i(uni(paint, 'uAccentInk'), INKS.indexOf(colours.accent)); gl.uniform2f(uni(paint, 'uAccentTone'), colours.accentTone[0], colours.accentTone[1]);
    screenPass(painted.fbo);
    // 3. the paint spreads: a tight blur and a wide one
    blurInto(painted.textures[0], core, 2); blurInto(painted.textures[0], wide, 9);
    // 4. paper: bleed, rim, grain, colour
    gl.useProgram(paper);
    bind(0, core.textures[0], paper, 'uCore'); bind(1, wide.textures[0], paper, 'uWide'); bind(2, inkTex, paper, 'uInk');
    gl.uniform3f(uni(paper, 'uPaper'), tables.paperLin[0], tables.paperLin[1], tables.paperLin[2]); gl.uniform2f(uni(paper, 'uSize'), WIDTH, HEIGHT);
    gl.uniform1f(uni(paper, 'uTime'), clock); gl.uniform1f(uni(paper, 'uFlow'), settings.flow);
    screenPass(null);
  };

  const fpsEl = document.getElementById('fps');
  const tick = (now: number): void => {
    if (settings.playing) clock += Math.min(0.1, (now - last) / 1000);
    last = now;
    draw();
    frames++;
    if (now - fpsSince > 1000) { if (fpsEl) fpsEl.textContent = `${Math.round(frames * 1000 / (now - fpsSince))} frames per second`; frames = 0; fpsSince = now; }
    requestAnimationFrame(tick);
  };

  // controls
  const slider = (id: string, apply: (value: number) => void): void => {
    const el = document.getElementById(id) as HTMLInputElement | null; if (!el) return;
    const out = document.getElementById(id + '-value');
    const read = (): void => { apply(Number(el.value)); if (out) out.textContent = el.value; };
    el.addEventListener('input', read); read();
  };
  slider('tilt', x => { settings.view.tilt = x; }); slider('spin', x => { settings.view.spin = x; });
  slider('zoom', x => { settings.view.zoom = x; }); slider('flow', x => { settings.flow = x; });
  const set = (id: string, value: number | string): void => { const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null; if (el) { el.value = String(value); el.dispatchEvent(new Event('input')); } };
  const setView = (tilt: number, spin: number, zoom?: number): void => { set('tilt', tilt); set('spin', spin); if (zoom !== undefined) set('zoom', zoom); };
  document.getElementById('view-side')?.addEventListener('click', () => setView(90, 0));
  document.getElementById('view-angle')?.addEventListener('click', () => setView(68, 35));
  document.getElementById('view-top')?.addEventListener('click', () => setView(0, 0));
  const pick = document.getElementById('colours') as HTMLSelectElement | null;
  if (pick) {
    for (const [key, c] of Object.entries(COLOURS)) pick.add(new Option(c.label, key));
    pick.value = settings.colours;
    pick.addEventListener('input', () => { if (COLOURS[pick.value]) settings.colours = pick.value; });
  }
  const setColours = (key: string): void => set('colours', key);
  const play = document.getElementById('play');
  play?.addEventListener('click', () => { settings.playing = !settings.playing; play.textContent = settings.playing ? 'Pause' : 'Play'; });

  // for checks from outside the page: set the view, colours and clock, draw once, read the settings and the model
  (window as unknown as { telescopeLive: unknown }).telescopeLive = { settings, setView, setColours, colours: Object.keys(COLOURS), drawAt: (time: number): void => { clock = time; draw(); }, telescope: (): Telescope => telescope };
  const message = document.getElementById('message'); if (message) message.textContent = '';
  requestAnimationFrame(tick);
}

start().catch(err => { const el = document.getElementById('message'); if (el && !el.textContent) el.textContent = String(err); console.error(err); });
