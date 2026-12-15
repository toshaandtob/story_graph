/*
 * Сюжетный граф — предметная область: типы сцен, виды связей, палитра.
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 */
(function (global) {
  'use strict';

  var root = (global.SG = global.SG || {});

  var NODE_TYPES = {
    setup: {
      label: 'Завязка',
      color: '#3b82f6',
      soft: '#eff6ff',
      hint: 'Событие, с которого начинается история и запускаются причины.'
    },
    event: {
      label: 'Событие',
      color: '#64748b',
      soft: '#f1f5f9',
      hint: 'Обычный шаг сюжета, двигающий историю вперёд.'
    },
    conflict: {
      label: 'Конфликт',
      color: '#ea580c',
      soft: '#fff7ed',
      hint: 'Столкновение интересов, препятствие или спор.'
    },
    twist: {
      label: 'Поворот',
      color: '#9333ea',
      soft: '#faf5ff',
      hint: 'Неожиданное изменение: тайна раскрывается или всё меняется.'
    },
    climax: {
      label: 'Кульминация',
      color: '#dc2626',
      soft: '#fef2f2',
      hint: 'Точка наивысшего напряжения, где решается судьба героя.'
    },
    resolution: {
      label: 'Развязка',
      color: '#059669',
      soft: '#ecfdf5',
      hint: 'Последствия кульминации, разрешение конфликта.'
    },
    epilogue: {
      label: 'Эпилог',
      color: '#65a30d',
      soft: '#f7fee7',
      hint: 'Послесловие: что стало с героями после завершения действия.'
    }
  };

  var EDGE_KINDS = {
    cause: {
      label: 'Причина → следствие',
      short: 'причина',
      color: '#db2777',
      width: 2.4,
      dash: []
    },
    lead: {
      label: 'Последовательность',
      short: 'далее',
      color: '#64748b',
      width: 1.7,
      dash: []
    },
    parallel: {
      label: 'Параллельная линия',
      short: 'параллельно',
      color: '#0284c7',
      width: 1.9,
      dash: [8, 6]
    },
    loop: {
      label: 'Кольцо / возврат',
      short: 'кольцо',
      color: '#d97706',
      width: 2.2,
      dash: [9, 5]
    }
  };

  function nodeType(key) {
    return NODE_TYPES[key] || NODE_TYPES.event;
  }

  function edgeKind(key) {
    return EDGE_KINDS[key] || EDGE_KINDS.lead;
  }

  /**
   * Человеческое склонение числительных: plural(5, ['сцена','сцены','сцен']) → 'сцен'.
   */
  function plural(n, forms) {
    var abs = Math.abs(n) % 100;
    var last = abs % 10;
    if (abs > 10 && abs < 20) return forms[2];
    if (last > 1 && last < 5) return forms[1];
    if (last === 1) return forms[0];
    return forms[2];
  }

  function esc(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  root.Domain = {
    NODE_TYPES: NODE_TYPES,
    EDGE_KINDS: EDGE_KINDS,
    nodeType: nodeType,
    edgeKind: edgeKind,
    plural: plural,
    esc: esc
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.Domain;
  }
})(typeof window !== 'undefined' ? window : globalThis);
