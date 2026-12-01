/*
 * Layered parallax environment shared by every scene, built from separate art layers
 * (tools/make_parallax.py cuts them out of assets/images/new).
 *
 * Back -> front, with scroll factors (1 = moves with the world):
 *   sky gradient            0.00
 *   a few clouds (L -> R)    0.10
 *   mountains / ice cliffs  0.45
 *   light shafts            0.50
 *   near mist + far snow    0.60
 *   ice pillars in the gap  0.78
 *   cave walls + roof       0.90
 *   ground: scaffold ledge  1.00   (Arjun stands on its deck, Mia on the rocks below)
 *   near snow               1.15
 *   foreground icicles/rocks 1.25 (dark, softly blurred)
 * Any layer with a scroll factor <= 1 that covers 1920x1080 stays covering at every camera
 * zoom >= 1, because zooming in shrinks the view faster than the slower layers lag behind.
 */
window.ICR = window.ICR || {};

(function (ICR) {
  var W = 1920, H = 1080;
  // where the front edge of the scaffold deck sits in the world; the Game scene builds the
  // ice shape from this same point so Arjun steps straight from the deck onto the first ring
  var STAGE = { ox: 360, oy: 770, groundScale: 1.12 };

  function makeTextures(scene) {
    var paint = ICR.UI.paint;
    // soft, horizontally tileable mist band (painted at 2x: the texture is 1024x320)
    paint(scene, 'mist', 512, 160, function (ctx, w, h) {
      var rand = (function (s) { return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })(42);
      for (var i = 0; i < 70; i++) {
        var x = rand() * w, y = h * (0.35 + rand() * 0.35), r = 30 + rand() * 60;
        [x - w, x, x + w].forEach(function (cx) {
          var g = ctx.createRadialGradient(cx, y, 0, cx, y, r);
          g.addColorStop(0, 'rgba(235,248,255,0.16)');
          g.addColorStop(1, 'rgba(235,248,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(cx - r, y - r, r * 2, r * 2);
        });
      }
    });
    // light shafts falling from the cave mouth (soft edges built from stacked translucent wedges)
    paint(scene, 'rays', 512, 512, function (ctx, w, h) {
      [[0.18, 0.07, 0.9], [0.36, 0.05, 0.7], [0.55, 0.09, 1], [0.78, 0.04, 0.6]].forEach(function (ray) {
        var x = ray[0] * w, half = ray[1] * w;
        for (var k = 1; k <= 6; k++) {
          var s = k / 6;
          var g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, 'rgba(220,248,255,' + (0.07 * ray[2]) + ')');
          g.addColorStop(1, 'rgba(220,248,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(x - half * 0.4 * s, 0);
          ctx.lineTo(x + half * 0.4 * s, 0);
          ctx.lineTo(x + w * 0.22 + half * 2.2 * s, h);
          ctx.lineTo(x + w * 0.22 - half * 2.2 * s, h);
          ctx.closePath();
          ctx.fill();
        }
      });
    });
  }

  function blur(img, strength) {
    if (img.preFX) {
      img.preFX.setPadding(24);
      img.preFX.addBlur(1, 1.4, 1.4, strength || 1.2);
    }
    return img;
  }

  function build(scene, opts) {
    opts = opts || {};
    makeTextures(scene);
    var L = {}, drift = [];

    L.sky = scene.add.image(W / 2, H / 2, 'sky').setDisplaySize(W + 120, H + 120).setScrollFactor(0).setDepth(-100);

    // a few small, single clouds spread across the sky, drifting slowly left -> right
    var clouds = [];
    [[180, 150, 'cloud_1', 0.62, 12], [760, 80, 'cloud_3', 0.55, 8], [1260, 190, 'cloud_2', 0.6, 15],
      [1720, 95, 'cloud_5', 0.5, 10], [-300, 250, 'cloud_4', 0.55, 13]].forEach(function (c) {
      var img = scene.add.image(c[0], c[1], c[2]).setScale(c[3]).setScrollFactor(0.1).setDepth(-96).setAlpha(0.95);
      img.speed = c[4];
      clouds.push(img);
    });
    L.clouds = clouds;

    // one mountain range (ice cliffs and the valley), set low so plenty of open sky shows above it
    L.cliffs = scene.add.image(W / 2, H + 130, 'cliffs').setOrigin(0.5, 1).setScale(1.1).setScrollFactor(0.45).setDepth(-86);

    L.rays = scene.add.image(560, -30, 'rays').setOrigin(0.5, 0).setDisplaySize(1500, 1150)
      .setBlendMode(Phaser.BlendModes.ADD).setScrollFactor(0.5).setDepth(-84).setAlpha(0.55);
    scene.tweens.add({ targets: L.rays, alpha: 0.3, duration: 4200, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    L.mistNear = scene.add.tileSprite(W / 2, 880, W, 360, 'mist').setTileScale(1.1, 360 / 320).setScrollFactor(0.6).setDepth(-80).setAlpha(0.95);
    L.mistNear.tilePositionX = 200;
    drift.push([L.mistNear, 12]);

    L.snowFar = scene.add.particles(0, 0, 'snow', {
      x: { min: -300, max: W + 300 }, y: -30, lifespan: 16000,
      speedY: { min: 25, max: 55 }, speedX: { min: -12, max: 12 },
      scale: { min: 0.22, max: 0.5 }, alpha: { min: 0.3, max: 0.75 },
      frequency: 130, quantity: 1
    }).setScrollFactor(0.6).setDepth(-78);

    // two ice pillars rising out of the gap below the ice shape
    var pillars = [];
    [[1040, 915, 'pillar_l', 0.9, false], [1460, 975, 'pillar_s', 1.0, true]].forEach(function (p) {
      pillars.push(scene.add.image(p[0], p[1], 'props', p[2]).setOrigin(0.5, 0.06).setScale(p[3]).setFlipX(p[4])
        .setTint(0xc4defa).setScrollFactor(0.78).setDepth(-60));
    });
    L.pillars = pillars;

    // cave walls and roof icicles framing the view
    L.cave = scene.add.image(W / 2, -24, 'cave').setOrigin(0.5, 0).setScale(1.1).setScrollFactor(0.9).setDepth(-45);

    // ground: scaffold ledge on the left, snowy rocks along the floor; its deck lines up with STAGE
    var gm = (window.ICR_ASSETS && ICR_ASSETS.meta && ICR_ASSETS.meta.ground) || { deckY: 539, deckRight: 404 };
    var gs = STAGE.groundScale;
    L.ground = scene.add.image(STAGE.ox - gm.deckRight * gs, STAGE.oy - (gm.deckY + 8) * gs, 'ground')
      .setOrigin(0, 0).setScale(gs).setScrollFactor(1).setDepth(-30);
    // a crystal cluster glowing by the cave floor
    L.crystal = scene.add.image(690, H + 24, 'props', 'crystal_s').setOrigin(0.5, 1).setScale(0.62).setDepth(-28);
    L.crystalGlow = scene.add.image(700, H - 50, 'glow').setScale(2.2).setTint(0x8fdcff).setAlpha(0.35)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(-29);
    scene.tweens.add({ targets: L.crystalGlow, alpha: 0.15, scale: 1.9, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    L.snowNear = scene.add.particles(0, 0, 'snow', {
      x: { min: -300, max: W + 300 }, y: -40, lifespan: 9000,
      speedY: { min: 70, max: 130 }, speedX: { min: -25, max: 25 },
      scale: { min: 0.6, max: 1.15 }, alpha: { min: 0.5, max: 0.95 },
      frequency: 420, quantity: 1
    }).setScrollFactor(1.15).setDepth(45);

    // foreground: dark, slightly blurred icicles and boulders that slide past the camera
    var fg = [];
    fg.forEach(function (f) { f.setScrollFactor(1.25).setDepth(50); });
    L.fg = fg;

    [L.snowFar, L.snowNear].forEach(function (e) { if (e.fastForward) e.fastForward(9000, 50); });

    L.update = function (dt) {
      clouds.forEach(function (c) {
        c.x += c.speed * dt;
        if (c.x - c.displayWidth / 2 > W + 150) c.x = -150 - c.displayWidth / 2;   // re-enter from the left
      });
      drift.forEach(function (d) { d[0].tilePositionX += d[1] * dt / d[0].tileScaleX; });
    };
    return L;
  }

  ICR.STAGE = STAGE;
  ICR.Parallax = { build: build };
})(window.ICR);
