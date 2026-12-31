import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { INITIAL_DATABASE } from './src/data/seedCatalog.ts';
import type {
  ActivityRecord,
  DatabasePayload,
  ImportCandidate,
  ListStatus,
  MediaEntry,
  MediaType,
  ReleaseStatus,
  UserListItem,
} from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'omnidb.json');

const VALID_MEDIA_TYPES = new Set<MediaType>(['anime', 'manga', 'game', 'film', 'series', 'book']);
const VALID_RELEASE_STATUS = new Set<ReleaseStatus>(['RELEASING', 'FINISHED', 'UPCOMING', 'HIATUS']);
const VALID_LIST_STATUS = new Set<ListStatus>(['CURRENT', 'COMPLETED', 'PLANNING', 'PAUSED', 'DROPPED']);

let writeChain: Promise<void> = Promise.resolve();
let memoryDb: DatabasePayload | null = null;

function cloneSeed(): DatabasePayload {
  return JSON.parse(JSON.stringify(INITIAL_DATABASE)) as DatabasePayload;
}

async function ensureDb(): Promise<DatabasePayload> {
  if (memoryDb) return memoryDb;
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabasePayload>;
    if (Array.isArray(parsed.media) && parsed.list && Array.isArray(parsed.activity)) {
      memoryDb = {
        media: parsed.media,
        list: parsed.list,
        activity: parsed.activity,
      };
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

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // Link-local
    }
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      return isPrivateOrBlockedIp(mapped);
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
  if (combined.includes('manga') || combined.includes('comic')) return 'manga';
  if (combined.includes('anime') || combined.includes('crunchyroll') || combined.includes('myanimelist') || combined.includes('anilist')) {
    return combined.includes('manga') ? 'manga' : 'anime';
  }
  if (combined.includes('videogame') || combined.includes('steampowered') || combined.includes('igdb') || combined.includes('game')) {
    return 'game';
  }
  if (combined.includes('tvseries') || combined.includes('tvepisode') || combined.includes('tvmaze') || combined.includes('series')) {
    return 'series';
  }
  if (combined.includes('book') || combined.includes('goodreads') || combined.includes('openlibrary') || combined.includes('novel')) {
    return 'book';
  }
  if (combined.includes('movie') || combined.includes('film') || combined.includes('letterboxd') || combined.includes('imdb')) {
    return 'film';
  }
  return 'film';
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
  switch (type) {
    case 'anime':
      return '#3DB4F2';
    case 'manga':
      return '#E85D75';
    case 'game':
      return '#9281F7';
    case 'film':
      return '#F79A63';
    case 'series':
      return '#4CCA51';
    case 'book':
      return '#E1B555';
  }
}

