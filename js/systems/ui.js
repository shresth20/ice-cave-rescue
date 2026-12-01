/*
 * UI kit. Buttons and panels are painted once into canvas textures (real gradients, gloss,
 * a 3D lip, soft drop shadow and a snow cap with icicle drips) and cached by size + colour,
 * so every scene gets the same polished icy look without any image files.
 */
window.ICR = window.ICR || {};

(function (ICR) {
  var FONT = 'Fredoka, system-ui, sans-serif';
  var COLORS = {
    blue: 0x2a9dff, green: 0x2fc663, orange: 0xff9a26, grey: 0x8094ad, red: 0xff5a5a,
    outline: 0x07224d, panel: 0x0b3b78, panelEdge: 0x9be8ff, gold: 0xffd23f
  };
  var RES = 2;          // textures are painted at 2x so they stay crisp on big screens
  var PAD = 22;         // room around a skin for its outline and shadow

  /* ------------------------------------------------------------ colour helpers */
  function lighten(c, k) {
    var r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    r = Math.min(255, r + (255 - r) * k); g = Math.min(255, g + (255 - g) * k); b = Math.min(255, b + (255 - b) * k);
    return (r << 16) | (g << 8) | b;
  }
  function darken(c, k) {
    var r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    return (Math.round(r * (1 - k)) << 16) | (Math.round(g * (1 - k)) << 8) | Math.round(b * (1 - k));
  }
  function css(c, a) {
    return 'rgba(' + ((c >> 16) & 255) + ',' + ((c >> 8) & 255) + ',' + (c & 255) + ',' + (a == null ? 1 : a) + ')';
  }
  function hex(c) { return '#' + ('00000' + c.toString(16)).slice(-6); }

  /* ------------------------------------------------------------ canvas helpers */
  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // paint once into a canvas texture; returns the key
  function paint(scene, key, w, h, draw) {
    if (scene.textures.exists(key)) return key;
    var tex = scene.textures.createCanvas(key, Math.ceil(w * RES), Math.ceil(h * RES));
    var ctx = tex.getContext();
    ctx.scale(RES, RES);
    draw(ctx, w, h);
    tex.refresh();
    return key;
  }

  // deterministic pseudo random so a skin always looks the same
  function rng(seed) {
    var s = seed % 2147483647 || 7;
    return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }

  // fluffy snow along the top edge of a rounded shape, with a few icicle drips
  function snowCap(ctx, x, y, w, r, depth, seed) {
    var rand = rng(seed);
    var inset = Math.min(r * 0.55, w * 0.2);
    var x0 = x + inset * 0.35, x1 = x + w - inset * 0.35;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y + depth * 0.55);
    // bumpy top
    var steps = Math.max(4, Math.round(w / 34));
    for (var i = 0; i <= steps; i++) {
      var px = x0 + (x1 - x0) * (i / steps);
      var edge = (i === 0 || i === steps) ? depth * 0.35 : 0;
      ctx.quadraticCurveTo(px - (x1 - x0) / steps / 2, y - 5 - rand() * 4 + edge, px, y - 1 + edge);
    }
    // drippy underside
    var drips = Math.max(3, Math.round(w / 46));
    ctx.lineTo(x1, y + depth * 0.6);
    for (var j = drips; j >= 0; j--) {
      var dx = x0 + (x1 - x0) * (j / drips);
      var dl = (j % 2 === 0 ? 0.45 : 1) * depth * (0.6 + rand() * 0.6);
      ctx.quadraticCurveTo(dx + 6, y + depth * 0.7, dx + 3, y + depth * 0.55 + dl);
      ctx.quadraticCurveTo(dx, y + depth * 0.7 + dl * 0.2, dx - 6, y + depth * 0.62);
    }
    ctx.closePath();
    ctx.shadowColor = 'rgba(0,30,80,0.35)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    var g = ctx.createLinearGradient(0, y - 8, 0, y + depth * 1.6);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, '#eefbff');
    g.addColorStop(1, '#a9e3ff');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    // bright specks
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    for (var k = 0; k < steps; k++) {
      ctx.beginPath();
      ctx.arc(x0 + rand() * (x1 - x0), y + rand() * depth * 0.3, 1 + rand() * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function sparkle(ctx, x, y, s, a) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,' + a + ')';
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x, y, x + s, y);
    ctx.quadraticCurveTo(x, y, x, y + s);
    ctx.quadraticCurveTo(x, y, x - s, y);
    ctx.quadraticCurveTo(x, y, x, y - s);
    ctx.fill();
    ctx.restore();
  }

  /* ------------------------------------------------------------------ icons */
  function drawIcon(ctx, name, cx, cy, s, stroke) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = s * 0.16;
    var path = new Path2D();
    if (name === 'home') {
      path.moveTo(-s * 0.62, -s * 0.02);
      path.lineTo(0, -s * 0.6);
      path.lineTo(s * 0.62, -s * 0.02);
      path.lineTo(s * 0.44, -s * 0.02);
      path.lineTo(s * 0.44, s * 0.52);
      path.lineTo(s * 0.12, s * 0.52);
      path.lineTo(s * 0.12, s * 0.16);
      path.lineTo(-s * 0.12, s * 0.16);
      path.lineTo(-s * 0.12, s * 0.52);
      path.lineTo(-s * 0.44, s * 0.52);
      path.lineTo(-s * 0.44, -s * 0.02);
      path.closePath();
    } else if (name === 'back') {
      path.moveTo(-s * 0.6, 0);
      path.lineTo(-s * 0.05, -s * 0.52);
      path.lineTo(-s * 0.05, -s * 0.2);
      path.lineTo(s * 0.58, -s * 0.2);
      path.lineTo(s * 0.58, s * 0.2);
      path.lineTo(-s * 0.05, s * 0.2);
      path.lineTo(-s * 0.05, s * 0.52);
      path.closePath();
    } else if (name === 'sound' || name === 'mute') {
      path.moveTo(-s * 0.6, -s * 0.2);
      path.lineTo(-s * 0.32, -s * 0.2);
      path.lineTo(s * 0.02, -s * 0.5);
      path.lineTo(s * 0.02, s * 0.5);
      path.lineTo(-s * 0.32, s * 0.2);
      path.lineTo(-s * 0.6, s * 0.2);
      path.closePath();
    }
    ctx.stroke(path);
    ctx.fill(path);
    if (name === 'sound') {
      [0.3, 0.55].forEach(function (r) {
        ctx.beginPath();
        ctx.arc(s * 0.02, 0, s * r, -0.85, 0.85);
        ctx.strokeStyle = stroke; ctx.lineWidth = s * 0.26; ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = s * 0.11; ctx.stroke();
      });
    } else if (name === 'mute') {
      [[stroke, 0.27], ['#ffffff', 0.12]].forEach(function (st) {
        ctx.strokeStyle = st[0]; ctx.lineWidth = s * st[1];
        ctx.beginPath();
        ctx.moveTo(s * 0.22, -s * 0.22); ctx.lineTo(s * 0.62, s * 0.22);
        ctx.moveTo(s * 0.62, -s * 0.22); ctx.lineTo(s * 0.22, s * 0.22);
        ctx.stroke();
      });
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ skins */
  // glossy button with a 3D lip; total body height h (face h - lip, then the lip under it)
  function buttonSkin(scene, w, h, color, opts) {
    opts = opts || {};
    var round = !!opts.round;
    var key = 'btn_' + w + 'x' + h + '_' + color.toString(16) + (round ? '_r' : '') + (opts.icon ? '_' + opts.icon : '') + (opts.snow === false ? '_ns' : '');
    var lip = Math.max(5, Math.round(h * 0.09));
    var r = round ? h / 2 : Math.min(h / 2, 30);
    return paint(scene, key, w + PAD * 2, h + PAD * 2, function (ctx) {
      var x = PAD, y = PAD, fh = h - lip;
      // soft shadow + dark outline
      ctx.save();
      ctx.shadowColor = 'rgba(0,12,40,0.5)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 7;
      ctx.fillStyle = css(COLORS.outline);
      rr(ctx, x - 5, y - 5, w + 10, h + 10, r + 5);
      ctx.fill();
      ctx.restore();
      // lip
      var lg = ctx.createLinearGradient(0, y + fh - 10, 0, y + h);
      lg.addColorStop(0, css(darken(color, 0.3)));
      lg.addColorStop(1, css(darken(color, 0.5)));
      ctx.fillStyle = lg;
      rr(ctx, x, y + lip, w, fh, r);
      ctx.fill();
      // face
      var fg = ctx.createLinearGradient(0, y, 0, y + fh);
      fg.addColorStop(0, css(lighten(color, 0.32)));
      fg.addColorStop(0.5, css(color));
      fg.addColorStop(1, css(darken(color, 0.14)));
      ctx.fillStyle = fg;
      rr(ctx, x, y, w, fh, r);
      ctx.fill();
      // inner glow at the bottom of the face
      ctx.save();
      rr(ctx, x, y, w, fh, r);
      ctx.clip();
      var bg = ctx.createLinearGradient(0, y + fh * 0.6, 0, y + fh);
      bg.addColorStop(0, css(lighten(color, 0.2), 0));
      bg.addColorStop(1, css(lighten(color, 0.35), 0.55));
      ctx.fillStyle = bg;
      ctx.fillRect(x, y + fh * 0.6, w, fh * 0.4);
      // gloss
      var gg = ctx.createLinearGradient(0, y + 4, 0, y + fh * 0.5);
      gg.addColorStop(0, 'rgba(255,255,255,0.6)');
      gg.addColorStop(1, 'rgba(255,255,255,0.04)');
      ctx.fillStyle = gg;
      rr(ctx, x + Math.min(12, w * 0.12), y + 5, w - Math.min(24, w * 0.24), fh * 0.44, Math.max(4, r - 8));
      ctx.fill();
      ctx.restore();
      // rim light
      var rg = ctx.createLinearGradient(0, y, 0, y + fh);
      rg.addColorStop(0, css(lighten(color, 0.75), 0.95));
      rg.addColorStop(1, css(lighten(color, 0.4), 0.15));
      ctx.strokeStyle = rg;
      ctx.lineWidth = 2.5;
      rr(ctx, x + 1.5, y + 1.5, w - 3, fh - 3, r - 1.5);
      ctx.stroke();
      if (opts.snow !== false && !round) snowCap(ctx, x, y + 1, w, r, Math.max(8, Math.min(14, h * 0.15)), w * 31 + h);
      if (round) sparkle(ctx, x + w * 0.3, y + fh * 0.26, Math.max(3, h * 0.07), 0.9);
      else sparkle(ctx, x + Math.min(30, w * 0.18), y + fh * 0.36, 5, 0.85);
      if (opts.icon) drawIcon(ctx, opts.icon, x + w / 2, y + fh / 2, fh * 0.42, hex(darken(color, 0.62)));
    });
  }

  // frosted ice panel
  function panelSkin(scene, w, h, opts) {
    opts = opts || {};
    w = Math.round(w / 2) * 2; h = Math.round(h / 2) * 2;
    var fill = opts.fill == null ? COLORS.panel : opts.fill;
    var rim = opts.rim == null ? COLORS.panelEdge : opts.rim;
    var r = opts.radius || 28;
    var alpha = opts.alpha == null ? 0.94 : opts.alpha;
    var key = 'pnl_' + w + 'x' + h + '_' + fill.toString(16) + '_' + rim.toString(16) + '_' + r + '_' + alpha + (opts.snow ? '_s' : '') + (opts.rimWidth || '');
    return paint(scene, key, w + PAD * 2, h + PAD * 2, function (ctx) {
      var x = PAD, y = PAD;
      ctx.save();
      ctx.shadowColor = 'rgba(0,10,35,0.55)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = css(COLORS.outline, Math.min(1, alpha + 0.05));
      rr(ctx, x - 6, y - 6, w + 12, h + 12, r + 6);
      ctx.fill();
      ctx.restore();
      var g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, css(lighten(fill, 0.2), alpha));
      g.addColorStop(0.45, css(fill, alpha));
      g.addColorStop(1, css(darken(fill, 0.3), alpha));
      ctx.fillStyle = g;
      rr(ctx, x, y, w, h, r);
      ctx.fill();
      ctx.save();
      rr(ctx, x, y, w, h, r);
      ctx.clip();
      // frosty light pooling at the top-left
      var rg = ctx.createRadialGradient(x + w * 0.2, y, 0, x + w * 0.2, y, Math.max(w, h) * 0.7);
      rg.addColorStop(0, 'rgba(190,240,255,0.22)');
      rg.addColorStop(1, 'rgba(190,240,255,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(x, y, w, h);
      // glass sheen band
      var sg = ctx.createLinearGradient(0, y, 0, y + Math.min(70, h * 0.4));
      sg.addColorStop(0, 'rgba(255,255,255,0.16)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      rr(ctx, x + 8, y + 6, w - 16, Math.min(70, h * 0.4), Math.max(6, r - 8));
      ctx.fill();
      // faint diagonal ice streaks
      ctx.strokeStyle = 'rgba(200,245,255,0.06)';
      ctx.lineWidth = 10;
      for (var i = -h; i < w; i += 90) {
        ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + h * 0.7, y); ctx.stroke();
      }
      ctx.restore();
      // icy rim
      var eg = ctx.createLinearGradient(0, y, 0, y + h);
      eg.addColorStop(0, css(lighten(rim, 0.5), 1));
      eg.addColorStop(0.5, css(rim, 0.8));
      eg.addColorStop(1, css(rim, 0.35));
      ctx.strokeStyle = eg;
      ctx.lineWidth = opts.rimWidth || 4;
      rr(ctx, x + 4, y + 4, w - 8, h - 8, r - 4);
      ctx.stroke();
      if (opts.snow) snowCap(ctx, x + 6, y - 2, w - 12, r, Math.min(18, Math.max(10, h * 0.08)), w * 7 + h * 3);
      sparkle(ctx, x + 22, y + 22, 7, 0.75);
      sparkle(ctx, x + w - 26, y + h - 24, 5, 0.4);
    });
  }

  /* ------------------------------------------------------------------ widgets */
  function text(scene, x, y, str, size, opts) {
    opts = opts || {};
    var t = scene.add.text(x, y, str, {
      fontFamily: FONT,
      fontSize: size + 'px',
      fontStyle: opts.weight || '700',
      color: opts.color || '#ffffff',
      stroke: opts.stroke || '#07224d',
      strokeThickness: opts.strokeThickness == null ? Math.max(4, Math.round(size / 6)) : opts.strokeThickness,
      align: opts.align || 'center',
      wordWrap: opts.wrap ? { width: opts.wrap, useAdvancedWrap: true } : undefined,
      lineSpacing: opts.lineSpacing || 4,
      resolution: 2
    });
    t.setOrigin(opts.ox == null ? 0.5 : opts.ox, opts.oy == null ? 0.5 : opts.oy);
    if (opts.shadow !== false) t.setShadow(0, Math.max(2, size / 14), 'rgba(0,20,60,0.55)', 0, true, true);
    return t;
  }

  function skinImage(scene, key) {
    return scene.add.image(0, 0, key).setScale(1 / RES);
  }

  /* button(scene, x, y, w, h, label, onClick, opts)
     opts: color ('blue'|'green'|'orange'|...|0xRRGGBB), size (font px), icon ('home'|'back'|'sound'|'mute'),
           round (circle button, w = h) */
  function button(scene, x, y, w, h, label, onClick, opts) {
    opts = opts || {};
    var c = scene.add.container(x, y);
    var color = COLORS[opts.color || 'blue'] || opts.color;
    var icon = opts.icon;
    var lip = Math.max(5, Math.round(h * 0.09));
    var skin = skinImage(scene, buttonSkin(scene, w, h, color, { round: opts.round, icon: icon, snow: opts.snow }));
    var size = opts.size || Math.round(h * 0.42);
    var t = text(scene, 0, -lip / 2 + 1, label || '', size, {
      strokeThickness: Math.max(5, Math.round(size / 6.5)), stroke: hex(darken(color, 0.62))
    });
    c.add([skin, t]);
    c.setSize(w + 10, h + 10);
    c.setInteractive({ useHandCursor: true });
    c.label = t;
    c.enabled = true;
    function reskin(col) {
      skin.setTexture(buttonSkin(scene, w, h, col, { round: opts.round, icon: icon, snow: opts.snow }));
      t.setStroke(hex(darken(col, 0.62)), Math.max(5, Math.round(size / 6.5)));
    }
    c.setEnabled = function (on) {
      c.enabled = on;
      reskin(on ? color : COLORS.grey);
      c.setAlpha(on ? 1 : 0.8);
    };
    c.setColor = function (name) { color = COLORS[name] || name; reskin(color); };
    c.setIcon = function (name) { icon = name; reskin(c.enabled ? color : COLORS.grey); };
    c.on('pointerover', function () { if (c.enabled) scene.tweens.add({ targets: c, scale: 1.06, duration: 120, ease: 'Sine.Out' }); });
    c.on('pointerout', function () { scene.tweens.add({ targets: c, scale: 1, duration: 120, ease: 'Sine.Out' }); });
    c.on('pointerdown', function (p, lx, ly, ev) {
      if (ev) ev.stopPropagation();
      if (!c.enabled) return;
      ICR.Audio.unlock();
      ICR.Audio.play('ui');
      scene.tweens.add({ targets: c, scaleX: 0.93, scaleY: 0.9, duration: 70, yoyo: true, ease: 'Sine.Out' });
      scene.time.delayedCall(90, function () { onClick && onClick(); });
    });
    return c;
  }

  // round icon button (menu, sound, back)
  function iconButton(scene, x, y, d, icon, onClick, opts) {
    opts = opts || {};
    opts.round = true;
    opts.icon = icon;
    return button(scene, x, y, d, d, '', onClick, opts);
  }

  // panel(scene, x, y, w, h, opts) -> image centred at x, y.  opts: fill, rim, radius, alpha, snow
  function panel(scene, x, y, w, h, opts) {
    return skinImage(scene, panelSkin(scene, w, h, opts)).setPosition(x, y);
  }

  function star(scene, x, y, r, filled) {
    var key = 'star_' + r + (filled ? '_on' : '_off');
    var s = r * 1.3;
    paint(scene, key, s * 2 + 16, s * 2 + 20, function (ctx) {
      var cx = s + 8, cy = s + 8;
      function path(k, dx, dy) {
        ctx.beginPath();
        for (var i = 0; i < 10; i++) {
          var a = -Math.PI / 2 + i * Math.PI / 5, rr2 = (i % 2 === 0 ? r : r * 0.5) * k;
          ctx[i ? 'lineTo' : 'moveTo'](cx + dx + Math.cos(a) * rr2, cy + dy + Math.sin(a) * rr2);
        }
        ctx.closePath();
      }
      ctx.lineJoin = 'round';
      ctx.save();
      ctx.shadowColor = 'rgba(0,12,40,0.5)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
      path(1.0, 0, 0);
      ctx.lineWidth = r * 0.3; ctx.strokeStyle = css(COLORS.outline); ctx.stroke();
      ctx.restore();
      path(1.0, 0, 0);
      var g = ctx.createLinearGradient(0, cy - r, 0, cy + r);
      if (filled) { g.addColorStop(0, '#fff3a6'); g.addColorStop(0.45, '#ffd23f'); g.addColorStop(1, '#f39a12'); }
      else { g.addColorStop(0, '#5a77a3'); g.addColorStop(1, '#2c4570'); }
      ctx.fillStyle = g; ctx.fill();
      if (filled) {
        path(0.55, -r * 0.08, -r * 0.12);
        ctx.fillStyle = 'rgba(255,255,230,0.55)'; ctx.fill();
        sparkle(ctx, cx - r * 0.3, cy - r * 0.32, r * 0.18, 0.95);
      }
    });
    // wrapped so callers can tween its scale (0 -> 1) without undoing the 2x texture downscale
    return scene.add.container(x, y, [scene.add.image(0, 0, key).setScale(1 / RES)]);
  }

  // screen vignette, added on a UI layer so camera zoom never moves it
  function vignette(scene, alpha) {
    var key = paint(scene, 'vignette', 480, 270, function (ctx, w, h) {
      var g = ctx.createRadialGradient(w / 2, h * 0.45, h * 0.35, w / 2, h / 2, w * 0.62);
      g.addColorStop(0, 'rgba(2,14,44,0)');
      g.addColorStop(1, 'rgba(2,14,44,0.85)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    return scene.add.image(960, 540, key).setDisplaySize(1920, 1080).setAlpha(alpha == null ? 0.5 : alpha);
  }

  /* Split a scene into a zoomable world camera and a fixed UI camera.
     Call markWorld() after building the world, then build the UI, then finishLayers(). */
  function layers(scene) {
    var worldCount = 0;
    return {
      markWorld: function () { worldCount = scene.children.list.length; },
      finish: function () {
        var all = scene.children.list.slice();
        var world = all.slice(0, worldCount), ui = all.slice(worldCount);
        var uiCam = scene.cameras.add(0, 0, 1920, 1080);
        uiCam.ignore(world);
        scene.cameras.main.ignore(ui);
        return uiCam;
      }
    };
  }

  ICR.UI = {
    FONT: FONT, COLORS: COLORS, RES: RES, layers: layers, text: text, button: button, iconButton: iconButton,
    panel: panel, panelSkin: panelSkin, star: star, vignette: vignette, paint: paint, lighten: lighten, darken: darken
  };
})(window.ICR);
