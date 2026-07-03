/**
 * Décidor — JS front (vanilla).
 * 1. Page formulaire : sliders qualitatifs + réciprocité automatique des matrices AHP.
 * 2. Page résultats : onglets WSM/WPM/AHP sans rechargement, graphiques Chart.js,
 *    export CSV de la méthode affichée. Données pré-calculées dans window.decisionData.
 */
(() => {
  'use strict';

  /* ---------------------------------------------------------------- *
   * Formulaire : sliders qualitatifs (0-10)
   * ---------------------------------------------------------------- */
  document.querySelectorAll('input[type="range"][data-output]').forEach((slider) => {
    const output = document.getElementById(slider.dataset.output);
    if (!output) return;
    slider.addEventListener('input', () => {
      output.textContent = slider.value;
    });
  });

  /* ---------------------------------------------------------------- *
   * Formulaire : réciprocité AHP (A vs B = 3  =>  B vs A = 1/3)
   * ---------------------------------------------------------------- */
  const reciprocalOf = (str) => {
    if (str.includes('/')) return str.split('/')[1];
    return str === '1' ? '1' : `1/${str}`;
  };
  document.querySelectorAll('.saaty-select[data-mirror]').forEach((select) => {
    const mirror = document.getElementById(select.dataset.mirror);
    if (!mirror) return;
    const sync = () => {
      mirror.textContent = reciprocalOf(select.value);
    };
    select.addEventListener('change', sync);
    sync();
  });

  /* ---------------------------------------------------------------- *
   * Page résultats
   * ---------------------------------------------------------------- */
  const data = window.decisionData;
  if (!data || typeof Chart === 'undefined') return;

  // Palette catégorielle validée (CVD-safe) — la couleur suit l'alternative, jamais son rang.
  const PALETTE = ['#007FA3', '#B98A2F', '#6B5CA5', '#A5402D', '#3E7CB1', '#5E7D3A'];
  const INK = '#22303C';
  const INK_MUTED = 'rgba(34, 48, 60, 0.62)';
  const GRID = 'rgba(34, 48, 60, 0.08)';
  const FONT_BODY = "'Public Sans', system-ui, sans-serif";
  const FONT_MONO = "'IBM Plex Mono', ui-monospace, monospace";

  // Ordre stable des alternatives (identique pour les 3 méthodes) -> couleur par identité.
  const referenceMethod = ['wsm', 'wpm', 'ahp'].find((k) => data[k] && data[k].available);
  const colorByAltId = new Map();
  if (referenceMethod) {
    data[referenceMethod].matrix.rows.forEach((row, i) => {
      colorByAltId.set(row.altId, PALETTE[i % PALETTE.length]);
    });
  }

  const withAlpha = (hex, alpha) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  Chart.defaults.font.family = FONT_BODY;
  Chart.defaults.color = INK_MUTED;

  const initialized = new Set();

  function initCharts(method) {
    if (initialized.has(method)) return;
    const m = data[method];
    if (!m || !m.available) return;
    initialized.add(method);

    const barCanvas = document.getElementById(`chart-bar-${method}`);
    const radarCanvas = document.getElementById(`chart-radar-${method}`);

    // --- Barres : classement final (une barre = une alternative, couleur = identité)
    if (barCanvas) {
      new Chart(barCanvas, {
        type: 'bar',
        data: {
          labels: m.ranking.map((r) => r.name),
          datasets: [
            {
              data: m.ranking.map((r) => r.score),
              backgroundColor: m.ranking.map((r) => colorByAltId.get(r.id)),
              borderRadius: { topLeft: 4, topRight: 4 },
              borderSkipped: 'start',
              barPercentage: 0.55,
              categoryPercentage: 0.8,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false }, // une seule série : l'axe nomme les barres
            tooltip: {
              backgroundColor: INK,
              titleFont: { family: FONT_BODY, weight: '600' },
              bodyFont: { family: FONT_MONO },
              callbacks: {
                label: (ctx) => ` ${ctx.parsed.y.toFixed(1)} / 100`,
              },
            },
          },
          scales: {
            y: {
              beginAtZero: true,
              max: 100,
              grid: { color: GRID, drawTicks: false },
              border: { display: false },
              ticks: { font: { family: FONT_MONO, size: 11 } },
            },
            x: {
              grid: { display: false },
              border: { color: GRID },
              ticks: { color: INK, font: { size: 12, weight: '500' } },
            },
          },
        },
      });
    }

    // --- Radar : profil de chaque alternative sur tous les critères feuilles
    if (radarCanvas) {
      new Chart(radarCanvas, {
        type: 'radar',
        data: {
          labels: m.matrix.leaves.map((l) => l.name),
          datasets: m.matrix.rows.map((row) => {
            const color = colorByAltId.get(row.altId);
            return {
              label: row.altName,
              data: row.cells.map((c) => c.norm),
              borderColor: color,
              backgroundColor: withAlpha(color, 0.08),
              pointBackgroundColor: color,
              pointBorderColor: '#fff',
              pointBorderWidth: 1,
              pointRadius: 3,
              borderWidth: 2,
            };
          }),
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, color: INK },
            },
            tooltip: {
              backgroundColor: INK,
              bodyFont: { family: FONT_MONO },
              callbacks: {
                label: (ctx) => ` ${ctx.dataset.label} : ${ctx.parsed.r.toFixed(1)}`,
              },
            },
          },
          scales: {
            r: {
              beginAtZero: true,
              suggestedMax: 100,
              grid: { color: GRID },
              angleLines: { color: GRID },
              pointLabels: { color: INK, font: { size: 11 } },
              ticks: {
                display: true,
                stepSize: 25,
                font: { family: FONT_MONO, size: 9 },
                color: INK_MUTED,
                backdropColor: 'transparent',
              },
            },
          },
        },
      });
    }
  }

  /* --- Onglets (bascule instantanée, sans rechargement) --- */
  const tabs = Array.from(document.querySelectorAll('.tab'));
  let currentMethod = tabs.length ? tabs[0].dataset.method : null;

  function activate(method) {
    currentMethod = method;
    tabs.forEach((tab) => {
      const selected = tab.dataset.method === method;
      tab.setAttribute('aria-selected', String(selected));
      const pane = document.getElementById(`pane-${tab.dataset.method}`);
      if (pane) pane.hidden = !selected;
    });
    initCharts(method);
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => activate(tab.dataset.method));
    tab.addEventListener('keydown', (e) => {
      // Navigation clavier entre onglets (← →)
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const i = tabs.indexOf(tab);
      const next = e.key === 'ArrowRight' ? (i + 1) % tabs.length : (i - 1 + tabs.length) % tabs.length;
      tabs[next].focus();
      activate(tabs[next].dataset.method);
    });
  });

  if (currentMethod) activate(currentMethod);

  /* --- Export CSV de la méthode affichée --- */
  const exportBtn = document.getElementById('export-csv');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const m = data[currentMethod];
      if (!m || !m.available) {
        alert('Aucun résultat à exporter pour cette méthode.');
        return;
      }
      const quote = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rankByAlt = new Map(m.ranking.map((r) => [r.id, r]));

      const header = [
        'Alternative',
        ...m.matrix.leaves.flatMap((l) => [
          `${l.name}${l.unit ? ` (${l.unit})` : ''} — brut`,
          `${l.name} — normalisé`,
        ]),
        'Score /100',
        'Rang',
      ];
      const lines = [header.map(quote).join(';')];

      m.matrix.rows.forEach((row) => {
        const rank = rankByAlt.get(row.altId);
        const cells = row.cells.flatMap((c) => [c.raw ?? '', c.norm]);
        lines.push([row.altName, ...cells, rank ? rank.score : '', rank ? rank.rank : ''].map(quote).join(';'));
      });

      // BOM UTF-8 pour Excel + séparateur ; (locale FR)
      const csv = '﻿' + lines.join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${(window.decisionTitle || 'decision').replace(/[^\w\-àâäéèêëïîôöùûüç ]/gi, '')} — ${m.method}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(link.href);
    });
  }
})();
