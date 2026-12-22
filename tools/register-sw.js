// Registers the /tools/ service worker from any free tool page.
//
// A visitor who lands straight on a calculator should get the same offline
// readiness as one who walks in through /tools/, so every tool page loads this
// file. The worker itself is scoped to /tools/ and caches only the Calculator
// Suite and its files; nothing here can cache a catalogue or a product page.
//
// The badge is optional: it exists on the Calculator Suite page, which is the
// page that reports the offline state to the visitor.
(function () {
  var badge = document.getElementById('offline-state');
  function set(state, text) {
    if (!badge) return;
    badge.dataset.state = state;
    badge.textContent = text;
  }
  if (!('serviceWorker' in navigator)) {
    set('none', 'المتصفح ده مش بيدعم العمل من غير إنترنت');
    return;
  }
  function paintOffline() {
    if (!navigator.onLine) set('offline', 'بتشتغل دلوقتي من غير إنترنت');
  }
  window.addEventListener('offline', paintOffline);
  window.addEventListener('online', function () {
    if (navigator.serviceWorker.controller) set('ready', 'جاهزة للعمل من غير إنترنت');
  });
  navigator.serviceWorker.register('/tools/sw.js', {scope: '/tools/'})
    .then(function () { return navigator.serviceWorker.ready; })
    .then(function () {
      if (navigator.onLine) set('ready', 'جاهزة للعمل من غير إنترنت');
      else paintOffline();
    })
    .catch(function () {
      set('none', 'مش قادر أجهّز وضع عدم الاتصال على المتصفح ده');
    });
})();
