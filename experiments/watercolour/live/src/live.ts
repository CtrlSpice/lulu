// The live watercolour page: builds the axolotl model, draws it with WebGL in four kinds of pass (see shaders.ts),
// and reads the controls. State (the view, the pose, the clock) lives here at the edge; model.ts and mesh.ts are pure.
import { buildAxolotl, isTailJoint, SPINE_JOINTS, LEG_NAMES, LEG_LIMIT, GILL_LIMIT, TAIL_RANGE, HAND_RANGE, type Axolotl, type Pose, type Vec3 } from './model.js';
import { MOVES, addToPose } from './moves.js';
import { buildMesh, VERTEX_FLOATS } from './mesh.js';
import { GEOMETRY_VS, GEOMETRY_FS, SCREEN_VS, PAINT_FS, BLUR_FS, PAPER_FS } from './shaders.js';

const WIDTH = 1000, HEIGHT = 700, CENTRE: readonly [number, number] = [500, 350];

interface View { tilt: number; spin: number; zoom: number; }           // degrees, degrees, scale
// flowSpeed: how fast the paint's clock runs compared with the tail's (1 = the same). It has no control on the page;
// it is set from outside when recording, to show the colour flow faster without speeding up the tail.
// spine, legs, gills: her pose, as the model's Pose describes it (degrees away from her rest pose).
// skeleton: whether her bones and joints are drawn over the picture. moves: the names of the looping moves that are on.
interface Settings {
  view: View; wiggle: number; flow: number; flowSpeed: number; playing: boolean;
  spine: number[]; legs: { shoulder: number; elbow: number }[]; hands: { spread: number; curls: number[] }[];
  gills: { spread: number; lift: number; curl: number }; tail: { curl: number; lift: number }; skeleton: boolean; moves: Set<string>;
}
interface InkTables { paperLin: number[]; body: number[]; wine: number[]; }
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

/** Where a model point lands on the picture, with the same maths as the geometry shader. */
function project(p: Vec3, view: View): [number, number] {
  const spin = view.spin * Math.PI / 180, tilt = view.tilt * Math.PI / 180, x = p[0] - CENTRE[0], y = p[1] - CENTRE[1];
  const rx = Math.cos(spin) * x - Math.sin(spin) * y, ry = Math.sin(spin) * x + Math.cos(spin) * y;
  return [CENTRE[0] + rx * view.zoom, CENTRE[1] + (ry * Math.cos(tilt) - p[2] * Math.sin(tilt)) * view.zoom];
}

