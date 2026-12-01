/* WebAudio sound manager. Sounds come from window.ICR_ASSETS.audio (base64), decoded once.
   The context starts suspended and is resumed on the first tap (browser autoplay rules). */
window.ICR = window.ICR || {};

(function (ICR) {
  var ctx = null;
  var master = null;
  var buffers = {};
  var loops = {};
  var ready = false;

  function b64ToBuffer(uri) {
    var b64 = uri.split(',')[1];
    var bin = window.atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  ICR.Audio = {
    init: function () {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || ctx) return Promise.resolve();
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = ICR.Save.sound() ? 1 : 0;
      master.connect(ctx.destination);
      var src = (window.ICR_ASSETS && window.ICR_ASSETS.audio) || {};
      var jobs = Object.keys(src).map(function (name) {
        return new Promise(function (resolve) {
          try {
            ctx.decodeAudioData(b64ToBuffer(src[name]), function (buf) {
              buffers[name] = buf;
              resolve();
            }, function () { resolve(); });
          } catch (e) { resolve(); }
        });
      });
      return Promise.all(jobs).then(function () { ready = true; });
    },

    unlock: function () {
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },

    play: function (name, opts) {
      if (!ctx || !buffers[name]) return;
      opts = opts || {};
      var s = ctx.createBufferSource();
      s.buffer = buffers[name];
      s.playbackRate.value = opts.rate || 1;
      var g = ctx.createGain();
      g.gain.value = opts.volume == null ? 1 : opts.volume;
      s.connect(g);
      g.connect(master);
      s.start(ctx.currentTime + (opts.delay || 0));
    },

    loop: function (name, volume) {
      if (!ctx || !buffers[name] || loops[name]) return;
      var s = ctx.createBufferSource();
      s.buffer = buffers[name];
      s.loop = true;
      // skip mp3 encoder padding so the loop has no click/gap
      s.loopStart = 0.06;
      s.loopEnd = Math.max(0.1, buffers[name].duration - 0.06);
      var g = ctx.createGain();
      g.gain.value = 0;
      g.gain.linearRampToValueAtTime(volume, ctx.currentTime + 1.5);
      s.connect(g);
      g.connect(master);
      s.start(0, 0.06);
      loops[name] = { src: s, gain: g };
    },

    stopLoop: function (name) {
      var l = loops[name];
      if (!l) return;
      l.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
      l.src.stop(ctx.currentTime + 0.7);
      delete loops[name];
    },

    muted: function () { return !ICR.Save.sound(); },

    setMuted: function (m) {
      ICR.Save.setSound(!m);
      if (master) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.05);
    },

    isReady: function () { return ready; }
  };
})(window.ICR);
