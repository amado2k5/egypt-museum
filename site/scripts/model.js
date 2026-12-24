// The viewer of a 3D model. The page already works without this script: it shows a still picture of the model and
// a link to the file. The script adds a button. Only when the visitor presses it does the browser load the model
// (about half a megabyte) and draw it. Nothing moves by itself, and the wheel and a finger that goes up or down
// still move the page.
//
// It reads one kind of file: a glTF 2.0 binary with one mesh, its positions and a 16-bit index, as
// tools/media/models.py writes it. The scan holds no colour, so the viewer draws one neutral stone colour; the
// inner side of a surface, seen through a gap of the scan, is brown. The first view is the view of the still.
// Design: docs/engineering/13-media.md.
const FOV = 28 * Math.PI / 180, MARGIN = 0.86, FIRST = { yaw: 0, pitch: 20 * Math.PI / 180, zoom: 1 };
const STEP = 15 * Math.PI / 180, ZOOM = 1.25, FAR = 0.6, NEAR = 5;

const VERTEX = `attribute vec3 p; attribute vec3 n; uniform mat3 turn; uniform vec4 lens; uniform float far;
uniform vec4 box; uniform vec2 tall;
varying vec3 vn; varying float open;
void main() {
  vec3 q = turn * (p - box.xyz) / box.w;
  vn = turn * n;
  float inner = max(0.0, -dot(normalize(p.xz - box.xz + vec2(1e-9)), n.xz));
  open = 1.0 - 0.75 * inner * clamp((tall.x - p.y) / tall.y * 2.0, 0.0, 1.0);
  float z = far - q.z;
  gl_Position = vec4(q.x * lens.x, q.y * lens.y, z * lens.z + lens.w, z);
}`;
const FRAGMENT = `precision mediump float; varying vec3 vn; varying float open;
void main() {
  vec3 n = normalize(gl_FrontFacing ? vn : -vn);
  float key = max(dot(n, normalize(vec3(-0.56, 0.62, 0.55))), 0.0) * open;
  float side = max(dot(n, normalize(vec3(0.88, 0.15, 0.45))), 0.0) * open;
  float shade = 0.05 + 0.26 * open + 0.62 * key + 0.16 * side;
  vec3 c = gl_FrontFacing ? vec3(0.80, 0.775, 0.735) : vec3(0.42, 0.30, 0.22);
  gl_FragColor = vec4(pow(clamp(c * shade, 0.0, 1.0), vec3(1.9 / 2.2)), 1.0);
}`;

/** The positions and the index of a .glb file with one mesh. Throws when the file is something else. */
export function readGlb(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2) throw new Error('not a glTF 2.0 binary');
  const size = view.getUint32(12, true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
  const start = 20 + size + 8;
  const part = doc.meshes[0].primitives[0];
  const at = (i, type) => {
    const a = doc.accessors[i], b = doc.bufferViews[a.bufferView];
    if (a.componentType !== type) throw new Error('an unexpected number type in the model');
    return [a, start + (b.byteOffset ?? 0) + (a.byteOffset ?? 0)];
  };
  const [pa, po] = at(part.attributes.POSITION, 5126), [ia, io] = at(part.indices, 5123);
  return { position: new Float32Array(buffer, po, pa.count * 3), index: new Uint16Array(buffer, io, ia.count), min: pa.min, max: pa.max };
}

/** One normal for each vertex: the sum of the normals of its triangles, each as heavy as its area. */
export function normals(position, index) {
  const n = new Float32Array(position.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2];
    const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

/** The rotation of a view, column by column: first around the upright axis of the vessel, then up or down. */
export function turnOf({ yaw, pitch }) {
  const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch);
  return [a, d * b, -c * b, 0, c, d, b, -d * a, c * a];
}

/** The view after a change, kept inside its limits. */
export function moved(v, { yaw = 0, pitch = 0, zoom = 1 }) {
  const half = Math.PI / 2;
  return { yaw: (v.yaw + yaw) % (2 * Math.PI), pitch: Math.max(-half, Math.min(half, v.pitch + pitch)), zoom: Math.max(FAR, Math.min(NEAR, v.zoom * zoom)) };
}

const DO = {
  left: { yaw: -STEP }, right: { yaw: STEP }, up: { pitch: -STEP }, down: { pitch: STEP }, in: { zoom: ZOOM }, out: { zoom: 1 / ZOOM },
};
const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'in', '=': 'in', '-': 'out', _: 'out', 0: 'reset', Home: 'reset' };

