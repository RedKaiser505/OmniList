import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { INITIAL_DATABASE } from './src/data/seedCatalog.ts';
import {
  DEFAULT_CATEGORIES,
  type ActivityRecord,
  type DatabasePayload,
  type ImportCandidate,
  type ListStatus,
  type MediaCategoryDef,
  type MediaEntry,
  type MediaType,
  type ReleaseStatus,
  type UserListItem,
} from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'omnidb.json');
const ADMIN_AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');

const VALID_RELEASE_STATUS = new Set<ReleaseStatus>(['RELEASING', 'FINISHED', 'UPCOMING', 'HIATUS']);
const VALID_LIST_STATUS = new Set<ListStatus>(['CURRENT', 'COMPLETED', 'PLANNING', 'PAUSED', 'DROPPED']);

let writeChain: Promise<void> = Promise.resolve();
let memoryDb: DatabasePayload | null = null;

function cloneSeed(): DatabasePayload {
  return JSON.parse(JSON.stringify(INITIAL_DATABASE)) as DatabasePayload;
}

function mergeDefaultCategories(existing?: MediaCategoryDef[]): MediaCategoryDef[] {
  const list = Array.isArray(existing) ? [...existing] : [];
  const existingIds = new Set(list.map((c) => c.id));
  for (const def of DEFAULT_CATEGORIES) {
    if (!existingIds.has(def.id)) {
      list.push(def);
    }
  }
  return list;
}

async function ensureDb(): Promise<DatabasePayload> {
  if (memoryDb) return memoryDb;
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabasePayload>;
    if (Array.isArray(parsed.media) && parsed.list && Array.isArray(parsed.activity)) {
      const mergedCategories = mergeDefaultCategories(parsed.categories);
      memoryDb = {
        categories: mergedCategories,
        media: parsed.media,
        list: parsed.list,
        activity: parsed.activity,
      };
      if (!Array.isArray(parsed.categories) || mergedCategories.length !== parsed.categories.length) {
        await persistDb(memoryDb);
      }
      return memoryDb;
    }
  } catch {
    // First boot or corrupt file falls back to clean seed
  }
  const seeded = cloneSeed();
  memoryDb = seeded;
  await persistDb(seeded);
  return seeded;
}

async function persistDb(db: DatabasePayload): Promise<void> {
  memoryDb = db;
  writeChain = writeChain.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = path.resolve(DATA_DIR, `omnidb.${crypto.randomUUID()}.tmp`);
    await fs.writeFile(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    await fs.rename(tmpFile, DB_FILE);
  });
  await writeChain;
}

