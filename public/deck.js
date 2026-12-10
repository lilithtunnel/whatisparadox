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
  // Labels: English defaults, overridden by data-l-* attributes on the deck (set on translated pages).
  var L = deck.dataset || {};
  var T = {
    prev: L.lPrev || '\u2190 Back', next: L.lNext || 'Next \u2192',
    scroll: L.lScroll || 'Scroll view', swipe: L.lSwipe || 'Swipe view', random: L.lRandom || 'Random \u2933',
    prevAria: L.lPrevAria || 'Back to previous frame', nextAria: L.lNextAria || 'Next frame',
    share: L.lShare || 'Share this frame', copied: L.lCopied || 'Link copied',
    play: L.lPlay || '▶ Play as stop-motion', stop: L.lStop || '■ Stop'
  };
  bar.innerHTML =
    '<button type="button" data-prev></button>' +
    '<button type="button" data-mode aria-pressed="false"></button>' +
    '<button type="button" data-next></button>' +
    '<span class="deck-count sr-only" aria-live="polite"></span>';
  bar.querySelector('[data-prev]').textContent = T.prev;
  bar.querySelector('[data-prev]').setAttribute('aria-label', T.prevAria);
  bar.querySelector('[data-next]').textContent = T.next;
  bar.querySelector('[data-next]').setAttribute('aria-label', T.nextAria);
  bar.querySelector('[data-mode]').textContent = T.scroll;
  deck.insertBefore(bar, frames);

  var prev = bar.querySelector('[data-prev]');
  var next = bar.querySelector('[data-next]');
  var count = bar.querySelector('.deck-count');
  var modeBtn = bar.querySelector('[data-mode]');

  // Arrived through Random: the middle button becomes "Random" again (press it for the next one) instead of the scroll switch.
  var curSlug = (/\/p\/([^/]+)\/?$/.exec(location.pathname) || [])[1];
  var viaRandom = false;
  try { viaRandom = !!curSlug && sessionStorage.getItem('wip-rnd') === curSlug; } catch (e) {}
  var randomPrefix = location.pathname.replace(/\/p\/[^/]+\/?$/, '');

  // Each frame has an address: /p/<card>/#frame-4 opens the card on frame 4. The address bar follows the swipe,
  // so copying the URL always points at the frame you are looking at.
  function fromHash() {
    var m = /^#frame-(\d+)$/.exec(location.hash);
    return m ? Math.min(n, Math.max(1, parseInt(m[1], 10))) - 1 : 0;
  }
  var shown = 0;
  function idx() { return Math.max(0, Math.min(n - 1, Math.round(frames.scrollLeft / frames.clientWidth))); }
  function update() {
    // While the stop-motion plays the frames are hidden (width 0): nothing to count, and the address stays as it is.
    if (!frames.clientWidth) return;
    var i = idx();
    count.textContent = (i + 1) + ' / ' + n;
    prev.disabled = i === 0;
    next.disabled = i === n - 1;
    if (i !== shown && deck.classList.contains('is-swipe') && window.history && history.replaceState) {
      shown = i;
      try { history.replaceState(null, '', i === 0 ? location.pathname + location.search : '#frame-' + (i + 1)); } catch (e) {}
    }
  }
  function jump(i) { frames.scrollTo({ left: i * frames.clientWidth, behavior: 'auto' }); update(); }
  function go(i) {
    i = Math.max(0, Math.min(n - 1, i));
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    frames.scrollTo({ left: i * frames.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
  }
  function setSwipe(on) {
    deck.classList.toggle('is-swipe', on);
    prev.style.visibility = next.style.visibility = on ? 'visible' : 'hidden';
    if (!viaRandom) {
      modeBtn.textContent = on ? T.scroll : T.swipe;
      modeBtn.setAttribute('aria-pressed', on ? 'false' : 'true');
    }
    if (on) { frames.scrollLeft = 0; shown = 0; update(); }
  }

  prev.addEventListener('click', function () { go(idx() - 1); });
  next.addEventListener('click', function () { go(idx() + 1); });
  frames.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  document.addEventListener('keydown', function (e) {
    if (!deck.classList.contains('is-swipe') || deck.classList.contains('is-playing')) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.key === 'ArrowRight') { go(idx() + 1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { go(idx() - 1); e.preventDefault(); }
  });
  if (viaRandom) {
    modeBtn.textContent = T.random;
    modeBtn.classList.add('is-random');
    modeBtn.removeAttribute('aria-pressed');
    modeBtn.addEventListener('click', function () { location.assign(randomPrefix + '/random/'); });
  } else {
    modeBtn.addEventListener('click', function () { setSwipe(!deck.classList.contains('is-swipe')); });
  }

  // Share: a share sheet on touch devices, copy-link elsewhere. Only offered when the browser can do either.
  var canShare = !!navigator.share && !!window.matchMedia && matchMedia('(pointer: coarse)').matches;
  var canCopy = !!(navigator.clipboard && navigator.clipboard.writeText);
  var row = document.createElement('p');
  row.className = 'deck-share';

  // Stop-motion: the build writes /p/<card>/motion.svg (all frames, self-playing, looping). It starts on its own
  // when the page opens, like a video; the button swaps back to the swipe frames and again to the animation.
  // The frame's text runs underneath as a subtitle, kept in step with the animation's clock.
  var setPlaying = null;
  if (deck.dataset.motion) {
    var hold = (parseFloat(deck.dataset.hold) || 3.5) * 1000;
    var caps = [].map.call(items, function (f) { var c = f.querySelector('figcaption'); return c ? c.textContent : ''; });
    var playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.setAttribute('data-play', '');
    row.appendChild(playBtn);
    var stage = null, timer = 0;
    setPlaying = function (on, keep) {
      clearInterval(timer);
      if (stage) { stage.remove(); stage = null; }
      if (on) {
        stage = document.createElement('div');
        stage.className = 'motion-stage';
        var art = document.createElement('div');
        art.className = 'art motion';
        var img = document.createElement('img');
        img.alt = L.lMotion || '';
        img.width = 1080;
        img.height = 1080;
        var cap = document.createElement('p');
        cap.className = 'motion-cap';
        cap.textContent = caps[0];
        var t0 = Date.now(), last = 0;
        img.addEventListener('load', function () { t0 = Date.now(); });
        timer = setInterval(function () {
          var i = Math.floor((Date.now() - t0) / hold) % n;
          if (i !== last) { last = i; cap.textContent = caps[i]; }
        }, 100);
        // A fresh fragment makes the browser start a new SVG document (frame 1) without refetching the file.
        img.src = deck.dataset.motion + '#t' + Date.now();
        art.appendChild(img);
        stage.appendChild(art);
        stage.appendChild(cap);
        deck.insertBefore(stage, frames);
      }
      deck.classList.toggle('is-playing', on);
      // Back from the animation: the deck shows again from frame 1 (its old scroll position is stale after being hidden).
      if (!on && !keep) jump(0);
      playBtn.textContent = on ? T.stop : T.play;
      playBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    playBtn.addEventListener('click', function () { setPlaying(!deck.classList.contains('is-playing')); });
  }

  if (canShare || canCopy) {
    var shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.setAttribute('data-share', '');
    shareBtn.textContent = T.share;
    var status = document.createElement('span');
    status.className = 'deck-status';
    status.setAttribute('role', 'status');
    row.appendChild(shareBtn);
    row.appendChild(status);
    shareBtn.addEventListener('click', function () {
      var i = deck.classList.contains('is-swipe') && !deck.classList.contains('is-playing') ? idx() : 0;
      var url = location.origin + location.pathname + (i > 0 ? '#frame-' + (i + 1) : '');
      var cap = items[i] && items[i].querySelector('figcaption');
      var h1 = document.querySelector('h1');
      if (canShare) {
        navigator.share({ title: h1 ? h1.textContent : document.title, text: cap ? cap.textContent : '', url: url }).catch(function () {});
      } else {
        navigator.clipboard.writeText(url).then(
          function () { status.textContent = T.copied; setTimeout(function () { status.textContent = ''; }, 2500); },
          function () { status.textContent = url; }
        );
      }
    });
  }

  if (row.firstChild) deck.appendChild(row);

  frames.setAttribute('tabindex', '0');
  setSwipe(true);
  var start = fromHash();
  if (start > 0) { shown = start; jump(start); }
  // Autoplay like a video, except for a link to a specific frame (/p/x/#frame-4) or when the reader asked for less motion.
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (setPlaying) setPlaying(start === 0 && !calm, true);
  window.addEventListener('hashchange', function () {
    if (setPlaying && fromHash() > 0 && deck.classList.contains('is-playing')) setPlaying(false, true);
    if (deck.classList.contains('is-swipe')) { shown = fromHash(); jump(shown); }
  });
})();
