import React from 'react';

interface LoadingFallbackProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  text?: string;
  className?: string;
}

export function LoadingFallback({ 
  size = 'md', 
  text = 'Cargando...', 
  className = '' 
}: LoadingFallbackProps) {
  return React.createElement('div', {
    className: 'flex flex-col items-center justify-center gap-3 ' + (className || ''),
    style: { padding: '2rem' }
  },
    React.createElement('div', {
      className: 'spinner',
      style: { width: '32px', height: '32px' }
    }),
    text && React.createElement('p', { style: { color: '#b3b3b3' } }, text)
  );
}

export function Skeleton(props: { className?: string; style?: React.CSSProperties }) {
  const className = props.className || '';
  const style = props.style;
  return React.createElement('div', {
    className: 'skeleton ' + className,
    style: style
  });
}

export function SkeletonCard(props: { className?: string }) {
  const className = props.className || '';
  return React.createElement('div', { className: 'card ' + className, style: { background: '#141414', borderRadius: '12px', overflow: 'hidden' } },
    React.createElement('div', { className: 'aspect-[2/3] w-full rounded-t-lg', style: { background: '#1e1e1e' } }),
    React.createElement('div', { style: { padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px' } },
      React.createElement('div', { className: 'h-4 w-3/4 rounded', style: { background: '#1e1e1e' } }),
      React.createElement('div', { className: 'h-4 w-1/2 rounded', style: { background: '#1e1e1e' } }),
      React.createElement('div', { className: 'h-3 w-1/3 rounded', style: { background: '#1e1e1e' } })
    )
  );
}

export function SkeletonRow(props: { count?: number; itemType?: 'poster' | 'landscape' }) {
  const count = props.count || 5;
  const itemType = props.itemType || 'poster';
  const isPoster = itemType === 'poster';
  const width = isPoster ? '180px' : '280px';
  const aspectRatio = isPoster ? '2/3' : '16/9';
  
  const items = Array.from({ length: count }).map((_, i) => 
    React.createElement('div', {
      key: i,
      style: {
        flexShrink: 0,
        borderRadius: '8px',
        background: '#1e1e1e',
        width: width,
        aspectRatio: aspectRatio
      }
    })
  );
  
  return React.createElement('div', {
    style: { 
      display: 'flex', 
      gap: '12px', 
      paddingBottom: '16px',
      overflowX: 'auto',
      scrollbarWidth: 'none'
    }
  }, ...items);
}

export function SkeletonText(props: { lines?: number; className?: string }) {
  const lines = props.lines || 3;
  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
    Array.from({ length: lines }).map((_, i) => 
      React.createElement('div', { 
        key: i, 
        style: { 
          height: '16px', 
          borderRadius: '4px', 
          background: '#1e1e1e',
          width: i === lines - 1 ? '60%' : '100%'
        } 
      })
    )
  );
}

export function SkeletonAvatar(props: { size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const size = props.size || 'md';
  const sizes = {
    sm: { width: '32px', height: '32px' },
    md: { width: '40px', height: '40px' },
    lg: { width: '56px', height: '56px' },
    xl: { width: '80px', height: '80px' }
  };
  const s = sizes[size] || sizes.md;
  return React.createElement('div', { 
    style: { 
      width: s.width, 
      height: s.height, 
      borderRadius: '50%', 
      background: '#1e1e1e' 
    } 
  });
}

export function SkeletonButton(props: { className?: string }) {
  return React.createElement('div', { style: { height: '40px', width: '96px', borderRadius: '8px', background: '#1e1e1e' } });
}