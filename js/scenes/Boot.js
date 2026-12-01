/* Boot: turns the embedded data-URI assets into Phaser textures, decodes audio,
   waits for the Fredoka font, then opens the title screen. */
window.ICR = window.ICR || {};

ICR.BootScene = class extends Phaser.Scene {
  constructor() { super('Boot'); }

  create() {
    var scene = this;
    var A = window.ICR_ASSETS || { images: {}, atlases: {}, audio: {} };
    var w = 1920, h = 1080;
    var bar = this.add.graphics();
    var label = this.add.text(w / 2, h / 2 - 60, 'Loading…', { fontFamily: 'Fredoka, sans-serif', fontSize: '40px', color: '#bfefff' }).setOrigin(0.5);
    var total = Object.keys(A.images).length + Object.keys(A.atlases).length + 2;
    var done = 0;
    function tick() {
      done++;
      bar.clear();
      bar.fillStyle(0x0b3b78, 1).fillRoundedRect(w / 2 - 300, h / 2, 600, 28, 14);
      bar.fillStyle(0x6fe0ff, 1).fillRoundedRect(w / 2 - 296, h / 2 + 4, 592 * Math.min(1, done / total), 20, 10);
    }
    function loadImg(uri) {
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { resolve(null); };
        img.src = uri;
      });
    }
    var jobs = [];
    Object.keys(A.images).forEach(function (k) {
      jobs.push(loadImg(A.images[k]).then(function (img) { if (img) scene.textures.addImage(k, img); tick(); }));
    });
    Object.keys(A.atlases).forEach(function (k) {
      jobs.push(loadImg(A.atlases[k].image).then(function (img) { if (img) scene.textures.addAtlas(k, img, A.atlases[k].json); tick(); }));
    });
    jobs.push(ICR.Audio.init().then(tick));
    var fontReady = (document.fonts && document.fonts.load)
      ? Promise.all([document.fonts.load('700 40px Fredoka'), document.fonts.load('500 40px Fredoka')]).catch(function () {})
      : Promise.resolve();
    jobs.push(fontReady.then(tick));
    Promise.all(jobs).then(function () {
      var msg = document.getElementById('boot-msg');
      if (msg) msg.className = 'hidden';
      ICR.registerFrames(scene);
      label.destroy();
      bar.destroy();
      scene.input.once('pointerdown', function () { ICR.Audio.unlock(); });
      var start = (window.ICR_DEBUG && window.ICR_DEBUG.start) || 'Title';
      scene.scene.start(start, (window.ICR_DEBUG && window.ICR_DEBUG.data) || {});
    });
  }
};