function cleanText(input: unknown, maxLen = 4000): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeExternalUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'entry'}-${suffix}`;
}

function normalizeCategorySlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function ensureCategoryExists(
  db: DatabasePayload,
  typeSlug: string,
  customLabel?: string,
  defaultUnit?: string,
  defaultFormat?: string,
  accentColor?: string
): string {
  const normalized = normalizeCategorySlug(customLabel || typeSlug) || 'custom';
  if (!db.categories.some((c) => c.id === normalized)) {
    const pretty =
      cleanText(customLabel, 36) ||
      normalized
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    db.categories.push({
      id: normalized,
      label: pretty,
      plural: pretty,
      currentVerb: 'Tracking',
      defaultUnit: cleanText(defaultUnit, 24) || 'Episodes',
      defaultFormat: cleanText(defaultFormat, 36) || 'Standard',
      accentColor:
        accentColor && /^#[0-9A-Fa-f]{6}$/.test(accentColor)
          ? accentColor
          : pickAccentForType(normalized),
    });
  }
  return normalized;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid http:// or https:// URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames cannot be scraped.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Private or loopback IP addresses cannot be scraped.');
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) {
    throw new Error('Could not resolve hostname.');
  }
  for (const record of records) {
    if (isPrivateOrBlockedIp(record.address)) {
      throw new Error('Resolved host points to a restricted network range.');
    }
  }
  return parsed;
}

async function safeFetchPublicHtml(targetUrl: string): Promise<{ html: string; finalUrl: string }> {
  let currentUrl = targetUrl;
  for (let hop = 0; hop < 4; hop += 1) {
    const validated = await assertSafePublicUrl(currentUrl);
    const response = await fetch(validated.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(8500),
      headers: {
        'User-Agent': 'OmniListBot/1.0 (+https://omnidb.local; metadata-preview)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Redirect response missing destination.');
      currentUrl = new URL(location, validated).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`Remote site returned HTTP ${response.status}.`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      throw new Error('Target URL did not return an HTML page.');
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return { html: await response.text(), finalUrl: validated.toString() };
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    const MAX_BYTES = 1_500_000;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_BYTES) {
          chunks.push(value.subarray(0, Math.max(0, MAX_BYTES - (totalBytes - value.byteLength))));
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    }
    const merged = Buffer.concat(chunks).toString('utf8');
    return { html: merged, finalUrl: validated.toString() };
  }
  throw new Error('Too many redirects while fetching URL.');
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .trim();
}

function extractMetaMap(html: string): Record<string, string> {
  const map: Record<string, string> = {};
  const metaRegex = /<meta\s+([^>]*?)>/gi;
  let match: RegExpExecArray | null;
  while ((match = metaRegex.exec(html)) !== null) {
    const attrs = match[1];
    const keyMatch = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const contentMatch = /content\s*=\s*["']([^"']*)["']/i.exec(attrs);
    if (keyMatch && contentMatch) {
      const key = keyMatch[1].toLowerCase().trim();
      const value = decodeHtmlEntities(contentMatch[1]).trim();
      if (value && !map[key]) {
        map[key] = value;
      }
    }
  }
  return map;
}

function extractTitleTag(html: string): string {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m ? decodeHtmlEntities(m[1].replace(/\s+/g, ' ')) : '';
}

function extractJsonLd(html: string): Array<Record<string, unknown>> {
  const results: Array<Record<string, unknown>> = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object') results.push(item as Record<string, unknown>);
        }
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj['@graph'])) {
          for (const g of obj['@graph']) {
            if (g && typeof g === 'object') results.push(g as Record<string, unknown>);
          }
        } else {
          results.push(obj);
        }
      }
    } catch {
      // Ignore malformed ld+json blocks
    }
  }
  return results;
}

function inferMediaTypeFromContext(schemaType: string, urlStr: string, keywords: string): MediaType {
  const combined = `${schemaType} ${urlStr} ${keywords}`.toLowerCase();
  if (combined.includes('donghua') || combined.includes('chinese animation')) return 'donghua';
  if (combined.includes('k-drama') || combined.includes('kdrama') || combined.includes('c-drama') || combined.includes('mydramalist') || combined.includes('viki')) {
    return 'drama';
  }
  if (combined.includes('manhwa') || combined.includes('webtoon')) return 'manhwa';
  if (combined.includes('manga') || combined.includes('comic')) return 'manga';
  if (combined.includes('anime') || combined.includes('crunchyroll') || combined.includes('myanimelist') || combined.includes('anilist')) {
    return 'anime';
  }
  if (combined.includes('videogame') || combined.includes('steampowered') || combined.includes('igdb') || combined.includes('game')) {
    return 'game';
  }
  if (combined.includes('tvseries') || combined.includes('tvepisode') || combined.includes('tvmaze') || combined.includes('drama') || combined.includes('series')) {
    return combined.includes('drama') ? 'drama' : 'series';
  }
  if (combined.includes('book') || combined.includes('goodreads') || combined.includes('openlibrary') || combined.includes('novel')) {
    return 'book';
  }
  if (combined.includes('movie') || combined.includes('film') || combined.includes('letterboxd') || combined.includes('imdb')) {
    return 'film';
  }
  return 'series';
}

function addActivity(
  db: DatabasePayload,
  kind: ActivityRecord['kind'],
  entry: MediaEntry,
  summary: string
): void {
  db.activity.unshift({
    id: `act-${crypto.randomBytes(4).toString('hex')}`,
    kind,
    mediaId: entry.id,
    mediaTitle: entry.title,
    mediaType: entry.type,
    summary,
    createdAt: new Date().toISOString(),
  });
  if (db.activity.length > 80) {
    db.activity = db.activity.slice(0, 80);
  }
}

function pickAccentForType(type: MediaType): string {
  const palette: Record<string, string> = {
    anime: '#3DB4F2',
    donghua: '#38BDF8',
    drama: '#F472B6',
    manga: '#E85D75',
    manhwa: '#A78BFA',
    game: '#9281F7',
    film: '#F79A63',
    series: '#4CCA51',
    book: '#E1B555',
  };
  if (palette[type]) return palette[type];
  const fallbacks = ['#3DB4F2', '#F472B6', '#4CCA51', '#E1B555', '#A78BFA', '#F79A63'];
  let sum = 0;
  for (let i = 0; i < type.length; i += 1) sum += type.charCodeAt(i);
  return fallbacks[sum % fallbacks.length];
}

function countryCodeToLabel(code: unknown): string | undefined {
  switch (code) {
    case 'JP':
      return 'Japan';
    case 'CN':
      return 'China';
    case 'KR':
      return 'South Korea';
    case 'TW':
      return 'Taiwan';
    default:
      return typeof code === 'string' && code ? code : undefined;
  }
}

async function searchExternalSource(source: string, query: string): Promise<ImportCandidate[]> {
  const q = query.trim();
  if (!q) return [];

  if (source === 'anilist-anime' || source === 'anilist-manga' || source === 'anilist-donghua') {
    const type = source === 'anilist-manga' ? 'MANGA' : 'ANIME';
    const countryFilter = source === 'anilist-donghua' ? ', countryOfOrigin: "CN"' : '';
    const gql = `
      query ($search: String, $type: MediaType) {
        Page(page: 1, perPage: 12) {
          media(search: $search, type: $type${countryFilter}, sort: POPULARITY_DESC) {
            id
            title { romaji english native }
            format
            status
            countryOfOrigin
            seasonYear
            startDate { year }
            episodes
            chapters
            genres
            averageScore
            description(asHtml: false)
            coverImage { large color }
            studios(isMain: true) { nodes { name } }
            siteUrl
          }
        }
      }
    `;
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      signal: AbortSignal.timeout(8500),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql, variables: { search: q, type } }),
    });
    if (!res.ok) throw new Error(`AniList API returned HTTP ${res.status}`);
    const payload = (await res.json()) as {
      data?: { Page?: { media?: Array<Record<string, unknown>> } };
    };
    const items = payload.data?.Page?.media ?? [];
    return items.map((m): ImportCandidate => {
      const titleObj = (m.title || {}) as Record<string, string | null>;
      const coverObj = (m.coverImage || {}) as Record<string, string | null>;
      const startObj = (m.startDate || {}) as Record<string, number | null>;
      const studiosObj = (m.studios || {}) as { nodes?: Array<{ name: string }> };
      const countryCode = String(m.countryOfOrigin || 'JP');
      const rawStatus = String(m.status || 'FINISHED');
      const mappedStatus: ReleaseStatus =
        rawStatus === 'RELEASING'
          ? 'RELEASING'
          : rawStatus === 'NOT_YET_RELEASED'
          ? 'UPCOMING'
          : rawStatus === 'HIATUS'
          ? 'HIATUS'
          : 'FINISHED';

      let mediaType: MediaType = type === 'MANGA' ? 'manga' : 'anime';
      if (type === 'ANIME' && (countryCode === 'CN' || source === 'anilist-donghua')) {
        mediaType = 'donghua';
      } else if (type === 'MANGA' && countryCode === 'KR') {
        mediaType = 'manhwa';
      }

      return {
        externalId: `anilist-${m.id}`,
        source: mediaType === 'donghua' ? 'AniList (Donghua)' : 'AniList GraphQL',
        title: titleObj.english || titleObj.romaji || 'Untitled',
        nativeTitle: titleObj.native || undefined,
        type: mediaType,
        format: String(m.format || (mediaType === 'manga' ? 'Manga' : 'TV')),
        origin: countryCodeToLabel(countryCode),
        status: mappedStatus,
        year: (m.seasonYear as number | null) || startObj.year || null,
        unitsTotal: type === 'MANGA' ? (m.chapters as number | null) : (m.episodes as number | null),
        unitLabel: type === 'MANGA' ? 'Chapters' : 'Episodes',
        creator: studiosObj.nodes?.[0]?.name || (type === 'MANGA' ? 'Publication' : 'Animation Studio'),
        genres: Array.isArray(m.genres) ? m.genres.slice(0, 5).map(String) : [],
        tags: mediaType === 'donghua' ? ['Donghua', 'AniList Import'] : ['AniList Import'],
        description: cleanText(m.description, 1200) || 'Imported via AniList GraphQL API.',
        coverImage: sanitizeImageUrl(coverObj.large),
        accentColor: coverObj.color || pickAccentForType(mediaType),
        meanScore: typeof m.averageScore === 'number' ? m.averageScore : 75,
        externalUrl: sanitizeExternalUrl(m.siteUrl),
      };
    });
  }

  if (source === 'tvmaze' || source === 'tvmaze-drama') {
    const res = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, {
      signal: AbortSignal.timeout(8500),
    });
    if (!res.ok) throw new Error(`TVMaze API returned HTTP ${res.status}`);
    const items = (await res.json()) as Array<{ show: Record<string, unknown> }>;
    return items.slice(0, 12).map(({ show }): ImportCandidate => {
      const imageObj = (show.image || {}) as Record<string, string>;
      const ratingObj = (show.rating || {}) as Record<string, number | null>;
      const networkObj = (show.network || show.webChannel || {}) as {
        name?: string;
        country?: { name?: string; code?: string };
      };
      const premiered = typeof show.premiered === 'string' ? show.premiered : '';
      const year = premiered ? Number(premiered.slice(0, 4)) || null : null;
      const statusStr = String(show.status || '');
      const status: ReleaseStatus =
        statusStr === 'Running' ? 'RELEASING' : statusStr === 'To Be Determined' ? 'UPCOMING' : 'FINISHED';
      const genres = Array.isArray(show.genres) ? show.genres.slice(0, 4).map(String) : ['Drama'];
      const countryCode = networkObj.country?.code || '';
      const isDrama =
        source === 'tvmaze-drama' ||
        genres.some((g) => g.toLowerCase() === 'drama') ||
        ['KR', 'CN', 'JP', 'TW', 'TH'].includes(countryCode);
      const mediaType: MediaType = isDrama ? 'drama' : 'series';

      return {
        externalId: `tvmaze-${show.id}`,
        source: 'TVMaze API',
        title: String(show.name || 'Untitled Series'),
        type: mediaType,
        format: String(show.type || (mediaType === 'drama' ? 'Drama Series' : 'Scripted Series')),
        origin: networkObj.country?.name || (typeof show.language === 'string' ? show.language : undefined),
        status,
        year,
        unitsTotal: null,
        unitLabel: 'Episodes',
        creator: networkObj.name || 'Television Network',
        genres,
        tags: ['TVMaze Import'],
        description: cleanText(show.summary, 1200) || 'Imported via TVMaze public API.',
        coverImage: sanitizeImageUrl(imageObj.original || imageObj.medium),
        accentColor: pickAccentForType(mediaType),
        meanScore: ratingObj.average ? Math.round(ratingObj.average * 10) : 76,
        externalUrl: sanitizeExternalUrl(show.url),
      };
    });
  }

  if (source === 'openlibrary') {
    const res = await fetch(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=12&fields=key,title,author_name,first_publish_year,cover_i,subject,number_of_pages_median`,
      { signal: AbortSignal.timeout(8500) }
    );
    if (!res.ok) throw new Error(`Open Library API returned HTTP ${res.status}`);
    const payload = (await res.json()) as { docs?: Array<Record<string, unknown>> };
    const docs = payload.docs ?? [];
    return docs.map((doc): ImportCandidate => {
      const coverId = doc.cover_i as number | undefined;
      const authors = Array.isArray(doc.author_name) ? doc.author_name.map(String) : [];
      const subjects = Array.isArray(doc.subject) ? doc.subject.slice(0, 4).map(String) : ['Literature'];
      const key = String(doc.key || '');
      return {
        externalId: `ol-${key}`,
        source: 'Open Library API',
        title: String(doc.title || 'Untitled Book'),
        type: 'book',
        format: 'Book',
        status: 'FINISHED',
        year: typeof doc.first_publish_year === 'number' ? doc.first_publish_year : null,
        unitsTotal: typeof doc.number_of_pages_median === 'number' ? doc.number_of_pages_median : null,
        unitLabel: 'Pages',
        creator: authors[0] || 'Unknown Author',
        genres: subjects.slice(0, 3),
        tags: ['Open Library'],
        description: `Published ${doc.first_publish_year || 'unknown year'} by ${authors.join(', ') || 'Unknown Author'}. Subjects: ${subjects.join(', ')}.`,
        coverImage: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg` : '',
        accentColor: '#E1B555',
        meanScore: 80,
        externalUrl: key ? `https://openlibrary.org${key}` : undefined,
      };
    });
  }

  if (source === 'itunes-film') {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=movie&limit=12`,
      { signal: AbortSignal.timeout(8500) }
    );
    if (!res.ok) throw new Error(`iTunes Search API returned HTTP ${res.status}`);
    const payload = (await res.json()) as { results?: Array<Record<string, unknown>> };
    const results = payload.results ?? [];
    return results.map((item): ImportCandidate => {
      const art = String(item.artworkUrl100 || '').replace('100x100bb', '600x600bb');
      const release = String(item.releaseDate || '');
      const year = release ? Number(release.slice(0, 4)) || null : null;
      const millis = typeof item.trackTimeMillis === 'number' ? Math.round(item.trackTimeMillis / 60000) : null;
      return {
        externalId: `itunes-${item.trackId}`,
        source: 'iTunes Film API',
        title: String(item.trackName || 'Untitled Film'),
        type: 'film',
        format: 'Feature Film',
        origin: typeof item.country === 'string' ? item.country : undefined,
        status: 'FINISHED',
        year,
        unitsTotal: millis,
        unitLabel: 'Minutes',
        creator: String(item.artistName || 'Director'),
        genres: item.primaryGenreName ? [String(item.primaryGenreName)] : ['Cinema'],
        tags: ['Film API'],
        description: cleanText(item.longDescription || item.shortDescription, 1200) || 'Imported via iTunes Film Search.',
        coverImage: sanitizeImageUrl(art),
        accentColor: '#F79A63',
        meanScore: 78,
        externalUrl: sanitizeExternalUrl(item.trackViewUrl),
      };
    });
  }

  // Wikipedia search + summary fallback (works for Games, Dramas, Donghua, Podcasts, Anything)
  const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    q
  )}&gsrlimit=10&prop=pageimages|extracts|info&exintro=1&explaintext=1&exsentences=4&piprop=thumbnail&pithumbsize=600&inprop=url&format=json&origin=*`;
  const res = await fetch(wikiUrl, {
    signal: AbortSignal.timeout(8500),
    headers: { 'User-Agent': 'OmniListBot/1.0' },
  });
  if (!res.ok) throw new Error(`Wikipedia API returned HTTP ${res.status}`);
  const payload = (await res.json()) as {
    query?: { pages?: Record<string, Record<string, unknown>> };
  };
  const pages = Object.values(payload.query?.pages ?? {});
  return pages.map((page): ImportCandidate => {
    const thumb = (page.thumbnail || {}) as Record<string, string>;
    const extract = cleanText(page.extract, 1200);
    const inferredType = inferMediaTypeFromContext(extract, String(page.fullurl || ''), `${q} ${page.title || ''}`);
    const yearMatch = /\b(19\d\d|20[0-2]\d)\b/.exec(extract);
    return {
      externalId: `wiki-${page.pageid}`,
      source: 'Wikipedia API',
      title: String(page.title || 'Untitled Entry'),
      type: inferredType,
      format:
        inferredType === 'donghua'
          ? 'ONA'
          : inferredType === 'drama'
          ? 'Drama Series'
          : inferredType === 'game'
          ? 'Video Game'
          : 'Encyclopedia Entry',
      status: 'FINISHED',
      year: yearMatch ? Number(yearMatch[1]) : null,
      unitsTotal: null,
      unitLabel: inferredType === 'game' ? 'Hours' : inferredType === 'book' ? 'Pages' : 'Episodes',
      creator: 'Wikipedia Record',
      genres: [inferredType.charAt(0).toUpperCase() + inferredType.slice(1)],
      tags: ['Wikipedia'],
      description: extract || 'Imported from Wikipedia.',
      coverImage: sanitizeImageUrl(thumb.source),
      accentColor: pickAccentForType(inferredType),
      meanScore: 77,
      externalUrl: sanitizeExternalUrl(page.fullurl),
    };
  });
}

