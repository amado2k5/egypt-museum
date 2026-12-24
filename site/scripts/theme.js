// Runs in the head, before the first paint: applies the theme and the Room mode that the visitor chose.
// Without this script the page follows the device (prefers-color-scheme) and Room mode is off.
(function () {
  var root = document.documentElement;
  // The style sheet keeps room for the switches, and leaves out the lines that only help a page without scripts.
  root.setAttribute('data-js', '');
  try {
    var theme = localStorage.getItem('theme');
    if (theme === 'dark' || theme === 'light') root.setAttribute('data-theme', theme);
    var q = new URLSearchParams(location.search).get('room');
    if (q === '1') sessionStorage.setItem('room', '1');
    if (q === '0') { sessionStorage.removeItem('room'); localStorage.removeItem('room'); }
    if (sessionStorage.getItem('room') === '1' || localStorage.getItem('room') === '1') root.setAttribute('data-room', '');
  } catch (e) { /* Storage can be blocked; the page then follows the device. */ }
})();
