// Home page search + status filter. Added by script, so without JavaScript the full grid simply shows.
// Labels come from data-l-* attributes on the grid; English is the fallback.
(function () {
  var grid = document.querySelector('ul.grid[data-filter]');
  if (!grid) return;
  var items = Array.prototype.slice.call(grid.children);
  function label(key, fallback) { return grid.getAttribute('data-l-' + key) || fallback; }

  var bar = document.createElement('div');
  bar.className = 'filter';
  var input = document.createElement('input');
  input.type = 'search';
  input.className = 'filter-q';
  input.placeholder = label('search', 'Search paradoxes');
  input.setAttribute('aria-label', input.placeholder);
  input.autocomplete = 'off';
  input.spellcheck = false;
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

  function norm(s) { return String(s || '').toLocaleLowerCase().replace(/\s+/g, ' ').trim(); }
  function apply() {
    var terms = norm(input.value).split(' ').filter(Boolean);
    var shown = 0;
    items.forEach(function (li) {
      var q = li.getAttribute('data-q') || '';
      var ok = (!status || li.getAttribute('data-badge') === status) &&
        terms.every(function (t) { return q.indexOf(t) > -1; });
      li.hidden = !ok;
      if (ok) shown++;
    });
    none.hidden = shown > 0;
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-status') === status ? 'true' : 'false'); });
  }

  input.addEventListener('input', apply);
  bar.appendChild(input);
  bar.appendChild(chips);
  grid.parentNode.insertBefore(bar, grid);
  grid.parentNode.insertBefore(none, grid.nextSibling);

  // Deep link: /?q=monty
  try {
    var q = new URLSearchParams(location.search).get('q');
    if (q) { input.value = q; apply(); }
  } catch (e) {}
})();
