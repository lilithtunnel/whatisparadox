// Stage: hand-written scenes in which the shapes act. A scene has a fixed background and a cast of actors; each actor
// has keyframes over the scene's steps (8 per second, see motion.mjs) and is interpolated step by step, which gives
// the jerky, posed movement of stop-motion. Write scenes in content/scenes/<slug>.mjs (see monty-hall.mjs).
//
//   scene({ steps, bg, actors: [{ markup, ox, oy, keys: [[step, { x, y, r, s, sx, sy, o, cut }], ...] }] })
//     x, y  move (art units, 1080 wide)    r  turn (degrees)    s, sx, sy  scale    o  opacity
//     ox, oy  the pivot for turning and scaling (a door's hinge, a figure's feet)
//     cut: true  jump to this pose at that step instead of moving into it
//
// A played scene gives three things: `body` (actors carry CSS classes, for the site's looping SVG), `anim` (each
// actor's pose per step, turned into CSS keyframes by motion.mjs) and `at(t)` (a still of step t, for the video).

export const INK = '#1E1E1E';
export const PAPER = '#F6F3EC';
export const FONT = "Georgia, Gelasio, 'Times New Roman', 'Liberation Serif', serif";

const REST = { x: 0, y: 0, r: 0, s: 1, sx: 1, sy: 1, o: 1 };
const n2 = (v) => Math.round(v * 100) / 100;

export function scene(def) {
  return { ...def, staged: true };
}

function sample(keys, t) {
  if (!keys?.length) return { ...REST };
  let [pt, state] = [keys[0][0], { ...REST, ...keys[0][1] }];
  if (t <= pt) return state;
  for (let i = 1; i < keys.length; i++) {
    const [kt, kp] = keys[i];
    const next = { ...state, ...kp };
    if (t < kt) {
      if (kp.cut) return state;
      const f = (t - pt) / (kt - pt);
      const o = {};
      for (const k of Object.keys(REST)) o[k] = state[k] + (next[k] - state[k]) * f;
      return o;
    }
    [pt, state] = [kt, next];
  }
  return state;
}

// The pivot is part of the transform itself (no transform-origin), so the CSS and the attribute read the same.
const pose = (a, p, unit, deg) => {
  const ox = a.ox ?? 0, oy = a.oy ?? 0;
  const sep = unit ? ',' : ' ';
  return `translate(${n2(ox + p.x)}${unit}${sep}${n2(oy + p.y)}${unit}) rotate(${n2(p.r)}${deg}) scale(${n2(p.s * p.sx)}${sep}${n2(p.s * p.sy)}) translate(${n2(-ox)}${unit}${sep}${n2(-oy)}${unit})`;
};

// Crop: the drawing area of the cards (x 70-1010, y 100-1040) fills the frame. Done by placing the scene's own <svg>
// rather than with a viewBox offset, so every actor's coordinates are plain viewport coordinates.
const K = 1080 / 940;
// The outer <svg> clips the scene to its square, so actors entering from outside stay hidden until they arrive.
const frame = (content) =>
  `<svg width="1080" height="1080" viewBox="0 0 1080 1080"><svg x="${n2(-70 * K)}" y="${n2(-100 * K)}" width="${n2(1080 * K)}" height="${n2(1080 * K)}" viewBox="0 0 1080 1080">` +
  `<rect width="1080" height="1080" fill="${PAPER}"/>` +
  `<g fill="none" stroke="${INK}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">${content}</g></svg></svg>`;

// len: play the scene in this many steps (its keys are written for def.steps, and are stretched or squeezed to fit).
export function play(def, cls, len = def.steps) {
  const poses = def.actors.map((a) => Array.from({ length: len }, (_, t) => sample(a.keys, (t * def.steps) / len)));
  const op = (p) => n2(Math.max(0, Math.min(1, p.o)));
  return {
    steps: len,
    body: frame((def.bg ?? '') + def.actors.map((a, i) => `<g class="${cls}-${i}">${a.markup}</g>`).join('')),
    at: (t) => frame((def.bg ?? '') + def.actors.map((a, i) => {
      const p = poses[i][Math.min(t, len - 1)];
      return op(p) === 0 ? '' : `<g transform="${pose(a, p, '', '')}"${op(p) < 1 ? ` opacity="${op(p)}"` : ''}>${a.markup}</g>`;
    }).join('')),
    anim: def.actors.map((a, i) => ({ cls: `${cls}-${i}`, steps: poses[i].map((p) => ({ tr: pose(a, p, 'px', 'deg'), o: op(p) })) }))
  };
}

// ---------- helpers for writing scenes ----------
export const text = (s, x, y, size, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" fill="${INK}" stroke="none" font-family="${FONT}"${extra}>${s}</text>`;

// Keyframe recipes. All return arrays of [step, props] to spread into an actor's keys.
export const drop = (t, from = -520) => [[0, { y: from, o: 0 }], [t, { y: from, o: 1, cut: true }], [t + 3, { y: 0 }], [t + 4, { y: -22 }], [t + 5, { y: 0 }]];
export const rise = (t, from = 520) => [[0, { y: from, o: 0 }], [t, { y: from, o: 1, cut: true }], [t + 4, { y: -16 }], [t + 5, { y: 0 }]];
export const pop = (t) => [[0, { s: 0, o: 0 }], [t, { s: 0.2, o: 1, cut: true }], [t + 2, { s: 1.2 }], [t + 3, { s: 0.92 }], [t + 4, { s: 1 }]];
export const appear = (t) => [[0, { o: 0 }], [t, { o: 1, cut: true }]];
export const slideIn = (t, dx) => [[0, { x: dx, o: 0 }], [t, { x: dx, o: 1, cut: true }], [t + 4, { x: 0 }]];
export const pulse = (t, k = 1.14) => [[t, { s: 1 }], [t + 1, { s: k }], [t + 3, { s: 1 }]];
export const wobble = (t, deg = 6, times = 2) => {
  const k = [[t, { r: 0 }]];
  for (let i = 0; i < times; i++) k.push([t + 2 + 4 * i, { r: deg }], [t + 4 + 4 * i, { r: -deg }]);
  k.push([t + 2 + 4 * times, { r: 0 }]);
  return k;
};
export const spin = (t0, t1, deg) => [[t0, { r: 0 }], [t1, { r: deg }]];
export const growX = (t, n = 3) => [[0, { sx: 0, o: 0 }], [t, { sx: 0, o: 1, cut: true }], [t + n, { sx: 1 }]];
export const blink = (t) => [[t, { sy: 1 }], [t + 1, { sy: 0.1 }], [t + 2, { sy: 1 }]];
export const openDoor = (t) => [[t, { sx: 1 }], [t + 4, { sx: 0.06 }]];
// Merge recipes into one ordered key list.
export const keys = (...parts) => parts.flat().sort((a, b) => a[0] - b[0]);
