// Monty Hall problem, staged: seven scenes in which the doors, the host, the goats and the car act out each frame.
// Shapes are the card's own drawings (content/cards/monty-hall.json), taken apart into actors.
import { scene, text, INK, PAPER, drop, rise, pop, appear, slideIn, pulse, wobble, spin, growX, blink, openDoor, keys } from '../../scripts/stage.mjs';

const LABELS = { en: { stay: 'stay', switch: 'switch' }, tr: { stay: 'kal', switch: 'değiştir' } };

// ---------- shapes ----------
const frameBg = `<path d="M114,160 H966 A24,24 0 0 0 990,184 V956 A24,24 0 0 0 966,980 H114 A24,24 0 0 0 90,956 V184 A24,24 0 0 0 114,160 Z" stroke-width="3"/><rect x="104" y="174" width="872" height="792" stroke-width="3"/>`;
// A closed door (dark, with its knob) between x and x+w, standing on `base`, `h` tall to the start of the arch.
const door = (x, base, w, h, sw = 8) => {
  const r = w / 2, top = base - h;
  return `<path d="M${x},${base} V${top} A${r},${r} 0 0 1 ${x + w},${top} V${base} Z" fill="${INK}" stroke-width="${sw}"/>` +
    `<circle cx="${x + w * 0.74}" cy="${top + h * 0.46}" r="${w * 0.035}" fill="${PAPER}" stroke="none"/>`;
};
const doorway = (x, base, w, h, sw = 8) => { const r = w / 2, top = base - h; return `<path d="M${x},${base} V${top} A${r},${r} 0 0 1 ${x + w},${top} V${base} Z" stroke-width="${sw}"/>`; };
const ring = (x, base, w, h, gap = 16) => { const r = w / 2 + gap, top = base - h; return `<path d="M${x - gap},${base} V${top} A${r},${r} 0 0 1 ${x + w + gap},${top} V${base}" stroke-width="4"/>`; };
const goat = (cx, cy, s, sw) => `<g transform="translate(${cx} ${cy}) scale(${s})" stroke-width="${sw}"><path d="M-22,-10 L22,-10 L14,28 L0,38 L-14,28 Z"/><path d="M-22,-10 C-42,-12 -42,-40 -24,-46"/><path d="M22,-10 C42,-12 42,-40 24,-46"/><path d="M0,38 L0,52"/><circle cx="-8" cy="6" r="3" fill="${INK}" stroke="none"/><circle cx="8" cy="6" r="3" fill="${INK}" stroke="none"/></g>`;
const car = (cx, cy, s) => `<g transform="translate(${cx} ${cy}) scale(${s})" stroke-width="8"><path d="M-60,12 L-60,-4 Q-60,-14 -50,-16 L-34,-20 L-20,-44 L24,-44 L40,-20 L52,-16 Q60,-12 60,-4 L60,12 Z"/><circle cx="-32" cy="14" r="13" fill="${PAPER}"/><circle cx="32" cy="14" r="13" fill="${PAPER}"/></g>`;
const rays = (cx, cy, r0, r1) => Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6, c = Math.cos(a), s = Math.sin(a), f = (v) => Math.round(v * 100) / 100;
  return `<path d="M${f(cx + r0 * c)},${f(cy + r0 * s)} L${f(cx + r1 * c)},${f(cy + r1 * s)}" stroke-width="3"/>`;
}).join('');
const eye = (cx, cy) => `<g transform="translate(${cx} ${cy}) scale(0.62)" stroke-width="12.9"><path d="M-64,0 Q0,-54 64,0 Q0,54 -64,0 Z"/><circle cx="0" cy="0" r="16" fill="${INK}" stroke="none"/></g>`;
const die = (cx, cy) => `<g transform="translate(${cx} ${cy}) scale(0.62)" stroke-width="12.9"><rect x="-45" y="-45" width="90" height="90" rx="16"/>${
  [[-20, -20], [20, -20], [0, 0], [-20, 20], [20, 20]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${INK}" stroke="none"/>`).join('')}</g>`;
const host = (cx, cy, s, sw) => `<g transform="translate(${cx} ${cy}) scale(${s})" stroke-width="${sw}"><circle cx="0" cy="-90" r="46"/><path d="M-84,60 Q-84,-28 0,-28 Q84,-28 84,60 Z"/></g>`;
const numberBadge = (cx, cy, n) => `<circle cx="${cx}" cy="${cy}" r="36" stroke-width="3"/>${text(n, cx, cy + 14, 40)}`;
const marker = `<path d="M250,400 V462 M232,442 L250,462 L268,442" stroke-width="7"/>`;

export default function montyHall(lang = 'en') {
  const L = LABELS[lang] ?? LABELS.en;

  // 1. You pick door 1; the host opens door 3: a goat.
  const s1 = scene({
    steps: 52,
    bg: frameBg + `<path d="M150,775 H930" stroke-width="3"/>` + numberBadge(250, 870, '1') + numberBadge(540, 870, '2') + numberBadge(830, 870, '3'),
    actors: [
      { markup: `<circle cx="540" cy="295" r="22" stroke-width="3"/>`, keys: appear(1) },
      { markup: rays(540, 295, 36, 56), ox: 540, oy: 295, keys: keys(appear(1), spin(1, 52, 60)) },
      // door 3's inside: an empty doorway with the goat's halo, then the goat
      { markup: doorway(735, 775, 190, 265) + `<circle cx="830" cy="613" r="53.2" stroke-width="3"/>`, keys: appear(24) },
      { markup: goat(830, 615, 0.66, 7.58), ox: 830, oy: 640, keys: keys(pop(28), wobble(34, 9, 2)) },
      { markup: door(155, 775, 190, 265), ox: 250, oy: 775, keys: drop(2) },
      { markup: door(445, 775, 190, 265), ox: 540, oy: 775, keys: drop(5) },
      { markup: door(735, 775, 190, 265), ox: 735, oy: 775, keys: keys(drop(8), openDoor(24), [[28, { o: 0, cut: true }]]) },
      // "you": an arrow that hops along the doors and settles on door 1
      { markup: marker, ox: 250, oy: 470, keys: [[0, { x: 580, y: -40, o: 0 }], [12, { x: 580, y: -40, o: 1, cut: true }], [14, { x: 435, y: -100 }], [16, { x: 290, y: -40 }], [18, { x: 145, y: -100 }], [20, { x: 0, y: -40 }], [21, { y: 0 }]] },
      { markup: ring(155, 775, 190, 265), ox: 250, oy: 775, keys: pop(21) }
    ]
  });

  // 2. Two doors left, and the feeling of 1/2.
  const s2 = scene({
    steps: 44,
    bg: frameBg + `<path d="M230,760 H850" stroke-width="3"/>` + numberBadge(365, 855, '1') + numberBadge(715, 855, '2'),
    actors: [
      { markup: door(260, 760, 210, 225) + ring(260, 760, 210, 225), ox: 365, oy: 760, keys: slideIn(0, -460) },
      { markup: door(610, 760, 210, 225), ox: 715, oy: 760, keys: slideIn(0, 460) },
      { markup: text('1/2?', 540, 335, 120), ox: 540, oy: 300, keys: keys(drop(8, -400), wobble(18, 7, 3), wobble(34, 5, 1)) }
    ]
  });

  // 3. The host knows: he rises, his eye opens and blinks, his card fills in.
  const lines = [750, 802, 854].map((y, i) => ({ markup: `<path d="M505,${y} H610" stroke-width="3"/>`, ox: 505, oy: y, keys: growX(16 + 4 * i, 3) }));
  const s3 = scene({
    steps: 52,
    bg: frameBg,
    actors: [
      { markup: `<circle cx="540" cy="345" r="62" stroke-width="3"/>`, ox: 540, oy: 345, keys: pop(6) },
      { markup: rays(540, 345, 76, 96), ox: 540, oy: 345, keys: keys(appear(8), spin(8, 52, 45)) },
      { markup: eye(540, 345), ox: 540, oy: 345, keys: keys(pop(9), blink(28), blink(42)) },
      { markup: host(540, 760, 1.5, 5.33), ox: 540, oy: 850, keys: rise(0) },
      { markup: `<rect x="430" y="690" width="220" height="200" rx="14" fill="${PAPER}" stroke-width="5"/>` + text('1', 470, 761, 34) + text('2', 470, 813, 34) + text('3', 470, 865, 34), ox: 540, oy: 890, keys: rise(3) },
      ...lines
    ]
  });

  // 4. Your door keeps 1/3; the other two together hold 2/3.
  const s4 = scene({
    steps: 52,
    bg: frameBg + `<path d="M140,715 H940" stroke-width="3"/>`,
    actors: [
      { markup: door(150, 715, 170, 245) + ring(150, 715, 170, 245), ox: 235, oy: 715, keys: [[0, { x: 120 }], [4, { x: 120 }], [9, { x: 0 }]] },
      { markup: door(540, 715, 170, 245), ox: 625, oy: 715, keys: [[0, { x: -70 }], [4, { x: -70 }], [9, { x: 0 }]] },
      { markup: door(760, 715, 170, 245), ox: 845, oy: 715, keys: [[0, { x: -10 }], [4, { x: -10 }], [9, { x: 0 }]] },
      { markup: `<path d="M150,769 V785 H320 V769" stroke-width="3"/>`, ox: 235, oy: 777, keys: growX(12, 4) },
      { markup: text('1/3', 235, 890, 76), ox: 235, oy: 865, keys: pop(16) },
      { markup: `<path d="M540,769 V785 H930 V769" stroke-width="3"/>`, ox: 735, oy: 777, keys: growX(24, 4) },
      { markup: text('2/3', 735, 890, 76), ox: 735, oy: 865, keys: keys(pop(28), pulse(36), pulse(44)) }
    ]
  });

  // 5. A hundred doors: all closed, then the host opens 98 of them, row by row, and only one stays shut.
  const cols = Array.from({ length: 10 }, (_, c) => 205 + 70 * c);
  const rowsY = Array.from({ length: 10 }, (_, r) => 269 + 62 * r);
  const small = (x, base, fill) => `<path d="M${x},${base} V${base - 34} A20,20 0 0 1 ${x + 40},${base - 34} V${base} Z"${fill ? ` fill="${INK}" stroke-width="3"` : ' stroke-width="2.5"'}/>`;
  const smallGoat = (x, base) => `<g transform="translate(${x + 20} ${base - 19.6}) scale(0.36)" stroke-width="7.22"><path d="M-22,-10 L22,-10 L14,28 L0,38 L-14,28 Z"/><path d="M-22,-10 C-42,-12 -42,-40 -24,-46"/><path d="M22,-10 C42,-12 42,-40 24,-46"/></g>`;
  const isKept = (r, c) => r === 9 && (c === 0 || c === 9);
  const s5actors = [];
  rowsY.forEach((y, r) => {
    const open = cols.filter((_, c) => !isKept(r, c));
    s5actors.push({ markup: open.map((x) => small(x, y) + smallGoat(x, y)).join(''), keys: appear(20 + 2 * (9 - r)) });
    s5actors.push({ markup: open.map((x) => small(x, y, true)).join(''), keys: [[0, { o: 0 }], [1 + r, { o: 1, cut: true }], [20 + 2 * (9 - r), { o: 0, cut: true }]] });
  });
  const s5 = scene({
    steps: 60,
    bg: frameBg,
    actors: [
      ...s5actors,
      { markup: small(205, 827, true) + `<path d="M198,827 V793 A27,27 0 0 1 252,793 V827" stroke-width="3"/>`, ox: 225, oy: 827, keys: pop(10) },
      { markup: small(835, 827, true), ox: 855, oy: 827, keys: keys(appear(10), pulse(46, 1.3), pulse(52, 1.3)) },
      { markup: text('1/100', 225, 922, 52), ox: 225, oy: 905, keys: pop(42) },
      { markup: text('99/100', 855, 922, 52), ox: 855, oy: 905, keys: keys(pop(45), pulse(50)) }
    ]
  });

  // 6. Three possible worlds, one per row: stay wins in one, switch wins in two.
  const s6actors = [];
  [390, 630, 870].forEach((base, row) => {
    const t = 2 + 10 * row;
    const xs = [230, 390, 550];
    s6actors.push({ markup: `<path d="M210,${base} H680" stroke-width="3"/>` + xs.map((x) => doorway(x, base, 110, 105, 6)).join('') + ring(230, base, 110, 105, 12), ox: 445, oy: base, keys: drop(t, -300) });
    xs.forEach((x, c) => {
      const cx = x + 55, cy = base - 72;
      const inside = `<circle cx="${cx}" cy="${cy}" r="34" stroke-width="2.5"/>` + (c === row ? car(cx, cy + 4, 0.5) : goat(cx, cy + 2, 0.58, 6.9));
      s6actors.push({ markup: inside, ox: cx, oy: cy, keys: c === row ? keys(pop(t + 6), wobble(t + 11, 5, 1)) : pop(t + 5) });
    });
    const label = row === 0 ? L.stay : L.switch;
    s6actors.push({ markup: text(`<tspan font-style="italic">${label}</tspan>`, 740, base - 64, 48, ' text-anchor="start"').replace('text-anchor="middle" ', ''), ox: 740, oy: base - 80, keys: row ? keys(slideIn(t + 8, 260), pulse(46), pulse(52)) : slideIn(t + 8, 260) });
  });
  const s6 = scene({ steps: 60, bg: frameBg, actors: s6actors });

  // 7. It depends on the host: knowledge on the left, a die on the right.
  const s7 = scene({
    steps: 60,
    bg: frameBg + `<path d="M140,860 V400 A180,180 0 0 1 500,400 V860" stroke-width="3"/><path d="M580,860 V400 A180,180 0 0 1 940,400 V860" stroke-width="3"/><path d="M540,300 V780" stroke-width="3"/><path d="M160,800 H480" stroke-width="3"/><path d="M595,800 H925" stroke-width="3"/>`,
    actors: [
      // left: the host who knows
      { markup: host(320, 725, 1.25, 6.4), ox: 320, oy: 800, keys: rise(2) },
      { markup: `<circle cx="320" cy="385" r="62" stroke-width="3"/>` + rays(320, 385, 76, 96), ox: 320, oy: 385, keys: pop(8) },
      { markup: eye(320, 385), ox: 320, oy: 385, keys: keys(pop(10), blink(20), blink(44)) },
      { markup: text(`<tspan font-style="italic">${L.switch}</tspan> 2/3`, 320, 930, 44), ox: 320, oy: 915, keys: pop(24) },
      // right: a die tumbles in, then a door opens by chance
      { markup: `<circle cx="760" cy="385" r="62" stroke-width="3"/>` + rays(760, 385, 76, 96), ox: 760, oy: 385, keys: appear(14) },
      { markup: die(760, 385), ox: 760, oy: 385, keys: [[0, { y: -380, r: -200, o: 0 }], [4, { y: -380, r: -200, o: 1, cut: true }], [9, { y: 0, r: 20 }], [10, { y: -26, r: -10 }], [12, { y: 0, r: 0 }], [30, { r: 0 }], [32, { r: 90 }], [33, { r: 80 }], [34, { r: 90 }]] },
      { markup: door(604, 800, 92, 124, 5) + `<path d="M595,800 V676 A55,55 0 0 1 705,676 V800" stroke-width="3"/>`, ox: 650, oy: 800, keys: pop(14) },
      { markup: door(714, 800, 92, 124, 5), ox: 760, oy: 800, keys: pop(16) },
      { markup: doorway(824, 800, 92, 124, 5) + `<circle cx="870" cy="723.5" r="34" stroke-width="2.5"/>`, keys: appear(34) },
      { markup: goat(870, 725.5, 0.62, 6.45), ox: 870, oy: 750, keys: keys(pop(38), wobble(44, 8, 1)) },
      { markup: door(824, 800, 92, 124, 5), ox: 824, oy: 800, keys: keys(pop(18), openDoor(34), [[38, { o: 0, cut: true }]]) },
      { markup: text(`<tspan font-style="italic">${L.switch}</tspan> 1/2`, 760, 930, 44), ox: 760, oy: 915, keys: pop(46) }
    ]
  });

  return [s1, s2, s3, s4, s5, s6, s7];
}
