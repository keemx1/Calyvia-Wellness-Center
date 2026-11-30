'use client';

import React from 'react';

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  title: string;
  centerValue: string;
  centerLabel: string;
  segments: DonutSegment[];
  emptyText?: string;
}

const RADIUS = 42;
const STROKE = 12;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export const DonutChart: React.FC<DonutChartProps> = ({
  title,
  centerValue,
  centerLabel,
  segments,
  emptyText = 'No data recorded yet',
}) => {
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-3 flex-1 min-w-[200px]">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      <div className="relative w-36 h-36">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            stroke="var(--border)"
            strokeWidth={STROKE}
            opacity={total === 0 ? 1 : 0.35}
          />
          {total > 0 &&
            segments.map((segment) => {
              const share = Math.max(0, segment.value) / total;
              const length = share * CIRCUMFERENCE;
              const dash = `${length} ${CIRCUMFERENCE - length}`;
              const currentOffset = offset;
              offset += length;
              if (share === 0) return null;
              return (
                <circle
                  key={segment.label}
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={STROKE}
                  strokeDasharray={dash}
                  strokeDashoffset={-currentOffset}
                  strokeLinecap="butt"
                >
                  <title>{`${segment.label}: ${segment.value}`}</title>
                </circle>
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-serif text-xl font-bold text-foreground leading-none">
            {centerValue}
          </span>
          <span className="text-[10px] text-muted-foreground mt-1">{centerLabel}</span>
        </div>
      </div>
      {total === 0 ? (
        <p className="text-[11px] text-muted-foreground text-center max-w-[200px]">{emptyText}</p>
      ) : (
        <ul className="w-full space-y-1.5">
          {segments.map((segment) => {
            const percent = Math.round((Math.max(0, segment.value) / total) * 100);
            return (
              <li
                key={segment.label}
                className="flex items-center justify-between gap-3 text-[11px]"
              >
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: segment.color }} />
                  {segment.label}
                </span>
                <span className="font-mono font-semibold text-foreground">
                  {segment.value} <span className="text-muted-foreground">({percent}%)</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
