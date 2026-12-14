import React, { useState } from 'react';
import { Navigation } from 'lucide-react';
import { cx } from './ui';

export type ScooterLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const ROUNDED_SIZE_CLASSES: Record<ScooterLogoSize, string> = {
  xs: 'h-7 w-7 rounded-lg',
  sm: 'h-9 w-9 rounded-[var(--radius-control)]',
  md: 'h-11 w-11 rounded-xl',
  lg: 'h-14 w-14 rounded-2xl',
  xl: 'h-20 w-20 rounded-2xl',
};

const CIRCLE_SIZE_CLASSES: Record<ScooterLogoSize, string> = {
  xs: 'h-7 w-7 rounded-full',
  sm: 'h-9 w-9 rounded-full',
  md: 'h-11 w-11 rounded-full',
  lg: 'h-14 w-14 rounded-full',
  xl: 'h-20 w-20 rounded-full',
};

interface ScooterLogoProps {
  size?: ScooterLogoSize;
  shape?: 'rounded' | 'circle';
  className?: string;
  alt?: string;
}

export const SCOOTER_LOGO_SRC = '/assets/scooter-badge.jpg';

export const ScooterLogo: React.FC<ScooterLogoProps> = ({
  size = 'sm',
  shape = 'rounded',
  className = '',
  alt = "Brigade Scooter · Wilaya d'Alger (Alger La Blanche)",
}) => {
  const [imgError, setImgError] = useState(false);

  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center overflow-hidden bg-slate-900 ring-1 ring-line/80 shadow-xs select-none',
        shape === 'circle'
          ? CIRCLE_SIZE_CLASSES[size]
          : ROUNDED_SIZE_CLASSES[size],
        className
      )}
    >
      {imgError ? (
        <Navigation className="h-1/2 w-1/2 text-emerald" strokeWidth={2} />
      ) : (
        <img
          src={SCOOTER_LOGO_SRC}
          alt={alt}
          width={160}
          height={160}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover object-top"
        />
      )}
    </span>
  );
};
