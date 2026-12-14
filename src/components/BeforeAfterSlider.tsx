import React, { useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { AuthImg } from './ui';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel?: string;
  afterLabel?: string;
}

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  beforeUrl,
  afterUrl,
  beforeLabel = 'AVANT',
  afterLabel = 'APRÈS',
}) => {
  const [percent, setPercent] = useState(50);

  return (
    <div className="space-y-2">
      <div className="relative h-64 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 select-none sm:h-72">
        <AuthImg
          src={afterUrl}
          alt={afterLabel}
          fallbackIconClassName="h-8 w-8 opacity-60"
          className="absolute inset-0 h-full w-full object-cover"
        />

        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}
        >
          <AuthImg
            src={beforeUrl}
            alt={beforeLabel}
            fallbackIconClassName="h-8 w-8 opacity-60"
            className="h-full w-full object-cover"
          />
        </div>

        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow"
          style={{ left: `${percent}%` }}
        >
          <div className="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 shadow-md">
            <MoveHorizontal className="h-4 w-4" />
          </div>
        </div>

        <span className="pointer-events-none absolute left-2.5 top-2.5 rounded bg-slate-950/75 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white">
          {beforeLabel}
        </span>
        <span className="pointer-events-none absolute right-2.5 top-2.5 rounded bg-emerald-700/90 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white">
          {afterLabel}
        </span>
      </div>

      <input
        type="range"
        min={0}
        max={100}
        value={percent}
        aria-label="Curseur comparaison avant et après"
        onChange={(e) => setPercent(Number(e.target.value))}
        className="w-full accent-emerald-700 cursor-ew-resize"
      />
    </div>
  );
};
