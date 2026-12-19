import type { ChartOption } from '@/components/charts/EChart';
import type { TimePoint } from '@/types';

/**
 * Option builders for the Kalika chart language.
 * Every builder takes real data as arguments — there are no embedded sample series.
 */

const FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
export const CHART_COLORS = [
  '#4F5BD5',
  '#3B82F6',
  '#8B5CF6',
  '#14B8A6',
  '#F59E0B',
  '#EC4899',
  '#94A3B8',
  '#0EA5E9',
  '#84CC16',
  '#F97316',
];

const tooltip = {
  backgroundColor: '#111A2E',
  borderWidth: 0,
  padding: [10, 12] as [number, number],
  textStyle: { color: '#FFFFFF', fontSize: 11, fontFamily: FONT },
  extraCssText: 'border-radius:10px;box-shadow:0 12px 32px -12px rgba(17,26,46,.45);',
};

const axisBase = {
  axisLine: { show: false },
  axisTick: { show: false },
  axisLabel: { color: '#98A3B9', fontSize: 10, fontFamily: FONT, margin: 12 },
  splitLine: { show: true, lineStyle: { color: '#F1F4F9', type: 'dashed' as const } },
};

export interface SeriesInput {
  name: string;
  points: TimePoint[];
  color?: string;
}

function grid(extra: Record<string, unknown> = {}) {
  return { left: 6, right: 10, top: 18, bottom: 4, containLabel: true, ...extra };
}

function areaGradient(color: string) {
  return {
    type: 'linear' as const,
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: `${color}4D` },
      { offset: 1, color: `${color}05` },
    ],
  };
}

export function areaOption(series: SeriesInput[], opts: { showLegend?: boolean } = {}): ChartOption {
  const dates = series[0]?.points.map((point) => point.date) ?? [];
  return {
    color: series.map((item, index) => item.color ?? CHART_COLORS[index % CHART_COLORS.length]),
    textStyle: { fontFamily: FONT },
    animationDuration: 900,
    animationEasing: 'cubicOut',
    tooltip: { ...tooltip, trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: '#C9D2E4' } } },
    legend: opts.showLegend
      ? { top: 0, right: 0, icon: 'roundRect', itemWidth: 8, itemHeight: 8, textStyle: { color: '#6C7893', fontSize: 10, fontFamily: FONT } }
      : undefined,
    grid: grid(opts.showLegend ? { top: 30 } : {}),
    xAxis: { type: 'category', boundaryGap: false, data: dates, ...axisBase, splitLine: { show: false } },
    yAxis: { type: 'value', ...axisBase, axisLabel: { ...axisBase.axisLabel, formatter: (value: number) => compactAxis(value) } },
    series: series.map((item, index) => {
      const color = item.color ?? CHART_COLORS[index % CHART_COLORS.length];
      return {
        name: item.name,
        type: 'line',
        smooth: 0.35,
        showSymbol: false,
        symbolSize: 7,
        emphasis: { focus: 'series', scale: 1.4 },
        lineStyle: { width: 2.4, color },
        itemStyle: { color },
        areaStyle: { color: areaGradient(color) },
        data: item.points.map((point) => point.value),
      };
    }),
  };
}

export function lineOption(series: SeriesInput[]): ChartOption {
  const option = areaOption(series) as Record<string, unknown>;
  const chartSeries = option.series as Array<Record<string, unknown>>;
  option.series = chartSeries.map((item) => ({ ...item, areaStyle: undefined, smooth: 0.2 }));
  return option as ChartOption;
}

export function barOption(
  categories: string[],
  values: number[],
  colors?: string[],
  horizontal = false,
): ChartOption {
  return {
    textStyle: { fontFamily: FONT },
    animationDuration: 800,
    animationEasing: 'cubicOut',
    tooltip: { ...tooltip, trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: '#F1F4F9' } } },
    grid: grid(),
    xAxis: horizontal
      ? { type: 'value', ...axisBase, axisLabel: { ...axisBase.axisLabel, formatter: (value: number) => compactAxis(value) } }
      : { type: 'category', data: categories, ...axisBase, splitLine: { show: false } },
    yAxis: horizontal
      ? { type: 'category', data: categories, ...axisBase, splitLine: { show: false } }
      : { type: 'value', ...axisBase, axisLabel: { ...axisBase.axisLabel, formatter: (value: number) => compactAxis(value) } },
    series: [
      {
        type: 'bar',
        barMaxWidth: 22,
        itemStyle: {
          borderRadius: horizontal ? [0, 5, 5, 0] : [5, 5, 0, 0],
          color: (params: { dataIndex: number }) =>
            colors?.[params.dataIndex] ?? CHART_COLORS[params.dataIndex % CHART_COLORS.length],
        },
        emphasis: { itemStyle: { opacity: 0.82 } },
        data: values,
      },
    ],
  };
}

export function donutOption(
  items: Array<{ name: string; value: number }>,
  opts: { centerLabel?: string } = {},
): ChartOption {
  return {
    color: CHART_COLORS,
    textStyle: { fontFamily: FONT },
    animationDuration: 900,
    animationEasing: 'cubicOut',
    tooltip: { ...tooltip, trigger: 'item', formatter: '{b}<br/>{c} files · {d}%' },
    legend: { show: false },
    graphic: opts.centerLabel
      ? [
          {
            type: 'text',
            left: 'center',
            top: '43%',
            style: { text: opts.centerLabel, fill: '#111A2E', fontSize: 22, fontWeight: 600, fontFamily: FONT },
          },
        ]
      : undefined,
    series: [
      {
        type: 'pie',
        radius: ['66%', '88%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        padAngle: 2,
        itemStyle: { borderRadius: 5, borderColor: '#FFFFFF', borderWidth: 2 },
        label: { show: false },
        emphasis: { scaleSize: 6, label: { show: false } },
        data: items,
      },
    ],
  };
}

export function heatmapOption(
  xLabels: string[],
  yLabels: string[],
  data: Array<[number, number, number]>,
  max: number,
): ChartOption {
  return {
    textStyle: { fontFamily: FONT },
    tooltip: { ...tooltip, position: 'top' },
    grid: grid({ top: 10, bottom: 20 }),
    xAxis: { type: 'category', data: xLabels, ...axisBase, splitLine: { show: false }, axisLabel: { ...axisBase.axisLabel, interval: 0 } },
    yAxis: { type: 'category', data: yLabels, ...axisBase, splitLine: { show: false } },
    visualMap: {
      min: 0,
      max,
      calculable: false,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      itemWidth: 8,
      itemHeight: 70,
      textStyle: { color: '#98A3B9', fontSize: 10, fontFamily: FONT },
      inRange: { color: ['#EEF2FF', '#C7D2FE', '#6366F1', '#3E4FCB'] },
    },
    series: [
      {
        type: 'heatmap',
        data,
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2, borderRadius: 3 },
        emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(17,26,46,.2)' } },
      },
    ],
  };
}

/** Timeline / event chart built on a step line for temporal activity. */
export function timelineOption(points: TimePoint[], color = '#4F5BD5'): ChartOption {
  const option = areaOption([{ name: 'Events', points, color }]) as Record<string, unknown>;
  const chartSeries = option.series as Array<Record<string, unknown>>;
  option.series = chartSeries.map((item) => ({ ...item, step: 'end', areaStyle: { color: areaGradient(color) } }));
  return option as ChartOption;
}

function compactAxis(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${value}`;
}
