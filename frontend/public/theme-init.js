(function () {
  try {
    var stored = localStorage.getItem('marketforge-theme') || localStorage.getItem('theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = stored === 'dark' || ((!stored || stored === 'system') && prefersDark);
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.content = stored === 'light' || stored === 'dark' ? stored : 'light dark';
    }
  } catch (e) {}
})();
