// Tells the visitor whether the suite is ready to work without a connection.
// The registration is the whole feature; the badge only reports it honestly
// instead of promising offline support the browser never granted.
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
