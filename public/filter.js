// Search for the home page and the 404 page. Added by script, so without JavaScript the full grid simply shows.
// Labels come from data-l-* attributes; English is the fallback.
// Home: type to filter by title, category and the full text of every card (search.json is fetched on first use);
//       status chips narrow by Solved / Debated / Open. /?q=monty deep-links a search.
// 404:  a search box that sends you to /?q=...
(function () {
  function norm(s) { return String(s || '').toLocaleLowerCase().replace(/\s+/g, ' ').trim(); }
  function makeInput(el) {
    var input = document.createElement('input');
    input.type = 'search';
    input.className = 'filter-q';
    input.placeholder = el.getAttribute('data-l-search') || 'Search paradoxes';
    input.setAttribute('aria-label', input.placeholder);
    input.autocomplete = 'off';
    input.spellcheck = false;
    return input;
  }

  // ----- 404: search box that opens the home page filtered -----
  var find = document.querySelector('[data-find]');
  if (find) {
    var box = document.createElement('div');
    box.className = 'filter';
    var q404 = makeInput(find);
    var go = document.createElement('button');
    go.type = 'button';
    go.className = 'btn';
    go.textContent = find.getAttribute('data-l-go') || 'Search';
    function send() { var v = q404.value.trim(); if (v) location.assign('/?q=' + encodeURIComponent(v)); }
    go.addEventListener('click', send);
    q404.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); send(); } });
    box.appendChild(q404);
    box.appendChild(go);
    find.appendChild(box);
  }

  // ----- home: live filter -----
  var grid = document.querySelector('ul.grid[data-filter]');
  if (!grid) return;
  var items = Array.prototype.slice.call(grid.children);
  function label(key, fallback) { return grid.getAttribute('data-l-' + key) || fallback; }

  var bar = document.createElement('div');
  bar.className = 'filter';
  var input = makeInput(grid);
  var chips = document.createElement('div');
  chips.className = 'chips';
  var none = document.createElement('p');
  none.className = 'filter-none';
  none.hidden = true;
  none.setAttribute('role', 'status');
  none.textContent = label('none', 'No paradox matches that.');

  var status = '';
  var buttons = [['', label('all', 'All')], ['solved', label('solved', 'Solved')], ['debated', label('debated', 'Debated')], ['open', label('open', 'Open')]].map(function (p) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = p[1];
    b.setAttribute('data-status', p[0]);
    b.setAttribute('aria-pressed', p[0] === '' ? 'true' : 'false');
    b.addEventListener('click', function () { status = p[0]; apply(); });
    chips.appendChild(b);
    return b;
  });

  // Full-text index: slug -> lower-cased text of the card. Fetched once, the first time someone searches.
  var indexUrl = grid.getAttribute('data-index');
  var text = null;
  var loading = false;
  function load() {
    if (!indexUrl || text || loading || !window.fetch) return;
    loading = true;
    fetch(indexUrl).then(function (r) { return r.ok ? r.json() : {}; }).then(function (d) { text = d || {}; apply(); }, function () { text = {}; });
  }

  function apply() {
    var terms = norm(input.value).split(' ').filter(Boolean);
    var shown = 0;
    items.forEach(function (li) {
      var hay = (li.getAttribute('data-q') || '') + ' ' + ((text && text[li.getAttribute('data-slug')]) || '');
      var ok = (!status || li.getAttribute('data-badge') === status) &&
        terms.every(function (t) { return hay.indexOf(t) > -1; });
      li.hidden = !ok;
      if (ok) shown++;
    });
    none.hidden = shown > 0 || (loading && !text);
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-status') === status ? 'true' : 'false'); });
  }

  input.addEventListener('focus', load);
  input.addEventListener('input', function () { load(); apply(); });
  bar.appendChild(input);
  bar.appendChild(chips);
  grid.parentNode.insertBefore(bar, grid);
  grid.parentNode.insertBefore(none, grid.nextSibling);

  // Deep link: /?q=monty
  try {
    var q = new URLSearchParams(location.search).get('q');
    if (q) { input.value = q; load(); apply(); }
  } catch (e) {}
})();
