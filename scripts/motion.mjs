// Stop-motion: one card's frames as a single self-playing SVG (no script, CSS animation only).
// Each frame is held for HOLD seconds, then cut hard to the next; while it is held, the drawing "boils":
// it jumps between three slightly shifted poses a few times a second, like hand-made stop-motion shot on twos.
// Used by build.mjs (writes /p/<slug>/motion.svg) and by export-video.mjs (same poses, rendered to MP4).

export const HOLD = 3.5; // seconds per frame
export const BOIL_FPS = 6; // pose changes per second
// [dx, dy, degrees] for each pose; tiny on purpose, the art should wobble, not move.
export const POSES = [[0, 0, 0], [2.5, -1.5, 0.22], [-2, 2, -0.18]];

const round = (x) => Math.round(x * 10000) / 10000;

// Inner frames keep their own markup; ids get a per-frame prefix so the combined file has no duplicates,
// and the per-frame accessible names are dropped (the whole animation gets one label instead).
export function innerSvg(svg, i) {
  return svg
    .replace(/^\s*<svg\b([^>]*)>/, (m, attrs) =>
      `<svg${attrs.replace(/\s(role|aria-label)="[^"]*"/g, '').replace(/\s(x|y)="[^"]*"/g, '')} x="0" y="0">`)
    .replace(/\sid="([^"]+)"/g, ` id="f${i}-$1"`);
}

export function motionSvg({ title, frames, label, size = 1080, height = size }) {
  const n = frames.length;
  const total = round(n * HOLD);
  const pct = round(100 / n);
  const poseSec = round(POSES.length / BOIL_FPS);
  const poseKeys = POSES.map(([dx, dy, r], k) =>
    `${round((100 * k) / POSES.length)}%{transform:${k === 0 && !dx && !dy && !r ? 'none' : `translate(${dx}px,${dy}px) rotate(${r}deg)`}}`).join('');
  const css =
    `.f{opacity:0}.f0{opacity:1}` +
    `.f{animation:show ${total}s step-end infinite}` +
    frames.map((_, i) => (i ? `.f${i}{animation-delay:${round(i * HOLD - total)}s}` : '')).join('') +
    `@keyframes show{0%{opacity:1}${pct}%{opacity:0}100%{opacity:0}}` +
    `.b{transform-origin:${size / 2}px ${height / 2}px;animation:boil ${poseSec}s step-end infinite}` +
    `@keyframes boil{${poseKeys}}` +
    `@media (prefers-reduced-motion:reduce){.b{animation:none}}`;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${height}" width="${size}" height="${height}" role="img" aria-label="${esc(label ?? title)}">
<title>${esc(title)}</title>
<style>${css}</style>
<rect width="${size}" height="${height}" fill="#F6F3EC"/>
${frames.map((svg, i) => `<g class="f f${i}"><g class="b">${innerSvg(svg, i)}</g></g>`).join('\n')}
</svg>
`;
}
