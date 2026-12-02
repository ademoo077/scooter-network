import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { cx } from './ui';

export type WilayaLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<WilayaLogoSize, string> = {
  xs: 'h-7 w-7 rounded-lg p-0.5',
  sm: 'h-9 w-9 rounded-[var(--radius-control)] p-0.5',
  md: 'h-11 w-11 rounded-xl p-1',
  lg: 'h-14 w-14 rounded-2xl p-1',
  xl: 'h-20 w-20 rounded-2xl p-1.5',
};

interface WilayaLogoProps {
  size?: WilayaLogoSize;
  className?: string;
  alt?: string;
}

export const WILAYA_LOGO_SRC = '/assets/aistudio/image_183cc1f3.png';

export const WilayaLogo: React.FC<WilayaLogoProps> = ({
  size = 'sm',
  className = '',
  alt = "Armoiries officielles de la Wilaya d'Alger (16)",
}) => {
  const [imgError, setImgError] = useState(false);

  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center overflow-hidden bg-white ring-1 ring-line/80 shadow-xs select-none',
        SIZE_CLASSES[size],
        className
      )}
    >
      {imgError ? (
        <ShieldCheck className="h-2/3 w-2/3 text-primary" strokeWidth={1.75} />
      ) : (
        <img
          src={WILAYA_LOGO_SRC}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-contain"
        />
      )}
    </span>
  );
};
