/* Runs before anything is drawn, so a page never shows the wrong theme first. Keep in step with src/lib/theme.js. */
(function () {
  var theme = 'light';
  try {
    if (localStorage.getItem('mc-theme') === 'dark') theme = 'dark';
  } catch (error) {
    /* storage is blocked: stay with Light */
  }
  document.documentElement.setAttribute('data-theme', theme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#191D29' : '#252943');
})();
