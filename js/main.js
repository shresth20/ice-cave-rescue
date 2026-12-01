/* Entry point: Phaser config. Design size 1920x1080, scaled to fit any screen. */
window.ICR = window.ICR || {};

(function (ICR) {
  ICR.bus = new Phaser.Events.EventEmitter();

  // optional test hook: index.html?level=3 jumps straight into a level
  var q = new URLSearchParams(window.location.search);
  if (q.get('level')) {
    window.ICR_DEBUG = { start: 'Game', data: { level: Math.max(0, Number(q.get('level')) - 1), skipIntro: q.get('intro') === '0' } };
  }

  ICR.game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'game',
    width: 1920,
    height: 1080,
    backgroundColor: '#04142e',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, roundPixels: false, powerPreference: 'high-performance' },
    input: { activePointers: 2 },
    scene: [ICR.BootScene, ICR.TitleScene, ICR.LevelSelectScene, ICR.GameScene, ICR.HudScene]
  });
})(window.ICR);
