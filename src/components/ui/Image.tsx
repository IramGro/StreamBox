// STREAMBOX - Robust Image Component with Fallbacks

import React, { useState, useEffect } from 'react';
import { proxyXtreamUrl } from '../../services/xtream/proxy';

interface ImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
  fallbackSrc?: string;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  type?: 'poster' | 'logo' | 'backdrop' | 'avatar' | 'channel';
}

const typePlaceholders: Record<string, string> = {
  poster: '🎬',
  logo: '📺',
  backdrop: '🖼️',
  avatar: '👤',
  channel: '📡',
};

function optimizeImageUrl(url?: string, type?: string): string | undefined {
  if (!url) return undefined;
  let resolved = proxyXtreamUrl(url);
  if (
    type === 'poster' &&
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('tizen-tv') &&
    resolved.includes('image.tmdb.org/t/p/')
  ) {
    resolved = resolved.replace(/\/t\/p\/(original|w500|w780|w1280)\//i, '/t/p/w300/');
  }
  return resolved;
}

export function RobustImage({ 
  src, 
  fallbackSrc, 
  placeholder, 
  className = '', 
  style = {},
  type = 'poster',
  onError,
  onLoad,
  ...props
}: ImageProps) {
  const resolvedSrc = optimizeImageUrl(src, type);
  const resolvedFallback = optimizeImageUrl(fallbackSrc, type);

  const [currentSrc, setCurrentSrc] = useState<string | undefined>(resolvedSrc);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isPlaceholder, setIsPlaceholder] = useState(false);
  
  const handleError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    setHasError(true);
    setIsLoading(false);
    setIsPlaceholder(true);
    
    // Try fallback if available and not already tried
    if (resolvedFallback && currentSrc !== resolvedFallback) {
      setCurrentSrc(resolvedFallback);
      setHasError(false);
      setIsPlaceholder(false);
      return;
    }
    
    // Call original error handler if provided
    onError?.(e);
  };
  
  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    setIsLoading(false);
    setHasError(false);
    setIsPlaceholder(false);
    onLoad?.(e);
  };
  
  // Reset when src changes
  React.useEffect(() => {
    setCurrentSrc(resolvedSrc);
    setHasError(false);
    setIsPlaceholder(false);
    setIsLoading(true);
  }, [resolvedSrc]);
  
  // If we have an error and no fallback, show placeholder
  if (isPlaceholder || (!currentSrc && !resolvedFallback)) {
    return (
      <div 
        className={`image-placeholder ${className}`}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#1e1e1e',
          color: '#666',
          fontSize: '2rem',
          ...style
        }}
        {...props}
      >
        {placeholder || typePlaceholders[type] || '📺'}
      </div>
    );
  }
  
  return (
    <img
      src={currentSrc}
      referrerPolicy="no-referrer"
      decoding="async"
      className={`${className} ${isLoading ? 'loading' : ''} ${hasError ? 'error' : ''}`}
      style={{
        opacity: isLoading ? 0.5 : 1,
        transition: 'opacity 0.3s ease',
        ...style
      }}
      onError={handleError}
      onLoad={handleLoad}
      {...props}
    />
  );
}

// Specialized components for common use cases
export function PosterImage({ src, fallbackSrc, className, style, ...props }: ImageProps) {
  return (
    <RobustImage
      src={src}
      fallbackSrc={fallbackSrc}
      type="poster"
      className={`poster-image ${className}`}
      style={{ 
        width: '100%', 
        height: '100%', 
        objectFit: 'cover',
        borderRadius: 'inherit',
        ...style 
      }}
      {...props}
    />
  );
}

export function LogoImage({ src, fallbackSrc, className, style, ...props }: ImageProps) {
  return (
    <RobustImage
      src={src}
      fallbackSrc={fallbackSrc}
      type="logo"
      className={`logo-image ${className}`}
      style={{ 
        width: '100%', 
        height: '100%', 
        objectFit: 'contain',
        ...style 
      }}
      {...props}
    />
  );
}

export function BackdropImage({ src, fallbackSrc, className, style, ...props }: ImageProps) {
  return (
    <RobustImage
      src={src}
      fallbackSrc={fallbackSrc}
      type="backdrop"
      className={`backdrop-image ${className}`}
      style={{ 
        width: '100%', 
        height: '100%', 
        objectFit: 'cover',
        ...style 
      }}
      {...props}
    />
  );
}

export function ChannelLogoImage({ src, fallbackSrc, className, style, ...props }: ImageProps) {
  return (
    <RobustImage
      src={src}
      fallbackSrc={fallbackSrc}
      type="channel"
      className={`channel-logo ${className}`}
      style={{ 
        width: '100%', 
        height: '100%', 
        objectFit: 'contain',
        padding: '0.5rem',
        ...style 
      }}
      {...props}
    />
  );
}

export function AvatarImage({ src, fallbackSrc, className, style, ...props }: ImageProps) {
  return (
    <RobustImage
      src={src}
      fallbackSrc={fallbackSrc}
      type="avatar"
      className={`avatar-image ${className}`}
      style={{ 
        width: '100%', 
        height: '100%', 
        objectFit: 'cover',
        borderRadius: '50%',
        ...style 
      }}
      {...props}
    />
  );
}

export default RobustImage;