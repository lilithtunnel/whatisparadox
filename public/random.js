// Random paradox, built for quick repeated use.
// - Picks from paradoxes you have not seen yet, so a series never repeats until all have been shown.
// - Never picks the paradox you are on.
// - On card pages the Random button jumps straight to the next one (no stop on /random/). Press R for the same.
// Without JavaScript, the Random links still work through /random/ (which needs JavaScript to pick one).
(function () {
  var KEY = 'wip-seen';
  function read() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function write(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} }
  function here() { var m = /\/p\/([^/]+)\/?$/.exec(location.pathname); return m ? m[1] : ''; }
  function pick(slugs) {
    var cur = here();
    var seen = read().filter(function (s) { return slugs.indexOf(s) > -1; });
    if (cur && seen.indexOf(cur) < 0) seen.push(cur);
    var pool = slugs.filter(function (s) { return seen.indexOf(s) < 0; });
    if (!pool.length) {
      seen = cur ? [cur] : [];
      pool = slugs.filter(function (s) { return s !== cur; });
      if (!pool.length) pool = slugs;
    }
    var p = pool[Math.floor(Math.random() * pool.length)];
    seen.push(p);
    write(seen);
    return p;
  }
  function slugsOf(el) { return (el.getAttribute('data-slugs') || '').split(',').filter(Boolean); }
  function prefixOf(link) { return (link.getAttribute('href') || '').replace(/\/random\/?$/, ''); }
  function mark(slug) { try { sessionStorage.setItem('wip-rnd', slug); } catch (e) {} } // card page then shows Random instead of the scroll switch
  function go(slugs, prefix) { if (slugs.length) { var p = pick(slugs); mark(p); location.assign(prefix + '/p/' + p + '/'); } }

  var holder = document.querySelector('div[data-slugs]');
  if (holder) { // the /random/ page itself
    var s = slugsOf(holder);
    if (s.length) { var p0 = pick(s); mark(p0); location.replace((holder.getAttribute('data-prefix') || '') + '/p/' + p0 + '/'); }
    return;
  }
  var links = document.querySelectorAll('a[data-random][data-slugs]');
  if (!links.length) return;
  // Reading a paradox counts as seeing it.
  var cur = here();
  if (cur) { var seen = read(); if (seen.indexOf(cur) < 0) { seen.push(cur); write(seen); } }
  Array.prototype.forEach.call(links, function (a) {
    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      go(slugsOf(a), prefixOf(a));
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'r' && e.key !== 'R') return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    var t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    e.preventDefault();
    go(slugsOf(links[0]), prefixOf(links[0]));
  });
})();
