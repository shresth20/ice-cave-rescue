/*
 * Geometry of a level: walks the outer outline of the ice blocks clockwise.
 * Grid coords: x = column, y = metres UP from the base line (y-up).
 * Clockwise in y-up coords means the ice is always on the climber's right-hand side.
 * Start = bottom-left corner of column 0, first move is UP the left wall.
 * Number of unit edges on the loop = perimeter (one hook per edge).
 */
window.ICR = window.ICR || {};

(function (ICR) {
  function key(x, y) { return x + ',' + y; }

  function build(cols) {
    var filled = {};
    var maxH = 0;
    cols.forEach(function (c, x) {
      for (var y = c[0]; y < c[1]; y++) filled[key(x, y)] = true;
      maxH = Math.max(maxH, c[1]);
    });
    var has = function (x, y) { return !!filled[key(x, y)]; };

    var out = {};
    var cells = [];
    function add(ax, ay, bx, by, dir) { out[key(ax, ay)] = { a: { x: ax, y: ay }, b: { x: bx, y: by }, dir: dir }; }
    cols.forEach(function (c, x) {
      for (var y = c[0]; y < c[1]; y++) {
        cells.push({ x: x, y: y });
        if (!has(x, y + 1)) add(x, y + 1, x + 1, y + 1, 'right');
        if (!has(x, y - 1)) add(x + 1, y, x, y, 'left');
        if (!has(x - 1, y)) add(x, y, x, y + 1, 'up');
        if (!has(x + 1, y)) add(x + 1, y + 1, x + 1, y, 'down');
      }
    });

    var start = { x: 0, y: cols[0][0] };
    var edges = [];
    var cur = out[key(start.x, start.y)];
    var guard = 0;
    while (cur && guard++ < 1000) {
      edges.push(cur);
      if (cur.b.x === start.x && cur.b.y === start.y) break;
      cur = out[key(cur.b.x, cur.b.y)];
    }
    return { cells: cells, edges: edges, perimeter: edges.length, width: cols.length, height: maxH };
  }

  // consecutive edges with the same direction = one straight side
  function runs(edges) {
    var res = [];
    edges.forEach(function (e, i) {
      var last = res[res.length - 1];
      if (last && last.dir === e.dir) last.len++;
      else res.push({ dir: e.dir, start: i, len: 1 });
    });
    // the loop may start mid-side: merge last run into first if same direction
    if (res.length > 1 && res[0].dir === res[res.length - 1].dir) {
      var tail = res.pop();
      res[0].start = tail.start;
      res[0].len += tail.len;
      res.push(res.shift());
    }
    return res;
  }

  var DIR = {
    up: { x: 0, y: -1 }, right: { x: 1, y: 0 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }
  };

  // outward normal in screen coords (y down) for a clockwise walk
  function normal(dir) {
    var d = DIR[dir];
    return { x: d.y, y: -d.x };
  }

  ICR.Outline = { build: build, runs: runs, DIR: DIR, normal: normal };
})(window.ICR);
