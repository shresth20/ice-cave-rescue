/* Per-player progress (stars per level, sound setting). Browser storage only; the game
   works the same if storage is blocked. */
window.ICR = window.ICR || {};

(function (ICR) {
  var KEY = 'icr.save.v1';
  var data = { stars: {}, sound: true };

  try {
    var raw = window.localStorage.getItem(KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      data.stars = parsed.stars || {};
      data.sound = parsed.sound !== false;
    }
  } catch (e) { /* ignore */ }

  function persist() {
    try { window.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }

  ICR.Save = {
    stars: function (id) { return data.stars[id] || 0; },
    setStars: function (id, n) {
      if (n > (data.stars[id] || 0)) {
        data.stars[id] = n;
        persist();
      }
    },
    unlocked: function (id) { return true; },
    sound: function () { return data.sound; },
    setSound: function (on) { data.sound = !!on; persist(); }
  };
})(window.ICR);
