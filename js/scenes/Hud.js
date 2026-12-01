/* HUD: screen-space interface on top of the Game scene. Talks to the game only through ICR.bus. */
window.ICR = window.ICR || {};

ICR.HudScene = class extends Phaser.Scene {
  constructor() { super('Hud'); }

  init(data) { this.levelIndex = (data && data.levelIndex) || 0; }

  create() {
    var self = this, UI = ICR.UI, W = 1920, H = 1080;
    this.subs = [];
    this.state = 'intro';

    UI.vignette(this, 0.55).setDepth(0);
    this.barTop = this.add.rectangle(W / 2, 0, W, 0, 0x000000).setOrigin(0.5, 0).setDepth(5);
    this.barBot = this.add.rectangle(W / 2, H, W, 0, 0x000000).setOrigin(0.5, 1).setDepth(5);

    UI.iconButton(this, 84, 76, 100, 'home', function () { ICR.bus.emit('levels'); }).setDepth(20);
    var badge = this.add.container(292, 72).setDepth(20);
    badge.add(UI.panel(this, 0, 0, 230, 76, { radius: 26, rim: 0xffe27a }));
    badge.add(UI.text(this, 0, -2, ICR.t('level_n', { n: this.levelIndex + 1 }), 36, { color: '#fff4a8' }));
    var snd = UI.iconButton(this, W - 84, 76, 100, ICR.Audio.muted() ? 'mute' : 'sound', function () {
      ICR.Audio.setMuted(!ICR.Audio.muted());
      snd.setIcon(ICR.Audio.muted() ? 'mute' : 'sound');
    }, { color: ICR.Audio.muted() ? 'grey' : 'blue' }).setDepth(20);

    this.skipHint = UI.text(this, W / 2, H - 40, ICR.t('tap_skip'), 30, { color: '#cfefff' }).setDepth(21).setAlpha(0);

    // goal + rope tray (choose state)
    this.goal = this.add.container(W / 2, 190).setDepth(10).setVisible(false);
    this.goal.add(UI.panel(this, 0, 0, 1240, 140, { snow: true }));
    this.goal.add(UI.text(this, 0, 0, ICR.t('goal'), 36, { wrap: 1160, strokeThickness: 6 }));
    this.tray = this.add.container(W / 2 + 120, H - 150).setDepth(10).setVisible(false);
    this.climbBtn = UI.button(this, W - 200, H - 150, 300, 120, ICR.t('climb'), function () {
      if (self.picked) ICR.bus.emit('go');
    }, { color: 'green', size: 52 }).setDepth(11).setVisible(false);
    this.measureBtn = UI.button(this, W - 200, H - 360, 260, 90, ICR.t('measure'), function () {
      ICR.bus.emit('measure');
      self.measureBtn.setEnabled(false);
    }, { color: 'orange', size: 40 }).setDepth(11).setVisible(false);
    this.measureNote = UI.text(this, W - 200, H - 292, ICR.t('hint_star'), 22, { color: '#ffe6b8' }).setDepth(11).setVisible(false);

    // rope counter (climb state)
    this.counter = this.add.container(W / 2, 92).setDepth(10).setVisible(false);
    this.counter.add(UI.panel(this, 0, 0, 600, 132, { radius: 30, snow: true }));
    this.cLabel = UI.text(this, -205, -18, ICR.t('rope_used'), 28, { color: '#cfefff' });
    this.cNum = UI.text(this, 10, -18, '0', 64, { color: '#fff4a8' });
    this.cOf = UI.text(this, 205, -18, '', 28, { color: '#cfefff' });
    this.cBar = this.add.graphics();
    this.counter.add([this.cLabel, this.cNum, this.cOf, this.cBar]);

    // explain banner
    this.banner = this.add.container(W / 2, H - 150).setDepth(12).setVisible(false);
    this.banner.add(UI.panel(this, 0, 0, 1560, 230, { snow: true }));
    this.bHead = UI.text(this, 0, -72, ICR.t('explain_head'), 34, { color: '#cfefff' });
    this.bEq = UI.text(this, 0, -8, '', 50, { color: '#ffffff', wrap: 1480 });
    this.bLine = UI.text(this, 0, 68, '', 36, { color: '#fff4a8', wrap: 1480 });
    this.banner.add([this.bHead, this.bEq, this.bLine]);

    this.toastBox = this.add.container(W / 2, 330).setDepth(30).setVisible(false);

    this.listen('state', this.onState);
    this.listen('letterbox', this.onLetterbox);
    this.listen('used', this.onUsed);
    this.listen('toast', this.toast);
    this.listen('explainStart', this.onExplainStart);
    this.listen('explainStep', this.onExplainStep);
    this.listen('explainDone', this.onExplainDone);
    this.listen('result', this.onResult);
    this.events.once('shutdown', function () {
      self.subs.forEach(function (s) { ICR.bus.off(s[0], s[1], self); });
    });

    // press and hold anywhere to climb faster
    this.input.on('pointerdown', function () { if (self.state === 'climb') ICR.bus.emit('fast', true); });
    this.input.on('pointerup', function () { ICR.bus.emit('fast', false); });
    void badge;
  }

  listen(evt, fn) {
    ICR.bus.on(evt, fn, this);
    this.subs.push([evt, fn]);
  }

  show(obj, on) {
    if (on) {
      obj.setVisible(true).setAlpha(0);
      this.tweens.add({ targets: obj, alpha: 1, duration: 250 });
    } else if (obj.visible) {
      this.tweens.add({ targets: obj, alpha: 0, duration: 200, onComplete: function () { obj.setVisible(false); } });
    }
  }

  onLetterbox(on) {
    this.tweens.add({ targets: [this.barTop, this.barBot], height: on ? 80 : 0, duration: 500, ease: 'Sine.InOut' });
  }

  onState(name, data) {
    this.state = name;
    this.tweens.add({ targets: this.skipHint, alpha: name === 'intro' ? 0.9 : 0, duration: 300 });
    if (name === 'choose') {
      this.buildTray(data.ropes);
      this.show(this.goal, true);
      this.show(this.tray, true);
      this.show(this.climbBtn, true);
      this.climbBtn.setEnabled(false);
      this.show(this.measureBtn, true);
      this.show(this.measureNote, true);
      this.measureBtn.setEnabled(!data.hintUsed);
      this.show(this.counter, false);
    }
    if (name === 'climb') {
      this.show(this.goal, false);
      this.show(this.tray, false);
      this.show(this.climbBtn, false);
      this.show(this.measureBtn, false);
      this.show(this.measureNote, false);
      this.rope = data.rope;
      this.cOf.setText(ICR.t('of_rope', { r: data.rope }));
      this.onUsed(0);
      this.show(this.counter, true);
    }
  }

  buildTray(ropes) {
    var self = this, UI = ICR.UI;
    this.tray.removeAll(true);
    this.cards = [];
    this.picked = 0;
    ropes.forEach(function (len, i) {
      var c = self.add.container((i - 1) * 330, 0);
      var off = UI.panel(self, 0, 0, 288, 212, { radius: 28, snow: true });
      var on = UI.panel(self, 0, 0, 288, 212, { radius: 28, snow: true, fill: 0x1b6fc4, rim: 0xffd23f, rimWidth: 7 });
      var halo = self.add.image(0, 0, 'glow').setScale(3.2, 2.4).setTint(0xffd23f).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
      var draw = function (sel) {
        on.setVisible(sel);
        off.setVisible(!sel);
        self.tweens.add({ targets: halo, alpha: sel ? 0.45 : 0, duration: 200 });
      };
      draw(false);
      var g = self.add.container(0, 0, [halo, off, on]);
      var coil = self.add.image(0, -22, 'kit', 'coil');
      coil.setScale(Math.min(220 / coil.frame.width, 1) * (0.86 + i * 0.0));
      var t = UI.text(self, 0, 66, ICR.t('unit_m', { n: len }), 50, { color: '#fff4a8', strokeThickness: 8 });
      c.add([g, coil, t]);
      c.setSize(300, 224);
      c.setInteractive({ useHandCursor: true });
      c.on('pointerdown', function (p, lx, ly, ev) {
        if (ev) ev.stopPropagation();
        ICR.Audio.unlock();
        ICR.Audio.play('pick');
        self.picked = len;
        self.cards.forEach(function (o) {
          o.draw(o.len === len);
          self.tweens.add({ targets: o.c, y: o.len === len ? -18 : 0, scale: o.len === len ? 1.06 : 1, duration: 180, ease: 'Back.Out' });
        });
        self.climbBtn.setEnabled(true);
        self.tweens.add({ targets: self.climbBtn, scale: 1.12, duration: 140, yoyo: true });
        ICR.bus.emit('pick', len);
      });
      c.on('pointerover', function () { if (self.picked !== len) self.tweens.add({ targets: c, y: -8, duration: 120 }); });
      c.on('pointerout', function () { if (self.picked !== len) self.tweens.add({ targets: c, y: 0, duration: 120 }); });
      self.tray.add(c);
      self.cards.push({ c: c, len: len, draw: draw });
    });
  }

  onUsed(n) {
    this.cNum.setText(ICR.t('unit_m', { n: n }));
    if (n > 0) this.tweens.add({ targets: this.cNum, scale: 1.18, duration: 80, yoyo: true });
    var w = 520, k = Math.min(1, n / (this.rope || 1));
    this.cBar.clear();
    this.cBar.fillStyle(0x07224d, 1).fillRoundedRect(-w / 2, 30, w, 24, 12);
    this.cBar.fillStyle(k >= 1 ? 0xff8a3d : 0xffd23f, 1).fillRoundedRect(-w / 2 + 3, 33, Math.max(18, (w - 6) * k), 18, 9);
  }

  toast(text) {
    var UI = ICR.UI, box = this.toastBox;
    box.removeAll(true);
    var t = UI.text(this, 0, 0, text, 34, { wrap: 980, strokeThickness: 6 });
    box.add(UI.panel(this, 0, 0, t.width + 70, t.height + 46, { fill: 0x8a2234, rim: 0xffb3a6, radius: 24 }));
    box.add(t);
    // during the intro the camera frames the characters below the middle: keep the note above them
    box.y = this.state === 'intro' ? 205 : 330;
    box.setVisible(true).setAlpha(0).setScale(0.8);
    this.tweens.killTweensOf(box);
    this.tweens.add({ targets: box, alpha: 1, scale: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: box, alpha: 0, delay: 2600, duration: 300, onComplete: function () { box.setVisible(false); } });
  }

  onExplainStart(d) {
    this.terms = [];
    this.show(this.counter, false);
    this.bEq.setText('');
    this.bLine.setText('');
    this.show(this.banner, true);
    void d;
  }

  onExplainStep(d) {
    this.terms.push(d.len);
    this.bEq.setText(this.terms.join(' + '));
    this.tweens.add({ targets: this.bEq, scale: 1.05, duration: 90, yoyo: true });
  }

  onExplainDone(d) {
    this.bEq.setText(this.terms.join(' + ') + ' = ' + ICR.t('unit_m', { n: d.perimeter }));
    var line = ICR.t('perimeter_is', { p: d.perimeter }) + '   ·   ' + ICR.t('your_rope', { r: d.rope });
    this.bLine.setText(line);
    this.bLine.setColor(d.outcome === 'success' ? '#9dffb0' : '#ffb0a0');
    this.tweens.add({ targets: this.bEq, scale: 1.12, duration: 160, yoyo: true });
  }

  onResult(r) {
    var self = this, UI = ICR.UI, W = 1920, H = 1080;
    this.show(this.banner, false);
    var dim = this.add.rectangle(W / 2, H / 2, W, H, 0x020c1f, 0.55).setDepth(40).setAlpha(0).setInteractive();
    this.tweens.add({ targets: dim, alpha: 1, duration: 300 });
    var m = this.add.container(W / 2, H / 2).setDepth(41);
    m.add(UI.panel(this, 0, 0, 980, 600, { radius: 40, snow: true }));
    var ok = r.outcome === 'success';
    var title = ok ? ICR.t('rescued') : (r.outcome === 'short' ? ICR.t('short_title') : ICR.t('long_title'));
    var line;
    if (ok) line = r.last ? ICR.t('all_clear') : ICR.t('success_line', { p: r.perimeter });
    else if (r.outcome === 'short') line = ICR.t('short_line', { used: r.used, missing: r.perimeter - r.used });
    else line = ICR.t('long_line', { extra: r.rope - r.perimeter });
    m.add(UI.text(this, 0, -205, title, 80, { color: ok ? '#9dffb0' : '#ffb39e', strokeThickness: 12 }));
    m.add(UI.text(this, 0, ok ? 120 : -40, line, 38, { wrap: 840, strokeThickness: 6 }));
    if (ok) {
      for (var i = 0; i < 3; i++) {
        (function (i) {
          var s = UI.star(self, (i - 1) * 150, -50, 62, i < r.stars);
          s.setScale(0);
          m.add(s);
          self.tweens.add({ targets: s, scale: 1, delay: 350 + i * 260, duration: 300, ease: 'Back.Out', onStart: function () { if (i < r.stars) ICR.Audio.play('star', { rate: 1 + i * 0.12 }); } });
        })(i);
      }
    }
    var buttons = ok
      ? [[ICR.t('levels'), 'levels', 'blue'], [ICR.t('replay'), 'retry', 'orange']].concat(r.last ? [] : [[ICR.t('next'), 'next', 'green']])
      : [[ICR.t('levels'), 'levels', 'blue'], [ICR.t('try_again'), 'retry', 'green']];
    buttons.forEach(function (b, i) {
      var x = (i - (buttons.length - 1) / 2) * 290;
      var btn = UI.button(self, x, 225, 260, 100, b[0], function () { ICR.bus.emit(b[1]); }, { color: b[2], size: 40 });
      m.add(btn);
    });
    m.setScale(0.7).setAlpha(0);
    this.tweens.add({ targets: m, scale: 1, alpha: 1, duration: 360, ease: 'Back.Out' });
  }
};
