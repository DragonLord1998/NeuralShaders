// What somebody needs who touches a character: where its bones and its points are now, and where a ray meets them. Worked out on the processor.

// bones: three rows of four for each, as the file counts them. roles: { name: bone }, by name or by number; from: for each bone of the file the number that is meant
export function placesOf({ joints = [], places }, bones, roles, from) {
  const out = {};
  for (const [role, bone] of Object.entries(roles)) {
    const k = typeof bone === 'string' ? joints.indexOf(bone) : from ? from.indexOf(bone) : bone;
    if (!(k >= 0) || !places || 3 * k >= places.length) continue;
    const [x, y, z] = places.subarray(3 * k, 3 * k + 3),
      m = bones.subarray(12 * k, 12 * k + 12);
    out[role] = [0, 4, 8].map((r) => m[r] * x + m[r + 1] * y + m[r + 2] * z + m[r + 3]);
  }
  return out;
}

// hang: for each point four bones and how much each of them counts, of 65535
export function pointsOf(x, hang, bones) {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 3)
    for (let k = 0; k < 4; k++) {
      const o = (8 * i) / 3 + k,
        w = hang[o + 4] / 65535;
      if (!w) continue;
      const m = 12 * hang[o];
      for (let a = 0; a < 3; a++)
        out[i + a] += w * (bones[m + 4 * a] * x[i] + bones[m + 4 * a + 1] * x[i + 1] + bones[m + 4 * a + 2] * x[i + 2] + bones[m + 4 * a + 3]);
    }
  return out;
}

// from eye along way (length 1): { at, far, bone }, the bone that counts most there, or null
export function rayMeets(x, faces, hang, eye, way) {
  let far = 1e9,
    hit = -1;
  for (let f = 0; f < faces.length; f += 3) {
    const a = 3 * faces[f],
      b = 3 * faces[f + 1],
      c = 3 * faces[f + 2];
    const e1x = x[b] - x[a],
      e1y = x[b + 1] - x[a + 1],
      e1z = x[b + 2] - x[a + 2],
      e2x = x[c] - x[a],
      e2y = x[c + 1] - x[a + 1],
      e2z = x[c + 2] - x[a + 2];
    const px = way[1] * e2z - way[2] * e2y,
      py = way[2] * e2x - way[0] * e2z,
      pz = way[0] * e2y - way[1] * e2x,
      det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const tx = eye[0] - x[a],
      ty = eye[1] - x[a + 1],
      tz = eye[2] - x[a + 2],
      u = (tx * px + ty * py + tz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y,
      qy = tz * e1x - tx * e1z,
      qz = tx * e1y - ty * e1x,
      v = (way[0] * qx + way[1] * qy + way[2] * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (t > 0.01 && t < far) [far, hit] = [t, faces[f]];
  }
  if (hit < 0) return null;
  let best = 0;
  for (let k = 1; k < 4; k++) if (hang[8 * hit + 4 + k] > hang[8 * hit + 4 + best]) best = k;
  return { at: eye.map((v, i) => v + way[i] * far), far, bone: hang[8 * hit + best] };
}
