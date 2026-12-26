/* The city's sculpture: figures modelled by scripts/sculpt.mjs, unpacked from statues.bin (its layout is described there).
   Wait for `ready` before asking for one; if the file didn't come, they are empty. */
import * as THREE from 'three';

let bytes, view, index = {};
export const ready = fetch(new URL('statues.bin', import.meta.url)).then(r => r.ok ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : Promise.reject(new Error(r.status))).then(buffer => {
  bytes = new Uint8Array(buffer); view = new DataView(buffer);
  let at = 4 + view.getUint32(0, true);
  index = JSON.parse(new TextDecoder().decode(bytes.subarray(4, at)));
  for(const m of Object.values(index)){ m.at = at; at += m.v * 10 + m.t * 6; }
}).catch(err => console.warn('statues', err));

export const names = () => Object.keys(index);

/* One figure's geometry `height` metres tall (its own size if not given), facing +y, its feet at 0: indexed, with smooth normals and its hollows darkened in the vertex colours, less so for pale stone (`depth` under 1). */
export function statue(name, height, depth = 1){
  const g = new THREE.BufferGeometry(), m = index[name];
  if(!m) return g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  const { v, t, scale, from, at } = m, pos = new Float32Array(v * 3), nor = new Float32Array(v * 3), col = new Float32Array(v * 3), idx = new Uint16Array(t * 3), N = at + v * 6, T = N + v * 3, I = T + v;
  for(let a = 0; a < 3; a++) for(let j = 0, q = 0, n = 0; j < v; j++){
    q += view.getInt16(at + (a * v + j) * 2, true); pos[j * 3 + a] = from[a] + q * scale;
    n = (n + bytes[N + a * v + j]) << 24 >> 24; nor[j * 3 + a] = n / 127;
  }
  for(let j = 0; j < v; j++) col.fill(1 - depth * (1 - bytes[T + j] / 255), j * 3, j * 3 + 3);
  for(let j = 0, high = 0; j < t * 3; j++){ const i = high - view.getUint16(I + j * 2, true); idx[j] = i; if(i === high) high++; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  if(height) g.scale(height / m.tall, height / m.tall, height / m.tall);
  return g;
}

/* For landmarks: a figure as a mesh, marked for the city to outline as sculpture (all curves, it has no edges to ink), and what to carve it from. */
export const carved = (geometry, material, x = 0, y = 0, z = 0, turn = 0) => { const m = new THREE.Mesh(geometry, material); m.userData = { sculpt:true, noInk:true }; m.position.set(x, y, z); m.rotation.z = turn; return m; };
export const carving = hex => new THREE.MeshStandardMaterial({ color:hex, roughness:0.8, vertexColors:true });
