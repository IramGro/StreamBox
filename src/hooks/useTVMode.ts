import { useState, useEffect, useCallback } from 'react';
import { storage } from '../services/storage';

export function useTVMode() {
  const [isTVMode, setIsTVMode] = useState(false);

  useEffect(() => {
    // Check localStorage for saved preference
    const saved = localStorage.getItem('streambox_tvMode');
    if (saved !== null) {
      setIsTVMode(JSON.parse(saved));
    }
    
    // Auto-detect TV platform
    const isTV = detectTVPlatform();
    if (isTV && saved === null) {
      setIsTVMode(true);
    }
  }, []);

  const toggleTVMode = useCallback(() => {
    setIsTVMode(prev => {
      const next = !prev;
      localStorage.setItem('streambox_tvMode', JSON.stringify(next));
      document.body.classList.toggle('tv-mode', next);
      return next;
    });
  }, []);

  return { isTVMode, toggleTVMode };
}

function detectTVPlatform(): boolean {
  const ua = navigator.userAgent.toLowerCase();
  
  // Samsung Tizen
  if (ua.includes('tizen')) return true;
  
  // LG webOS
  if (ua.includes('webos')) return true;
  
  // Android TV
  if (ua.includes('android') && (ua.includes('tv') || ua.includes('googletv'))) return true;
  
  // Apple TV
  if (ua.includes('appletv')) return true;
  
  // Roku
  if (ua.includes('roku')) return true;
  
  // Firefox TV / KaiOS
  if (ua.includes('karios') || ua.includes('fxos')) return true;
  
  // Generic TV detection (large screen, no touch)
  if (window.screen.width >= 1280 && !('ontouchstart' in window)) {
    // Could be a TV browser
  }
  
  return false;
}

// TV Navigation helper
export function useTVNavigation(onNavigate: (direction: 'up' | 'down' | 'left' | 'right' | 'enter' | 'back') => void) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const keyMap: Record<string, 'up' | 'down' | 'left' | 'right' | 'enter' | 'back'> = {
        'ArrowUp': 'up',
        'ArrowDown': 'down',
        'ArrowLeft': 'left',
        'ArrowRight': 'right',
        'Enter': 'enter',
        'Backspace': 'back',
        'Escape': 'back',
        'MediaTrackNext': 'right',
        'MediaTrackPrevious': 'left',
        'MediaPlayPause': 'enter'
      };
      
      const direction = keyMap[e.key];
      if (direction) {
        e.preventDefault();
        onNavigate(direction);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onNavigate]);
}

// Focus management for TV mode
export function useFocusManagement() {
  const focusableSelector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"]), .tv-focusable';
  
  const focusNext = useCallback((container: HTMLElement, direction: 'next' | 'prev') => {
    const focusable = Array.from(container.querySelectorAll<HTMLElement>(focusableSelector))
      .filter(el => el.offsetParent !== null && !el.hasAttribute('disabled'));
    
    const activeIndex = focusable.findIndex(el => el === document.activeElement);
    const nextIndex = direction === 'next' 
      ? (activeIndex + 1) % focusable.length 
      : (activeIndex - 1 + focusable.length) % focusable.length;
    
    focusable[nextIndex]?.focus();
  }, []);

  const focusDirectional = useCallback((container: HTMLElement, direction: 'up' | 'down' | 'left' | 'right') => {
    const focusable = Array.from(container.querySelectorAll<HTMLElement>(focusableSelector))
      .filter(el => el.offsetParent !== null && !el.hasAttribute('disabled'));
    
    const current = document.activeElement as HTMLElement;
    if (!current || !container.contains(current)) {
      focusable[0]?.focus();
      return;
    }

    const currentRect = current.getBoundingClientRect();
    let bestMatch: HTMLElement | null = null;
    let bestDistance = Infinity;

    focusable.forEach(el => {
      if (el === current) return;
      const rect = el.getBoundingClientRect();
      let distance = 0;

      switch (direction) {
        case 'right':
          if (rect.left >= currentRect.right) distance = rect.left - currentRect.right + Math.abs(rect.top - currentRect.top);
          break;
        case 'left':
          if (rect.right <= currentRect.left) distance = currentRect.left - rect.right + Math.abs(rect.top - currentRect.top);
          break;
        case 'down':
          if (rect.top >= currentRect.bottom) distance = rect.top - currentRect.bottom + Math.abs(rect.left - currentRect.left);
          break;
        case 'up':
          if (rect.bottom <= currentRect.top) distance = currentRect.top - rect.bottom + Math.abs(rect.left - currentRect.left);
          break;
      }

      if (distance > 0 && distance < bestDistance) {
        bestDistance = distance;
        bestMatch = el;
      }
    });

    bestMatch?.focus();
  }, []);

  return { focusNext, focusDirectional };
}