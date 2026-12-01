/* Title screen: living parallax cave with a slow drifting camera, logo, Play button. */
window.ICR = window.ICR || {};

ICR.TitleScene = class extends Phaser.Scene {
  constructor() { super('Title'); }

  create() {
    var W = 1920, H = 1080;
    var UI = ICR.UI;
    this.bg = ICR.Parallax.build(this);
    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.setZoom(1.12);
    this.cameras.main.centerOn(W / 2, H / 2);
    this.t = 0;

    // decorative ice stack with a looped rope, so the title shows what the game is about
    var U = 112, ox = 1180, oy = 860;
    var cols = [[0, 1], [0, 2], [0, 2], [0, 3]];
    var geo = ICR.Outline.build(cols);
    var deco = [];
    // the stack stands on one of the ice pillars from the props sheet
    this.add.image(ox + 2 * U, oy - 34, 'props', 'pillar_l').setOrigin(0.5, 0).setScale((4 * U + 40) / 398).setDepth(1);
    geo.cells.forEach(function (c, i) {
      deco.push(this.add.image(ox + (c.x + 0.5) * U, oy - (c.y + 0.5) * U, 'kit', i % 3 ? 'ice_a' : 'ice_b').setDisplaySize(U + 4, U + 4).setDepth(2));
    }, this);
    var pts = geo.edges.map(function (e) { return new Phaser.Math.Vector2(ox + e.a.x * U, oy - e.a.y * U); });
    var glow = this.add.graphics().setDepth(3);
    glow.lineStyle(14, 0xffd23f, 0.35).strokePoints(pts, true, true);
    glow.lineStyle(6, 0xffc21a, 1).strokePoints(pts, true, true);
    this.tweens.add({ targets: glow, alpha: 0.55, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    geo.edges.forEach(function (e) {
      if (e.dir === 'right') this.add.image(ox + (e.a.x + 0.5) * U, oy - e.a.y * U, 'kit', 'snowcap').setDisplaySize(U * 1.08, U * 0.34).setOrigin(0.5, 0.62).setDepth(4);
    }, this);

    var arjun = new ICR.Puppet(this, 'arjun', 'cheer', 150).setDepth(6);
    arjun.place(ox + 3.5 * U, oy - 3 * U, 1);   // standing on the tallest column
    var mia = new ICR.Puppet(this, 'mia', 'wave', 140).setDepth(6);
    mia.place(470, 1046, 1);
    // both characters animate on their own (cheer jump / wave loops from the character atlases)

    var split = ICR.UI.layers(this);
    split.markWorld();
    UI.vignette(this, 0.5).setDepth(90);
    // logo + buttons live on a separate unzoomed UI camera so taps hit exactly
    var logo = this.add.container(W / 2, 250).setDepth(100);
    var l1 = UI.text(this, 0, -70, ICR.t('title_line1'), 130, { color: '#e9fbff', stroke: '#0a2d63', strokeThickness: 18 });
    var l2 = UI.text(this, 0, 70, ICR.t('title_line2'), 150, { color: '#ffd23f', stroke: '#0a2d63', strokeThickness: 20 });
    logo.add([l1, l2]);
    this.tweens.add({ targets: logo, y: 262, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    var sub = UI.text(this, W / 2, 470, ICR.t('subtitle'), 40, { color: '#dff6ff' }).setDepth(100);

    var scene = this;
    var play = UI.button(this, W / 2, 640, 380, 120, ICR.t('play'), function () {
      ICR.Audio.unlock();
      ICR.Audio.play('whoosh');
      scene.cameras.main.fadeOut(350, 4, 20, 46);
      scene.uiCam.fadeOut(350, 4, 20, 46);
      scene.time.delayedCall(360, function () { scene.scene.start('LevelSelect'); });
    }, { color: 'green', size: 58 }).setDepth(100);
    this.tweens.add({ targets: play, scale: 1.05, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    var snd = UI.iconButton(this, W - 84, 76, 100, ICR.Audio.muted() ? 'mute' : 'sound', function () {
      ICR.Audio.setMuted(!ICR.Audio.muted());
      snd.setIcon(ICR.Audio.muted() ? 'mute' : 'sound');
    }).setDepth(100);

    this.input.once('pointerdown', function () {
      ICR.Audio.unlock();
      ICR.Audio.loop('wind', 0.35);
      ICR.Audio.loop('music', 0.28);
    });
    if (ICR.Audio.isReady()) { ICR.Audio.loop('wind', 0.35); ICR.Audio.loop('music', 0.28); }
    this.uiCam = split.finish();
    this.cameras.main.fadeIn(500, 4, 20, 46);
    this.uiCam.fadeIn(500, 4, 20, 46);
    void sub;
  }

  update(time, delta) {
    var dt = delta / 1000;
    this.t += dt;
    this.bg.update(dt);
    // slow cinematic drift so the parallax layers glide against each other
    var cam = this.cameras.main;
    cam.centerOn(960 + Math.sin(this.t * 0.13) * 120, 540 + Math.sin(this.t * 0.09) * 40);
  }
};
