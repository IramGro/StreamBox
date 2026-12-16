// STREAMBOX - Parental Control (PIN + Adult content filter)

import type { UIContentItem } from '../models';

const PARENTAL_KEY = 'streambox_parental_v1';

export interface ParentalConfig {
  hideAdult: boolean;
  pin: string; // 4 digits, empty if not set
}

const DEFAULT_PARENTAL: ParentalConfig = {
  hideAdult: false,
  pin: '',
};

const ADULT_PATTERN = /\b(adult|adulto|adultos|xxx|18\+|\+18|porn|porno|erotic|erotico|hentai|nsfw)\b/i;

export function getParentalConfig(): ParentalConfig {
  try {
    const raw = localStorage.getItem(PARENTAL_KEY);
    if (!raw) return DEFAULT_PARENTAL;
    const parsed = JSON.parse(raw);
    return {
      hideAdult: Boolean(parsed.hideAdult),
      pin: typeof parsed.pin === 'string' ? parsed.pin : '',
    };
  } catch {
    return DEFAULT_PARENTAL;
  }
}

export function saveParentalConfig(config: ParentalConfig): void {
  try {
    localStorage.setItem(PARENTAL_KEY, JSON.stringify(config));
    window.dispatchEvent(new CustomEvent('streambox:parental-change', { detail: config }));
  } catch {
    // ignore storage errors
  }
}

export function isAdultItem(item: UIContentItem): boolean {
  const fields: string[] = [
    item.name || '',
    item.group || '',
    ...(item.categories || []),
    ...(item.genres || []),
  ];
  return fields.some((field) => ADULT_PATTERN.test(field));
}

export function filterParentalItems<T extends UIContentItem>(items: T[]): T[] {
  const { hideAdult } = getParentalConfig();
  if (!hideAdult) return items;
  return items.filter((item) => !isAdultItem(item));
}
