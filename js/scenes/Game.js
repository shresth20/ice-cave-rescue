/*
 * Game scene: one ice chamber.
 * States: intro -> choose -> hook -> climb -> outcome (success | short | long) -> explain -> result
 * The level shape is data (js/data/levels.js); outline, hooks, rope path, climb order
 * and the correct answer are all computed from it by ICR.Outline.
 */
window.ICR = window.ICR || {};

(function (ICR) {
  var V2 = Phaser.Math.Vector2;
  var EDGE_TIME = { up: 0.62, right: 0.5, down: 0.52, left: 0.6 };
  var POSE_FOR = { up: 'climb', right: 'walk', down: 'rappel', left: 'hang' };
  var ANCHOR_FOR = { up: 'hand', right: 'feet', down: 'feet', left: 'hand' };
  var ROPE_PTS = 12;

  ICR.GameScene = class extends Phaser.Scene {
    constructor() { super('Game'); }

    init(data) {
      data = data || {};
      this.levelIndex = data.level || 0;
      this.skipIntro = !!data.skipIntro;
      this.attempts = data.attempts || 0;
      this.hintUsed = !!data.hintUsed;
    }

    /* ---------------------------------------------------------------- setup */
    create() {
      var self = this;
      this.lv = ICR.LEVELS[this.levelIndex];
      this.geo = ICR.Outline.build(this.lv.cols);
      this.edges = this.geo.edges;
      this.N = this.geo.perimeter;
      this.U = Math.min(1180 / this.geo.width, 470 / this.geo.height, 128);
      this.CU = this.U;
      this.ox = ICR.STAGE.ox;   // front edge of the scaffold deck in the ground layer
      this.oy = ICR.STAGE.oy;
      this.subs = [];
      this.timers = [];
      this.ropes = [];
      this.slack = 0;
      this.zoomPulse = 0;
      this.fast = false;
      this.state = 'init';
      this.ropeLen = 0;

      this.bg = ICR.Parallax.build(this);
      this.buildShape();
      this.buildRings();
      this.buildProps();
      this.sparks = this.add.particles(0, 0, 'spark', {
        lifespan: 520, speed: { min: 60, max: 220 }, scale: { start: 0.32, end: 0 },
        alpha: { start: 1, end: 0 }, tint: [0xffffff, 0xfff2a8, 0xaef3ff], blendMode: 'ADD', emitting: false
      }).setDepth(30);
      this.puff = this.add.particles(0, 0, 'snow', {
        lifespan: 700, speed: { min: 40, max: 200 }, angle: { min: 200, max: 340 }, gravityY: 300,
        scale: { start: 1.2, end: 0.2 }, alpha: { start: 1, end: 0 }, emitting: false
      }).setDepth(31);
      this.glow = this.add.graphics().setDepth(13).setBlendMode(Phaser.BlendModes.ADD);
      this.marks = this.add.graphics().setDepth(17);

      var cam = this.cameras.main;
      cam.setBounds(0, 0, 1920, 1080);
      this.cam = { x: 960, y: 540, zoom: 1, tx: 960, ty: 540, tz: 1, follow: null, rate: 3 };
      cam.setZoom(1).centerOn(960, 540);

      // HUD runs on top as its own scene (screen-space, unaffected by camera zoom)
      this.scene.stop('Hud');
      this.scene.launch('Hud', { levelIndex: this.levelIndex });
      this.scene.bringToTop('Hud');

      this.listen('pick', this.onPick);
      this.listen('go', this.onGo);
      this.listen('measure', this.onMeasure);
      this.listen('retry', function () { self.restartLevel(); });
      this.listen('next', function () { self.nextLevel(); });
      this.listen('levels', function () { self.toLevels(); });
      this.listen('fast', function (on) { self.fast = on; });
      this.events.once('shutdown', function () {
        self.subs.forEach(function (s) { ICR.bus.off(s[0], s[1], self); });
      });
      this.input.on('pointerdown', function () {
        ICR.Audio.unlock();
        if (self.state === 'intro') self.skipToChoose();
      });

      if (ICR.Audio.isReady()) { ICR.Audio.loop('wind', 0.35); ICR.Audio.loop('music', 0.22); }
      cam.fadeIn(450, 4, 20, 46);
      // let the HUD scene finish creating before talking to it
      this.time.delayedCall(30, function () {
        if (self.skipIntro) self.toChoose();
        else self.playIntro();
      });
      window.ICR_GAME = this; // test hook
    }

    listen(evt, fn) {
      ICR.bus.on(evt, fn, this);
      this.subs.push([evt, fn]);
    }

    later(sec, fn) {
      var ev = this.time.delayedCall(sec * 1000, fn, null, this);
      this.timers.push(ev);
      return ev;
    }

    clearTimers() {
      this.timers.forEach(function (t) { t.remove(false); });
      this.timers = [];
    }

    toW(vx, vy) { return { x: this.ox + vx * this.U, y: this.oy - vy * this.U }; }

    buildShape() {
      var U = this.U, self = this;
      var poly = this.edges.map(function (e) { var p = self.toW(e.a.x, e.a.y); return new V2(p.x, p.y); });
      var g = this.add.graphics().setDepth(0);
      g.fillStyle(0x06275a, 0.35);
      g.fillPoints(poly.map(function (p) { return new V2(p.x + 10, p.y + 14); }), true);
      g.lineStyle(12, 0x0a3d80, 0.6);
      g.strokePoints(poly, true, true);
      this.blocks = [];
      this.geo.cells.forEach(function (c, i) {
        var p = self.toW(c.x + 0.5, c.y + 0.5);
        var h = (c.x * 7 + c.y * 13) % 5;
        var img = self.add.image(p.x, p.y, 'kit', h % 2 ? 'ice_b' : 'ice_a')
          .setDisplaySize(U + 3, U + 3).setFlipX(h > 2).setDepth(1);
        self.blocks.push(img);
      });
      this.edges.forEach(function (e) {
        var m = self.toW((e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2);
        if (e.dir === 'right') self.add.image(m.x, m.y, 'kit', 'snowcap').setDisplaySize(U * 1.12, U * 0.34).setOrigin(0.5, 0.62).setDepth(3);
        if (e.dir === 'left') self.add.image(m.x, m.y, 'kit', 'icicles').setDisplaySize(U * 1.06, U * 0.46).setOrigin(0.5, 0.08).setDepth(3);
      });
      // gentle glints wandering over the ice
      var cells = this.geo.cells;
      this.add.particles(0, 0, 'spark', {
        lifespan: 900, scale: { start: 0.0, end: 0.28, ease: 'Sine.Out' }, alpha: { start: 0.9, end: 0 },
        blendMode: 'ADD', frequency: 260,
        emitCallback: function (p) {
          var c = cells[Math.floor(Math.random() * cells.length)];
          var w = self.toW(c.x + Math.random(), c.y + Math.random());
          p.x = w.x; p.y = w.y;
        }
      }).setDepth(2);
    }

    buildRings() {
      var self = this, U = this.U, n = this.N;
      this.rings = [];
      this.ropePts = [];
      this.verts = [];
      this.vnorm = [];
      this.isCorner = [];
      var ringH = U * 0.3;   // anchor hooks: small, like real ice screws
      for (var i = 0; i < n; i++) {
        var e = this.edges[i], prev = this.edges[(i - 1 + n) % n];
        var n1 = ICR.Outline.normal(prev.dir), n2 = ICR.Outline.normal(e.dir);
        var nx = n1.x + n2.x, ny = n1.y + n2.y;
        var len = Math.hypot(nx, ny) || 1;
        nx /= len; ny /= len;
        var v = this.toW(e.a.x, e.a.y);
        var ring = this.add.image(v.x, v.y, 'kit', 'ring').setOrigin(0.5, 0.93).setDepth(14);
        ring.setScale(ringH / ring.frame.height);
        ring.setRotation(Math.atan2(ny, nx) + Math.PI / 2);
        ring.baseRot = ring.rotation;
        this.rings.push(ring);
        this.verts.push(v);
        this.vnorm.push({ x: nx, y: ny });
        this.ropePts.push({ x: v.x + nx * ringH * 0.6, y: v.y + ny * ringH * 0.6 });
        this.isCorner.push(e.dir !== prev.dir);
      }
      void self;
    }

    buildProps() {
      var U = this.U, self = this;
      // the scaffold ledge itself is part of the ground layer (ICR.Parallax);
      // fallen rocks at its foot seal the way down, so the rope is the only route to Mia
      this.rocks = this.add.image(this.ox - 215, 1092, 'props', 'rock_l').setOrigin(0.5, 1).setDepth(9);
      this.rocks.setScale(330 / this.rocks.frame.width);
      this.rocks.setInteractive({ useHandCursor: true });
      this.rocks.on('pointerdown', function () { self.blockedShake(); });

      this.miaHome = { x: this.ox + 0.95 * U, y: 1046 };
      this.mia = new ICR.Puppet(this, 'mia', 'wave', this.CU * 1.18).setDepth(11);
      this.mia.place(this.miaHome.x, this.miaHome.y, 1);
      this.miaBob = this.tweens.add({ targets: this.mia, offY: -2, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

      this.arjunHome = { x: this.ox - 78, y: this.oy - 4 };
      this.arjun = new ICR.Puppet(this, 'arjun', 'idle', this.CU * 1.22).setDepth(20);
      this.arjun.place(this.arjunHome.x, this.arjunHome.y, 1);
      this.coil = this.add.image(this.ox - 170, this.oy - 4, 'kit', 'coil').setOrigin(0.5, 0.92).setDepth(19).setVisible(false);
      this.coil.setScale((U * 0.75) / this.coil.frame.width);
    }

    /* ------------------------------------------------------------- helpers */
    newRope(depth) {
      var pts = [];
      for (var i = 0; i < ROPE_PTS; i++) pts.push(new V2(i, 0));
      var r = this.add.rope(0, 0, 'rope_strip', null, pts, true).setDepth(depth || 15);
      this.ropes.push(r);
      return r;
    }

    setRope(r, a, b, sag, bow) {
      var dx = b.x - a.x, dy = b.y - a.y;
      var len = Math.hypot(dx, dy) || 1;
      var horiz = Math.abs(dx) / len;
      bow = bow || { x: 0, y: 0 };
      for (var i = 0; i < ROPE_PTS; i++) {
        var t = i / (ROPE_PTS - 1), s = 4 * t * (1 - t) * sag;
        r.points[i].x = a.x + dx * t + bow.x * s * (1 - horiz);
        r.points[i].y = a.y + dy * t + s * horiz + bow.y * s * (1 - horiz);
      }
      r.setDirty();
    }

    focus(x, y, zoom, rate) {
      this.cam.follow = null;
      this.cam.tx = x; this.cam.ty = y; this.cam.tz = zoom;
      this.cam.rate = rate || 3;
    }

    overview(rate) {
      var top = this.toW(0, this.geo.height).y, bottom = 1060;
      this.focus(960, Math.min(540, (top + bottom) / 2 + 20), 1, rate || 2.4);
    }

    say(text, x, y, ms) {
      var UI = ICR.UI;
      var c = this.add.container(x, y).setDepth(60);
      var t = UI.text(this, 0, 0, text, 30, { wrap: 420, strokeThickness: 0, color: '#0a2d63', shadow: false });
      var w = t.width + 44, h = t.height + 28;
      var g = this.add.graphics();
      g.fillStyle(0x07224d, 1).fillRoundedRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 22);
      g.fillStyle(0xffffff, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 18);
      g.fillTriangle(-14, h / 2 - 2, 14, h / 2 - 2, -6, h / 2 + 22);
      c.add([g, t]);
      c.setScale(0);
      this.tweens.add({ targets: c, scale: 1, duration: 260, ease: 'Back.Out' });
      this.tweens.add({ targets: c, alpha: 0, delay: ms || 1800, duration: 300, onComplete: function () { c.destroy(); } });
      return c;
    }

    blockedShake() {
      if (this.rocks.shaking) return;
      this.rocks.shaking = true;
      var self = this, x0 = this.rocks.x;
      ICR.Audio.play('thud', { volume: 0.6 });
      this.tweens.add({ targets: this.rocks, x: x0 + 8, duration: 50, yoyo: true, repeat: 4, onComplete: function () { self.rocks.x = x0; self.rocks.shaking = false; } });
      var cross = this.add.graphics({ x: this.rocks.x, y: this.rocks.y - this.rocks.displayHeight * 0.55 }).setDepth(40);
      cross.lineStyle(16, 0x07224d, 1).lineBetween(-34, -34, 34, 34).lineBetween(34, -34, -34, 34);
      cross.lineStyle(9, 0xff4d4d, 1).lineBetween(-30, -30, 30, 30).lineBetween(30, -30, -30, 30);
      cross.setScale(0);
      this.tweens.add({ targets: cross, scale: 1, duration: 220, ease: 'Back.Out' });
      this.tweens.add({ targets: cross, alpha: 0, delay: 1100, duration: 300, onComplete: function () { cross.destroy(); } });
      ICR.bus.emit('toast', ICR.t('blocked'));
    }

    flashRing(i, color, big) {
      var p = this.ropePts[i];
      var f = this.add.image(p.x, p.y, 'glow').setDepth(29).setBlendMode(Phaser.BlendModes.ADD).setTint(color || 0xfff3a0);
      f.setScale(0.15);
      this.tweens.add({ targets: f, scale: big ? 1.6 : 0.9, alpha: 0, duration: big ? 520 : 300, ease: 'Cubic.Out', onComplete: function () { f.destroy(); } });
      var ring = this.rings[i];
      this.tweens.add({ targets: ring, rotation: ring.baseRot + 0.18, duration: 70, yoyo: true, repeat: 1, ease: 'Sine.InOut', onComplete: function () { ring.rotation = ring.baseRot; } });
    }

    clipRing(i, big) {
      var p = this.ropePts[i], U = this.U;
      ICR.Audio.play('clink', { rate: 0.9 + Math.random() * 0.25, volume: big ? 1 : 0.65 });
      this.flashRing(i, 0xfff3a0, big);
      this.sparks.explode(big ? 16 : 6, p.x, p.y);
      if (!this.rings[i].carabiner) {
        var n = this.vnorm[i];
        var cb = this.add.image(p.x + n.x * U * 0.06, p.y + n.y * U * 0.06, 'carabiner').setDepth(16);
        var s = (U * 0.19) / cb.height;
        cb.setRotation(this.rings[i].baseRot + 0.35).setScale(s * 2.2).setAlpha(0);
        this.tweens.add({ targets: cb, scale: s, alpha: 1, duration: 220, ease: 'Back.Out' });
        this.rings[i].carabiner = cb;
      }
      this.zoomPulse += big ? 0.3 : 0.06;
    }

    /* --------------------------------------------------------------- intro */
    playIntro() {
      var self = this, U = this.U;
      this.state = 'intro';
      ICR.bus.emit('state', 'intro');
      ICR.bus.emit('letterbox', true);
      this.cam.x = this.miaHome.x + 120; this.cam.y = this.miaHome.y - 160; this.cam.zoom = 2.1;
      this.focus(this.miaHome.x + 60, this.miaHome.y - 150, 2.0, 2.5);
      this.later(0.5, function () {
        ICR.Audio.play('pick', { rate: 1.3, volume: 0.5 });
        self.say(ICR.t('help'), self.miaHome.x + 10, self.miaHome.y - U * 1.55, 1300);
      });
      this.later(1.9, function () {
        self.arjun.setPose('look', false, 'feet', true);
        ICR.Audio.play('whoosh', { volume: 0.5 });
        self.focus(self.arjunHome.x + 60, self.arjunHome.y - 30, 1.75, 2.2);
      });
      this.later(2.9, function () { self.blockedShake(); });
      this.later(4.5, function () {
        self.arjun.setPose('idle', false, 'feet', true);
        self.overview(1.8);
        self.routePreview();
      });
      this.later(7.6, function () { self.toChoose(); });
    }

    skipToChoose() {
      this.clearTimers();
      if (this.preview) { this.preview.stop(); this.preview = null; }
      this.toChoose();
    }

    routePreview() {
      var self = this, n = this.N;
      var dot = this.add.image(this.ropePts[0].x, this.ropePts[0].y, 'glow').setDepth(32).setBlendMode(Phaser.BlendModes.ADD).setTint(0xfff1a0).setScale(0.55);
      var trail = this.add.particles(0, 0, 'spark', {
        lifespan: 420, scale: { start: 0.3, end: 0 }, alpha: { start: 0.9, end: 0 }, speed: 20,
        blendMode: 'ADD', frequency: 22, follow: dot
      }).setDepth(31);
      var lastLit = -1;
      ICR.Audio.play('whoosh', { volume: 0.4, rate: 0.8 });
      this.preview = this.tweens.addCounter({
        from: 0, to: n, duration: Math.min(3000, 1200 + n * 55), ease: 'Sine.InOut',
        onUpdate: function (tw) {
          var v = tw.getValue(), i = Math.floor(v) % n, f = v - Math.floor(v);
          var a = self.ropePts[i], b = self.ropePts[(i + 1) % n];
          dot.setPosition(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
          if (Math.floor(v) !== lastLit && Math.floor(v) < n) {
            lastLit = Math.floor(v);
            self.flashRing(lastLit, 0xbff4ff, false);
            ICR.Audio.play('tick', { volume: 0.25, rate: 1 + lastLit / n });
          }
        },
        onComplete: function () {
          trail.stop();
          self.tweens.add({ targets: dot, alpha: 0, duration: 300, onComplete: function () { dot.destroy(); trail.destroy(); } });
        }
      });
    }

    /* ---------------------------------------------------------- choose rope */
    toChoose() {
      if (this.state === 'choose') return;
      this.state = 'choose';
      this.overview(2.4);
      this.setMia('wave');
      this.arjun.setPose('idle', false, 'feet', true);
      ICR.bus.emit('letterbox', false);
      var ropes = Phaser.Utils.Array.Shuffle(this.lv.ropes.slice());
      ICR.bus.emit('state', 'choose', { ropes: ropes, perimeter: this.N, hintUsed: this.hintUsed });
    }

    onPick(len) {
      if (this.state !== 'choose') return;
      this.ropeLen = len;
      this.coil.setVisible(true);
      var base = (this.U * 0.62) / this.coil.frame.width;
      var k = Phaser.Math.Clamp(0.8 + (len - 10) / 40, 0.8, 1.35);
      this.coil.setScale(base * k * 0.6);
      this.tweens.add({ targets: this.coil, scale: base * k, duration: 260, ease: 'Back.Out' });
    }

    onMeasure() {
      if (this.state !== 'choose') return;
      var self = this, U = this.U;
      this.hintUsed = true;
      var labels = [];
      this.rings.forEach(function (r, i) {
        self.later(0.08 * i, function () {
          var p = self.ropePts[i], n = self.vnorm[i];
          var t = ICR.UI.text(self, p.x + n.x * U * 0.42, p.y + n.y * U * 0.42, String(i + 1), Math.round(U * 0.26), { color: '#fff4a8', strokeThickness: 6 }).setDepth(60);
          t.setScale(0);
          self.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.Out' });
          labels.push(t);
          self.flashRing(i, 0xfff3a0, false);
          ICR.Audio.play('tick', { rate: 0.9 + i / self.N });
        });
      });
      this.later(0.08 * this.N + 2.6, function () {
        labels.forEach(function (t) { self.tweens.add({ targets: t, alpha: 0, duration: 400, onComplete: function () { t.destroy(); } }); });
      });
    }

    onGo() {
      if (this.state !== 'choose' || !this.ropeLen) return;
      this.attempts++;
      this.startHook();
    }

    /* ------------------------------------------------- hook-on close-up shot */
    startHook() {
      var self = this, U = this.U;
      var P0 = this.ropePts[0];
      this.state = 'hook';
      ICR.bus.emit('state', 'climb', { rope: this.ropeLen, perimeter: this.N });
      ICR.bus.emit('letterbox', true);
      this.setMia('hopeful');
      this.focus((P0.x + this.arjunHome.x) / 2, P0.y - U * 0.3, 2.6, 3);
      // clip-on close-up: step in, reach up, snap the carabiner, thumbs up (8-frame clip animation)
      this.later(0.05, function () { self.arjun.setPose('clip', false, 'feet', true); });
      this.later(0.55, function () {
        // he flicks the carabiner + rope end onto the first ring
        var hand = self.arjun.handWorld();
        var cb = self.add.image(hand.x, hand.y, 'carabiner').setDepth(25).setScale((U * 0.19) / 96);
        ICR.Audio.play('whoosh', { volume: 0.6, rate: 1.3 });
        self.tweens.add({
          targets: cb, x: P0.x, duration: 360, ease: 'Sine.InOut',
          onUpdate: function (tw) { cb.y = Phaser.Math.Linear(hand.y, P0.y, tw.progress) - Math.sin(tw.progress * Math.PI) * U * 0.6; cb.rotation += 0.35; },
          onComplete: function () {
            cb.destroy();
            self.clipRing(0, true);
            ICR.Audio.play('snap', { volume: 0.5 });
            self.lead = self.newRope(15);
            self.coil.setVisible(false);
          }
        });
      });
      this.later(1.35, function () {
        self.k = 0;
        self.s = 0;
        self.pause = 0;
        self.slow = 0;
        self.used = 0;
        self.cam.follow = function () { return self.arjun.main; };
        self.cam.tz = 1.95;
        self.cam.rate = 3.2;
        self.say(ICR.t('hold_faster'), self.arjunHome.x, self.arjunHome.y - U * 1.9, 1400);
        self.state = 'climb';
      });
    }

    /* ---------------------------------------------------------------- climb */
    poseClimber(k, s, dt) {
      var e = this.edges[k], U = this.U, n = this.N;
      var es = Phaser.Math.Easing.Sine.InOut(s);
      var A = this.ropePts[k], B = this.ropePts[(k + 1) % n];
      var Va = this.verts[k], Vb = this.verts[(k + 1) % n];
      var pose = POSE_FOR[e.dir], flip = e.dir === 'down' || e.dir === 'left';
      var a = this.arjun;
      if (a.pose !== pose || a.flip !== flip) a.setPose(pose, flip, ANCHOR_FOR[e.dir], true);
      var x, y, nrm = ICR.Outline.normal(e.dir), wave = Math.sin(Math.PI * 2 * s);
      a.offX = 0; a.offY = 0; a.sx = 1; a.sy = 1; a.extraRot = 0;
      if (e.dir === 'up') {
        x = A.x + (B.x - A.x) * es; y = A.y + (B.y - A.y) * es;
        a.extraRot = (k % 2 ? 1 : -1) * 0.06 * Math.sin(Math.PI * s);
        a.sy = 1 + 0.04 * wave;
      } else if (e.dir === 'left') {
        x = A.x + (B.x - A.x) * es; y = A.y + (B.y - A.y) * es;
        a.extraRot = 0.16 * Math.sin(Math.PI * 2 * s + k * 1.3);
        a.offY = Math.abs(Math.sin(Math.PI * s)) * U * 0.05;
      } else if (e.dir === 'right') {
        x = Va.x + (Vb.x - Va.x) * es; y = Va.y + (Vb.y - Va.y) * es;
        a.offY = -Math.abs(wave) * U * 0.06;
        a.extraRot = 0.05 * wave;
      } else {
        var push = Math.sin(Math.PI * s) * U * 0.32;
        x = Va.x + (Vb.x - Va.x) * es + nrm.x * push; y = Va.y + (Vb.y - Va.y) * es + nrm.y * push;
        a.extraRot = 0.22 * Math.sin(Math.PI * s);
      }
      a.cycle(pose, s);
      a.place(x, y, dt);
      // footstep / rope sounds on the rhythm
      var prev = this.lastS == null ? 0 : this.lastS;
      if (e.dir === 'right' && ((prev < 0.25 && s >= 0.25) || (prev < 0.75 && s >= 0.75))) ICR.Audio.play('step', { rate: 0.9 + Math.random() * 0.3 });
      if (e.dir !== 'right' && prev < 0.1 && s >= 0.1) ICR.Audio.play('pull', { rate: 0.9 + Math.random() * 0.3, volume: 0.8 });
      this.lastS = s;
    }

    updateLead(extraSag) {
      if (!this.lead) return;
      var h = this.arjun.handWorld();
      var a = this.ropePts[this.k % this.N];
      var len = Math.hypot(h.x - a.x, h.y - a.y);
      this.setRope(this.lead, a, h, (extraSag || 0) + Math.min(this.U * 0.12, len * 0.08), ICR.Outline.normal(this.edges[this.k % this.N].dir));
    }

    updateClimb(dt) {
      var mult = (this.fast ? 2.6 : 1) * (this.slow > 0 ? 0.45 : 1) * (this.speedTest ? 3 : 1);
      if (this.slow > 0) this.slow -= dt;
      if (this.pause > 0) {
        this.pause -= dt * mult;
        this.poseClimber(this.k, 0, dt);
        this.updateLead();
        return;
      }
      var e = this.edges[this.k];
      this.s += (dt * mult) / EDGE_TIME[e.dir];
      if (this.s >= 1) {
        this.poseClimber(this.k, 1, dt);
        this.arrive(this.k + 1);
        return;
      }
      this.poseClimber(this.k, this.s, dt);
      this.updateLead();
    }

    arrive(idx) {
      var n = this.N, ring = idx % n;
      var seg = this.newRope(15);
      seg.edge = this.k;
      this.setRope(seg, this.ropePts[this.k], this.ropePts[ring], this.U * 0.035, ICR.Outline.normal(this.edges[this.k].dir));
      this.used = idx;
      ICR.bus.emit('used', idx);
      this.lastS = null;
      if (idx === n) { this.clipRing(0, true); this.k = 0; return this.ropeLen === n ? this.succeed() : this.failLong(); }
      this.clipRing(ring, this.isCorner[ring]);
      if (idx === this.ropeLen) { this.k = idx; return this.failShort(); }
      this.k = idx;
      this.s = 0;
      this.setMia(idx > n / 2 ? 'happy' : 'hopeful');
      if (this.isCorner[ring]) {
        this.pause = 0.16;
        this.slow = 0.3;
        this.zoomPulse += 0.18;
      } else {
        this.pause = 0.05;
      }
    }

    /* ------------------------------------------------------------- outcomes */
    succeed() {
      var self = this, U = this.U, P0 = this.ropePts[0];
      this.state = 'outcome';
      this.outcome = 'success';
      if (this.lead) { this.lead.destroy(); this.lead = null; }
      ICR.Audio.play('snap', { volume: 0.7 });
      this.focus(P0.x + U * 0.4, P0.y + U * 0.2, 2.5, 3.5);
      this.slow = 0;
      this.later(0.45, function () { self.glowLoop(); });
      // slide down a rope dropped from the start ring to Mia
      var groundY = this.miaHome.y;
      this.later(1.2, function () {
        var drop = self.newRope(15);
        var end = { x: P0.x, y: P0.y };
        ICR.Audio.play('whoosh', { volume: 0.6 });
        self.tweens.add({
          targets: end, y: groundY - U * 0.1, duration: 320, ease: 'Cubic.In',
          onUpdate: function () { self.setRope(drop, P0, end, 0, { x: 0, y: 0 }); }
        });
        self.arjun.setPose('hang', false, 'hand', true);
        var hand = { y: P0.y + U * 0.05 };
        self.cam.follow = function () { return { x: P0.x + U * 0.5, y: self.arjun.main.y - U * 0.2 }; };
        self.cam.tz = 2.2;
        ICR.Audio.play('slip', { volume: 0.35, rate: 1.3 });
        self.tweens.add({
          targets: hand, y: groundY - U * 1.18, duration: 850, delay: 250, ease: 'Sine.In',
          onUpdate: function () { self.arjun.extraRot = 0; self.arjun.offX = 0; self.arjun.offY = 0; self.arjun.place(P0.x, hand.y, 0.016); }
        });
      });
      this.later(2.45, function () {
        ICR.Audio.play('thud', { volume: 0.5 });
        self.puff.explode(10, P0.x + U * 0.2, groundY);
        // he reaches his friend: the fun jump-for-joy celebration
        self.arjun.setPose('celebrate', false, 'feet', true);
        self.arjun.extraRot = 0;
        self.arjun.place(P0.x + U * 0.25, groundY, 0.016);
        self.setMia('highfive', true);
        self.cam.follow = null;
        self.focus((P0.x + self.miaHome.x) / 2 + U * 0.3, groundY - U * 0.7, 2.1, 3);
        self.miaBob.pause();
        self.mia.offY = 0;
        self.arjun.offX = 0;
        self.arjun.offY = 0;
        // his celebration jumps on its own; Mia bounces along
        self.tweens.add({ targets: self.mia, offY: -30, duration: 200, yoyo: true, repeat: 2, ease: 'Sine.Out', onComplete: function () { self.miaBob.resume(); } });
        self.sparks.explode(30, (P0.x + self.miaHome.x) / 2 + U * 0.2, groundY - U * 0.9);
        ICR.Audio.play('success');
      });
      this.later(4.3, function () {
        self.arjun.setPose('joy', false, 'feet', true);   // waves and laughs with Mia
        self.overview(1.8);
        ICR.Audio.play('sparkle', { volume: 0.7 });
      });
      this.later(5.3, function () { self.explain(); });
    }

    glowLoop() {
      var self = this;
      var pts = this.ropePts.map(function (p) { return new V2(p.x, p.y); });
      var g = this.glow;
      var draw = function (a) {
        g.clear();
        g.lineStyle(self.U * 0.32, 0xffc21a, 0.18 * a).strokePoints(pts, true, true);
        g.lineStyle(self.U * 0.16, 0xffe27a, 0.5 * a).strokePoints(pts, true, true);
      };
      var o = { a: 0 };
      this.tweens.add({ targets: o, a: 1, duration: 500, onUpdate: function () { draw(o.a); } });
      this.tweens.add({ targets: o, a: 0.55, delay: 600, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.InOut', onUpdate: function () { draw(o.a); } });
      this.ropes.forEach(function (r) { if (r.active && r.points) r.setColors(0xfff2b0); });
      // a burst of sparkles races around the finished loop
      var n = this.N;
      var run = { v: 0 };
      this.tweens.add({
        targets: run, v: n, duration: 1100, ease: 'Sine.InOut',
        onUpdate: function () {
          var i = Math.floor(run.v) % n, f = run.v - Math.floor(run.v);
          var a = self.ropePts[i], b = self.ropePts[(i + 1) % n];
          self.sparks.explode(2, a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
        }
      });
      ICR.Audio.play('sparkle');
    }

    failShort() {
      var self = this, U = this.U, k = this.k, n = this.N;
      this.state = 'outcome';
      this.outcome = 'short';
      var R = this.ropePts[k], nrm = this.vnorm[k];
      // he leans on toward the next ring, the rope ends, he drops onto the frayed end
      this.focus(R.x, R.y + U * 0.4, 2.5, 3.5);
      var prog = { s: 0 };
      this.tweens.add({
        targets: prog, s: 0.28, duration: 420, ease: 'Sine.Out',
        onUpdate: function () { self.poseClimber(k % n, prog.s, 0.016); self.updateLead(); }
      });
      this.later(0.5, function () {
        ICR.Audio.play('snap', { rate: 0.7 });
        ICR.Audio.play('fail', { volume: 0.7 });
        self.cameras.main.shake(260, 0.004);
        if (self.lead) { self.lead.destroy(); self.lead = null; }
        var end = { x: R.x + nrm.x * U * 0.12, y: R.y + U * 0.62 };
        var tail = self.newRope(15);
        self.setRope(tail, R, end, 0);
        self.sparks.explode(10, end.x, end.y);
        self.arjun.setPose('dangle', nrm.x > 0.5, 'hand', true);
        var sw = { a: 0.45 };
        self.tweens.add({
          targets: sw, a: 0, duration: 2600, ease: 'Sine.Out',
          onUpdate: function (tw) {
            var t = tw.elapsed / 1000;
            self.arjun.extraRot = Math.sin(t * 5) * sw.a;
            self.arjun.offX = 0; self.arjun.offY = 0; self.arjun.sx = 1; self.arjun.sy = 1;
            self.arjun.place(end.x, end.y, 0.016);
          }
        });
        self.setMia('worried');
      });
      this.later(1.7, function () {
        self.overview(2);
        for (var j = k + 1; j < n; j++) {
          (function (j, d) {
            self.later(d, function () {
              self.rings[j].setFrame('ring_red');
              self.rings[j].setScale((U * 0.3) / self.rings[j].frame.height);
              self.flashRing(j, 0xff5a5a, false);
              ICR.Audio.play('alert', { volume: 0.35, rate: 1 + (j - k) * 0.03 });
            });
          })(j, 0.3 + (j - k) * 0.09);
        }
      });
      this.later(2.4 + (n - k) * 0.09, function () { self.explain(); });
    }

    failLong() {
      var self = this, U = this.U, n = this.N, P0 = this.ropePts[0];
      this.state = 'outcome';
      this.outcome = 'long';
      var extra = this.ropeLen - n;
      if (this.lead) { this.lead.destroy(); this.lead = null; }
      this.focus(P0.x + U, P0.y - U * 0.2, 1.9, 3);
      // the leftover rope piles up under the start ring
      var pile = this.add.image(P0.x - U * 0.15, this.oy + U * 1.55, 'kit', 'coil').setOrigin(0.5, 0.9).setDepth(18);
      var ps = (U * (0.7 + extra * 0.08)) / pile.frame.width;
      pile.setScale(0);
      var hang = this.newRope(15);
      this.later(0.25, function () {
        ICR.Audio.play('whoosh', { volume: 0.5, rate: 0.7 });
        self.tweens.add({ targets: pile, scale: ps, duration: 380, ease: 'Back.Out' });
        self.setRope(hang, P0, { x: pile.x + U * 0.05, y: pile.y - pile.frame.height * ps * 0.5 }, U * 0.15, { x: -1, y: 0 });
      });
      // everything goes slack, rope slides off the hooks
      this.later(0.8, function () {
        self.overview(2.2);
        ICR.Audio.play('fail', { volume: 0.7 });
        var o = { v: 0 };
        self.tweens.add({
          targets: o, v: 1, duration: 1300, ease: 'Sine.InOut',
          onUpdate: function () {
            self.ropes.forEach(function (r) {
              if (r.edge == null || !r.active) return;
              var e = self.edges[r.edge];
              var sag = U * (0.035 + o.v * (0.26 + 0.08 * Math.sin(r.edge * 1.7)));
              self.setRope(r, self.ropePts[r.edge], self.ropePts[(r.edge + 1) % n], sag, ICR.Outline.normal(e.dir));
            });
          }
        });
        for (var j = 0; j < n; j++) {
          (function (j) {
            self.later(0.1 + j * 0.035, function () {
              if (j % 2 === 0) { self.rings[j].setTint(0xffa040); self.flashRing(j, 0xffa040, false); }
            });
          })(j);
        }
      });
      // he loses grip and slides back onto the scaffold
      this.later(1.7, function () {
        self.setMia('gasp');
        self.arjun.setPose('slip', false, 'feet', true);
        var from = { x: self.arjun.main.x, y: self.arjun.main.y };
        var to = { x: self.arjunHome.x - U * 0.2, y: self.arjunHome.y - U * 0.42 };
        var o = { t: 0 };
        ICR.Audio.play('slip');
        self.focus(self.arjunHome.x + U * 0.5, self.arjunHome.y - U * 0.4, 2.0, 3);
        self.tweens.add({
          targets: o, t: 1, duration: 720, ease: 'Sine.In',
          onUpdate: function () {
            self.arjun.extraRot = -1.1 * o.t;
            self.arjun.offX = 0; self.arjun.offY = 0;
            self.arjun.place(Phaser.Math.Linear(from.x, to.x, o.t), Phaser.Math.Linear(from.y, to.y, o.t) - Math.sin(o.t * Math.PI) * U * 0.9, 0.016);
          },
          onComplete: function () {
            ICR.Audio.play('thud');
            self.cameras.main.shake(220, 0.005);
            self.puff.explode(16, to.x, self.arjunHome.y);
            self.arjun.extraRot = -0.35;
            self.arjun.place(to.x, to.y + U * 0.12, 0.016);
            self.later(0.7, function () {
              self.arjun.extraRot = 0;
              self.arjun.setPose('sad', false, 'feet', true);
              self.arjun.place(self.arjunHome.x, self.arjunHome.y, 0.016);
              self.setMia('sad');
            });
          }
        });
      });
      this.later(3.6, function () { self.explain(); });
    }

    /* -------------------------------------------------------------- explain */
    explain() {
      var self = this, U = this.U;
      this.state = 'explain';
      ICR.bus.emit('letterbox', false);
      if (this.outcome === 'short') this.setMia('sad');
      this.overview(2.2);
      var runs = ICR.Outline.runs(this.edges);
      ICR.bus.emit('explainStart', { outcome: this.outcome, rope: this.ropeLen, perimeter: this.N, runs: runs.length });
      var step = this.outcome === 'success' ? 0.32 : 0.48;
      this.marks.clear();
      var labels = [];
      runs.forEach(function (r, i) {
        self.later(0.4 + i * step, function () {
          var pts = [];
          for (var j = 0; j <= r.len; j++) {
            var e = self.edges[(r.start + j) % self.N];
            var v = j < r.len ? self.toW(e.a.x, e.a.y) : self.toW(self.edges[(r.start + r.len - 1) % self.N].b.x, self.edges[(r.start + r.len - 1) % self.N].b.y);
            pts.push(new V2(v.x, v.y));
          }
          self.marks.lineStyle(U * 0.12, 0x07224d, 0.9).strokePoints(pts, false, true);
          self.marks.lineStyle(U * 0.07, i % 2 ? 0x6ff0ff : 0xfff07a, 1).strokePoints(pts, false, true);
          var mid = pts[0].clone().lerp(pts[pts.length - 1], 0.5);
          var nrm = ICR.Outline.normal(r.dir);
          var off = nrm.x !== 0 ? 0.78 : 0.6;
          var lbl = ICR.UI.text(self, mid.x + nrm.x * U * off, mid.y + nrm.y * U * off, ICR.t('unit_m', { n: r.len }), Math.round(U * 0.3), { color: i % 2 ? '#aef8ff' : '#fff59a', strokeThickness: 7 }).setDepth(61);
          lbl.setScale(0);
          self.tweens.add({ targets: lbl, scale: 1, duration: 220, ease: 'Back.Out' });
          labels.push(lbl);
          ICR.Audio.play('tick', { rate: 0.8 + i * 0.07, volume: 0.6 });
          ICR.bus.emit('explainStep', { len: r.len, index: i });
        });
      });
      this.later(0.4 + runs.length * step + 0.3, function () {
        ICR.Audio.play(self.outcome === 'success' ? 'star' : 'alert', { volume: 0.6 });
        ICR.bus.emit('explainDone', { outcome: self.outcome, rope: self.ropeLen, perimeter: self.N });
      });
      this.later(0.4 + runs.length * step + 2.0, function () { self.finish(); });
    }

    finish() {
      this.state = 'result';
      var stars = 0;
      if (this.outcome === 'success') {
        stars = this.attempts <= 1 ? (this.hintUsed ? 2 : 3) : (this.attempts === 2 ? 2 : 1);
        ICR.Save.setStars(this.lv.id, stars);
      }
      ICR.bus.emit('result', {
        outcome: this.outcome, stars: stars, rope: this.ropeLen, perimeter: this.N,
        used: this.used, last: this.levelIndex === ICR.LEVELS.length - 1
      });
    }

    restartLevel() {
      this.scene.restart({ level: this.levelIndex, skipIntro: true, attempts: this.attempts, hintUsed: this.hintUsed });
    }

    nextLevel() {
      if (this.levelIndex >= ICR.LEVELS.length - 1) return this.toLevels();
      this.scene.restart({ level: this.levelIndex + 1 });
    }

    toLevels() {
      this.scene.stop('Hud');
      this.scene.start('LevelSelect');
    }

    setMia(pose, faceLeft) {
      if (this.mia.pose === pose && this.mia.flip === !!faceLeft) return;
      this.mia.setPose(pose, !!faceLeft, 'feet', true);
      this.mia.place(this.miaHome.x, this.miaHome.y, 0.016);
    }

    /* --------------------------------------------------------------- update */
    update(time, delta) {
      var dt = Math.min(0.05, delta / 1000);
      this.bg.update(dt);
      if (this.state === 'climb') this.updateClimb(dt);
      else this.arjun.place(this.arjun.ax, this.arjun.ay, dt);
      this.mia.place(this.miaHome.x, this.miaHome.y, dt);
      this.updateCamera(dt);
    }

    updateCamera(dt) {
      var c = this.cam, cam = this.cameras.main;
      var tx = c.tx, ty = c.ty;
      if (c.follow) {
        var p = c.follow();
        var look = { x: 0, y: 0 };
        if (this.state === 'climb') {
          var d = ICR.Outline.DIR[this.edges[this.k % this.N].dir];
          look = { x: d.x * this.U * 0.7, y: d.y * this.U * 0.5 };
        }
        tx = p.x + look.x;
        ty = p.y + look.y - this.U * 0.2;
      }
      this.zoomPulse *= Math.exp(-dt * 3.2);
      var k = 1 - Math.exp(-dt * c.rate);
      c.x += (tx - c.x) * k;
      c.y += (ty - c.y) * k;
      c.zoom += (c.tz + this.zoomPulse - c.zoom) * (1 - Math.exp(-dt * 3.4));
      // keep the smoothed target inside what the camera can show, so it never lags at the edges
      var hw = 960 / c.zoom, hh = 540 / c.zoom;
      c.x = Phaser.Math.Clamp(c.x, hw, 1920 - hw);
      c.y = Phaser.Math.Clamp(c.y, hh, 1080 - hh);
      cam.setZoom(c.zoom);
      cam.centerOn(c.x, c.y);
    }
  };
})(window.ICR);
