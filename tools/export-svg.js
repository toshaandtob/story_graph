#!/usr/bin/env node
/*
 * Сюжетный граф — экспорт графа истории в автономный SVG-файл.
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 *
 * Использование:
 *   node tools/export-svg.js <story-id | путь-к-json> <выходной.svg>
 *   node tools/export-svg.js --all docs
 */
'use strict';

var fs = require('fs');
var path = require('path');

var Graph = require('../js/core/graph.js');
var Layout = require('../js/render/layout.js');
var Domain = require('../js/core/domain.js');
var STORIES = require('../js/data/stories.js');

function esc(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function wrapTitle(text, maxChars, maxLines) {
  var words = String(text).trim().split(/\s+/);
  var lines = [];
  var cur = '';
  words.forEach(function (w) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  });
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    var rest = lines.slice(maxLines - 1).join(' ');
    if (rest.length > maxChars) rest = rest.slice(0, maxChars - 1).trim() + '…';
    lines = lines.slice(0, maxLines - 1).concat([rest]);
  }
  return lines.length ? lines : [''];
}

function num(v) { return Math.round(v * 10) / 10; }

/**
 * Строит автономный SVG-документ для графа.
 */
function renderSvg(graph, options) {
  options = options || {};
  var layout = Layout.compute(graph, { viewportW: options.viewportW || 1120, viewportH: options.viewportH || 620 });
  var W = Math.ceil(layout.width);
  var H = Math.ceil(layout.height);
  var font = 'font-family="-apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, Arial, sans-serif"';

  var out = [];
  out.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" ' + font + '>');
  out.push('<title>' + esc('Сюжетный граф: ' + graph.meta.title) + '</title>');
  out.push('<rect width="100%" height="100%" fill="#ffffff"/>');

  out.push('<defs>');
  Object.keys(Domain.EDGE_KINDS).forEach(function (kind) {
    var st = Domain.EDGE_KINDS[kind];
    out.push('<marker id="arr-' + kind + '" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
      '<path d="M 0 1 L 9 5 L 0 9 z" fill="' + st.color + '"/></marker>');
  });
  out.push('</defs>');

  // Дуги
  layout.edges.forEach(function (ed) {
    var st = Domain.edgeKind(ed.kind);
    out.push('<path d="' + ed.d + '" fill="none" stroke="' + st.color + '" stroke-width="' + st.width + '"' +
      (st.dash.length ? ' stroke-dasharray="' + st.dash.join(' ') + '"' : '') +
      ' marker-end="url(#arr-' + ed.kind + ')" stroke-linecap="round"/>');
  });

  // Подписи дуг
  layout.edges.forEach(function (ed) {
    if (!ed.label) return;
    out.push('<text x="' + num(ed.lx) + '" y="' + num(ed.ly) + '" font-size="9.8" fill="#64748b" text-anchor="' + (ed.la || 'middle') + '" ' +
      'paint-order="stroke" stroke="#ffffff" stroke-width="4" stroke-linejoin="round" font-weight="600">' + esc(ed.label) + '</text>');
  });

  // Вершины
  layout.nodes.forEach(function (nd) {
    var info = graph.node(nd.id) || { title: nd.id, type: 'event' };
    var st = Domain.nodeType(info.type);
    var lines = wrapTitle(info.title || nd.id, 19, 2);
    var titleY = lines.length > 1 ? -6 : 3;

    out.push('<g transform="translate(' + num(nd.x) + ' ' + num(nd.y) + ')">');
    out.push('<rect x="' + (-nd.w / 2) + '" y="' + (-nd.h / 2) + '" width="' + nd.w + '" height="' + nd.h + '" rx="12" fill="' + st.soft + '" stroke="' + st.color + '" stroke-width="1.6"/>');
    out.push('<rect x="' + (-nd.w / 2) + '" y="' + (-nd.h / 2) + '" width="7" height="' + nd.h + '" rx="3.5" fill="' + st.color + '"/>');
    out.push('<text x="' + (-nd.w / 2 + 29) + '" y="4" font-size="11" font-weight="800" fill="' + st.color + '">' + graph.nodeIndex(nd.id) + '</text>');
    out.push('<text x="' + (-nd.w / 2 + 43) + '" y="' + titleY + '" font-size="12" font-weight="700" fill="#0f172a">' +
      lines.map(function (line, i) {
        return '<tspan x="' + (-nd.w / 2 + 43) + '" dy="' + (i === 0 ? 0 : 14) + '">' + esc(line) + '</tspan>';
      }).join('') + '</text>');
    out.push('<text x="' + (nd.w / 2 - 10) + '" y="' + (nd.h / 2 - 8) + '" font-size="9" font-weight="700" fill="' + st.color + '" text-anchor="end" letter-spacing="0.4">' +
      esc(st.label.toUpperCase()) + '</text>');
    out.push('</g>');
  });

  out.push('</svg>');
  return out.join('\n');
}

function loadGraph(arg) {
  var candidates = [
    path.resolve(process.cwd(), arg),
    path.resolve(__dirname, '..', arg)
  ];
  for (var i = 0; i < candidates.length; i++) {
    if (fs.existsSync(candidates[i]) && fs.statSync(candidates[i]).isFile()) {
      return Graph.StoryGraph.fromJSON(JSON.parse(fs.readFileSync(candidates[i], 'utf8')));
    }
  }
  var found = STORIES.filter(function (s) { return s.meta.id === arg; })[0];
  if (!found) throw new Error('История «' + arg + '» не найдена (ни встроенной, ни как файл JSON).');
  return Graph.StoryGraph.fromJSON(found);
}

function main() {
  var args = process.argv.slice(2);
  if (!args.length || args[0] === '--help' || args[0] === '-h') {
    console.log('Использование:');
    console.log('  node tools/export-svg.js <id-истории | файл.json> <выход.svg>');
    console.log('  node tools/export-svg.js --all <папка>');
    console.log('Встроенные истории: ' + STORIES.map(function (s) { return s.meta.id; }).join(', '));
    return;
  }

  if (args[0] === '--all') {
    var dir = path.resolve(process.cwd(), args[1] || 'docs');
    fs.mkdirSync(dir, { recursive: true });
    STORIES.forEach(function (s) {
      var g = Graph.StoryGraph.fromJSON(s);
      var file = path.join(dir, s.meta.id + '.svg');
      fs.writeFileSync(file, renderSvg(g, {}), 'utf8');
      console.log('  ' + s.meta.id + ' → ' + path.relative(process.cwd(), file) + ' (' + g.nodes.length + ' сцен, ' + g.edges.length + ' связей)');
    });
    return;
  }

  if (args.length < 2) {
    console.error('Укажите выходной файл: node tools/export-svg.js <история|json> <выход.svg>');
    process.exit(1);
  }
  var graph = loadGraph(args[0]);
  var outFile = path.resolve(process.cwd(), args[1]);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, renderSvg(graph, {}), 'utf8');
  console.log('Готово: ' + path.relative(process.cwd(), outFile));
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error('Ошибка: ' + (err && err.message ? err.message : err));
    process.exit(1);
  }
}

module.exports = { renderSvg: renderSvg, loadGraph: loadGraph };