function painter(gl, model) {
  const make = (type, text) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, text); gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, make(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('the browser did not accept the drawing program');
  gl.useProgram(prog);
  const fill = (name, data) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0);
  };
  fill('p', model.position); fill('n', normals(model.position, model.index));
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.index, gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0.105, 0.094, 0.078, 1);
  const u = (name) => gl.getUniformLocation(prog, name);
  const size = model.max.map((x, i) => x - model.min[i]);
  const radius = Math.hypot(...size) / 2;
  gl.uniform4f(u('box'), ...model.max.map((x, i) => (x + model.min[i]) / 2), radius);
  gl.uniform2f(u('tall'), model.max[1], size[1]);
  // The eye stands still and the lens zooms. The model is a ball of radius 1 at the distance `far`.
  const far = MARGIN / Math.sin(FOV / 2), a = far - 1.05, b = far + 1.05;
  gl.uniform1f(u('far'), far);
  const turn = u('turn'), lens = u('lens');
  return (v, width, height) => {
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const f = v.zoom / Math.tan(FOV / 2);
    // A stage that is narrower than high shows the whole vessel too.
    const fit = Math.min(1, width / height * 1.15);
    gl.uniformMatrix3fv(turn, false, turnOf(v));
    gl.uniform4f(lens, f * fit * height / width, f * fit, (b + a) / (b - a), -2 * a * b / (b - a));
    gl.drawElements(gl.TRIANGLES, model.index.length, gl.UNSIGNED_SHORT, 0);
  };
}

function open(figure) {
  const still = figure.querySelector('.model-still'), start = figure.querySelector('.model-start');
  const ui = figure.querySelector('template').content.firstElementChild.cloneNode(true);
  const canvas = ui.querySelector('canvas'), stage = ui.querySelector('.model-stage'), say = figure.querySelector('.model-say');
  const words = say.dataset;
  let view = { ...FIRST }, gl = null, model = null, paint = null, due = 0;
  const draw = () => {
    due = 0;
    const s = Math.min(devicePixelRatio || 1, 2), w = Math.max(1, Math.round(stage.clientWidth * s)), h = Math.max(1, Math.round(stage.clientHeight * s));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (paint) paint(view, w, h);
  };
  const ask = () => { if (!due) due = requestAnimationFrame(draw); };
  const act = (name) => { view = name === 'reset' ? { ...FIRST } : moved(view, DO[name]); ask(); };

  const show = async () => {
    say.textContent = words.wait;
    start.disabled = true;
    try {
      gl ??= canvas.getContext('webgl', { antialias: true, alpha: false });
      if (!gl) { say.textContent = words.none; start.hidden = true; return; }
      if (!model) {
        const answer = await fetch(figure.dataset.model);
        if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
        model = readGlb(await answer.arrayBuffer());
      }
      paint = painter(gl, model);
      still.hidden = true; start.hidden = true;
      still.after(ui);
      say.textContent = words.ready;
      new ResizeObserver(ask).observe(stage);
      canvas.focus({ preventScroll: true });
      draw();
    } catch { say.textContent = words.fail; }
    start.disabled = false;
  };

  // The graphics part of a device can take the drawing away, for example after a sleep, and give it back later.
  canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); paint = null; });
  canvas.addEventListener('webglcontextrestored', () => { if (model) { paint = painter(gl, model); ask(); } });

  for (const b of ui.querySelectorAll('button[data-do]')) {
    b.addEventListener('click', () => {
      if (b.dataset.do !== 'close') { act(b.dataset.do); return; }
      ui.remove(); still.hidden = false; start.hidden = false; say.textContent = ''; start.focus({ preventScroll: true });
    });
  }
  canvas.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || !Object.hasOwn(KEYS, ev.key)) return;
    ev.preventDefault();
    act(KEYS[ev.key]);
  });
  // One finger or the mouse turns the model; two fingers change its size. The style touch-action: pan-y leaves a
  // finger that goes up or down to the page, and the browser then sends pointercancel.
  const held = new Map();
  const spread = () => { const [a, b] = [...held.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.button > 0 || held.size > 1) return;
    held.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener('pointermove', (ev) => {
    const last = held.get(ev.pointerId);
    if (!last) return;
    const k = Math.PI / Math.max(200, stage.clientWidth);
    const before = held.size === 2 ? spread() : 0;
    const dx = ev.clientX - last.x, dy = ev.clientY - last.y;
    held.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (held.size === 2) view = moved(view, { zoom: before > 0 ? spread() / before : 1 });
    else view = moved(view, { yaw: dx * k, pitch: ev.pointerType === 'touch' ? 0 : dy * k });
    ask();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(name, (ev) => held.delete(ev.pointerId));

  start.addEventListener('click', () => {
    if (!paint) { show(); return; }
    // The model is here already: the visitor closed the viewer and opens it again.
    still.hidden = true; start.hidden = true; still.after(ui); say.textContent = words.ready; canvas.focus({ preventScroll: true }); draw();
  });
  start.hidden = false;
}

if (typeof document !== 'undefined') for (const figure of document.querySelectorAll('figure[data-model]')) open(figure);
