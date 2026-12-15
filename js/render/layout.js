/*
 * Сюжетный граф — раскладка графа (упрощённый алгоритм Сугиямы с переносом строк)
 * и ортогональная маршрутизация дуг.
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 *
 * Шаги раскладки:
 *  1) поиск в глубину помечает «обратные» дуги (замыкающие циклы);
 *  2) остальные дуги образуют DAG, вершинам назначаются слои (длиннейший путь);
 *  3) порядок вершин внутри слоя улучшается эвристикой барицентров;
 *  4) слои-столбцы раскладываются по строкам так, чтобы граф помещался на экран;
 *  5) дуги между соседними столбцами строки рисуются плавными кривыми,
 *     остальные — ортогональными путями по свободным коридорам (A* по сетке).
 */
(function (global) {
  'use strict';

  var root = (global.SG = global.SG || {});

  var NODE_W = 188;
  var NODE_H = 64;
  var GAP_X = 100;
  var GAP_Y = 40;
  var ROW_GAP = 64;
  var PAD_L = 56;
  var PAD_R = 56;
  var PAD_T = 52;
  var PAD_B = 52;
  var LOOP_H = 36;

  var CELL = 8;
  var MARGIN = 4;
  var CORNER_R = 10;

  function edgeKey(from, to) {
    return from + '->' + to;
  }

  function fmt(n) {
    return Math.round(n * 10) / 10;
  }

  function makeMaps(graph) {
    var out = Object.create(null);
    var inMap = Object.create(null);
    graph.nodes.forEach(function (n) {
      out[n.id] = [];
      inMap[n.id] = [];
    });
    graph.edges.forEach(function (e) {
      if (out[e.from] && out[e.to]) {
        out[e.from].push(e);
        inMap[e.to].push(e);
      }
    });
    return { out: out, inMap: inMap };
  }

  /* ------------------------------------------------------------------ */
  /* 1. Разрыв циклов: DFS-разметка обратных дуг                          */
  /* ------------------------------------------------------------------ */

  function findBackEdges(graph) {
    var maps = makeMaps(graph);
    var color = Object.create(null); // 1 — в стеке, 2 — завершена
    var back = Object.create(null);

    // Сначала вершины без входящих дуг — так «обратными» станут именно дуги,
    // замыкающие цикл, а не начало истории.
    var starts = [];
    graph.nodes.forEach(function (n) {
      if (maps.inMap[n.id].length === 0) starts.push(n.id);
    });
    graph.nodes.forEach(function (n) {
      if (maps.inMap[n.id].length > 0) starts.push(n.id);
    });

    for (var s = 0; s < starts.length; s++) {
      var start = starts[s];
      if (color[start]) continue;
      var stack = [{ u: start, i: 0 }];
      color[start] = 1;
      while (stack.length) {
        var frame = stack[stack.length - 1];
        var list = maps.out[frame.u];
        if (frame.i >= list.length) {
          color[frame.u] = 2;
          stack.pop();
          continue;
        }
        var e = list[frame.i++];
        var v = e.to;
        if (e.from === e.to) {
          back[edgeKey(e.from, e.to)] = true;
          continue;
        }
        if (color[v] === 1) {
          back[edgeKey(e.from, e.to)] = true;
        } else if (!color[v]) {
          color[v] = 1;
          stack.push({ u: v, i: 0 });
        }
      }
    }
    return back;
  }

  /* ------------------------------------------------------------------ */
  /* 2. Слои                                                             */
  /* ------------------------------------------------------------------ */

  function assignLayers(graph, back) {
    var layer = Object.create(null);
    var indeg = Object.create(null);
    var fwd = Object.create(null);
    graph.nodes.forEach(function (n) {
      layer[n.id] = 0;
      indeg[n.id] = 0;
      fwd[n.id] = [];
    });
    graph.edges.forEach(function (e) {
      if (back[edgeKey(e.from, e.to)]) return;
      if (!fwd[e.from]) return;
      fwd[e.from].push(e.to);
      indeg[e.to] += 1;
    });

    var queue = [];
    graph.nodes.forEach(function (n) {
      if (indeg[n.id] === 0) queue.push(n.id);
    });
    var head = 0;
    while (head < queue.length) {
      var u = queue[head++];
      var nexts = fwd[u];
      for (var i = 0; i < nexts.length; i++) {
        var v = nexts[i];
        if (layer[u] + 1 > layer[v]) layer[v] = layer[u] + 1;
        indeg[v] -= 1;
        if (indeg[v] === 0) queue.push(v);
      }
    }
    var maxLayer = 0;
    graph.nodes.forEach(function (n) {
      if (layer[n.id] > maxLayer) maxLayer = layer[n.id];
    });
    return { layer: layer, fwd: fwd, maxLayer: maxLayer };
  }

  function buildLayers(graph, layer, maxLayer) {
    var layers = [];
    for (var i = 0; i <= maxLayer; i++) layers.push([]);
    graph.nodes.forEach(function (n) {
      layers[layer[n.id]].push(n.id);
    });
    return layers;
  }

  /* ------------------------------------------------------------------ */
  /* 3. Порядок вершин в слоях (барицентры)                              */
  /* ------------------------------------------------------------------ */

  function orderLayers(layers, graph) {
    var pos = Object.create(null);
    function updatePos() {
      layers.forEach(function (col, ci) {
        col.forEach(function (id, i) { pos[id] = { col: ci, idx: i }; });
      });
    }
    updatePos();

    var preds = Object.create(null);
    var succs = Object.create(null);
    graph.nodes.forEach(function (n) {
      preds[n.id] = [];
      succs[n.id] = [];
    });
    graph.edges.forEach(function (e) {
      if (e.from === e.to) return;
      if (succs[e.from]) succs[e.from].push(e.to);
      if (preds[e.to]) preds[e.to].push(e.from);
    });

    function sortByBarycenter(col, dir) {
      var scored = col.map(function (id, i) {
        var neighbors = dir === 'up' ? preds[id] : succs[id];
        var sum = 0;
        var cnt = 0;
        neighbors.forEach(function (v) {
          var p = pos[v];
          if (p && p.col !== pos[id].col) {
            sum += p.idx;
            cnt += 1;
          }
        });
        return { id: id, score: cnt ? sum / cnt : i, idx: i };
      });
      scored.sort(function (a, b) {
        if (a.score !== b.score) return a.score - b.score;
        return a.idx - b.idx;
      });
      return scored.map(function (s) { return s.id; });
    }

    for (var iter = 0; iter < 6; iter++) {
      for (var ci = 1; ci < layers.length; ci++) {
        layers[ci] = sortByBarycenter(layers[ci], 'up');
        updatePos();
      }
      for (var cj = layers.length - 2; cj >= 0; cj--) {
        layers[cj] = sortByBarycenter(layers[cj], 'down');
        updatePos();
      }
    }
    return layers;
  }

  /* ------------------------------------------------------------------ */
  /* 4. Выбор числа столбцов (перенос строк)                             */
  /* ------------------------------------------------------------------ */

  function columnHeight(count) {
    return count * NODE_H + Math.max(0, count - 1) * GAP_Y;
  }

  /**
   * Оценивает размеры графа при данном числе столбцов C и возвращает
   * { C, rows, width, height, rowContent }.
   */
  function measureColumns(layers, C) {
    var L = layers.length;
    var R = Math.ceil(L / C);
    var stepX = NODE_W + GAP_X;
    var rows = [];
    var y = PAD_T;
    var maxCols = 0;
    for (var r = 0; r < R; r++) {
      var content = NODE_H;
      var cols = Math.min(C, L - r * C);
      if (cols > maxCols) maxCols = cols;
      for (var k = 0; k < cols; k++) {
        var h = columnHeight(layers[r * C + k].length);
        if (h > content) content = h;
      }
      rows.push({ top: y, content: content });
      y += content + (r < R - 1 ? ROW_GAP : 0);
    }
    var height = y + PAD_B;
    var width = PAD_L + maxCols * stepX - GAP_X + PAD_R;
    return { C: C, R: R, rows: rows, width: width, height: height, maxCols: maxCols };
  }

  function chooseColumns(layers, viewW, viewH) {
    var L = layers.length;
    var best = null;
    var maxC = Math.min(L, 8);
    for (var C = 1; C <= maxC; C++) {
      var m = measureColumns(layers, C);
      var score = Math.min(viewW / m.width, viewH / m.height, 1.15);
      // Небольшой штраф за лишние строки при почти равном счёте.
      var adjusted = score - m.R * 0.002;
      if (!best || adjusted > best.adjusted) {
        best = { C: C, measure: m, adjusted: adjusted, score: score };
      }
    }
    return best;
  }

  /* ------------------------------------------------------------------ */
  /* 5. Маршрутизатор дуг (A* по сетке свободных клеток)                  */
  /* ------------------------------------------------------------------ */

  function MinHeap() {
    this.keys = [];
    this.vals = [];
  }
  MinHeap.prototype.push = function (key, val) {
    var keys = this.keys, vals = this.vals;
    var i = keys.length;
    keys.push(key); vals.push(val);
    while (i > 0) {
      var p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p]; vals[i] = vals[p];
      i = p;
    }
    keys[i] = key; vals[i] = val;
  };
  MinHeap.prototype.pop = function () {
    var keys = this.keys, vals = this.vals;
    if (!keys.length) return null;
    var topK = keys[0], topV = vals[0];
    var lastK = keys.pop(), lastV = vals.pop();
    var n = keys.length;
    if (n > 0) {
      var i = 0;
      while (true) {
        var l = i * 2 + 1, r = l + 1, m = i;
        if (l < n && keys[l] < lastK) m = l;
        if (r < n && keys[r] < (m === i ? lastK : keys[m])) m = r;
        if (m === i) break;
        keys[i] = keys[m]; vals[i] = vals[m];
        i = m;
      }
      keys[i] = lastK; vals[i] = lastV;
    }
    return { key: topK, val: topV };
  };

  // Направления: 0 — вправо, 1 — вниз, 2 — влево, 3 — вверх.
  var DX = [1, 0, -1, 0];
  var DY = [0, 1, 0, -1];

  function buildRouter(layout) {
    var GW = Math.max(4, Math.ceil(layout.width / CELL));
    var GH = Math.max(4, Math.ceil(layout.height / CELL));
    var blocked = new Uint8Array(GW * GH);

    layout.nodes.forEach(function (nd) {
      var x0 = nd.x - nd.w / 2 - MARGIN;
      var x1 = nd.x + nd.w / 2 + MARGIN;
      var y0 = nd.y - nd.h / 2 - MARGIN;
      var y1 = nd.y + nd.h / 2 + MARGIN;
      var i0 = Math.max(0, Math.floor(x0 / CELL));
      var i1 = Math.min(GW - 1, Math.floor(x1 / CELL));
      var j0 = Math.max(0, Math.floor(y0 / CELL));
      var j1 = Math.min(GH - 1, Math.floor(y1 / CELL));
      for (var j = j0; j <= j1; j++) {
        for (var i = i0; i <= i1; i++) blocked[j * GW + i] = 1;
      }
    });

    this.GW = GW;
    this.GH = GH;
    this.blocked = blocked;
    this.layout = layout;
  }

  buildRouter.prototype.free = function (i, j) {
    return i >= 0 && j >= 0 && i < this.GW && j < this.GH && !this.blocked[j * this.GW + i];
  };

  /**
   * Порты вершины: клетка, ближайшая к каждой грани, и точка на грани.
   * dir — направление выхода из вершины, inDir — направление входа в неё.
   */
  buildRouter.prototype.ports = function (nd) {
    var out = [];
    var left = nd.x - nd.w / 2, right = nd.x + nd.w / 2;
    var top = nd.y - nd.h / 2, bottom = nd.y + nd.h / 2;

    // Вправо
    var j = Math.floor(nd.y / CELL);
    for (var i = Math.floor(right / CELL); i < this.GW; i++) {
      if (this.free(i, j)) {
        if (i * CELL - right > 2) {
          out.push({ dir: 0, inDir: 2, ci: i, cj: j, fx: right, fy: j * CELL + CELL / 2, outCost: 0, inCost: 0 });
        }
        break;
      }
    }
    // Влево
    for (var i2 = Math.floor(left / CELL); i2 >= 0; i2--) {
      if (this.free(i2, j)) {
        if (left - (i2 * CELL + CELL) > 2) {
          out.push({ dir: 2, inDir: 0, ci: i2, cj: j, fx: left, fy: j * CELL + CELL / 2, outCost: 0, inCost: 0 });
        }
        break;
      }
    }
    // Вверх
    var i3 = Math.floor(nd.x / CELL);
    for (var j3 = Math.floor(top / CELL); j3 >= 0; j3--) {
      if (this.free(i3, j3)) {
        if (top - (j3 * CELL + CELL) > 2) {
          out.push({ dir: 3, inDir: 1, ci: i3, cj: j3, fx: i3 * CELL + CELL / 2, fy: top, outCost: 6, inCost: 0 });
        }
        break;
      }
    }
    // Вниз
    for (var j4 = Math.floor(bottom / CELL); j4 < this.GH; j4++) {
      if (this.free(i3, j4)) {
        if (j4 * CELL - bottom > 2) {
          out.push({ dir: 1, inDir: 3, ci: i3, cj: j4, fx: i3 * CELL + CELL / 2, fy: bottom, outCost: 6, inCost: 6 });
        }
        break;
      }
    }
    return out;
  };

  /**
   * Ищет кратчайший ортогональный путь между вершинами u и v.
   * Возвращает массив точек (ломаная) или null.
   */
  buildRouter.prototype.route = function (u, v) {
    if (!u || !v) return null;
    var portsU = this.ports(u);
    var portsV = this.ports(v);
    if (!portsU.length || !portsV.length) return null;

    var GW = this.GW, GH = this.GH;
    var nCells = GW * GH;
    var dist = new Float64Array(nCells * 4);
    var prev = new Int32Array(nCells * 4);
    for (var z = 0; z < dist.length; z++) { dist[z] = Infinity; prev[z] = -1; }

    var targetByCell = Object.create(null);
    var pv;
    for (pv = 0; pv < portsV.length; pv++) {
      var key = portsV[pv].cj * GW + portsV[pv].ci;
      if (!targetByCell[key]) targetByCell[key] = [];
      targetByCell[key].push(portsV[pv]);
    }

    var heap = new MinHeap();
    var pu;
    for (pu = 0; pu < portsU.length; pu++) {
      var p = portsU[pu];
      var s = ((p.cj * GW + p.ci) * 4) + p.dir;
      if (p.outCost < dist[s]) {
        dist[s] = p.outCost;
        heap.push(p.outCost, s);
      }
    }

    var STRAIGHT = 10, TURN = 14;
    var bestGoal = -1, bestCost = Infinity, bestPort = null;

    while (heap.keys.length) {
      var top = heap.pop();
      var cost = top.key, state = top.val;
      if (cost > dist[state]) continue;
      if (cost >= bestCost) break;

      var dir = state & 3;
      var cell = state >> 2;
      var ci = cell % GW, cj = (cell - ci) / GW;

      // Проверяем, не достигли ли порта назначения.
      var targets = targetByCell[cell];
      if (targets) {
        for (var t = 0; t < targets.length; t++) {
          var q = targets[t];
          var extra = q.inCost + (dir === q.inDir ? 0 : TURN);
          if (cost + extra < bestCost) {
            bestCost = cost + extra;
            bestGoal = state;
            bestPort = q;
          }
        }
      }

      // Шаг вперёд
      var ni = ci + DX[dir], nj = cj + DY[dir];
      if (this.free(ni, nj)) {
        var ns = ((nj * GW + ni) * 4) + dir;
        var nc = cost + STRAIGHT;
        if (nc < dist[ns]) {
          dist[ns] = nc;
          prev[ns] = state;
          heap.push(nc, ns);
        }
      }
      // Повороты на месте
      for (var d2 = 0; d2 < 4; d2++) {
        if (d2 === dir) continue;
        if (d2 === (dir + 2) % 4) continue; // разворот на 180° запрещён
        var ts = (cell * 4) + d2;
        var tc = cost + TURN;
        if (tc < dist[ts]) {
          dist[ts] = tc;
          prev[ts] = state;
          heap.push(tc, ts);
        }
      }
    }

    if (bestGoal < 0) return null;

    // Восстанавливаем путь по состояниям.
    var states = [];
    var cur = bestGoal;
    while (cur !== -1) {
      states.push(cur);
      cur = prev[cur];
    }
    states.reverse();

    // Определяем стартовый порт (первое состояние принадлежит одному из портов u).
    var firstState = states[0];
    var firstCell = firstState >> 2;
    var startPort = null;
    for (pu = 0; pu < portsU.length; pu++) {
      if (portsU[pu].cj * GW + portsU[pu].ci === firstCell) {
        startPort = portsU[pu];
        break;
      }
    }
    if (!startPort) return null;

    var pts = [{ x: startPort.fx, y: startPort.fy }];
    var lastCell = -1;
    for (var sIdx = 0; sIdx < states.length; sIdx++) {
      var c = states[sIdx] >> 2;
      if (c === lastCell) continue;
      lastCell = c;
      var x = c % GW, y2 = (c - x) / GW;
      pts.push({ x: x * CELL + CELL / 2, y: y2 * CELL + CELL / 2 });
    }
    pts.push({ x: bestPort.fx, y: bestPort.fy });

    return simplifyPoints(pts);
  };

  function simplifyPoints(pts) {
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (out.length) {
        var last = out[out.length - 1];
        if (Math.abs(p.x - last.x) < 0.01 && Math.abs(p.y - last.y) < 0.01) continue;
      }
      if (out.length >= 2) {
        var prev = out[out.length - 2];
        var last2 = out[out.length - 1];
        var sameX = Math.abs(prev.x - last2.x) < 0.01 && Math.abs(last2.x - p.x) < 0.01;
        var sameY = Math.abs(prev.y - last2.y) < 0.01 && Math.abs(last2.y - p.y) < 0.01;
        if (sameX || sameY) {
          out[out.length - 1] = p;
          continue;
        }
      }
      out.push(p);
    }
    return out;
  }

  /**
   * Строит SVG-путь из ломаной со скруглёнными углами.
   */
  function pathFromPolyline(pts, radius) {
    if (!pts || pts.length < 2) return '';
    if (pts.length === 2) {
      return 'M ' + fmt(pts[0].x) + ' ' + fmt(pts[0].y) + ' L ' + fmt(pts[1].x) + ' ' + fmt(pts[1].y);
    }
    var r = radius === undefined ? CORNER_R : radius;
    var d = 'M ' + fmt(pts[0].x) + ' ' + fmt(pts[0].y);
    for (var i = 1; i < pts.length - 1; i++) {
      var a = pts[i - 1], b = pts[i], c = pts[i + 1];
      var lenAB = Math.hypot(b.x - a.x, b.y - a.y);
      var lenBC = Math.hypot(c.x - b.x, c.y - b.y);
      var rr = Math.min(r, lenAB / 2, lenBC / 2);
      if (rr < 0.5) {
        d += ' L ' + fmt(b.x) + ' ' + fmt(b.y);
        continue;
      }
      var p1x = b.x + (a.x - b.x) / lenAB * rr;
      var p1y = b.y + (a.y - b.y) / lenAB * rr;
      var p2x = b.x + (c.x - b.x) / lenBC * rr;
      var p2y = b.y + (c.y - b.y) / lenBC * rr;
      d += ' L ' + fmt(p1x) + ' ' + fmt(p1y) +
        ' Q ' + fmt(b.x) + ' ' + fmt(b.y) + ' ' + fmt(p2x) + ' ' + fmt(p2y);
    }
    var last = pts[pts.length - 1];
    d += ' L ' + fmt(last.x) + ' ' + fmt(last.y);
    return d;
  }

  /**
   * Подпись дуги: середины самого длинного сегмента ломаной и запасные
   * позиции (над/под/сбоку), из которых потом выбирается непересекающаяся.
   */
  function labelsFromPolyline(pts) {
    var best = null, bestLen = -1;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i];
      var len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > bestLen) {
        bestLen = len;
        best = { a: a, b: b };
      }
    }
    if (!best) return [{ x: pts[0].x, y: pts[0].y - 8, anchor: 'middle' }];
    var mx = (best.a.x + best.b.x) / 2;
    var my = (best.a.y + best.b.y) / 2;
    var horizontal = Math.abs(best.b.y - best.a.y) < 0.01;
    if (horizontal) {
      return [
        { x: mx, y: my - 7, anchor: 'middle' },
        { x: mx, y: my + 14, anchor: 'middle' },
        { x: best.a.x + (best.b.x - best.a.x) * 0.3, y: my - 7, anchor: 'middle' },
        { x: best.a.x + (best.b.x - best.a.x) * 0.7, y: my - 7, anchor: 'middle' },
        { x: mx, y: my - 19, anchor: 'middle' }
      ];
    }
    return [
      { x: mx + 8, y: my + 4, anchor: 'start' },
      { x: mx - 8, y: my + 4, anchor: 'end' },
      { x: mx + 8, y: my + 4, anchor: 'start' }
    ];
  }

  /* ------------------------------------------------------------------ */
  /* Геометрия кривых (для соседних столбцов и петель)                    */
  /* ------------------------------------------------------------------ */

  function bezierPoint(p0, p1, p2, p3, t) {
    var mt = 1 - t;
    return {
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y
    };
  }

  function sideCurve(u, v, w, h) {
    var ax = u.x + w / 2;
    var ay = u.y;
    var bx = v.x - w / 2 - 3;
    var by = v.y;
    if (bx < ax + 12) bx = ax + 12;
    var dx = bx - ax;
    var bend = Math.max(22, dx * 0.42);
    var q0 = { x: ax, y: ay };
    var q1 = { x: ax + bend, y: ay };
    var q2 = { x: bx - bend, y: by };
    var q3 = { x: bx, y: by };
    var d = 'M ' + fmt(q0.x) + ' ' + fmt(q0.y) +
      ' C ' + fmt(q1.x) + ' ' + fmt(q1.y) + ', ' + fmt(q2.x) + ' ' + fmt(q2.y) + ', ' + fmt(q3.x) + ' ' + fmt(q3.y);
    var mid = bezierPoint(q0, q1, q2, q3, 0.5);
    return {
      d: d,
      labels: [
        { x: mid.x, y: mid.y - 7, anchor: 'middle' },
        { x: mid.x, y: mid.y + 16, anchor: 'middle' },
        { x: mid.x - 4, y: mid.y - 21, anchor: 'middle' },
        { x: mid.x + 4, y: mid.y + 30, anchor: 'middle' }
      ]
    };
  }

  function loopPath(nd, w, h, layout) {
    // Петля над вершиной, если там свободно; иначе — справа от вершины.
    var top = nd.y - h / 2;
    var box = {
      x0: nd.x - 44, x1: nd.x + 44,
      y0: top - LOOP_H - 6, y1: top - 2
    };
    var blockedAbove = layout.nodes.some(function (other) {
      if (other.id === nd.id) return false;
      return other.x + other.w / 2 > box.x0 && other.x - other.w / 2 < box.x1 &&
        other.y + other.h / 2 > box.y0 && other.y - other.h / 2 < box.y1;
    });
    if (!blockedAbove) {
      var sx = nd.x + 24, ex = nd.x - 24;
      var p0 = { x: sx, y: top };
      var p1 = { x: sx + 26, y: top - LOOP_H };
      var p2 = { x: ex - 26, y: top - LOOP_H };
      var p3 = { x: ex, y: top - 2 };
      var d = 'M ' + fmt(p0.x) + ' ' + fmt(p0.y) +
        ' C ' + fmt(p1.x) + ' ' + fmt(p1.y) + ', ' + fmt(p2.x) + ' ' + fmt(p2.y) + ', ' + fmt(p3.x) + ' ' + fmt(p3.y);
      return {
        d: d,
        labels: [
          { x: nd.x, y: top - LOOP_H + 4, anchor: 'middle' },
          { x: nd.x - 34, y: top - LOOP_H + 4, anchor: 'middle' },
          { x: nd.x + 34, y: top - LOOP_H + 4, anchor: 'middle' },
          { x: nd.x, y: top - LOOP_H - 6, anchor: 'middle' }
        ]
      };
    }
    // Петля-«D» справа от вершины.
    var right = nd.x + w / 2;
    var q0 = { x: right, y: nd.y - 14 };
    var c1 = { x: right + 30, y: nd.y - 14 };
    var c2 = { x: right + 30, y: nd.y + 14 };
    var q3 = { x: right, y: nd.y + 14 };
    var d2 = 'M ' + fmt(q0.x) + ' ' + fmt(q0.y) +
      ' C ' + fmt(c1.x) + ' ' + fmt(c1.y) + ', ' + fmt(c2.x) + ' ' + fmt(c2.y) + ', ' + fmt(q3.x) + ' ' + fmt(q3.y);
    return {
      d: d2,
      labels: [
        { x: right + 34, y: nd.y + 4, anchor: 'start' },
        { x: right + 34, y: nd.y - 18, anchor: 'start' }
      ]
    };
  }

  /* ------------------------------------------------------------------ */
  /* Маршрутизация всех дуг                                              */
  /* ------------------------------------------------------------------ */

  function routeAllEdges(layout, router) {
    var w = layout.nodeW;
    var h = layout.nodeH;
    var byId = layout.byId;

    layout.edges.forEach(function (ed) {
      var u = byId[ed.from];
      var v = byId[ed.to];
      ed._labels = null;
      if (!u || !v) {
        ed.d = '';
        ed.lx = 0;
        ed.ly = 0;
        ed.la = 'middle';
        return;
      }

      if (ed.from === ed.to) {
        var lp = loopPath(u, w, h, layout);
        ed.d = lp.d;
        ed._labels = lp.labels;
        ed.routed = 'loop';
        return;
      }

      // Соседние столбцы одной строки — плавная S-кривая в свободном промежутке.
      if (u.row === v.row && v.col === u.col + 1) {
        var sc = sideCurve(u, v, w, h);
        ed.d = sc.d;
        ed._labels = sc.labels;
        ed.routed = 'curve';
        return;
      }

      // Всё остальное — ортогональный путь по свободным коридорам.
      var pts = router ? router.route(u, v) : null;
      if (pts && pts.length >= 2) {
        ed.d = pathFromPolyline(pts);
        ed._labels = labelsFromPolyline(pts);
        ed.routed = 'grid';
        return;
      }

      // Резервный вариант — кривая от правой грани к левой.
      var fb = sideCurve(u, v, w, h);
      ed.d = fb.d;
      ed._labels = fb.labels;
      ed.routed = 'fallback';
    });

    placeLabels(layout);
    return layout;
  }

  /**
   * Выбирает для подписи каждой дуги первую позицию, которая не попадает
   * на карточку сцены и на уже размещённые подписи.
   */
  function placeLabels(layout) {
    var placed = [];
    var nodeBoxes = layout.nodes.map(function (nd) {
      return {
        x0: nd.x - nd.w / 2 - 2, x1: nd.x + nd.w / 2 + 2,
        y0: nd.y - nd.h / 2 - 2, y1: nd.y + nd.h / 2 + 2
      };
    });

    function boxOf(label, cand) {
      var w = Math.max(14, label.length * 5.4);
      var x0 = cand.anchor === 'start' ? cand.x : (cand.anchor === 'end' ? cand.x - w : cand.x - w / 2);
      return { x0: x0, y0: cand.y - 9, x1: x0 + w, y1: cand.y + 2 };
    }
    function intersects(a, b) {
      return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
    }
    function collides(box) {
      for (var i = 0; i < nodeBoxes.length; i++) if (intersects(box, nodeBoxes[i])) return true;
      for (var j = 0; j < placed.length; j++) if (intersects(box, placed[j])) return true;
      return false;
    }

    // Сначала подписи петель и кривых (у них меньше свободы), потом остальные.
    var order = layout.edges.slice().sort(function (a, b) {
      var rank = function (ed) { return ed.routed === 'loop' ? 0 : (ed.routed === 'curve' ? 1 : 2); };
      return rank(a) - rank(b);
    });

    // Если все базовые позиции заняты, пробуем сдвиги вверх/вниз вокруг первой.
    function extraCandidates(base) {
      var out = [];
      var shifts = [-24, 24, -36, 36, -48, 12, -12];
      for (var i = 0; i < shifts.length; i++) {
        out.push({ x: base.x, y: base.y + shifts[i], anchor: base.anchor });
      }
      return out;
    }

    order.forEach(function (ed) {
      var base = ed._labels && ed._labels.length ? ed._labels : [{ x: 0, y: 0, anchor: 'middle' }];
      var cands = base.concat(extraCandidates(base[0]));
      var chosen = cands[0];
      var chosenBox = boxOf(ed.label || '', chosen);
      for (var i = 0; i < cands.length; i++) {
        var box = boxOf(ed.label || '', cands[i]);
        if (!collides(box)) {
          chosen = cands[i];
          chosenBox = box;
          break;
        }
      }
      ed.lx = chosen.x;
      ed.ly = chosen.y;
      ed.la = chosen.anchor;
      if (ed.label) placed.push(chosenBox);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Основная функция раскладки                                          */
  /* ------------------------------------------------------------------ */

  function compute(graph, options) {
    options = options || {};
    var nodeW = options.nodeW || NODE_W;
    var nodeH = options.nodeH || NODE_H;
    var viewW = options.viewportW || 1120;
    var viewH = options.viewportH || 620;

    var layout = {
      nodeW: nodeW,
      nodeH: nodeH,
      nodes: [],
      byId: Object.create(null),
      edges: [],
      width: 0,
      height: 0,
      layers: [],
      columnsPerRow: 0,
      router: null
    };

    if (!graph || graph.nodes.length === 0) {
      layout.width = 640;
      layout.height = 320;
      return layout;
    }

    var back = findBackEdges(graph);
    var assigned = assignLayers(graph, back);
    var layers = buildLayers(graph, assigned.layer, assigned.maxLayer);
    layers = orderLayers(layers, graph);
    layout.layers = layers;

    var choice = chooseColumns(layers, viewW, viewH);
    var C = choice.C;
    var measure = choice.measure;
    var stepX = nodeW + GAP_X;
    var rowStride = nodeH + GAP_Y;

    layout.columnsPerRow = C;
    layout.width = measure.width;
    layout.height = measure.height;

    layers.forEach(function (col, li) {
      var row = Math.floor(li / C);
      var k = li % C;
      var rowInfo = measure.rows[row];
      var colH = columnHeight(col.length);
      var top = rowInfo.top + (rowInfo.content - colH) / 2;
      col.forEach(function (id, idxInCol) {
        var node = {
          id: id,
          x: PAD_L + nodeW / 2 + k * stepX,
          y: top + nodeH / 2 + idxInCol * rowStride,
          w: nodeW,
          h: nodeH,
          layer: li,
          row: row,
          col: k
        };
        layout.nodes.push(node);
        layout.byId[node.id] = node;
      });
    });

    layout.edges = graph.edges.map(function (e) {
      return {
        key: edgeKey(e.from, e.to),
        from: e.from,
        to: e.to,
        kind: e.kind,
        label: e.label || '',
        isBack: !!back[edgeKey(e.from, e.to)],
        isLoop: e.from === e.to,
        d: '',
        lx: 0,
        ly: 0,
        la: 'middle',
        routed: ''
      };
    });

    layout.router = new buildRouter(layout);
    routeAllEdges(layout, layout.router);
    return layout;
  }

  /**
   * Пересчитывает пути дуг по текущим координатам вершин.
   * Если передан draggedId — для дуг перетаскиваемой вершины рисуются
   * быстрые кривые (полная перемаршрутизация выполняется при отпускании).
   */
  function refreshEdges(layout, draggedId) {
    if (draggedId && layout.byId[draggedId]) {
      var w = layout.nodeW;
      var h = layout.nodeH;
      layout.edges.forEach(function (ed) {
        if (ed.from !== draggedId && ed.to !== draggedId) return;
        var u = layout.byId[ed.from];
        var v = layout.byId[ed.to];
        if (!u || !v) return;
        if (ed.from === ed.to) {
          var lp = loopPath(u, w, h, layout);
          ed.d = lp.d;
          ed.lx = lp.labels[0].x;
          ed.ly = lp.labels[0].y;
          ed.la = lp.labels[0].anchor;
          ed.routed = 'loop';
          return;
        }
        var sc = sideCurve(u, v, w, h);
        ed.d = sc.d;
        ed.lx = sc.labels[0].x;
        ed.ly = sc.labels[0].y;
        ed.la = sc.labels[0].anchor;
        ed.routed = 'curve';
      });
      return layout;
    }

    layout.router = new buildRouter(layout);
    routeAllEdges(layout, layout.router);
    return layout;
  }

  root.Layout = {
    NODE_W: NODE_W,
    NODE_H: NODE_H,
    compute: compute,
    refreshEdges: refreshEdges,
    findBackEdges: findBackEdges,
    edgeKey: edgeKey,
    pathFromPolyline: pathFromPolyline,
    simplifyPoints: simplifyPoints
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.Layout;
  }
})(typeof window !== 'undefined' ? window : globalThis);
