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
    <div className="space-y-1.5">
      {hasPhoto && readyText && (
        <div
          className={`text-[11px] font-bold ${
            variant === 'amber' ? 'text-amber' : 'text-emerald'
          }`}
        >
          {readyText}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label
          className={`flex min-h-13 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-surface px-3 py-2 text-center text-xs font-extrabold transition-colors ${borderClass}`}
        >
          <Camera className="h-4 w-4 shrink-0" />
          <span className="leading-tight">{cameraLabel}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleChange}
            className="hidden"
          />
        </label>

        <label
          className={`flex min-h-13 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-surface px-3 py-2 text-center text-xs font-extrabold transition-colors ${galleryBorderClass}`}
        >
          <ImageIcon className="h-4 w-4 shrink-0" />
          <span className="leading-tight">{galleryLabel}</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleChange}
            className="hidden"
          />
        </label>
      </div>
    </div>
  );
};
