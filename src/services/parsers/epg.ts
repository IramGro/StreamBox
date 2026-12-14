// STREAMBOX - EPG XMLTV Parser

import { EPGProgram, EPGData } from '../../models';

export interface EPGParseResult {
  programs: EPGProgram[];
  errors: string[];
  channels: Map<string, { id: string; name: string; logo?: string }>;
}

export function parseXMLTV(xmlContent: string): EPGParseResult {
  const programs: EPGProgram[] = [];
  const errors: string[] = [];
  const channels = new Map<string, { id: string; name: string; logo?: string }>();
  
  try {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlContent, 'application/xml');
    
    // Check for parse errors
    const parseError = xmlDoc.querySelector('parsererror');
    if (parseError) {
      errors.push('XML parse error: ' + parseError.textContent);
      return { programs, errors, channels };
    }
    
    // Parse channels
    const channelElements = xmlDoc.querySelectorAll('channel');
    channelElements.forEach(channelEl => {
      const id = channelEl.getAttribute('id');
      if (!id) return;
      
      const displayName = channelEl.querySelector('display-name');
      const icon = channelEl.querySelector('icon');
      
      channels.set(id, {
        id,
        name: displayName?.textContent || id,
        logo: icon?.getAttribute('src')
      });
    });
    
    // Parse programmes
    const programmeElements = xmlDoc.querySelectorAll('programme');
    programmeElements.forEach(programmeEl => {
      try {
        const channelId = programmeEl.getAttribute('channel');
        const start = programmeEl.getAttribute('start');
        const stop = programmeEl.getAttribute('stop');
        
        if (!channelId || !start || !stop) {
          errors.push('Programa incompleto: falta channel, start o stop');
          return;
        }
        
        const titleEl = programmeEl.querySelector('title');
        const descEl = programmeEl.querySelector('desc');
        const categoryEl = programmeEl.querySelector('category');
        const episodeNumEl = programmeEl.querySelector('episode-num');
        const ratingEl = programmeEl.querySelector('rating');
        const iconEl = programmeEl.querySelector('icon');
        
        const startTime = parseXMLTVTime(start);
        const endTime = parseXMLTVTime(stop);
        
        if (isNaN(startTime) || isNaN(endTime)) {
          errors.push(`Tiempo inválido para programa en canal ${channelId}`);
          return;
        }
        
        // Parse season/episode from episode-num (format: S01E02 or 1.2)
        let season: number | undefined;
        let episode: number | undefined;
        if (episodeNumEl) {
          const epText = episodeNumEl.textContent || '';
          const seasonMatch = epText.match(/S(\d+)E(\d+)/i) || epText.match(/(\d+)\.(\d+)/);
          if (seasonMatch) {
            season = parseInt(seasonMatch[1], 10);
            episode = parseInt(seasonMatch[2], 10);
          }
        }
        
        const program: EPGProgram = {
          id: `${channelId}_${start}_${titleEl?.textContent || 'unknown'}`,
          channelId,
          title: titleEl?.textContent || 'Sin título',
          description: descEl?.textContent,
          start: startTime,
          end: endTime,
          category: categoryEl?.textContent,
          season,
          episode,
          episodeTitle: titleEl?.textContent,
          rating: ratingEl?.textContent,
          icon: iconEl?.getAttribute('src'),
          isLive: false,
          isNew: programmeEl.getAttribute('new') === 'true'
        };
        
        programs.push(program);
      } catch (err) {
        errors.push(`Error parseando programa: ${err instanceof Error ? err.message : 'Error'}`);
      }
    });
    
  } catch (err) {
    errors.push(`Error general parseando XMLTV: ${err instanceof Error ? err.message : 'Error'}`);
  }
  
  return { programs, errors, channels };
}

function parseXMLTVTime(timeStr: string): number {
  // Format: YYYYMMDDHHMMSS +ZZZZ or YYYYMMDDHHMMSS
  // Example: 20240115203000 +0000
  const match = timeStr.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-]\d{4}))?/);
  
  if (!match) return NaN;
  
  const [, year, month, day, hour, minute, second, tz] = match;
  
  // XMLTV times are typically in UTC with timezone offset
  let date: Date;
  
  if (tz) {
    // Parse with timezone offset
    const tzSign = tz[0] === '+' ? 1 : -1;
    const tzHours = parseInt(tz.substring(1, 3), 10);
    const tzMinutes = parseInt(tz.substring(3, 5), 10);
    const tzOffset = tzSign * (tzHours * 60 + tzMinutes);
    
    date = new Date(
      Date.UTC(
        parseInt(year, 10),
        parseInt(month, 10) - 1,
        parseInt(day, 10),
        parseInt(hour, 10),
        parseInt(minute, 10),
        parseInt(second, 10)
      ) - tzOffset * 60 * 1000
    );
  } else {
    // Assume UTC
    date = new Date(
      Date.UTC(
        parseInt(year, 10),
        parseInt(month, 10) - 1,
        parseInt(day, 10),
        parseInt(hour, 10),
        parseInt(minute, 10),
        parseInt(second, 10)
      )
    );
  }
  
  return date.getTime();
}

// Fetch and parse EPG from URL
export async function fetchAndParseEPG(url: string): Promise<EPGParseResult> {
  try {
    const response = await fetch(url, {
      headers: {
        'Accept': 'application/xml, text/xml, */*',
        'User-Agent': 'STREAMBOX/1.0'
      }
    });
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    
    const contentType = response.headers.get('content-type') || '';
    let xmlContent = await response.text();
    
    // Handle gzipped content
    if (contentType.includes('gzip') || url.endsWith('.gz')) {
      try {
        const decompressionStream = new DecompressionStream('gzip');
        const blob = new Blob([xmlContent], { type: 'application/gzip' });
        const decompressed = await blob.stream().pipeThrough(decompressionStream)
          .pipeTo(new WritableStream({
            write(chunk) { xmlContent = new TextDecoder().decode(chunk); }
          }));
      } catch {
        // If decompression fails, try as plain text
      }
    }
    
    return parseXMLTV(xmlContent);
  } catch (err) {
    return {
      programs: [],
      errors: [err instanceof Error ? err.message : 'Error fetching EPG'],
      channels: new Map()
    };
  }
}

// Merge EPG programs into channel map for quick lookup
export function mergeEPGIntoChannels(
  epgResult: EPGParseResult
): Map<string, EPGProgram[]> {
  const channelPrograms = new Map<string, EPGProgram[]>();
  
  for (const program of epgResult.programs) {
    if (!channelPrograms.has(program.channelId)) {
      channelPrograms.set(program.channelId, []);
    }
    channelPrograms.get(program.channelId)!.push(program);
  }
  
  // Sort programs by start time
  for (const [, programs] of channelPrograms) {
    programs.sort((a, b) => a.start - b.start);
  }
  
  return channelPrograms;
}

// Generate EPG data for storage.
// Flat `programs` list: the Live TV page consumes it directly.
export function generateEPGData(
  epgResult: EPGParseResult,
  source: string,
  url?: string
): EPGData {
  return {
    programs: epgResult.programs,
    generatedAt: Date.now(),
    source,
    url
  };
}