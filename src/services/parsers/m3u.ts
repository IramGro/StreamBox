// STREAMBOX - M3U/M3U8 Parser

import { UIContentItem, ContentType } from '../../models';

export interface M3UEntry {
  name: string;
  url: string;
  logo?: string;
  group?: string;
  tvgId?: string;
  tvgName?: string;
  tvgLogo?: string;
  tvgShift?: number;
  tvgRec?: boolean;
  catchup?: boolean;
  timeshift?: boolean;
  duration?: number;
  attributes: Record<string, string>;
}

export interface M3UParseResult {
  entries: M3UEntry[];
  errors: string[];
  totalLines: number;
}

export function parseM3U(content: string, providerId: string): M3UParseResult {
  const lines = content.split('\n').map(l => l.trim());
  const entries: M3UEntry[] = [];
  const errors: string[] = [];
  let currentEntry: Partial<M3UEntry> = {};
  let isExtInf = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    
    if (!line || line.startsWith('#EXTM3U')) continue;
    
    if (line.startsWith('#EXTINF:')) {
      isExtInf = true;
      currentEntry = parseExtInf(line);
      continue;
    }
    
    if (line.startsWith('#EXTVLCOPT:')) {
      // VLC specific options
      const opt = line.substring('#EXTVLCOPT:'.length);
      const eqIndex = opt.indexOf('=');
      if (eqIndex > 0) {
        currentEntry.attributes = currentEntry.attributes || {};
        currentEntry.attributes[opt.substring(0, eqIndex)] = opt.substring(eqIndex + 1);
      }
      continue;
    }
    
    if (line.startsWith('#EXTGRP:')) {
      currentEntry.group = line.substring('#EXTGRP:'.length);
      continue;
    }
    
    if (line.startsWith('#')) {
      // Other EXT tags - store in attributes
      currentEntry.attributes = currentEntry.attributes || {};
      currentEntry.attributes[line] = '';
      continue;
    }
    
    // This should be the URL
    if (isExtInf && line) {
      currentEntry.url = line;
      
      // Validate URL
      if (isValidUrl(currentEntry.url)) {
        entries.push({
          name: currentEntry.name || 'Sin nombre',
          url: currentEntry.url,
          logo: currentEntry.logo || currentEntry.tvgLogo,
          group: currentEntry.group,
          tvgId: currentEntry.tvgId,
          tvgName: currentEntry.tvgName,
          tvgLogo: currentEntry.tvgLogo,
          tvgShift: currentEntry.tvgShift,
          tvgRec: currentEntry.tvgRec,
          catchup: currentEntry.catchup,
          timeshift: currentEntry.timeshift,
          duration: currentEntry.duration,
          attributes: currentEntry.attributes || {}
        });
      } else {
        errors.push(`Línea ${i + 1}: URL inválida - ${line}`);
      }
      
      currentEntry = {};
      isExtInf = false;
    } else if (line && !line.startsWith('#')) {
      // URL without EXTINF
      if (isValidUrl(line)) {
        entries.push({
          name: `Canal ${entries.length + 1}`,
          url: line,
          attributes: {}
        });
      }
    }
  }

  return { entries, errors, totalLines: lines.length };
}

function parseExtInf(line: string): Partial<M3UEntry> {
  const entry: Partial<M3UEntry> = { attributes: {} };
  
  // Format: #EXTINF:-1 tvg-id="..." tvg-name="..." tvg-logo="..." group-title="...",Channel Name
  const extInfMatch = line.match(/^#EXTINF:(-?\d+)(?:\s+(.*?))?,(.*?)$/);
  
  if (!extInfMatch) return entry;
  
  const duration = parseInt(extInfMatch[1], 10);
  const attributes = extInfMatch[2] || '';
  const name = extInfMatch[3]?.trim() || 'Sin nombre';
  
  entry.name = name;
  entry.duration = duration >= 0 ? duration : undefined;
  
  // Parse attributes
  const attrRegex = /(\w+(?:-\w+)*)\s*=\s*"([^"]*)"/g;
  let match;
  while ((match = attrRegex.exec(attributes)) !== null) {
    const [, key, value] = match;
    entry.attributes[key] = value;
    
    // Map known attributes
    switch (key.toLowerCase()) {
      case 'tvg-id':
        entry.tvgId = value;
        break;
      case 'tvg-name':
        entry.tvgName = value;
        break;
      case 'tvg-logo':
        entry.tvgLogo = value;
        break;
      case 'tvg-shift':
        entry.tvgShift = parseInt(value, 10) || 0;
        break;
      case 'tvg-rec':
        entry.tvgRec = value.toLowerCase() === 'true' || value === '1';
        break;
      case 'group-title':
        entry.group = value;
        break;
      case 'catchup':
        entry.catchup = value.toLowerCase() === 'true' || value === '1';
        break;
      case 'timeshift':
        entry.timeshift = value.toLowerCase() === 'true' || value === '1';
        break;
    }
  }
  
  return entry;
}

function isValidUrl(str: string): boolean {
  try {
    const url = new URL(str);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

// Convert M3U entries to UIContentItem
export function m3uEntriesToContent(
  entries: M3UEntry[], 
  providerId: string
): UIContentItem[] {
  return entries.map((entry, index) => {
    const contentId = `m3u_${providerId}_${index}_${hashString(entry.url)}`;
    const isLive = !entry.duration || entry.duration === -1 || entry.duration === 0;
    
    return {
      id: contentId,
      providerId,
      type: isLive ? 'live' : 'movie' as ContentType,
      name: entry.name,
      description: '',
      poster: entry.logo || entry.tvgLogo,
      logo: entry.logo || entry.tvgLogo,
      backdrop: entry.logo || entry.tvgLogo,
      genres: entry.group ? [entry.group] : ['General'],
      categories: entry.group ? [`cat_${providerId}_${entry.group}`] : [],
      year: new Date().getFullYear(),
      duration: entry.duration && entry.duration > 0 ? entry.duration : undefined,
      streamUrl: entry.url,
      group: entry.group,
      metadata: {
        m3uEntry: true,
        tvgId: entry.tvgId,
        tvgName: entry.tvgName,
        tvgShift: entry.tvgShift,
        tvgRec: entry.tvgRec,
        catchup: entry.catchup,
        timeshift: entry.timeshift,
        originalAttributes: entry.attributes
      },
      availability: 'available',
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  });
}

// Simple hash for generating IDs
function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
}

// Parse M3U from URL
export async function fetchAndParseM3U(url: string, providerId: string): Promise<M3UParseResult> {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'STREAMBOX/1.0'
      }
    });
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    
    const content = await response.text();
    return parseM3U(content, providerId);
  } catch (err) {
    return {
      entries: [],
      errors: [err instanceof Error ? err.message : 'Error fetching M3U'],
      totalLines: 0
    };
  }
}

// Detect if content is M3U
export function isM3UContent(content: string): boolean {
  return content.trim().startsWith('#EXTM3U');
}