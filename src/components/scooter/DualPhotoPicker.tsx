import React from 'react';
import { Camera, Image as ImageIcon } from 'lucide-react';

interface DualPhotoPickerProps {
  hasPhoto: boolean;
  variant?: 'emerald' | 'amber';
  cameraLabel: string;
  galleryLabel: string;
  readyText?: string;
  onFileSelected: (file: File) => void | Promise<void>;
}

export const DualPhotoPicker: React.FC<DualPhotoPickerProps> = ({
  hasPhoto,
  variant = 'emerald',
  cameraLabel,
  galleryLabel,
  readyText,
  onFileSelected,
}) => {
  const borderClass =
    variant === 'amber'
      ? 'border-amber/50 text-amber hover:bg-amber/10'
      : 'border-emerald/50 text-emerald hover:bg-emerald/10';
  const galleryBorderClass =
    variant === 'amber'
      ? 'border-amber/40 text-ink hover:border-amber hover:bg-amber/8'
      : 'border-primary/40 text-primary hover:border-primary hover:bg-primary/8';

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void onFileSelected(file);
    }
  };

  return (
    <div className="w-full min-w-0 space-y-1.5">
      {hasPhoto && readyText && (
        <div
          role="status"
          aria-live="polite"
          className={`break-words text-xs font-bold ${
            variant === 'amber' ? 'text-amber' : 'text-emerald'
          }`}
        >
          {readyText}
        </div>
      )}
      <div className="grid w-full min-w-0 grid-cols-2 gap-2">
        <label
          className={`flex min-h-[68px] min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-dashed bg-surface px-2 py-2.5 text-center text-[11.5px] font-bold transition-[colors,transform] duration-150 active:scale-[0.98] focus-within:ring-2 focus-within:ring-primary/40 motion-reduce:transition-none sm:min-h-14 sm:flex-row sm:gap-2 sm:px-3 sm:py-2 sm:text-xs ${borderClass}`}
        >
          <Camera className="h-4.5 w-4.5 shrink-0 sm:h-4 sm:w-4" />
          <span className="min-w-0 break-words leading-tight">{cameraLabel}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleChange}
            className="sr-only"
          />
        </label>

        <label
          className={`flex min-h-[68px] min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-dashed bg-surface px-2 py-2.5 text-center text-[11.5px] font-bold transition-[colors,transform] duration-150 active:scale-[0.98] focus-within:ring-2 focus-within:ring-primary/40 motion-reduce:transition-none sm:min-h-14 sm:flex-row sm:gap-2 sm:px-3 sm:py-2 sm:text-xs ${galleryBorderClass}`}
        >
          <ImageIcon className="h-4.5 w-4.5 shrink-0 sm:h-4 sm:w-4" />
          <span className="min-w-0 break-words leading-tight">{galleryLabel}</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleChange}
            className="sr-only"
          />
        </label>
      </div>
    </div>
  );
};
