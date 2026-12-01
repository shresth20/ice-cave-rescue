/* Level select: three ice-block chambers with stars; a chamber unlocks after the previous one is cleared. */
window.ICR = window.ICR || {};

ICR.LevelSelectScene = class extends Phaser.Scene {
  constructor() { super('LevelSelect'); }

  create() {
    var W = 1920;
    var UI = ICR.UI;
    var scene = this;
    this.bg = ICR.Parallax.build(this);
    this.cameras.main.setBounds(0, 0, 1920, 1080);
    this.cameras.main.setZoom(1.05);
    this.t = 0;
    var split = ICR.UI.layers(this);
    split.markWorld();
    UI.vignette(this, 0.5).setDepth(90);

    UI.text(this, W / 2, 130, ICR.t('levels'), 96, { color: '#e9fbff', strokeThickness: 14 }).setDepth(100);

    ICR.LEVELS.forEach(function (lv, i) {
      var col = i % 3, row = Math.floor(i / 3);
      var x = W / 2 + (col - 1) * 360, y = 400 + row * 330;
      var open = ICR.Save.unlocked(lv.id);
      var c = scene.add.container(x, y).setDepth(100);
      // each chamber is an ice block resting on a floating ice platform
      var plat = scene.add.image(0, 96, 'props', 'plat_m').setOrigin(0.5, 0.3).setScale(0.95);
      var glow = scene.add.image(0, 0, 'glow').setScale(4).setTint(open ? 0x9fe8ff : 0x5a6f90).setAlpha(open ? 0.35 : 0.15)
        .setBlendMode(Phaser.BlendModes.ADD);
      var tile = scene.add.image(0, 0, 'kit', i % 2 ? 'ice_b' : 'ice_a').setDisplaySize(220, 220);
      c.add([glow, plat]);
      var num = UI.text(scene, 0, -6, String(lv.id), 110, { color: open ? '#ffffff' : '#9fb4cc', strokeThickness: 14 });
      c.add([tile, num]);
      if (!open) {
        tile.setTint(0x6f86a8);
        c.add(UI.text(scene, 0, 82, ICR.t('locked'), 30, { color: '#cfe3ff' }));
      }
      var got = ICR.Save.stars(lv.id);
      for (var s = 0; s < 3; s++) c.add(UI.star(scene, (s - 1) * 66, 230, 28, s < got));
      scene.tweens.add({ targets: c, y: y - 12, duration: 1700 + i * 230, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      c.setSize(230, 230);
      if (open) {
        c.setInteractive({ useHandCursor: true });
        c.on('pointerover', function () { scene.tweens.add({ targets: c, scale: 1.07, duration: 120 }); });
        c.on('pointerout', function () { scene.tweens.add({ targets: c, scale: 1, duration: 120 }); });
        c.on('pointerdown', function () {
          ICR.Audio.unlock();
          ICR.Audio.play('pick');
          scene.cameras.main.fadeOut(300, 4, 20, 46);
          scene.uiCam.fadeOut(300, 4, 20, 46);
          scene.time.delayedCall(310, function () { scene.scene.start('Game', { level: i }); });
        });
        scene.tweens.add({ targets: tile, angle: { from: -1.5, to: 1.5 }, duration: 1400 + i * 120, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      }
    });

    UI.iconButton(this, 84, 76, 100, 'back', function () { scene.scene.start('Title'); }).setDepth(100);
    if (ICR.Audio.isReady()) { ICR.Audio.loop('wind', 0.35); ICR.Audio.loop('music', 0.28); }
    this.uiCam = split.finish();
    this.cameras.main.fadeIn(400, 4, 20, 46);
    this.uiCam.fadeIn(400, 4, 20, 46);
  }

  update(time, delta) {
    var dt = delta / 1000;
    this.t += dt;
    this.bg.update(dt);
    this.cameras.main.centerOn(960 + Math.sin(this.t * 0.11) * 50, 540 + Math.cos(this.t * 0.08) * 20);
  }
};
