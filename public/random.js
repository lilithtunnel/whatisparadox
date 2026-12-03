(function () {
  var el = document.querySelector('[data-slugs]');
  if (!el) return;
  var slugs = el.getAttribute('data-slugs').split(',').filter(Boolean);
  if (!slugs.length) return;
  var pick = slugs[Math.floor(Math.random() * slugs.length)];
  var prefix = el.getAttribute('data-prefix') || '';
  location.replace(prefix + '/p/' + pick + '/');
})();
