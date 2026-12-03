// Progressive enhancement: swipe deck with prev/next + a switch to plain scrolling.
// Without JavaScript the frames simply stack vertically.
(function () {
  var deck = document.querySelector('[data-deck]');
  if (!deck) return;
  var frames = deck.querySelector('.frames');
  var items = frames.children;
  var n = items.length;
  if (n < 2) return;

  var bar = document.createElement('div');
  bar.className = 'deck-bar';
  bar.innerHTML =
    '<button type="button" data-prev aria-label="Previous frame">← Before</button>' +
    '<button type="button" data-mode aria-pressed="false">Scroll view</button>' +
    '<button type="button" data-next aria-label="Next frame">Next →</button>' +
    '<span class="deck-count sr-only" aria-live="polite"></span>';
  deck.insertBefore(bar, frames);

  var prev = bar.querySelector('[data-prev]');
  var next = bar.querySelector('[data-next]');
  var count = bar.querySelector('.deck-count');
  var modeBtn = bar.querySelector('[data-mode]');

  function idx() { return Math.max(0, Math.min(n - 1, Math.round(frames.scrollLeft / frames.clientWidth))); }
  function update() {
    var i = idx();
    count.textContent = (i + 1) + ' / ' + n;
    prev.disabled = i === 0;
    next.disabled = i === n - 1;
  }
  function go(i) {
    i = Math.max(0, Math.min(n - 1, i));
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    frames.scrollTo({ left: i * frames.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
  }
  function setSwipe(on) {
    deck.classList.toggle('is-swipe', on);
    prev.style.visibility = next.style.visibility = on ? 'visible' : 'hidden';
    modeBtn.textContent = on ? 'Scroll view' : 'Swipe view';
    modeBtn.setAttribute('aria-pressed', on ? 'false' : 'true');
    if (on) { frames.scrollLeft = 0; update(); }
  }

  prev.addEventListener('click', function () { go(idx() - 1); });
  next.addEventListener('click', function () { go(idx() + 1); });
  frames.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  document.addEventListener('keydown', function (e) {
    if (!deck.classList.contains('is-swipe')) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.key === 'ArrowRight') { go(idx() + 1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { go(idx() - 1); e.preventDefault(); }
  });
  modeBtn.addEventListener('click', function () { setSwipe(!deck.classList.contains('is-swipe')); });

  frames.setAttribute('tabindex', '0');
  setSwipe(true);
})();