async function searchExternalSource(source: string, query: string): Promise<ImportCandidate[]> {
  const q = query.trim();
  if (!q) return [];

  if (source === 'anilist-anime' || source === 'anilist-manga') {
    const type = source === 'anilist-manga' ? 'MANGA' : 'ANIME';
    const gql = `
      query ($search: String, $type: MediaType) {
        Page(page: 1, perPage: 12) {
          media(search: $search, type: $type, sort: POPULARITY_DESC) {
            id
            title { romaji english native }
            format
            status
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
      const rawStatus = String(m.status || 'FINISHED');
      const mappedStatus: ReleaseStatus =
        rawStatus === 'RELEASING'
          ? 'RELEASING'
          : rawStatus === 'NOT_YET_RELEASED'
          ? 'UPCOMING'
          : rawStatus === 'HIATUS'
          ? 'HIATUS'
          : 'FINISHED';
      const mediaType: MediaType = type === 'MANGA' ? 'manga' : 'anime';
      return {
        externalId: `anilist-${m.id}`,
        source: 'AniList GraphQL',
        title: titleObj.english || titleObj.romaji || 'Untitled',
        nativeTitle: titleObj.native || undefined,
        type: mediaType,
        format: String(m.format || (mediaType === 'manga' ? 'Manga' : 'TV')),
        status: mappedStatus,
        year: (m.seasonYear as number | null) || startObj.year || null,
        unitsTotal: mediaType === 'manga' ? (m.chapters as number | null) : (m.episodes as number | null),
        unitLabel: mediaType === 'manga' ? 'Chapters' : 'Episodes',
        creator: studiosObj.nodes?.[0]?.name || (mediaType === 'manga' ? 'Manga Publication' : 'Anime Studio'),
        genres: Array.isArray(m.genres) ? m.genres.slice(0, 5).map(String) : [],
        tags: ['AniList Import'],
        description: cleanText(m.description, 1200) || 'Imported via AniList GraphQL API.',
        coverImage: sanitizeImageUrl(coverObj.large),
        accentColor: coverObj.color || pickAccentForType(mediaType),
        meanScore: typeof m.averageScore === 'number' ? m.averageScore : 75,
        externalUrl: sanitizeExternalUrl(m.siteUrl),
      };
    });
  }

  if (source === 'tvmaze') {
    const res = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, {
      signal: AbortSignal.timeout(8500),
    });
    if (!res.ok) throw new Error(`TVMaze API returned HTTP ${res.status}`);
    const items = (await res.json()) as Array<{ show: Record<string, unknown> }>;
    return items.slice(0, 12).map(({ show }): ImportCandidate => {
      const imageObj = (show.image || {}) as Record<string, string>;
      const ratingObj = (show.rating || {}) as Record<string, number | null>;
      const networkObj = (show.network || show.webChannel || {}) as Record<string, string>;
      const premiered = typeof show.premiered === 'string' ? show.premiered : '';
      const year = premiered ? Number(premiered.slice(0, 4)) || null : null;
      const statusStr = String(show.status || '');
      const status: ReleaseStatus = statusStr === 'Running' ? 'RELEASING' : statusStr === 'To Be Determined' ? 'UPCOMING' : 'FINISHED';
      return {
        externalId: `tvmaze-${show.id}`,
        source: 'TVMaze API',
        title: String(show.name || 'Untitled Series'),
        type: 'series',
        format: String(show.type || 'Scripted Series'),
        status,
        year,
        unitsTotal: typeof show.runtime === 'number' ? show.runtime : null,
        unitLabel: 'Episodes',
        creator: networkObj.name || 'Television Network',
        genres: Array.isArray(show.genres) ? show.genres.slice(0, 4).map(String) : ['Drama'],
        tags: ['TVMaze Import'],
        description: cleanText(show.summary, 1200) || 'Imported via TVMaze public API.',
        coverImage: sanitizeImageUrl(imageObj.original || imageObj.medium),
        accentColor: '#4CCA51',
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

  // Wikipedia search + summary fallback (works for Games, Films, Literature, General)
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
    const inferredType = inferMediaTypeFromContext(extract, String(page.fullurl || ''), q);
    const yearMatch = /\b(19\d\d|20[0-2]\d)\b/.exec(extract);
    return {
      externalId: `wiki-${page.pageid}`,
      source: 'Wikipedia API',
      title: String(page.title || 'Untitled Entry'),
      type: inferredType,
      format: inferredType === 'game' ? 'Video Game' : 'Encyclopedia Entry',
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
  app.use(express.json({ limit: '1mb' }));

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

  app.post('/api/media', async (req, res) => {
    try {
      const db = await ensureDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const title = cleanText(body.title, 180);
      if (!title) {
        res.status(400).json({ error: 'Title is required.' });
        return;
      }

      const rawType = String(body.type || 'anime') as MediaType;
      const type: MediaType = VALID_MEDIA_TYPES.has(rawType) ? rawType : 'anime';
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
        format: cleanText(body.format, 60) || 'Standard',
        status,
        year: yearNum && Number.isFinite(yearNum) ? yearNum : null,
        unitsTotal: unitsNum !== null && Number.isFinite(unitsNum) ? unitsNum : null,
        unitLabel: cleanText(body.unitLabel, 30) || 'Units',
        creator: cleanText(body.creator, 120) || 'Independent',
        genres: genres.length ? genres : ['General'],
        tags,
        description: cleanText(body.description, 3000) || 'No synopsis recorded yet.',
        coverImage: sanitizeImageUrl(body.coverImage),
        accentColor:
          typeof body.accentColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.accentColor)
            ? body.accentColor
            : pickAccentForType(type),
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

      const rawType = body.type !== undefined ? (String(body.type) as MediaType) : existing.type;
      const type: MediaType = VALID_MEDIA_TYPES.has(rawType) ? rawType : existing.type;
      const rawStatus = body.status !== undefined ? (String(body.status) as ReleaseStatus) : existing.status;
      const status: ReleaseStatus = VALID_RELEASE_STATUS.has(rawStatus) ? rawStatus : existing.status;

      const updated: MediaEntry = {
        ...existing,
        title,
        nativeTitle: body.nativeTitle !== undefined ? cleanText(body.nativeTitle, 180) || undefined : existing.nativeTitle,
        type,
        format: body.format !== undefined ? cleanText(body.format, 60) || existing.format : existing.format,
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
        unitLabel: body.unitLabel !== undefined ? cleanText(body.unitLabel, 30) || existing.unitLabel : existing.unitLabel,
        creator: body.creator !== undefined ? cleanText(body.creator, 120) || existing.creator : existing.creator,
        genres: Array.isArray(body.genres)
          ? body.genres.map((g) => cleanText(g, 40)).filter(Boolean).slice(0, 8)
          : existing.genres,
        tags: Array.isArray(body.tags)
          ? body.tags.map((t) => cleanText(t, 40)).filter(Boolean).slice(0, 12)
          : existing.tags,
        description: body.description !== undefined ? cleanText(body.description, 3000) : existing.description,
        coverImage: body.coverImage !== undefined ? sanitizeImageUrl(body.coverImage) : existing.coverImage,
        accentColor:
          typeof body.accentColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.accentColor)
            ? body.accentColor
            : existing.accentColor,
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

  app.post('/api/reset', async (_req, res) => {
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
      const candidate: ImportCandidate = {
        externalId: `scrape-${crypto.randomBytes(4).toString('hex')}`,
        source: `URL Scraper (${new URL(finalUrl).hostname})`,
        title: title || new URL(finalUrl).hostname,
        type: inferredType,
        format: schemaType ? cleanText(schemaType, 40) : 'Web Entry',
        status: 'FINISHED',
        year: yearMatch ? Number(yearMatch[1]) : null,
        unitsTotal: null,
        unitLabel:
          inferredType === 'manga'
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
