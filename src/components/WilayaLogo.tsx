import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { cx } from './ui';

export type WilayaLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<WilayaLogoSize, string> = {
  xs: 'h-7 w-7',
  sm: 'h-9 w-9',
  md: 'h-11 w-11',
  lg: 'h-14 w-14',
  xl: 'h-20 w-20',
};

interface WilayaLogoProps {
  size?: WilayaLogoSize;
  className?: string;
  alt?: string;
}

export const WILAYA_LOGO_SRC = '/assets/wilaya-logo.png';

export const WilayaLogo: React.FC<WilayaLogoProps> = ({
  size = 'sm',
  className = '',
  alt = "Logo officiel de la Wilaya d'Alger (16)",
}) => {
  const [imgError, setImgError] = useState(false);

  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center bg-transparent select-none',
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
          width={160}
          height={160}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-contain drop-shadow-[0_1px_2px_rgba(11,27,51,0.18)]"
        />
      )}
    </span>
  );
};
