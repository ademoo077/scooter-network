import React, { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { getFallbackSessionToken } from '../../utils/api';

const MAX_CACHE_ENTRIES = 250;
const resolvedBlobCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string | null>>();

export function clearAuthorizedImageCache(): void {
  for (const blobUrl of resolvedBlobCache.values()) {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch {
      // ignore revoke error
    }
  }
  resolvedBlobCache.clear();
  inflightRequests.clear();
}

function isApiPhotoUrl(src: string): boolean {
  return src.startsWith('/api/');
}

function isSafeImageSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (/^data:image\/(?:jpeg|jpg|png|webp|gif|svg\+xml);/i.test(trimmed)) {
    return true;
  }
  if (/^blob:/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function fetchAuthorizedBlobUrl(src: string): Promise<string | null> {
  const cached = resolvedBlobCache.get(src);
  if (cached) return cached;

  const existing = inflightRequests.get(src);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const headers = new Headers();
      headers.set('X-Requested-With', 'XMLHttpRequest');
      const token = getFallbackSessionToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      const res = await fetch(src, {
        credentials: 'include',
        headers,
      });
      if (!res.ok) {
        return null;
      }

      const blob = await res.blob();
      if (!blob || blob.size === 0 || (blob.type && !blob.type.startsWith('image/'))) {
        return null;
      }

      const objectUrl = URL.createObjectURL(blob);
      if (resolvedBlobCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = resolvedBlobCache.keys().next().value;
        if (oldestKey) {
          const oldestUrl = resolvedBlobCache.get(oldestKey);
          resolvedBlobCache.delete(oldestKey);
          if (oldestUrl) {
            try {
              URL.revokeObjectURL(oldestUrl);
            } catch {
              // ignore
            }
          }
        }
      }
      resolvedBlobCache.set(src, objectUrl);
      return objectUrl;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(src);
    }
  })();

  inflightRequests.set(src, promise);
  return promise;
}

export interface AuthImgProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string;
  fallbackIconClassName?: string;
}

export const AuthImg: React.FC<AuthImgProps> = ({
  src,
  alt = '',
  className = '',
  fallbackIconClassName = 'h-4 w-4 opacity-60',
  onError,
  onClick,
  ...rest
}) => {
  const trimmed = src.trim();
  const safe = isSafeImageSrc(trimmed);
  const needsAuthFetch = safe && isApiPhotoUrl(trimmed);

  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => {
    if (!safe) return null;
    if (!needsAuthFetch) return trimmed;
    return resolvedBlobCache.get(trimmed) ?? null;
  });
  const [failed, setFailed] = useState<boolean>(() => !safe);

  useEffect(() => {
    if (!safe) {
      setResolvedSrc(null);
      setFailed(true);
      return;
    }

    if (!needsAuthFetch) {
      setResolvedSrc(trimmed);
      setFailed(false);
      return;
    }

    const cached = resolvedBlobCache.get(trimmed);
    if (cached) {
      setResolvedSrc(cached);
      setFailed(false);
      return;
    }

    let cancelled = false;
    setResolvedSrc(null);
    setFailed(false);

    void fetchAuthorizedBlobUrl(trimmed).then((blobUrl) => {
      if (cancelled) return;
      if (blobUrl) {
        setResolvedSrc(blobUrl);
        setFailed(false);
      } else {
        setResolvedSrc(null);
        setFailed(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [trimmed, safe, needsAuthFetch]);

  if (failed) {
    return (
      <span
        role="img"
        aria-label={alt || 'Image indisponible'}
        title={alt || 'Image indisponible'}
        onClick={onClick}
        className={`inline-flex items-center justify-center bg-canvas-soft text-muted border border-line/70 ${className}`}
      >
        <Camera className={fallbackIconClassName} strokeWidth={1.75} />
      </span>
    );
  }

  if (!resolvedSrc) {
    return (
      <span
        aria-hidden="true"
        className={`inline-block animate-pulse bg-canvas-soft ${className}`}
      />
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      onClick={onClick}
      onError={(e) => {
        if (needsAuthFetch) {
          resolvedBlobCache.delete(trimmed);
        }
        setFailed(true);
        onError?.(e);
      }}
      {...rest}
    />
  );
};
