'use client';

import React, { useState, useRef, useEffect } from 'react';
import Image from 'next/image';

interface SafeImageProps {
  src?: string;
  fallbackSrc?: string;
  alt?: string;
  className?: string;
  wrapperClassName?: string;
  enableBlurLoading?: boolean;
  sizes?: string;
  priority?: boolean;
  loading?: 'lazy' | 'eager';
  onLoad?: React.ReactEventHandler<HTMLImageElement>;
}

function normalizeImageSrc(src: string | undefined, fallback: string): string {
  const chosen = (src || fallback || '').trim();
  if (!chosen) return '';
  if (
    chosen.startsWith('/') ||
    chosen.startsWith('http://') ||
    chosen.startsWith('https://') ||
    chosen.startsWith('data:')
  ) {
    return chosen;
  }
  return `/${chosen}`;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  fallbackSrc = '/images/hero/hero_video_poster.jpg',
  alt = 'Adipozhi Restaurant',
  className = '',
  wrapperClassName = '',
  enableBlurLoading = true,
  sizes = '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw',
  priority = false,
  loading,
  onLoad,
}) => {
  const primarySrc = normalizeImageSrc(src, fallbackSrc);
  const normalizedFallback = normalizeImageSrc(fallbackSrc, '');

  const [imgSrc, setImgSrc] = useState<string>(primarySrc);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [hasError, setHasError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setImgSrc(primarySrc);
    setHasError(false);
  }, [primarySrc]);

  // If browser already finished loading from cache or SSR before hydration, mark loaded immediately.
  useEffect(() => {
    const node = imgRef.current;
    if (node && node.complete && node.naturalWidth > 0) {
      setLoadedSrc(imgSrc);
    }
  }, [imgSrc]);

  const isLoaded = loadedSrc === imgSrc;

  const handleError = () => {
    if (!hasError && normalizedFallback && imgSrc !== normalizedFallback) {
      setHasError(true);
      setImgSrc(normalizedFallback);
    } else {
      setLoadedSrc(imgSrc);
    }
  };

  const handleImageLoad: React.ReactEventHandler<HTMLImageElement> = (e) => {
    setLoadedSrc(imgSrc);
    onLoad?.(e);
  };

  const isApiOrData =
    imgSrc.startsWith('/api/') ||
    imgSrc.startsWith('data:') ||
    imgSrc.startsWith('http://') ||
    imgSrc.startsWith('https://');

  const effectiveLoading = priority ? undefined : loading ?? 'lazy';

  return (
    <div className={`relative overflow-hidden ${wrapperClassName || 'w-full h-full'}`}>
      {enableBlurLoading && !isLoaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 skeleton-shimmer z-10 pointer-events-none"
        />
      )}

      {imgSrc ? (
        <Image
          ref={imgRef}
          src={imgSrc}
          alt={alt}
          fill
          sizes={sizes}
          quality={75}
          priority={priority}
          loading={effectiveLoading}
          unoptimized={isApiOrData}
          decoding="async"
          onLoad={handleImageLoad}
          onError={handleError}
          className={`${className} transition-opacity duration-300 ease-out ${!enableBlurLoading || isLoaded ? 'opacity-100' : 'opacity-0'
            }`}
        />
      ) : null}
    </div>
  );
};
