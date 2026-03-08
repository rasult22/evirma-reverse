/**
 * Chart.js Setup & Registration
 * =============================
 * Deobfuscated from D59klTH8.js — Chart.js section.
 *
 * The original extension uses Chart.js with:
 *   - chartjs-plugin-datalabels (for inline data labels)
 *   - react-chartjs-2 (React wrapper)
 *   - hexParse color utility (internal Chart.js)
 *
 * Original export mapping (from D59klTH8.js):
 *   ab -> Chart class (chart.js)
 *   ac -> ChartDataLabelsPlugin (chartjs-plugin-datalabels)
 *   ad -> ChartComponent (react-chartjs-2 base <Chart> component)
 *   aa -> hexParse (Chart.js internal color utility)
 */

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  type ChartOptions,
  type ChartData,
} from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import { Chart as ChartComponent } from 'react-chartjs-2';
import type { ForwardedRef } from 'react';

// Register Chart.js components (Community edition)
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  ChartDataLabels,
);

export { ChartJS as Chart, ChartComponent, ChartDataLabels };
export type { ChartOptions, ChartData };

/**
 * Parse a hex color string into RGBA components.
 * Deobfuscated from RT (export key: aa).
 *
 * Supports: #RGB, #RGBA, #RRGGBB, #RRGGBBAA
 */
export function hexParse(
  str: string,
): { r: number; g: number; b: number; a: number } | undefined {
  const H: Record<string, number> = {
    0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9,
    A: 10, B: 11, C: 12, D: 13, E: 14, F: 15,
    a: 10, b: 11, c: 12, d: 13, e: 14, f: 15,
  };
  const len = str.length;

  if (str[0] !== '#') return undefined;

  if (len === 4 || len === 5) {
    return {
      r: 255 & H[str[1]] * 17,
      g: 255 & H[str[2]] * 17,
      b: 255 & H[str[3]] * 17,
      a: len === 5 ? H[str[4]] * 17 : 255,
    };
  }

  if (len === 7 || len === 9) {
    return {
      r: (H[str[1]] << 4) | H[str[2]],
      g: (H[str[3]] << 4) | H[str[4]],
      b: (H[str[5]] << 4) | H[str[6]],
      a: len === 9 ? (H[str[7]] << 4) | H[str[8]] : 255,
    };
  }

  return undefined;
}