async function startServer() {
  await ensureDb();
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  interface AdminAuthRecord {
    salt: string;
    hash: string;
    updatedAt: string;
  }

  const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
  const activeAdminTokens = new Map<string, { createdAt: number; expiresAt: number }>();

  function pruneExpiredTokens(): void {
    const now = Date.now();
    for (const [token, meta] of activeAdminTokens.entries()) {
      if (meta.expiresAt <= now) {
        activeAdminTokens.delete(token);
      }
    }
  }

  function isEnvAdminConfigured(): boolean {
    return typeof process.env.OMNILIST_ADMIN_KEY === 'string' && process.env.OMNILIST_ADMIN_KEY.trim().length > 0;
  }

  async function readClaimedAdminAuth(): Promise<AdminAuthRecord | null> {
    try {
      const raw = await fs.readFile(ADMIN_AUTH_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AdminAuthRecord>;
      if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string' && parsed.salt && parsed.hash) {
        return {
          salt: parsed.salt,
          hash: parsed.hash,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  async function writeClaimedAdminAuth(record: AdminAuthRecord): Promise<void> {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = path.resolve(DATA_DIR, `admin-auth.${crypto.randomUUID()}.tmp`);
    await fs.writeFile(tmpFile, JSON.stringify(record, null, 2), 'utf8');
    await fs.rename(tmpFile, ADMIN_AUTH_FILE);
  }

  function hashPasscode(passcode: string, salt: string): string {
    return crypto.scryptSync(passcode, salt, 64).toString('hex');
  }

  function safeCompareStrings(a: string, b: string): boolean {
    try {
      const bufA = Buffer.from(a);
      const bufB = Buffer.from(b);
      if (bufA.length !== bufB.length) return false;
      return crypto.timingSafeEqual(bufA, bufB);
    } catch {
      return false;
    }
  }

  function verifyClaimedPasscode(passcode: string, record: AdminAuthRecord): boolean {
    const derivedHex = hashPasscode(passcode, record.salt);
    return safeCompareStrings(derivedHex, record.hash);
  }

  function issueAdminToken(): { token: string; expiresAt: number } {
    pruneExpiredTokens();
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const expiresAt = now + TOKEN_TTL_MS;
    activeAdminTokens.set(token, { createdAt: now, expiresAt });
    return { token, expiresAt };
  }

  function getBearerToken(req: express.Request): string {
    const authHeader = req.headers.authorization || '';
    return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  }

  function isValidToken(token: string): boolean {
    if (!token) return false;
    pruneExpiredTokens();
    const meta = activeAdminTokens.get(token);
    return Boolean(meta && meta.expiresAt > Date.now());
  }

  function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): void {
    const token = getBearerToken(req);
    if (isValidToken(token)) {
      next();
      return;
    }
    res.status(401).json({ error: 'Unauthorized admin access.' });
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/db', async (_req, res) => {
    try {
      const db = await ensureDb();
      res.json(db);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Database read failed' });
    }
  });

  app.post('/api/categories', async (req, res) => {
    try {
      const db = await ensureDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const label = cleanText(body.label, 36);
      if (!label) {
        res.status(400).json({ error: 'Category name is required.' });
        return;
      }
      const id = normalizeCategorySlug(label);
      if (!id) {
        res.status(400).json({ error: 'Category name must include letters or numbers.' });
        return;
      }
      if (db.categories.some((c) => c.id === id)) {
        res.status(409).json({ error: 'That medium already exists.' });
        return;
      }
      const category: MediaCategoryDef = {
        id,
        label,
        plural: cleanText(body.plural, 40) || label,
        currentVerb: cleanText(body.currentVerb, 24) || 'Tracking',
        defaultUnit: cleanText(body.defaultUnit, 24) || 'Episodes',
        defaultFormat: cleanText(body.defaultFormat, 36) || 'Standard',
        accentColor:
          typeof body.accentColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.accentColor)
            ? body.accentColor
            : pickAccentForType(id),
      };
      db.categories.push(category);
      await persistDb(db);
      res.status(201).json({ category, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create category' });
    }
  });

  app.delete('/api/categories/:id', async (req, res) => {
    try {
      const db = await ensureDb();
      const targetId = req.params.id;
      if (db.media.some((m) => m.type === targetId)) {
        res.status(400).json({ error: 'Cannot delete a medium that still has catalog entries.' });
        return;
      }
      db.categories = db.categories.filter((c) => c.id !== targetId);
      await persistDb(db);
      res.json({ ok: true, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete category' });
    }
  });

  app.post('/api/media', async (req, res) => {
    try {
      const db = await ensureDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const title = cleanText(body.title, 180);
      if (!title) {
        res.status(400).json({ error: 'Title is required.' });
        return;
      }

      const customTypeName = cleanText(body.customTypeName, 36);
      const rawType = cleanText(body.type, 36) || 'anime';
      const unitLabel = cleanText(body.unitLabel, 30) || 'Episodes';
      const format = cleanText(body.format, 60) || 'Standard';
      const accentColor =
        typeof body.accentColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.accentColor)
          ? body.accentColor
          : undefined;

      const type = ensureCategoryExists(db, rawType, customTypeName || undefined, unitLabel, format, accentColor);

      const rawStatus = String(body.status || 'FINISHED') as ReleaseStatus;
      const status: ReleaseStatus = VALID_RELEASE_STATUS.has(rawStatus) ? rawStatus : 'FINISHED';

      const yearNum = body.year !== undefined && body.year !== null && body.year !== '' ? Number(body.year) : null;
      const unitsNum =
        body.unitsTotal !== undefined && body.unitsTotal !== null && body.unitsTotal !== ''
          ? Math.max(0, Math.round(Number(body.unitsTotal)))
          : null;
      const scoreNum =
        body.meanScore !== undefined && body.meanScore !== null && body.meanScore !== ''
          ? Math.min(100, Math.max(1, Math.round(Number(body.meanScore))))
          : 78;

      const genres = Array.isArray(body.genres)
        ? body.genres.map((g) => cleanText(g, 40)).filter(Boolean).slice(0, 8)
        : [];
      const tags = Array.isArray(body.tags)
        ? body.tags.map((t) => cleanText(t, 40)).filter(Boolean).slice(0, 12)
        : [];

      const nowIso = new Date().toISOString();
      const entry: MediaEntry = {
        id: slugify(title),
        title,
        nativeTitle: cleanText(body.nativeTitle, 180) || undefined,
        type,
        format,
        origin: cleanText(body.origin, 60) || undefined,
        status,
        year: yearNum && Number.isFinite(yearNum) ? yearNum : null,
        unitsTotal: unitsNum !== null && Number.isFinite(unitsNum) ? unitsNum : null,
        unitLabel,
        creator: cleanText(body.creator, 120) || 'Independent',
        genres: genres.length ? genres : ['General'],
        tags,
        description: cleanText(body.description, 3000) || 'No synopsis recorded yet.',
        coverImage: sanitizeImageUrl(body.coverImage),
        accentColor: accentColor || pickAccentForType(type),
        meanScore: scoreNum,
        popularity: 1000,
        sourceLabel: cleanText(body.sourceLabel, 60) || 'Custom Database Entry',
        externalUrl: sanitizeExternalUrl(body.externalUrl),
        relatedIds: Array.isArray(body.relatedIds) ? body.relatedIds.map(String).slice(0, 8) : [],
        isCustom: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      db.media.unshift(entry);
      const sourceKind: ActivityRecord['kind'] =
        entry.sourceLabel.toLowerCase().includes('scrape')
          ? 'scraped_entry'
          : entry.sourceLabel.toLowerCase().includes('api') || entry.sourceLabel.toLowerCase().includes('anilist')
          ? 'imported_entry'
          : 'added_entry';
      addActivity(db, sourceKind, entry, `Added to database via ${entry.sourceLabel}`);
      await persistDb(db);
      res.status(201).json({ entry, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create entry' });
    }
  });

  app.patch('/api/media/:id', async (req, res) => {
    try {
      const db = await ensureDb();
      const idx = db.media.findIndex((m) => m.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Entry not found.' });
        return;
      }

      const existing = db.media[idx];
      const body = (req.body || {}) as Record<string, unknown>;
      const title = body.title !== undefined ? cleanText(body.title, 180) : existing.title;
      if (!title) {
        res.status(400).json({ error: 'Title cannot be empty.' });
        return;
      }

      const customTypeName = cleanText(body.customTypeName, 36);
      const rawType = body.type !== undefined ? cleanText(body.type, 36) : existing.type;
      const unitLabel =
        body.unitLabel !== undefined ? cleanText(body.unitLabel, 30) || existing.unitLabel : existing.unitLabel;
      const format =
        body.format !== undefined ? cleanText(body.format, 60) || existing.format : existing.format;
      const accentColor =
        typeof body.accentColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.accentColor)
          ? body.accentColor
          : existing.accentColor;

      const type = ensureCategoryExists(db, rawType || existing.type, customTypeName || undefined, unitLabel, format, accentColor);

      const rawStatus = body.status !== undefined ? (String(body.status) as ReleaseStatus) : existing.status;
      const status: ReleaseStatus = VALID_RELEASE_STATUS.has(rawStatus) ? rawStatus : existing.status;

      const updated: MediaEntry = {
        ...existing,
        title,
        nativeTitle: body.nativeTitle !== undefined ? cleanText(body.nativeTitle, 180) || undefined : existing.nativeTitle,
        type,
        format,
        origin: body.origin !== undefined ? cleanText(body.origin, 60) || undefined : existing.origin,
        status,
        year:
          body.year !== undefined
            ? body.year === null || body.year === ''
              ? null
              : Number(body.year) || existing.year
            : existing.year,
        unitsTotal:
          body.unitsTotal !== undefined
            ? body.unitsTotal === null || body.unitsTotal === ''
              ? null
              : Math.max(0, Math.round(Number(body.unitsTotal)))
            : existing.unitsTotal,
        unitLabel,
        creator: body.creator !== undefined ? cleanText(body.creator, 120) || existing.creator : existing.creator,
        genres: Array.isArray(body.genres)
          ? body.genres.map((g) => cleanText(g, 40)).filter(Boolean).slice(0, 8)
          : existing.genres,
        tags: Array.isArray(body.tags)
          ? body.tags.map((t) => cleanText(t, 40)).filter(Boolean).slice(0, 12)
          : existing.tags,
        description: body.description !== undefined ? cleanText(body.description, 3000) : existing.description,
        coverImage: body.coverImage !== undefined ? sanitizeImageUrl(body.coverImage) : existing.coverImage,
        accentColor,
        meanScore:
          body.meanScore !== undefined && body.meanScore !== ''
            ? Math.min(100, Math.max(1, Math.round(Number(body.meanScore))))
            : existing.meanScore,
        externalUrl: body.externalUrl !== undefined ? sanitizeExternalUrl(body.externalUrl) : existing.externalUrl,
        updatedAt: new Date().toISOString(),
      };

      db.media[idx] = updated;
      await persistDb(db);
      res.json({ entry: updated, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update entry' });
    }
  });

  app.delete('/api/media/:id', async (req, res) => {
    try {
      const db = await ensureDb();
      const idx = db.media.findIndex((m) => m.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Entry not found.' });
        return;
      }
      db.media.splice(idx, 1);
      delete db.list[req.params.id];
      await persistDb(db);
      res.json({ ok: true, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete entry' });
    }
  });

  app.put('/api/list/:mediaId', async (req, res) => {
    try {
      const db = await ensureDb();
      const media = db.media.find((m) => m.id === req.params.mediaId);
      if (!media) {
        res.status(404).json({ error: 'Media entry not found.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const prev = db.list[media.id];
      const rawStatus = String(body.status || prev?.status || 'PLANNING') as ListStatus;
      const status: ListStatus = VALID_LIST_STATUS.has(rawStatus) ? rawStatus : 'PLANNING';
      const score =
        body.score !== undefined
          ? Math.min(100, Math.max(0, Math.round(Number(body.score) || 0)))
          : prev?.score ?? 0;
      const maxUnits = media.unitsTotal ?? 100000;
      const progress =
        body.progress !== undefined
          ? Math.min(maxUnits, Math.max(0, Math.round(Number(body.progress) || 0)))
          : status === 'COMPLETED' && media.unitsTotal
          ? media.unitsTotal
          : prev?.progress ?? 0;
      const rewatches =
        body.rewatches !== undefined
          ? Math.max(0, Math.round(Number(body.rewatches) || 0))
          : prev?.rewatches ?? 0;
      const favorite = body.favorite !== undefined ? Boolean(body.favorite) : prev?.favorite ?? false;
      const notes = body.notes !== undefined ? cleanText(body.notes, 1000) : prev?.notes ?? '';

      const item: UserListItem = {
        mediaId: media.id,
        status,
        score,
        progress,
        rewatches,
        favorite,
        notes,
        updatedAt: new Date().toISOString(),
      };

      db.list[media.id] = item;

      if (!prev || prev.status !== item.status) {
        addActivity(db, 'list_update', media, `Moved to ${item.status}${item.score ? ` · Rated ${item.score}/100` : ''}`);
      } else if (prev.progress !== item.progress) {
        addActivity(
          db,
          'progress',
          media,
          `Updated progress to ${item.progress}${media.unitsTotal ? ` / ${media.unitsTotal}` : ''} ${media.unitLabel}`
        );
      } else if (prev.favorite !== item.favorite && item.favorite) {
        addActivity(db, 'favorite', media, 'Added to Favorites');
      }

      await persistDb(db);
      res.json({ item, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update tracking list' });
    }
  });

  app.delete('/api/list/:mediaId', async (req, res) => {
    try {
      const db = await ensureDb();
      delete db.list[req.params.mediaId];
      await persistDb(db);
      res.json({ ok: true, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove from list' });
    }
  });

  app.post('/api/reset', requireAdmin, async (_req, res) => {
    try {
      const seeded = cloneSeed();
      await persistDb(seeded);
      res.json({ db: seeded });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reset database' });
    }
  });

  app.get('/api/export', async (_req, res) => {
    try {
      const db = await ensureDb();
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="omnidb-backup.json"');
      res.send(JSON.stringify(db, null, 2));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed' });
    }
  });

  app.get('/api/import/search', async (req, res) => {
    try {
      const source = String(req.query.source || 'anilist-anime');
      const q = String(req.query.q || '').trim();
      if (!q) {
        res.status(400).json({ error: 'Search query is required.' });
        return;
      }
      const results = await searchExternalSource(source, q);
      res.json({ results });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'External API lookup failed.',
      });
    }
  });

  app.post('/api/scrape', async (req, res) => {
    try {
      const rawUrl = String((req.body || {}).url || '').trim();
      if (!rawUrl) {
        res.status(400).json({ error: 'URL is required.' });
        return;
      }

      const { html, finalUrl } = await safeFetchPublicHtml(rawUrl);
      const meta = extractMetaMap(html);
      const ldBlocks = extractJsonLd(html);
      const primaryLd = ldBlocks.find((b) => typeof b.name === 'string') || ldBlocks[0] || {};

      const schemaType = String(primaryLd['@type'] || meta['og:type'] || '');
      const ldName = typeof primaryLd.name === 'string' ? decodeHtmlEntities(primaryLd.name) : '';
      const ldDesc = typeof primaryLd.description === 'string' ? cleanText(primaryLd.description, 1800) : '';
      const ldImageRaw = primaryLd.image;
      const ldImage =
        typeof ldImageRaw === 'string'
          ? ldImageRaw
          : Array.isArray(ldImageRaw) && typeof ldImageRaw[0] === 'string'
          ? ldImageRaw[0]
          : ldImageRaw && typeof ldImageRaw === 'object' && typeof (ldImageRaw as Record<string, unknown>).url === 'string'
          ? String((ldImageRaw as Record<string, unknown>).url)
          : '';

      const rawGenres = primaryLd.genre;
      const ldGenres = Array.isArray(rawGenres)
        ? rawGenres.map(String)
        : typeof rawGenres === 'string'
        ? rawGenres.split(',').map((g) => g.trim())
        : [];

      const datePublished = typeof primaryLd.datePublished === 'string' ? primaryLd.datePublished : '';
      const yearMatch = /\b(19\d\d|20[0-2]\d)\b/.exec(datePublished || meta['article:published_time'] || '');

      let creator = meta['author'] || meta['og:site_name'] || '';
      const ldCreator = primaryLd.director || primaryLd.author || primaryLd.creator || primaryLd.publisher;
      if (ldCreator && typeof ldCreator === 'object') {
        const obj = Array.isArray(ldCreator) ? ldCreator[0] : ldCreator;
        if (obj && typeof obj === 'object' && typeof (obj as Record<string, unknown>).name === 'string') {
          creator = String((obj as Record<string, unknown>).name);
        }
      } else if (typeof ldCreator === 'string') {
        creator = ldCreator;
      }

      const aggRating = primaryLd.aggregateRating as Record<string, unknown> | undefined;
      let score = 78;
      if (aggRating && aggRating.ratingValue !== undefined) {
        const val = Number(aggRating.ratingValue);
        const best = Number(aggRating.bestRating) || (val <= 5 ? 5 : val <= 10 ? 10 : 100);
        if (Number.isFinite(val) && val > 0 && best > 0) {
          score = Math.min(100, Math.max(1, Math.round((val / best) * 100)));
        }
      }

      const title = cleanText(ldName || meta['og:title'] || meta['twitter:title'] || extractTitleTag(html), 160);
      const description = cleanText(
        ldDesc || meta['og:description'] || meta['twitter:description'] || meta['description'],
        2400
      );
      const coverCandidate = ldImage || meta['og:image'] || meta['twitter:image'] || '';
      let resolvedCover = '';
      if (coverCandidate) {
        try {
          resolvedCover = sanitizeImageUrl(new URL(coverCandidate, finalUrl).toString());
        } catch {
          resolvedCover = '';
        }
      }

      const keywords = meta['keywords'] || '';
      const inferredType = inferMediaTypeFromContext(schemaType, finalUrl, `${keywords} ${title}`);
      const origin = typeof primaryLd.countryOfOrigin === 'string' ? primaryLd.countryOfOrigin : undefined;
      const candidate: ImportCandidate = {
        externalId: `scrape-${crypto.randomBytes(4).toString('hex')}`,
        source: `URL Scraper (${new URL(finalUrl).hostname})`,
        title: title || new URL(finalUrl).hostname,
        type: inferredType,
        format: schemaType ? cleanText(schemaType, 40) : 'Web Entry',
        origin,
        status: 'FINISHED',
        year: yearMatch ? Number(yearMatch[1]) : null,
        unitsTotal: null,
        unitLabel:
          inferredType === 'manga' || inferredType === 'manhwa'
            ? 'Chapters'
            : inferredType === 'book'
            ? 'Pages'
            : inferredType === 'game'
            ? 'Hours'
            : inferredType === 'film'
            ? 'Minutes'
            : 'Episodes',
        creator: cleanText(creator, 100) || new URL(finalUrl).hostname,
        genres: ldGenres.filter(Boolean).slice(0, 5),
        tags: keywords
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean)
          .slice(0, 6),
        description: description || 'Scraped webpage metadata.',
        coverImage: resolvedCover,
        accentColor: pickAccentForType(inferredType),
        meanScore: score,
        externalUrl: finalUrl,
      };

      res.json({ candidate });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to scrape metadata from that URL.',
      });
    }
  });

  app.get('/api/admin/status', async (req, res) => {
    try {
      pruneExpiredTokens();
      const configuredViaEnv = isEnvAdminConfigured();
      const claimedRecord = await readClaimedAdminAuth();
      const claimed = Boolean(claimedRecord);
      const token = getBearerToken(req);
      const authenticated = isValidToken(token);
      res.json({
        configuredViaEnv,
        claimed,
        needsSetup: !configuredViaEnv && !claimed,
        authenticated,
        activeSessions: authenticated ? activeAdminTokens.size : undefined,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to inspect admin status' });
    }
  });

  app.post('/api/admin/claim', async (req, res) => {
    try {
      if (isEnvAdminConfigured()) {
        res.status(409).json({ error: 'Admin passcode is already managed by OMNILIST_ADMIN_KEY.' });
        return;
      }
      const existing = await readClaimedAdminAuth();
      if (existing) {
        res.status(409).json({ error: 'Admin passcode has already been claimed. Please sign in.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
      if (passcode.length < 6) {
        res.status(400).json({ error: 'Choose an admin passcode of at least 6 characters.' });
        return;
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPasscode(passcode, salt);
      await writeClaimedAdminAuth({
        salt,
        hash,
        updatedAt: new Date().toISOString(),
      });
      const issued = issueAdminToken();
      res.status(201).json(issued);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to set up admin passcode' });
    }
  });

  app.post('/api/admin/login', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
      if (!passcode) {
        res.status(400).json({ error: 'Passcode is required.' });
        return;
      }

      if (isEnvAdminConfigured()) {
        const envKey = String(process.env.OMNILIST_ADMIN_KEY).trim();
        if (safeCompareStrings(passcode, envKey)) {
          res.json(issueAdminToken());
          return;
        }
        res.status(401).json({ error: 'Invalid admin passcode.' });
        return;
      }

      const claimedRecord = await readClaimedAdminAuth();
      if (!claimedRecord) {
        res.status(409).json({ error: 'Admin passcode has not been initialized yet.' });
        return;
      }
      if (verifyClaimedPasscode(passcode, claimedRecord)) {
        res.json(issueAdminToken());
        return;
      }
      res.status(401).json({ error: 'Invalid admin passcode.' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Authentication failed' });
    }
  });

  app.post('/api/admin/change-password', requireAdmin, async (req, res) => {
    try {
      if (isEnvAdminConfigured()) {
        res.status(400).json({
          error: 'Passcode is locked to OMNILIST_ADMIN_KEY environment secret. Update it in Secrets.',
        });
        return;
      }
      const existing = await readClaimedAdminAuth();
      if (!existing) {
        res.status(409).json({ error: 'No stored admin passcode found.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode.trim() : '';
      const newPasscode = typeof body.newPasscode === 'string' ? body.newPasscode.trim() : '';
      if (!verifyClaimedPasscode(currentPasscode, existing)) {
        res.status(401).json({ error: 'Current passcode is incorrect.' });
        return;
      }
      if (newPasscode.length < 6) {
        res.status(400).json({ error: 'New passcode must be at least 6 characters.' });
        return;
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPasscode(newPasscode, salt);
      await writeClaimedAdminAuth({
        salt,
        hash,
        updatedAt: new Date().toISOString(),
      });
      const currentToken = getBearerToken(req);
      for (const token of Array.from(activeAdminTokens.keys())) {
        if (token !== currentToken) activeAdminTokens.delete(token);
      }
      res.json({ ok: true, activeSessions: activeAdminTokens.size });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update passcode' });
    }
  });

  app.post('/api/admin/logout', requireAdmin, (req, res) => {
    const token = getBearerToken(req);
    if (token) activeAdminTokens.delete(token);
    res.json({ ok: true });
  });

  app.post('/api/admin/revoke-all', requireAdmin, (req, res) => {
    const currentToken = getBearerToken(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const includeCurrent = Boolean(body.includeCurrent);
    if (includeCurrent) {
      activeAdminTokens.clear();
    } else {
      for (const token of Array.from(activeAdminTokens.keys())) {
        if (token !== currentToken) activeAdminTokens.delete(token);
      }
    }
    res.json({ ok: true, activeSessions: activeAdminTokens.size });
  });

  app.get('/api/admin/audit', requireAdmin, async (_req, res) => {
    try {
      const db = await ensureDb();
      pruneExpiredTokens();
      let dbSizeBytes = 0;
      try {
        const stat = await fs.stat(DB_FILE);
        dbSizeBytes = stat.size;
      } catch {
        dbSizeBytes = Buffer.byteLength(JSON.stringify(db), 'utf8');
      }

      const missingCoverIds: string[] = [];
      const missingOriginIds: string[] = [];
      const missingDescriptionIds: string[] = [];
      const missingUnitsIds: string[] = [];
      const titleGroups = new Map<string, MediaEntry[]>();

      for (const entry of db.media) {
        if (!entry.coverImage) missingCoverIds.push(entry.id);
        if (!entry.origin || !entry.origin.trim()) missingOriginIds.push(entry.id);
        if (!entry.description || entry.description === 'No synopsis recorded yet.' || entry.description.trim().length < 24) {
          missingDescriptionIds.push(entry.id);
        }
        if (entry.unitsTotal === null || entry.unitsTotal === undefined) {
          missingUnitsIds.push(entry.id);
        }
        const key = entry.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (key) {
          const list = titleGroups.get(key) ?? [];
          list.push(entry);
          titleGroups.set(key, list);
        }
      }

      const duplicateGroups = Array.from(titleGroups.entries())
        .filter(([, group]) => group.length > 1)
        .map(([key, group]) => ({
          key,
          title: group[0].title,
          entries: group.map((g) => ({
            id: g.id,
            title: g.title,
            type: g.type,
            year: g.year,
            sourceLabel: g.sourceLabel,
            isCustom: Boolean(g.isCustom),
            listTracked: Boolean(db.list[g.id]),
          })),
        }));

      res.json({
        dbStats: {
          dbSizeBytes,
          mediaCount: db.media.length,
          categoryCount: db.categories.length,
          listCount: Object.keys(db.list).length,
          activityCount: db.activity.length,
          customCount: db.media.filter((m) => m.isCustom).length,
          activeSessions: activeAdminTokens.size,
        },
        diagnostics: {
          missingCoverIds,
          missingOriginIds,
          missingDescriptionIds,
          missingUnitsIds,
          duplicateGroups,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to compute audit diagnostics' });
    }
  });

  app.post('/api/admin/bulk-update', requireAdmin, async (req, res) => {
    try {
      const db = await ensureDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
      const patch = (body.patch || {}) as Record<string, unknown>;
      if (ids.length === 0) {
        res.status(400).json({ error: 'No entry IDs selected.' });
        return;
      }

      const idSet = new Set(ids);
      let nextType: string | undefined;
      if (typeof patch.type === 'string' && patch.type.trim()) {
        const requestedType = normalizeCategorySlug(patch.type);
        if (!db.categories.some((c) => c.id === requestedType)) {
          res.status(400).json({ error: 'Target medium category does not exist.' });
          return;
        }
        nextType = requestedType;
      }

      let nextStatus: ReleaseStatus | undefined;
      if (typeof patch.status === 'string' && VALID_RELEASE_STATUS.has(patch.status as ReleaseStatus)) {
        nextStatus = patch.status as ReleaseStatus;
      }

      const nextOrigin = typeof patch.origin === 'string' ? cleanText(patch.origin, 60) : undefined;
      const addGenre = typeof patch.addGenre === 'string' ? cleanText(patch.addGenre, 40) : '';
      const addTag = typeof patch.addTag === 'string' ? cleanText(patch.addTag, 40) : '';
      const nextFormat = typeof patch.format === 'string' ? cleanText(patch.format, 60) : undefined;
      const nextScore =
        patch.meanScore !== undefined && patch.meanScore !== null && patch.meanScore !== ''
          ? Math.min(100, Math.max(1, Math.round(Number(patch.meanScore))))
          : undefined;

      let updatedCount = 0;
      const nowIso = new Date().toISOString();

      db.media = db.media.map((entry) => {
        if (!idSet.has(entry.id)) return entry;
        updatedCount += 1;
        const genres = [...entry.genres];
        if (addGenre && !genres.some((g) => g.toLowerCase() === addGenre.toLowerCase())) {
          genres.push(addGenre);
        }
        const tags = [...entry.tags];
        if (addTag && !tags.some((t) => t.toLowerCase() === addTag.toLowerCase())) {
          tags.push(addTag);
        }
        const catMeta = nextType ? db.categories.find((c) => c.id === nextType) : undefined;
        return {
          ...entry,
          type: nextType ?? entry.type,
          accentColor: catMeta ? catMeta.accentColor : entry.accentColor,
          status: nextStatus ?? entry.status,
          origin: nextOrigin !== undefined ? (nextOrigin || undefined) : entry.origin,
          format: nextFormat || entry.format,
          genres: genres.slice(0, 8),
          tags: tags.slice(0, 12),
          meanScore: nextScore !== undefined && Number.isFinite(nextScore) ? nextScore : entry.meanScore,
          updatedAt: nowIso,
        };
      });

      if (updatedCount === 0) {
        res.status(404).json({ error: 'No matching entries found.' });
        return;
      }

      await persistDb(db);
      res.json({ ok: true, updatedCount, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Bulk update failed' });
    }
  });

  app.post('/api/admin/bulk-delete', requireAdmin, async (req, res) => {
    try {
      const db = await ensureDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
      if (ids.length === 0) {
        res.status(400).json({ error: 'No IDs provided.' });
        return;
      }
      const idSet = new Set(ids);
      const before = db.media.length;
      db.media = db.media.filter((m) => !idSet.has(m.id));
      for (const id of idSet) {
        delete db.list[id];
      }
      const deletedCount = before - db.media.length;
      await persistDb(db);
      res.json({ ok: true, deletedCount, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Bulk delete failed' });
    }
  });

  app.post('/api/admin/entries/:id/duplicate', requireAdmin, async (req, res) => {
    try {
      const db = await ensureDb();
      const source = db.media.find((m) => m.id === req.params.id);
      if (!source) {
        res.status(404).json({ error: 'Source entry not found.' });
        return;
      }
      const nowIso = new Date().toISOString();
      const cloneTitle = `${source.title} (Copy)`.slice(0, 180);
      const clone: MediaEntry = {
        ...source,
        id: slugify(cloneTitle),
        title: cloneTitle,
        genres: [...source.genres],
        tags: [...source.tags],
        relatedIds: source.relatedIds ? [...source.relatedIds] : [],
        cast: source.cast ? source.cast.map((c) => ({ ...c })) : undefined,
        isCustom: true,
        sourceLabel: 'Admin Clone',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.media.unshift(clone);
      addActivity(db, 'added_entry', clone, `Cloned from "${source.title}"`);
      await persistDb(db);
      res.status(201).json({ entry: clone, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to duplicate entry' });
    }
  });

  app.post('/api/admin/dedupe', requireAdmin, async (req, res) => {
    try {
      const db = await ensureDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const keepId = String(body.keepId || '').trim();
      const removeIds = Array.isArray(body.removeIds)
        ? body.removeIds.map(String).filter((id) => id && id !== keepId)
        : [];
      if (!keepId || !db.media.some((m) => m.id === keepId)) {
        res.status(400).json({ error: 'Valid primary entry ID is required.' });
        return;
      }
      if (removeIds.length === 0) {
        res.status(400).json({ error: 'No duplicate entries specified for removal.' });
        return;
      }

      const removeSet = new Set(removeIds);
      if (!db.list[keepId]) {
        for (const rid of removeIds) {
          if (db.list[rid]) {
            db.list[keepId] = { ...db.list[rid], mediaId: keepId };
            break;
          }
        }
      }

      const before = db.media.length;
      db.media = db.media.filter((m) => !removeSet.has(m.id));
      for (const rid of removeSet) {
        delete db.list[rid];
      }
      const removedCount = before - db.media.length;
      await persistDb(db);
      res.json({ ok: true, removedCount, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Deduplication failed' });
    }
  });

  app.patch('/api/admin/categories/:id', requireAdmin, async (req, res) => {
    try {
      const db = await ensureDb();
      const idx = db.categories.findIndex((c) => c.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Medium category not found.' });
        return;
      }
      const existing = db.categories[idx];
      const body = (req.body || {}) as Record<string, unknown>;
      const label = body.label !== undefined ? cleanText(body.label, 36) : existing.label;
      if (!label) {
        res.status(400).json({ error: 'Medium name cannot be empty.' });
        return;
      }
      const nextAccent =
        typeof body.accentColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.accentColor)
          ? body.accentColor
          : existing.accentColor;

      const updated: MediaCategoryDef = {
        ...existing,
        label,
        plural: body.plural !== undefined ? cleanText(body.plural, 40) || label : existing.plural,
        currentVerb:
          body.currentVerb !== undefined ? cleanText(body.currentVerb, 24) || existing.currentVerb : existing.currentVerb,
        defaultUnit:
          body.defaultUnit !== undefined ? cleanText(body.defaultUnit, 24) || existing.defaultUnit : existing.defaultUnit,
        defaultFormat:
          body.defaultFormat !== undefined
            ? cleanText(body.defaultFormat, 36) || existing.defaultFormat
            : existing.defaultFormat,
        accentColor: nextAccent,
      };
      db.categories[idx] = updated;
      await persistDb(db);
      res.json({ category: updated, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update category' });
    }
  });

  app.post('/api/admin/categories/:id/reassign-delete', requireAdmin, async (req, res) => {
    try {
      const db = await ensureDb();
      const sourceId = req.params.id;
      const body = (req.body || {}) as Record<string, unknown>;
      const targetId = String(body.targetCategoryId || '').trim();
      if (!db.categories.some((c) => c.id === sourceId)) {
        res.status(404).json({ error: 'Source medium not found.' });
        return;
      }
      const targetCat = db.categories.find((c) => c.id === targetId);
      if (!targetCat || targetId === sourceId) {
        res.status(400).json({ error: 'Select a different valid destination medium.' });
        return;
      }

      let reassignedCount = 0;
      const nowIso = new Date().toISOString();
      db.media = db.media.map((m) => {
        if (m.type !== sourceId) return m;
        reassignedCount += 1;
        return {
          ...m,
          type: targetCat.id,
          accentColor: targetCat.accentColor,
          updatedAt: nowIso,
        };
      });
      db.categories = db.categories.filter((c) => c.id !== sourceId);
      await persistDb(db);
      res.json({ ok: true, reassignedCount, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reassign and remove medium' });
    }
  });

  app.post('/api/admin/restore', requireAdmin, async (req, res) => {
    try {
      const currentDb = await ensureDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const mode = body.mode === 'merge' ? 'merge' : 'replace';
      const rawData = body.data as Partial<DatabasePayload> | undefined;

      if (!rawData || !Array.isArray(rawData.media)) {
        res.status(400).json({ error: 'Backup JSON must contain a valid "media" array.' });
        return;
      }

      const incomingCategories: MediaCategoryDef[] = Array.isArray(rawData.categories)
        ? rawData.categories
            .filter((c): c is MediaCategoryDef => Boolean(c && typeof c.id === 'string' && typeof c.label === 'string'))
            .map((c) => {
              const id = normalizeCategorySlug(c.id) || 'custom';
              const label = cleanText(c.label, 36) || id;
              return {
                id,
                label,
                plural: cleanText(c.plural, 40) || label,
                currentVerb: cleanText(c.currentVerb, 24) || 'Tracking',
                defaultUnit: cleanText(c.defaultUnit, 24) || 'Episodes',
                defaultFormat: cleanText(c.defaultFormat, 36) || 'Standard',
                accentColor: /^#[0-9A-Fa-f]{6}$/.test(String(c.accentColor || ''))
                  ? String(c.accentColor)
                  : pickAccentForType(id),
              };
            })
        : [];

      const nowIso = new Date().toISOString();
      const sanitizedMedia: MediaEntry[] = [];
      for (const raw of rawData.media.slice(0, 2000)) {
        if (!raw || typeof raw !== 'object') continue;
        const r = raw as Partial<MediaEntry>;
        const title = cleanText(r.title, 180);
        if (!title) continue;
        const id = cleanText(r.id, 96).replace(/[^a-zA-Z0-9_-]/g, '') || slugify(title);
        const type = normalizeCategorySlug(String(r.type || 'series')) || 'series';
        const status: ReleaseStatus = VALID_RELEASE_STATUS.has(r.status as ReleaseStatus)
          ? (r.status as ReleaseStatus)
          : 'FINISHED';
        const genres = Array.isArray(r.genres)
          ? r.genres.map((g) => cleanText(g, 40)).filter(Boolean).slice(0, 8)
          : [];
        const tags = Array.isArray(r.tags)
          ? r.tags.map((t) => cleanText(t, 40)).filter(Boolean).slice(0, 12)
          : [];

        sanitizedMedia.push({
          id,
          title,
          nativeTitle: cleanText(r.nativeTitle, 180) || undefined,
          type,
          format: cleanText(r.format, 60) || 'Standard',
          origin: cleanText(r.origin, 60) || undefined,
          status,
          year: typeof r.year === 'number' && Number.isFinite(r.year) ? Math.round(r.year) : null,
          unitsTotal:
            typeof r.unitsTotal === 'number' && Number.isFinite(r.unitsTotal)
              ? Math.max(0, Math.round(r.unitsTotal))
              : null,
          unitLabel: cleanText(r.unitLabel, 30) || 'Episodes',
          creator: cleanText(r.creator, 120) || 'Independent',
          genres: genres.length ? genres : ['General'],
          tags,
          description: cleanText(r.description, 3000) || 'No synopsis recorded yet.',
          coverImage: sanitizeImageUrl(r.coverImage),
          accentColor: /^#[0-9A-Fa-f]{6}$/.test(String(r.accentColor || ''))
            ? String(r.accentColor)
            : pickAccentForType(type),
          meanScore:
            typeof r.meanScore === 'number' && Number.isFinite(r.meanScore)
              ? Math.min(100, Math.max(1, Math.round(r.meanScore)))
              : 78,
          popularity: typeof r.popularity === 'number' && Number.isFinite(r.popularity) ? Math.round(r.popularity) : 1000,
          sourceLabel: cleanText(r.sourceLabel, 60) || 'JSON Restore',
          externalUrl: sanitizeExternalUrl(r.externalUrl),
          relatedIds: Array.isArray(r.relatedIds) ? r.relatedIds.map(String).slice(0, 8) : [],
          isCustom: r.isCustom !== undefined ? Boolean(r.isCustom) : true,
          createdAt: typeof r.createdAt === 'string' ? r.createdAt : nowIso,
          updatedAt: nowIso,
        });
      }

      if (sanitizedMedia.length === 0) {
        res.status(400).json({ error: 'Backup contained no valid media entries.' });
        return;
      }

      const rawList = rawData.list && typeof rawData.list === 'object' ? rawData.list : {};
      const validIds = new Set(sanitizedMedia.map((m) => m.id));
      const sanitizedList: Record<string, UserListItem> = {};
      for (const [k, v] of Object.entries(rawList)) {
        if (!v || typeof v !== 'object') continue;
        const mediaId = cleanText(v.mediaId || k, 96);
        if (!mediaId || (!validIds.has(mediaId) && mode === 'replace')) continue;
        const status: ListStatus = VALID_LIST_STATUS.has(v.status) ? v.status : 'PLANNING';
        sanitizedList[mediaId] = {
          mediaId,
          status,
          score: typeof v.score === 'number' ? Math.min(100, Math.max(0, Math.round(v.score))) : 0,
          progress: typeof v.progress === 'number' ? Math.max(0, Math.round(v.progress)) : 0,
          rewatches: typeof v.rewatches === 'number' ? Math.max(0, Math.round(v.rewatches)) : 0,
          favorite: Boolean(v.favorite),
          notes: cleanText(v.notes, 1000),
          updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : nowIso,
        };
      }

      const sanitizedActivity: ActivityRecord[] = Array.isArray(rawData.activity)
        ? rawData.activity.slice(0, 80).map((a) => ({
            id: cleanText(a.id, 40) || `act-${crypto.randomBytes(4).toString('hex')}`,
            kind: a.kind || 'added_entry',
            mediaId: cleanText(a.mediaId, 96),
            mediaTitle: cleanText(a.mediaTitle, 180) || 'Entry',
            mediaType: normalizeCategorySlug(String(a.mediaType || 'series')) || 'series',
            summary: cleanText(a.summary, 240),
            createdAt: typeof a.createdAt === 'string' ? a.createdAt : nowIso,
          }))
        : [];

      let nextDb: DatabasePayload;
      if (mode === 'replace') {
        const mergedCats = mergeDefaultCategories(incomingCategories);
        for (const m of sanitizedMedia) {
          if (!mergedCats.some((c) => c.id === m.type)) {
            mergedCats.push({
              id: m.type,
              label: m.type.charAt(0).toUpperCase() + m.type.slice(1),
              plural: m.type.charAt(0).toUpperCase() + m.type.slice(1),
              currentVerb: 'Tracking',
              defaultUnit: m.unitLabel || 'Units',
              defaultFormat: m.format || 'Standard',
              accentColor: pickAccentForType(m.type),
            });
          }
        }
        nextDb = {
          categories: mergedCats,
          media: sanitizedMedia,
          list: sanitizedList,
          activity: sanitizedActivity,
        };
      } else {
        const catMap = new Map(currentDb.categories.map((c) => [c.id, c]));
        for (const c of incomingCategories) {
          if (!catMap.has(c.id)) catMap.set(c.id, c);
        }
        const mediaMap = new Map(currentDb.media.map((m) => [m.id, m]));
        for (const m of sanitizedMedia) {
          mediaMap.set(m.id, m);
          if (!catMap.has(m.type)) {
            catMap.set(m.type, {
              id: m.type,
              label: m.type.charAt(0).toUpperCase() + m.type.slice(1),
              plural: m.type.charAt(0).toUpperCase() + m.type.slice(1),
              currentVerb: 'Tracking',
              defaultUnit: m.unitLabel || 'Units',
              defaultFormat: m.format || 'Standard',
              accentColor: pickAccentForType(m.type),
            });
          }
        }
        nextDb = {
          categories: Array.from(catMap.values()),
          media: Array.from(mediaMap.values()),
          list: { ...currentDb.list, ...sanitizedList },
          activity: [...sanitizedActivity, ...currentDb.activity].slice(0, 80),
        };
      }

      await persistDb(nextDb);
      res.json({
        ok: true,
        summary: {
          categories: nextDb.categories.length,
          media: nextDb.media.length,
          list: Object.keys(nextDb.list).length,
          activity: nextDb.activity.length,
        },
        db: nextDb,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Restore failed' });
    }
  });

  app.delete('/api/admin/activity', requireAdmin, async (_req, res) => {
    try {
      const db = await ensureDb();
      db.activity = [];
      await persistDb(db);
      res.json({ ok: true, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to clear activity log' });
    }
  });

  app.delete('/api/admin/activity/:id', requireAdmin, async (req, res) => {
    try {
      const db = await ensureDb();
      const before = db.activity.length;
      db.activity = db.activity.filter((a) => a.id !== req.params.id);
      if (db.activity.length === before) {
        res.status(404).json({ error: 'Activity record not found.' });
        return;
      }
      await persistDb(db);
      res.json({ ok: true, db });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove activity record' });
    }
  });

  app.post('/api/admin/reset', requireAdmin, async (_req, res) => {
    try {
      const seeded = cloneSeed();
      await persistDb(seeded);
      res.json({ ok: true, db: seeded });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reset database' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OmniList server running at http://localhost:${PORT}`);
  });
}

startServer();
