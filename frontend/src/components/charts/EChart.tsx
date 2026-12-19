import * as echarts from 'echarts/core';
import {
  BarChart,
  LineChart,
  PieChart,
  HeatmapChart,
  CustomChart,
} from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  GraphicComponent,
  VisualMapComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  HeatmapChart,
  CustomChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  GraphicComponent,
  VisualMapComponent,
  CanvasRenderer,
]);

export type ChartOption = echarts.EChartsCoreOption;

interface EChartProps {
  option: ChartOption;
  className?: string;
  ariaLabel?: string;
}

/**
 * Thin, reusable Apache ECharts wrapper: lifecycle, responsive resizing and
 * animated option transitions in one place. Contains no data of its own.
 */
export function EChart({ option, className, ariaLabel }: EChartProps) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const chart = echarts.init(container.current, undefined, { renderer: 'canvas' });
    instance.current = chart;

    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(container.current);

    return () => {
      observer.disconnect();
      chart.dispose();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    instance.current?.setOption(option, { notMerge: true, lazyUpdate: false });
  }, [option]);

  return (
    <div
      ref={container}
      role="img"
      aria-label={ariaLabel ?? 'Data visualization'}
      className={cn('h-full w-full', className)}
    />
  );
}
