// The parts of the 3D viewer that need no browser: the reading of a file, the light, and the limits of a view.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moved, normals, readGlb, turnOf } from '../site/scripts/model.js';

/** A glTF binary with one triangle, as tools/media/models.py writes a vessel. */
function glb(change = {}) {
  const position = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), index = new Uint16Array([0, 1, 2]);
  const doc = {
    asset: { version: '2.0' }, meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR', ...change }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 6 }],
  };
  let json = JSON.stringify(doc);
  json += ' '.repeat((4 - (json.length % 4)) % 4);
  const out = new ArrayBuffer(20 + json.length + 8 + 44), view = new DataView(out), bytes = new Uint8Array(out);
  view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, out.byteLength, true);
  view.setUint32(12, json.length, true); view.setUint32(16, 0x4e4f534a, true); bytes.set(new TextEncoder().encode(json), 20);
  view.setUint32(20 + json.length, 44, true); view.setUint32(24 + json.length, 0x004e4942, true);
  bytes.set(new Uint8Array(position.buffer), 28 + json.length); bytes.set(new Uint8Array(index.buffer), 64 + json.length);
  return out;
}

test('a model file gives its points, its triangles and its size', () => {
  const m = readGlb(glb());
  assert.deepEqual([...m.position], [0, 0, 0, 1, 0, 0, 0, 1, 0]);
  assert.deepEqual([...m.index], [0, 1, 2]);
  assert.deepEqual([m.min, m.max], [[0, 0, 0], [1, 1, 0]]);
});

test('a file that is not such a model is refused, so the page keeps its picture', () => {
  assert.throws(() => readGlb(new TextEncoder().encode('<!doctype html><title>Not found</title>').buffer), /not a glTF/);
  assert.throws(() => readGlb(new ArrayBuffer(4)), /not a glTF/);
  assert.throws(() => readGlb(glb({ componentType: 5125 })), /number type/);
});

test('the normals look out of the triangle and have the length one', () => {
  const m = readGlb(glb());
  assert.deepEqual([...normals(m.position, m.index)], [0, 0, 1, 0, 0, 1, 0, 0, 1]);
  // A point that belongs to no triangle does not become "not a number".
  assert.deepEqual([...normals(new Float32Array(12), new Uint16Array([0, 1, 2]))].filter(Number.isNaN), []);
});

test('a view turns without end from side to side, and stops above, below, near and far', () => {
  const first = { yaw: 0, pitch: 0, zoom: 1 };
  assert.ok(Math.abs(moved({ ...first, yaw: 6 }, { yaw: 1 }).yaw) < 2 * Math.PI);
  assert.equal(moved(first, { pitch: 9 }).pitch, Math.PI / 2);
  assert.equal(moved(first, { pitch: -9 }).pitch, -Math.PI / 2);
  assert.equal(moved(first, { zoom: 1000 }).zoom, 5);
  assert.equal(moved(first, { zoom: 0 }).zoom, 0.6);
  assert.deepEqual(first, { yaw: 0, pitch: 0, zoom: 1 }, 'the view that was given stays as it is');
});

test('the rotation keeps lengths and angles', () => {
  const m = turnOf({ yaw: 0.7, pitch: -0.4 });
  const col = (i) => m.slice(i * 3, i * 3 + 3), dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) assert.ok(Math.abs(dot(col(i), col(j)) - Number(i === j)) < 1e-12);
  assert.deepEqual(turnOf({ yaw: 0, pitch: 0 }).map((x) => x + 0), [1, 0, 0, 0, 1, 0, 0, 0, 1]);
});
