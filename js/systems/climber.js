/*
 * Character puppet: plays the stabilized animation atlases built by tools/build_sprites.py.
 *
 * Each character atlas lists its actions in json.meta.anims:
 *   { idle: { frames: ['idle_1', ...], fps: 4, play: 'pingpong' }, climb: { ..., play: 'manual' }, ... }
 *   play  loop | pingpong | once  - plays by itself on the scene clock
 *         manual                  - the game drives the frame from the climb phase (cycle())
 * and per frame named anchor points (normalised 0..1 inside the frame) in json.anchors:
 *   hand = where the hands hold the rope, feet = where the boots touch the ice / ground.
 * All frames of one action share one cell size and one anchor, so swapping frames never
 * moves the character; a pose is placed by pinning one anchor to a world point.
 *
 * Smoothness:
 *   pose changes cross-fade (ghost sprite) and ease into the new position;
 *   frame changes inside an action blend the previous drawing out over a few
 *   milliseconds (trail sprite), which reads as fluid motion instead of a hard cut.
 */
window.ICR = window.ICR || {};

(function (ICR) {
  // fallback anchors for any frame the atlas has no anchor for
  var POSES = {
    arjun: { dangle: { hand: [0.18, 0.07], feet: [0.5, 0.95] }, slip: { hand: [0.85, 0.2], feet: [0.5, 0.5] } },
    mia: {}
  };
  var ANIMS = { arjun: {}, mia: {} };
  var STAND = { arjun: 300, mia: 300 };

  function Puppet(scene, atlas, action, heightPx) {
    var self = this;
    this.scene = scene;
    this.atlas = atlas;
    var first = this.framesOf(action)[0];
    this.trail = scene.add.image(0, 0, atlas, first).setVisible(false);
    this.ghost = scene.add.image(0, 0, atlas, first).setVisible(false);
    this.main = scene.add.image(0, 0, atlas, first);
    // every frame shares one scale (from the idle standing height), so poses never change size
    this.baseScale = heightPx / (STAND[atlas] || 300);
    [this.main, this.ghost, this.trail].forEach(function (s) { s.setScale(self.baseScale); });
    this.pose = null;
    this.flip = false;
    this.anchorType = 'feet';
    this.ax = 0;
    this.ay = 0;
    this.offX = 0;
    this.offY = 0;
    this.blendT = 1;
    this.blendFromX = 0;
    this.blendFromY = 0;
    this.extraRot = 0;
    this.sx = 1;
    this.sy = 1;
    this.anim = null;
    this.setPose(action, false, 'feet');
    scene.events.on('update', this.tick, this);
    scene.events.once('shutdown', function () { scene.events.off('update', self.tick, self); });
  }

  Puppet.prototype.framesOf = function (action) {
    var a = ANIMS[this.atlas][action];
    return a ? a.frames : [action];
  };

  Puppet.prototype.setDepth = function (d) {
    this.main.setDepth(d);
    this.ghost.setDepth(d - 0.1);
    this.trail.setDepth(d - 0.05);
    return this;
  };

  Puppet.prototype.anchorOf = function (frameName, type) {
    var auto = ICR.ANCHORS[this.atlas] && ICR.ANCHORS[this.atlas][frameName];
    if (auto && auto[type]) return auto[type];
    if (auto && auto.feet) return auto.feet;
    var p = POSES[this.atlas][frameName.replace(/_\d+$/, '')];
    return (p && (p[type] || p.feet)) || [0.5, 0.95];
  };

  /* switch action; when blend is true the old pose fades out and the position eases over */
  Puppet.prototype.setPose = function (action, flip, anchorType, blend) {
    var changed = action !== this.pose || !!flip !== this.flip;
    var cur = this.main.frame.name;
    if (blend && changed) {
      this.ghost.setTexture(this.atlas, cur).setFlipX(this.flip)
        .setOrigin(this.main.originX, this.main.originY)
        .setPosition(this.main.x, this.main.y).setRotation(this.main.rotation)
        .setScale(this.main.scaleX, this.main.scaleY).setAlpha(1).setVisible(this.main.visible);
      this.scene.tweens.killTweensOf(this.ghost);
      this.scene.tweens.add({ targets: this.ghost, alpha: 0, duration: 180, onComplete: function (tw, t) { t[0].setVisible(false); } });
      this.blendFromX = this.main.x;
      this.blendFromY = this.main.y;
      this.blendT = 0;
    }
    var spec = ANIMS[this.atlas][action] || { frames: [action], fps: 1, play: 'once' };
    if (changed || !this.anim) this.anim = { spec: spec, t: 0, idx: 0 };
    this.pose = action;
    this.flip = !!flip;
    this.anchorType = anchorType || 'feet';
    this.trail.setVisible(false);
    this.showFrame(spec.frames[changed ? 0 : this.anim.idx], false);
    if (blend && changed) this.main.setAlpha(0.35);
    return this;
  };

  /* draw one frame with its anchor pinned; blend = fade the previous drawing out */
  Puppet.prototype.showFrame = function (frame, blend) {
    var m = this.main;
    if (blend && frame !== m.frame.name && m.visible) {
      var tr = this.trail;
      tr.setTexture(this.atlas, m.frame.name).setFlipX(m.flipX).setOrigin(m.originX, m.originY)
        .setPosition(m.x, m.y).setRotation(m.rotation).setScale(m.scaleX, m.scaleY)
        .setAlpha(0.5 * m.alpha).setVisible(true);
      this.scene.tweens.killTweensOf(tr);
      this.scene.tweens.add({ targets: tr, alpha: 0, duration: 80, onComplete: function () { tr.setVisible(false); } });
    }
    var a = this.anchorOf(frame, this.anchorType);
    m.setTexture(this.atlas, frame).setFlipX(this.flip).setOrigin(this.flip ? 1 - a[0] : a[0], a[1]);
  };

  /* the game drives the frame from a phase 0..1 (one cycle per ice block) */
  Puppet.prototype.cycle = function (action, phase) {
    var spec = ANIMS[this.atlas][action];
    if (!spec || spec.frames.length < 2) return;
    var n = spec.frames.length, p = ((phase % 1) + 1) % 1, i;
    if (spec.cycle === 'pingpong') {
      var span = 2 * (n - 1);
      i = Math.floor(p * span);
      if (i >= n) i = span - i;
    } else {
      i = Math.floor(p * n);
    }
    i = Math.max(0, Math.min(n - 1, i));
    if (this.anim) this.anim.idx = i;
    this.showFrame(spec.frames[i], true);
  };

  /* self-playing actions advance on the scene clock */
  Puppet.prototype.tick = function (time, delta) {
    var an = this.anim;
    if (!an || !this.main.visible) return;
    var spec = an.spec, n = spec.frames.length;
    if (n < 2 || spec.play === 'manual') return;
    an.t += delta / 1000;
    var k = Math.floor(an.t * spec.fps), i;
    if (spec.play === 'once') i = Math.min(n - 1, k);
    else if (spec.play === 'pingpong') { var span = 2 * (n - 1); i = k % span; if (i >= n) i = span - i; }
    else i = k % n;
    if (i !== an.idx) {
      an.idx = i;
      this.showFrame(spec.frames[i], true);
    }
  };

  /* pin the current anchor at (x, y); call every frame while moving */
  Puppet.prototype.place = function (x, y, dt) {
    this.ax = x;
    this.ay = y;
    var tx = x + this.offX, ty = y + this.offY;
    if (this.blendT < 1) {
      this.blendT = Math.min(1, this.blendT + (dt || 0.016) / 0.22);
      var k = Phaser.Math.Easing.Sine.Out(this.blendT);
      tx = Phaser.Math.Linear(this.blendFromX, tx, k);
      ty = Phaser.Math.Linear(this.blendFromY, ty, k);
      this.main.setAlpha(Math.min(1, 0.35 + this.blendT * 1.3));
    }
    this.main.setPosition(tx, ty);
    this.main.setRotation(this.extraRot);
    this.main.setScale(this.baseScale * this.sx, this.baseScale * this.sy);
    // the fading previous drawing travels with the character
    if (this.trail.visible) this.trail.setPosition(tx, ty).setRotation(this.extraRot).setScale(this.main.scaleX, this.main.scaleY);
    return this;
  };

  /* world position of the hands in the current frame (where the lead rope attaches) */
  Puppet.prototype.handWorld = function () {
    var m = this.main;
    var a = this.anchorOf(m.frame.name, 'hand');
    var u = this.flip ? 1 - a[0] : a[0];
    var dx = (u - m.originX) * m.displayWidth;
    var dy = (a[1] - m.originY) * m.displayHeight;
    var c = Math.cos(m.rotation), s = Math.sin(m.rotation);
    return { x: m.x + dx * c - dy * s, y: m.y + dx * s + dy * c };
  };

  Puppet.prototype.setVisible = function (v) {
    this.main.setVisible(v);
    if (!v) { this.ghost.setVisible(false); this.trail.setVisible(false); }
    return this;
  };

  /* called once after textures load: reads actions, anchors and the standing height
     from the atlas json written by tools/build_sprites.py */
  function registerFrames() {
    ['arjun', 'mia'].forEach(function (atlas) {
      var data = window.ICR_ASSETS && window.ICR_ASSETS.atlases[atlas];
      var json = (data && data.json) || {};
      ICR.ANCHORS[atlas] = json.anchors || {};
      ANIMS[atlas] = (json.meta && json.meta.anims) || {};
      if (json.meta && json.meta.stand) STAND[atlas] = json.meta.stand;
    });
  }

  ICR.ANCHORS = {};
  ICR.registerFrames = registerFrames;
  ICR.Puppet = Puppet;
  ICR.POSES = POSES;
  ICR.ANIM = ANIMS;
})(window.ICR);
