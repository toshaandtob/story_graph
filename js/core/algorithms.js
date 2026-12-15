/*
 * Сюжетный граф — алгоритмы теории графов над сюжетным графом.
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 *
 * Все алгоритмы возвращают простые структуры данных и работают как в браузере,
 * так и в Node.js (для автотестов).
 */
(function (global) {
  'use strict';

  var root = (global.SG = global.SG || {});

  function indexMap(graph) {
    var map = Object.create(null);
    graph.nodes.forEach(function (n, i) { map[n.id] = i; });
    return map;
  }

  function successorsMap(graph) {
    var adj = Object.create(null);
    graph.nodes.forEach(function (n) { adj[n.id] = []; });
    graph.edges.forEach(function (e) {
      if (adj[e.from] && adj[e.to] && adj[e.from].indexOf(e.to) === -1) {
        adj[e.from].push(e.to);
      }
    });
    return adj;
  }

  function predecessorsMap(graph) {
    var adj = Object.create(null);
    graph.nodes.forEach(function (n) { adj[n.id] = []; });
    graph.edges.forEach(function (e) {
      if (adj[e.from] && adj[e.to] && adj[e.to].indexOf(e.from) === -1) {
        adj[e.to].push(e.from);
      }
    });
    return adj;
  }

  /* ------------------------------------------------------------------ */
  /* Структурные проверки                                                */
  /* ------------------------------------------------------------------ */

  function structuralChecks(graph) {
    var selfLoops = [];
    var pairs = [];
    var pairSeen = Object.create(null);
    graph.edges.forEach(function (e) {
      if (e.from === e.to) {
        selfLoops.push(e);
        return;
      }
      var key = e.from < e.to ? e.from + '|' + e.to : e.to + '|' + e.from;
      if (!pairSeen[key]) pairSeen[key] = [];
      pairSeen[key].push(e);
    });
    Object.keys(pairSeen).forEach(function (key) {
      var list = pairSeen[key];
      if (list.length === 2) {
        pairs.push({ a: list[0].from, b: list[0].to, forward: list[0], backward: list[1] });
      }
    });
    var isolated = [];
    graph.nodes.forEach(function (n) {
      if (graph.degree(n.id) === 0) isolated.push(n.id);
    });
    return { selfLoops: selfLoops, reversePairs: pairs, isolated: isolated };
  }

  /* ------------------------------------------------------------------ */
  /* Циклы                                                               */
  /* ------------------------------------------------------------------ */

  /**
   * Находит все элементарные (простые) циклы длины ≥ 2 и отдельно петли.
   * Каждый ориентированный цикл выводится один раз — начиная с вершины
   * с наименьшим индексом. Защита от комбинаторного взрыва: не более maxCycles.
   */
  function findCycles(graph, maxCycles, maxSteps) {
    var limit = maxCycles || 200;
    var stepLimit = maxSteps || 40000;
    var steps = 0;
    var idx = indexMap(graph);
    var adj = successorsMap(graph);
    var selfLoops = [];
    var cycles = [];
    var truncated = false;

    graph.edges.forEach(function (e) {
      if (e.from === e.to) selfLoops.push({ from: e.from, to: e.from });
    });

    var starts = graph.nodes.map(function (n) { return n.id; });
    for (var s = 0; s < starts.length && !truncated; s++) {
      var start = starts[s];
      var startIdx = idx[start];
      var path = [start];
      var inPath = Object.create(null);
      inPath[start] = true;

      var dfs = function (current) {
        if (truncated) return;
        steps += 1;
        if (steps > stepLimit) { truncated = true; return; }
        var nexts = adj[current] || [];
        for (var i = 0; i < nexts.length; i++) {
          if (truncated) return;
          steps += 1;
          if (steps > stepLimit) { truncated = true; return; }
          var next = nexts[i];
          if (next === start) {
            if (path.length >= 2) {
              if (cycles.length >= limit) { truncated = true; return; }
              cycles.push(path.slice());
            }
            continue;
          }
          if (idx[next] < startIdx) continue; // канонический старт — минимальный индекс
          if (inPath[next]) continue;
          inPath[next] = true;
          path.push(next);
          dfs(next);
          path.pop();
          delete inPath[next];
        }
      };
      dfs(start);
    }

    return { selfLoops: selfLoops, cycles: cycles, truncated: truncated };
  }

  function hasCycle(graph) {
    var c = findCycles(graph, 1);
    return c.selfLoops.length > 0 || c.cycles.length > 0;
  }

  /**
   * Убирает дубликаты циклов, совпадающих как неориентированные множества вершин.
   */
  function uniqueUndirectedCycleSets(cycles) {
    var seen = Object.create(null);
    var out = [];
    cycles.forEach(function (cyc) {
      var key = cyc.slice().sort().join('|');
      if (!seen[key]) {
        seen[key] = true;
        out.push(cyc);
      }
    });
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Топологическая сортировка (алгоритм Кана)                           */
  /* ------------------------------------------------------------------ */

  function topologicalSort(graph) {
    var inDeg = Object.create(null);
    var adj = successorsMap(graph);
    graph.nodes.forEach(function (n) { inDeg[n.id] = 0; });
    graph.edges.forEach(function (e) { inDeg[e.to] = (inDeg[e.to] || 0) + 1; });

    // Очередь с приоритетом по порядку вершин — детерминированный результат.
    var order = [];
    var used = Object.create(null);
    var remaining = graph.nodes.length;

    while (order.length < remaining) {
      var pick = null;
      for (var i = 0; i < graph.nodes.length; i++) {
        var id = graph.nodes[i].id;
        if (!used[id] && inDeg[id] === 0) { pick = id; break; }
      }
      if (pick === null) break;
      used[pick] = true;
      order.push(pick);
      (adj[pick] || []).forEach(function (to) {
        inDeg[to] -= 1;
      });
    }

    var rest = graph.nodes.filter(function (n) { return !used[n.id]; }).map(function (n) { return n.id; });
    return { order: order, remaining: rest, isDAG: rest.length === 0 };
  }

  /**
   * Самый длинный путь в ациклическом графе (критическая цепочка причин).
   * Если в графе есть цикл — возвращает null.
   */
  function longestPath(graph) {
    var topo = topologicalSort(graph);
    if (!topo.isDAG) return null;
    var adj = successorsMap(graph);
    var dist = Object.create(null);
    var prev = Object.create(null);
    graph.nodes.forEach(function (n) { dist[n.id] = 0; prev[n.id] = null; });
    topo.order.forEach(function (u) {
      (adj[u] || []).forEach(function (v) {
        if (dist[u] + 1 > dist[v]) {
          dist[v] = dist[u] + 1;
          prev[v] = u;
        }
      });
    });
    var best = null;
    graph.nodes.forEach(function (n) {
      if (best === null || dist[n.id] > dist[best]) best = n.id;
    });
    if (best === null) return [];
    var path = [];
    var cur = best;
    while (cur !== null) {
      path.unshift(cur);
      cur = prev[cur];
    }
    return path;
  }

  /* ------------------------------------------------------------------ */
  /* Кратчайший путь (поиск в ширину)                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Кратчайший путь по числу дуг (все дуги имеют вес 1).
   * Возвращает массив вершин или null, если пути нет.
   */
  function shortestPath(graph, from, to) {
    if (!graph.hasNode(from) || !graph.hasNode(to)) return null;
    if (from === to) return [from];
    var adj = successorsMap(graph);
    var prev = Object.create(null);
    var visited = Object.create(null);
    visited[from] = true;
    var queue = [from];
    var head = 0;
    while (head < queue.length) {
      var u = queue[head++];
      var nexts = adj[u] || [];
      for (var i = 0; i < nexts.length; i++) {
        var v = nexts[i];
        if (visited[v]) continue;
        visited[v] = true;
        prev[v] = u;
        if (v === to) {
          var path = [v];
          var cur = u;
          while (cur !== undefined && cur !== from) {
            path.unshift(cur);
            cur = prev[cur];
          }
          path.unshift(from);
          return path;
        }
        queue.push(v);
      }
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Связность (слабая, с игнорированием ориентации дуг)                  */
  /* ------------------------------------------------------------------ */

  function weakComponents(graph) {
    var und = Object.create(null);
    graph.nodes.forEach(function (n) { und[n.id] = []; });
    graph.edges.forEach(function (e) {
      if (e.from === e.to) return;
      if (und[e.from].indexOf(e.to) === -1) und[e.from].push(e.to);
      if (und[e.to].indexOf(e.from) === -1) und[e.to].push(e.from);
    });
    var visited = Object.create(null);
    var components = [];
    graph.nodes.forEach(function (n) {
      if (visited[n.id]) return;
      var comp = [];
      var stack = [n.id];
      visited[n.id] = true;
      while (stack.length) {
        var u = stack.pop();
        comp.push(u);
        und[u].forEach(function (v) {
          if (!visited[v]) {
            visited[v] = true;
            stack.push(v);
          }
        });
      }
      components.push(comp);
    });
    return components;
  }

  function isWeaklyConnected(graph) {
    if (graph.nodes.length <= 1) return true;
    return weakComponents(graph).length === 1;
  }

  /* ------------------------------------------------------------------ */
  /* Матрица смежности и характеристический многочлен                    */
  /* ------------------------------------------------------------------ */

  /**
   * Матрица смежности A: A[i][j] = 1, если есть дуга i → j.
   * Для мультиграфов не используется (дуги не повторяются).
   */
  function adjacencyMatrix(graph) {
    var n = graph.nodes.length;
    var idx = indexMap(graph);
    var m = [];
    for (var i = 0; i < n; i++) {
      var row = [];
      for (var j = 0; j < n; j++) row.push(0);
      m.push(row);
    }
    graph.edges.forEach(function (e) {
      var a = idx[e.from];
      var b = idx[e.to];
      if (a !== undefined && b !== undefined) m[a][b] = 1;
    });
    return m;
  }

  function matMul(a, b) {
    var n = a.length;
    var out = [];
    for (var i = 0; i < n; i++) {
      var row = [];
      for (var j = 0; j < n; j++) {
        var s = 0;
        for (var k = 0; k < n; k++) s += a[i][k] * b[k][j];
        row.push(s);
      }
      out.push(row);
    }
    return out;
  }

  function trace(a) {
    var s = 0;
    for (var i = 0; i < a.length; i++) s += a[i][i];
    return s;
  }

  /**
   * Характеристический многочлен det(λI − A) методом Фаддеева–Леверье.
   * Возвращает массив коэффициентов [c0=1, c1, ..., cn] (при λ^n, ..., λ^0).
   * Для матриц размером больше 30 не считается.
   */
  function characteristicPolynomial(matrix) {
    var n = matrix.length;
    if (n === 0) return [1];
    if (n > 30) return null;
    var c = [1];
    var M = matrix.map(function (r) { return r.slice(); }); // M_1 = A
    c.push(-trace(M));
    for (var k = 2; k <= n; k++) {
      // M_k = A * (M_{k-1} + c_{k-1} * I)
      var shifted = M.map(function (row, i) {
        return row.map(function (v, j) { return v + (i === j ? c[k - 1] : 0); });
      });
      M = matMul(matrix, shifted);
      c.push(-trace(M) / k);
    }
    return c.map(function (v) { return Math.round(v * 1e6) / 1e6 + 0; });
  }

  /**
   * Форматирует многочлен c0·λ^n + c1·λ^(n−1) + ... в читаемую строку.
   */
  function formatPolynomial(coeffs, variable) {
    var v = variable || 'λ';
    var deg = coeffs.length - 1;
    var parts = [];
    coeffs.forEach(function (c, i) {
      if (Math.abs(c) < 1e-9) return;
      var power = deg - i;
      var abs = Math.abs(c);
      var num = Math.abs(abs - Math.round(abs)) < 1e-6 ? String(Math.round(abs)) : String(Math.round(abs * 1000) / 1000);
      var term;
      if (power === 0) term = num;
      else {
        term = (num === '1' ? '' : num) + v + (power === 1 ? '' : '^' + power);
      }
      if (parts.length === 0) parts.push((c < 0 ? '−' : '') + term);
      else parts.push((c < 0 ? ' − ' : ' + ') + term);
    });
    return parts.length ? parts.join('') : '0';
  }

  /* ------------------------------------------------------------------ */
  /* Двудольность (для графа без учёта ориентации)                       */
  /* ------------------------------------------------------------------ */

  function isBipartite(graph) {
    var und = Object.create(null);
    graph.nodes.forEach(function (n) { und[n.id] = []; });
    graph.edges.forEach(function (e) {
      if (e.from === e.to) { und[e.from].push(e.to); return; }
      und[e.from].push(e.to);
      und[e.to].push(e.from);
    });
    var color = Object.create(null);
    for (var i = 0; i < graph.nodes.length; i++) {
      var start = graph.nodes[i].id;
      if (color[start] !== undefined) continue;
      color[start] = 0;
      var queue = [start];
      var head = 0;
      while (head < queue.length) {
        var u = queue[head++];
        var nexts = und[u];
        for (var j = 0; j < nexts.length; j++) {
          var v = nexts[j];
          if (v === u) return false; // петля
          if (color[v] === undefined) {
            color[v] = 1 - color[u];
            queue.push(v);
          } else if (color[v] === color[u]) {
            return false;
          }
        }
      }
    }
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Сводный анализ графа                                                */
  /* ------------------------------------------------------------------ */

  function analyze(graph) {
    var n = graph.nodes.length;
    var m = graph.edges.length;
    var cyclesInfo = findCycles(graph, 200);
    var topo = topologicalSort(graph);
    var components = weakComponents(graph);
    var checks = structuralChecks(graph);
    var adj = adjacencyMatrix(graph);
    var polyCoeffs = n <= 24 ? characteristicPolynomial(adj) : null;
    var degrees = graph.nodes.map(function (node) {
      var inD = graph.inDegree(node.id);
      var outD = graph.outDegree(node.id);
      return { id: node.id, inDegree: inD, outDegree: outD, degree: inD + outD };
    });

    return {
      nodeCount: n,
      edgeCount: m,
      degrees: degrees,
      selfLoops: cyclesInfo.selfLoops,
      cycles: cyclesInfo.cycles,
      cyclesTruncated: cyclesInfo.truncated,
      hasCycle: cyclesInfo.selfLoops.length > 0 || cyclesInfo.cycles.length > 0,
      topo: topo,
      isDAG: topo.isDAG,
      components: components,
      isWeaklyConnected: components.length <= 1,
      structural: checks,
      adjacencyMatrix: adj,
      characteristicPolynomial: polyCoeffs,
      isBipartite: isBipartite(graph)
    };
  }

  root.Algorithms = {
    structuralChecks: structuralChecks,
    findCycles: findCycles,
    hasCycle: hasCycle,
    uniqueUndirectedCycleSets: uniqueUndirectedCycleSets,
    topologicalSort: topologicalSort,
    longestPath: longestPath,
    shortestPath: shortestPath,
    weakComponents: weakComponents,
    isWeaklyConnected: isWeaklyConnected,
    adjacencyMatrix: adjacencyMatrix,
    characteristicPolynomial: characteristicPolynomial,
    formatPolynomial: formatPolynomial,
    isBipartite: isBipartite,
    analyze: analyze
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.Algorithms;
  }
})(typeof window !== 'undefined' ? window : globalThis);
