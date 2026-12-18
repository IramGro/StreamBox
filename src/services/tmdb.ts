// STREAMBOX - Optional TMDB Metadata Enrichment (synopses, ratings, HD posters, trailers)

const TMDB_KEY_STORAGE = 'streambox_tmdb_api_key';
const TMDB_CACHE_PREFIX = 'streambox_tmdb_cache_';

export interface TmdbMetadata {
  overview?: string;
  rating?: number;
  poster?: string;
  backdrop?: string;
  trailerUrl?: string;
}

export function getTmdbApiKey(): string {
  try {
    return (localStorage.getItem(TMDB_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setTmdbApiKey(key: string): void {
  try {
    const clean = key.trim();
    if (clean) localStorage.setItem(TMDB_KEY_STORAGE, clean);
    else localStorage.removeItem(TMDB_KEY_STORAGE);
  } catch {
    // ignore
  }
}

export async function fetchTmdbMetadata(
  title: string,
  type: 'movie' | 'series',
  year?: number
): Promise<TmdbMetadata | null> {
  const apiKey = getTmdbApiKey();
  if (!apiKey || !title) return null;

  const cleanTitle = title.replace(/\(\d{4}\)/g, '').replace(/\[.*?\]/g, '').trim();
  const cacheKey = `${TMDB_CACHE_PREFIX}${type}_${cleanTitle.toLowerCase()}_${year || ''}`;

  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) return JSON.parse(cached) as TmdbMetadata;
  } catch {
    // ignore
  }

  try {
    const endpoint = type === 'movie' ? 'movie' : 'tv';
    const yearParam = year ? (type === 'movie' ? `&year=${year}` : `&first_air_date_year=${year}`) : '';
    const searchUrl = `https://api.themoviedb.org/3/search/${endpoint}?api_key=${encodeURIComponent(
      apiKey
    )}&language=es-MX&query=${encodeURIComponent(cleanTitle)}${yearParam}`;

    const res = await fetch(searchUrl);
    if (!res.ok) return null;
    const data = await res.json();
    const match = data?.results?.[0];
    if (!match) return null;

    const meta: TmdbMetadata = {
      overview: match.overview || undefined,
      rating: typeof match.vote_average === 'number' && match.vote_average > 0 ? match.vote_average : undefined,
      poster: match.poster_path ? `https://image.tmdb.org/t/p/w500${match.poster_path}` : undefined,
      backdrop: match.backdrop_path ? `https://image.tmdb.org/t/p/w1280${match.backdrop_path}` : undefined,
    };

    try {
      localStorage.setItem(cacheKey, JSON.stringify(meta));
    } catch {
      // ignore quota errors
    }
    return meta;
  } catch {
    return null;
  }
}