async function start(): Promise<void> {
  const canvas = document.getElementById('picture') as HTMLCanvasElement | null ?? fail('No canvas on the page');
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true }) ?? fail('This browser has no WebGL 2');
  if (!gl.getExtension('EXT_color_buffer_float')) fail('This browser cannot draw to float textures (EXT_color_buffer_float)');
  const tables = await (await fetch('ink-luts.json')).json() as InkTables;

  const geometry = program(gl, GEOMETRY_VS, GEOMETRY_FS), paint = program(gl, SCREEN_VS, PAINT_FS), blur = program(gl, SCREEN_VS, BLUR_FS), paper = program(gl, SCREEN_VS, PAPER_FS);
  const where = target(gl, 2, true), painted = target(gl, 1, false), temp = target(gl, 1, false), core = target(gl, 1, false), wide = target(gl, 1, false);

  // the two ink tables as one small texture: row 0 body, row 1 wine
  const inkTex = gl.createTexture();
  const rows = new Float32Array(1025 * 2 * 4);
  [tables.body, tables.wine].forEach((t, row) => { for (let q = 0; q < 1025; q++) { const o = (row * 1025 + q) * 4; rows[o] = t[q * 3]; rows[o + 1] = t[q * 3 + 1]; rows[o + 2] = t[q * 3 + 2]; rows[o + 3] = 1; } });
  gl.bindTexture(gl.TEXTURE_2D, inkTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1025, 2, 0, gl.RGBA, gl.FLOAT, rows);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  // mesh buffers
  const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  const stride = VERTEX_FLOATS * 4;
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 28);
  const screenVao = gl.createVertexArray();

  let axolotl: Axolotl = buildAxolotl(), indexCount = 0, meshPhase = NaN;
  let poseStamp = 0, builtStamp = -1; // poseStamp goes up whenever a pose control changes, so the animal is rebuilt once
  const upload = (a: Axolotl): void => {
    const mesh = buildMesh(a);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
    indexCount = mesh.indices.length;
  };

  const settings: Settings = {
    view: { tilt: 0, spin: 0, zoom: 1 }, wiggle: 0, flow: 1, flowSpeed: 1, playing: true,
    spine: SPINE_JOINTS.map(() => 0), legs: LEG_NAMES.map(() => ({ shoulder: 0, elbow: 0 })), hands: LEG_NAMES.map(() => ({ spread: 0, curls: [] })),
    gills: { spread: 0, lift: 0, curl: 0 }, tail: { curl: 0, lift: 0 }, skeleton: false, moves: new Set<string>(),
  };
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
    // pose: rebuild the animal only when it moves
    const phase = settings.wiggle > 0 ? clock * 2.2 : 0;
    const moving = settings.moves.size > 0; // a move changes her pose every frame
    if (moving || phase !== meshPhase || poseStamp !== builtStamp || indexCount === 0) {
      let pose: Pose = { wave: settings.wiggle, phase, spine: settings.spine, legs: settings.legs, hands: settings.hands, gills: settings.gills, tail: settings.tail };
      for (const move of MOVES) if (settings.moves.has(move.name)) pose = addToPose(pose, move.at(clock));
      axolotl = buildAxolotl(pose);
      upload(axolotl); meshPhase = phase; builtStamp = poseStamp;
    }
    const v = settings.view;
    // 1. geometry: where on the animal each pixel is
    gl.bindFramebuffer(gl.FRAMEBUFFER, where.fbo); gl.viewport(0, 0, WIDTH, HEIGHT);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.useProgram(geometry);
    gl.uniform2f(uni(geometry, 'uCentre'), CENTRE[0], CENTRE[1]); gl.uniform2f(uni(geometry, 'uSize'), WIDTH, HEIGHT);
    gl.uniform1f(uni(geometry, 'uSpin'), v.spin * Math.PI / 180); gl.uniform1f(uni(geometry, 'uTilt'), v.tilt * Math.PI / 180); gl.uniform1f(uni(geometry, 'uZoom'), v.zoom);
    gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);
    gl.disable(gl.DEPTH_TEST);
    // 2. paint: how much of each ink
    gl.useProgram(paint);
    bind(0, where.textures[0], paint, 'uWhere0'); bind(1, where.textures[1], paint, 'uWhere1');
    gl.uniform1f(uni(paint, 'uTime'), clock * settings.flowSpeed); gl.uniform1f(uni(paint, 'uFlow'), settings.flow); gl.uniform1f(uni(paint, 'uLength'), axolotl.L);
    gl.uniform4fv(uni(paint, 'uGillRoot'), new Float32Array(axolotl.gills.flatMap(g => [...g.root])));
    const m = axolotl.mouth;
    gl.uniform4f(uni(paint, 'uMouth'), m.cornerLat, m.height, m.rise, m.dipAt); gl.uniform1f(uni(paint, 'uMouthEnd'), m.endS);
    const n = axolotl.nostrils;
    gl.uniform4f(uni(paint, 'uNostril'), n.along, n.lat, n.height, n.radius);
    gl.uniform4fv(uni(paint, 'uGillRun'), new Float32Array(axolotl.gills.flatMap(g => [...g.run, 0])));
    screenPass(painted.fbo);
    // 3. the paint spreads: a tight blur and a wide one
    blurInto(painted.textures[0], core, 2); blurInto(painted.textures[0], wide, 9);
    // 4. paper: bleed, rim, grain, colour
    gl.useProgram(paper);
    bind(0, painted.textures[0], paper, 'uPaint'); bind(1, core.textures[0], paper, 'uCore'); bind(2, wide.textures[0], paper, 'uWide'); bind(3, inkTex, paper, 'uInk');
    gl.uniform3f(uni(paper, 'uPaper'), tables.paperLin[0], tables.paperLin[1], tables.paperLin[2]); gl.uniform2f(uni(paper, 'uSize'), WIDTH, HEIGHT);
    gl.uniform1f(uni(paper, 'uTime'), clock * settings.flowSpeed); gl.uniform1f(uni(paper, 'uFlow'), settings.flow); gl.uniform1f(uni(paper, 'uZoom'), v.zoom);
    const eyes = axolotl.eyes.map(e => project(e, v));
    gl.uniform1f(uni(paper, 'uEyeRadius'), axolotl.eyeRadius);
    gl.uniform2fv(uni(paper, 'uEye'), new Float32Array([eyes[0][0], eyes[0][1], eyes[1][0], eyes[1][1]]));
    screenPass(null);
    drawSkeleton();
  };

  // her skeleton, drawn on a second canvas that lies over the picture: bones as lines, joints as dots, the anchor as a square
  const pen = (document.getElementById('bones') as HTMLCanvasElement | null)?.getContext('2d') ?? null;
  const drawSkeleton = (): void => {
    if (!pen) return;
    pen.clearRect(0, 0, WIDTH, HEIGHT);
    if (!settings.skeleton) return;
    const v = settings.view;
    pen.lineCap = 'round'; pen.lineJoin = 'round';
    for (const [width, colour] of [[5, 'rgba(250, 244, 237, 0.85)'], [2, '#286983']] as const) { // a pale edge under each line keeps it readable on dark paint
      pen.lineWidth = width; pen.strokeStyle = colour;
      for (const bone of axolotl.bones) {
        pen.beginPath();
        bone.points.forEach((p, k) => { const [x, y] = project(p, v); if (k === 0) pen.moveTo(x, y); else pen.lineTo(x, y); });
        pen.stroke();
      }
    }
    for (const joint of axolotl.joints) {
      const [x, y] = project(joint.at, v), r = joint.kind === 'spine' ? 5 : joint.kind === 'digit' ? 2.2 : 3.5;
      pen.fillStyle = joint.kind === 'anchor' ? '#ea9d34' : joint.kind === 'spine' ? '#286983' : '#56949f'; pen.strokeStyle = '#faf4ed'; pen.lineWidth = 1.5;
      pen.beginPath();
      if (joint.kind === 'anchor') pen.rect(x - 5, y - 5, 10, 10); else pen.arc(x, y, r, 0, 2 * Math.PI);
      pen.fill(); pen.stroke();
    }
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
  slider('wiggle', x => { settings.wiggle = x; }); slider('flow', x => { settings.flow = x; });
  const setView = (tilt: number, spin: number): void => {
    for (const [id, value] of [['tilt', tilt], ['spin', spin]] as const) { const el = document.getElementById(id) as HTMLInputElement | null; if (el) { el.value = String(value); el.dispatchEvent(new Event('input')); } }
  };
  document.getElementById('view-top')?.addEventListener('click', () => setView(0, 0));
  document.getElementById('view-angle')?.addEventListener('click', () => setView(55, 0));
  document.getElementById('view-side')?.addEventListener('click', () => setView(90, 0));
  const play = document.getElementById('play');
  play?.addEventListener('click', () => { settings.playing = !settings.playing; play.textContent = settings.playing ? 'Pause' : 'Play'; });

  // pose controls: one slider for every joint, built here so they always match the model's joints
  const poseBox = document.getElementById('pose');
  const synced: (() => void)[] = []; // each entry sets one slider back to the value in settings
  const poseSlider = (group: HTMLElement, label: string, range: readonly [number, number], get: () => number, set: (value: number) => void): void => {
    const row = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input'), out = document.createElement('span');
    input.type = 'range'; input.min = String(range[0]); input.max = String(range[1]); input.step = '1';
    name.className = 'name'; name.textContent = label; out.className = 'value';
    const show = (): void => { input.value = String(get()); out.textContent = String(get()); };
    input.addEventListener('input', () => { set(Number(input.value)); out.textContent = input.value; poseStamp++; });
    row.append(name, input, out); group.append(row); synced.push(show); show();
  };
  const poseGroup = (title: string, open: boolean): HTMLElement => { // a titled group of sliders that folds away
    const group = document.createElement('details'), heading = document.createElement('summary'), rows = document.createElement('div');
    group.open = open; heading.textContent = title; rows.className = 'group'; group.append(heading, rows); poseBox?.append(group);
    return rows;
  };
  const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
  const both = (limit: number): readonly [number, number] => [-limit, limit];
  if (poseBox) {
    const tailGroup = poseGroup('Tail', true);
    poseSlider(tailGroup, 'Curl', TAIL_RANGE.curl, () => settings.tail.curl, x => { settings.tail.curl = x; });
    poseSlider(tailGroup, 'Lift', TAIL_RANGE.lift, () => settings.tail.lift, x => { settings.tail.lift = x; });
    SPINE_JOINTS.forEach((joint, j) => { if (isTailJoint(joint)) poseSlider(tailGroup, capital(joint.name), both(joint.limit), () => settings.spine[j], x => { settings.spine[j] = x; }); });
    const handGroup = poseGroup('Hands and feet', true);
    for (const [k, name] of ['Left hand', 'Right hand', 'Left foot', 'Right foot'].entries()) {
      poseSlider(handGroup, name + ' spread', HAND_RANGE.spread, () => settings.hands[k].spread, x => { settings.hands[k].spread = x; });
      poseSlider(handGroup, name + ' curl', HAND_RANGE.curl, () => settings.hands[k].curls[0] ?? 0, x => { settings.hands[k].curls = [x, x, x, x, x]; }); // one slider curls every digit of that hand
    }
    const spineGroup = poseGroup('Spine', false);
    SPINE_JOINTS.forEach((joint, j) => { if (!isTailJoint(joint)) poseSlider(spineGroup, capital(joint.name), both(joint.limit), () => settings.spine[j], x => { settings.spine[j] = x; }); });
    for (const [title, first, upper, lower] of [['Front legs', 0, 'shoulder', 'elbow'], ['Back legs', 2, 'hip', 'knee']] as const) {
      const group = poseGroup(title, false);
      for (const [k, side] of ['Left', 'Right'].entries()) {
        poseSlider(group, side + ' ' + upper, both(LEG_LIMIT.shoulder), () => settings.legs[first + k].shoulder, x => { settings.legs[first + k].shoulder = x; });
        poseSlider(group, side + ' ' + lower, both(LEG_LIMIT.elbow), () => settings.legs[first + k].elbow, x => { settings.legs[first + k].elbow = x; });
      }
    }
    const gillGroup = poseGroup('Gills', false);
    for (const part of ['spread', 'lift', 'curl'] as const) poseSlider(gillGroup, capital(part), both(GILL_LIMIT[part]), () => settings.gills[part], x => { settings.gills[part] = x; });
  }
  /** Set some or all of her pose from outside the sliders, then move the sliders to match. */
  const setPose = (pose: { spine?: number[]; legs?: { shoulder: number; elbow: number }[]; hands?: { spread: number; curls: number[] }[]; gills?: { spread: number; lift: number; curl: number }; tail?: { curl: number; lift: number } }): void => {
    if (pose.spine) settings.spine = SPINE_JOINTS.map((_, j) => pose.spine?.[j] ?? 0);
    if (pose.legs) settings.legs = LEG_NAMES.map((_, k) => ({ shoulder: pose.legs?.[k]?.shoulder ?? 0, elbow: pose.legs?.[k]?.elbow ?? 0 }));
    if (pose.hands) settings.hands = LEG_NAMES.map((_, k) => ({ spread: pose.hands?.[k]?.spread ?? 0, curls: [...(pose.hands?.[k]?.curls ?? [])] }));
    if (pose.gills) settings.gills = { ...pose.gills };
    if (pose.tail) settings.tail = { ...pose.tail };
    poseStamp++; synced.forEach(show => show());
  };
  document.getElementById('pose-reset')?.addEventListener('click', () => setPose({ spine: [], legs: [], hands: [], gills: { spread: 0, lift: 0, curl: 0 }, tail: { curl: 0, lift: 0 } }));
  const bonesButton = document.getElementById('skeleton');
  bonesButton?.addEventListener('click', () => { settings.skeleton = !settings.skeleton; bonesButton.textContent = settings.skeleton ? 'Hide skeleton' : 'Show skeleton'; });
  // looping moves: one button each, which turns the move on or off
  const moveBox = document.getElementById('moves');
  for (const move of MOVES) {
    const button = document.createElement('button');
    button.textContent = move.label;
    button.addEventListener('click', () => {
      if (settings.moves.has(move.name)) settings.moves.delete(move.name); else settings.moves.add(move.name);
      button.classList.toggle('on', settings.moves.has(move.name)); button.setAttribute('aria-pressed', String(settings.moves.has(move.name))); poseStamp++;
    });
    moveBox?.append(button);
  }

  // for checks from outside the page: set the view, pose and clock, draw once, read the settings
  (window as unknown as { luluLive: unknown }).luluLive = { settings, setView, setPose, drawAt: (time: number): void => { clock = time; draw(); }, axolotl: (): Axolotl => axolotl };
  const message = document.getElementById('message'); if (message) message.textContent = '';
  requestAnimationFrame(tick);
}

start().catch(err => { const el = document.getElementById('message'); if (el && !el.textContent) el.textContent = String(err); console.error(err); });
