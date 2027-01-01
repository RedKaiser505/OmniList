import { useEffect, useState } from 'react';
import { Check, ExternalLink, Globe, Loader2, Pencil, Plus, Search } from 'lucide-react';
import {
  getCategoryMeta,
  type ImportCandidate,
  type MediaCategoryDef,
  type MediaEntry,
} from '../types.ts';
import { MediaCover } from './MediaCover.tsx';

interface ImportScrapeViewProps {
  categories: MediaCategoryDef[];
  focusedCategory: MediaCategoryDef | null;
  existingMedia: MediaEntry[];
  onImportDirect: (candidate: ImportCandidate) => Promise<void>;
  onCustomizeDraft: (candidate: ImportCandidate) => void;
}

const API_SOURCES = [
  { id: 'anilist-anime', label: 'AniList (Anime & Donghua)', placeholder: 'e.g. Frieren, Link Click, Heaven Official Blessing' },
  { id: 'anilist-donghua', label: 'AniList (Donghua Only)', placeholder: 'e.g. Mo Dao Zu Shi, Fog Hill, Lord of Mysteries' },
  { id: 'anilist-manga', label: 'AniList (Manga & Manhwa)', placeholder: 'e.g. Vagabond, Solo Leveling, Omniscient Reader' },
  { id: 'tvmaze-drama', label: 'TVMaze (Dramas & Asian TV)', placeholder: 'e.g. Crash Landing on You, The Untamed, Nirvana in Fire' },
  { id: 'tvmaze', label: 'TVMaze (All TV Series)', placeholder: 'e.g. Severance, Dark, Twin Peaks' },
  { id: 'openlibrary', label: 'Open Library (Books & Novels)', placeholder: 'e.g. Dune, Three-Body Problem, Piranesi' },
  { id: 'itunes-film', label: 'iTunes (Films)', placeholder: 'e.g. Blade Runner, Oldboy, Spirited Away' },
  { id: 'wikipedia', label: 'Wikipedia (Games, Drama, Anything)', placeholder: 'e.g. Elden Ring, The Glory, Black Myth Wukong' },
];

function preferredSourceForType(typeId: string | null): string {
  switch (typeId) {
    case 'donghua':
      return 'anilist-donghua';
    case 'drama':
      return 'tvmaze-drama';
    case 'manga':
    case 'manhwa':
      return 'anilist-manga';
    case 'series':
      return 'tvmaze';
    case 'book':
      return 'openlibrary';
    case 'film':
      return 'itunes-film';
    case 'game':
      return 'wikipedia';
    case 'anime':
      return 'anilist-anime';
    default:
      return typeId ? 'wikipedia' : 'anilist-anime';
  }
}

export function ImportScrapeView({
  categories,
  focusedCategory,
  existingMedia,
  onImportDirect,
  onCustomizeDraft,
}: ImportScrapeViewProps) {
  const [mode, setMode] = useState<'api' | 'scrape'>('api');
  const [source, setSource] = useState(() => preferredSourceForType(focusedCategory?.id ?? null));
  const [targetTypeOverride, setTargetTypeOverride] = useState<string>(focusedCategory?.id ?? 'auto');
  const [query, setQuery] = useState('');
  const [apiResults, setApiResults] = useState<ImportCandidate[]>([]);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiError, setApiError] = useState('');

  const [scrapeUrl, setScrapeUrl] = useState('');
  const [scrapeLoading, setScrapeLoading] = useState(false);
  const [scrapeError, setScrapeError] = useState('');
  const [scrapedCandidate, setScrapedCandidate] = useState<ImportCandidate | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    if (focusedCategory) {
      setSource(preferredSourceForType(focusedCategory.id));
      setTargetTypeOverride(focusedCategory.id);
    } else {
      setTargetTypeOverride('auto');
    }
  }, [focusedCategory]);

  const existingTitles = new Set(existingMedia.map((m) => m.title.toLowerCase()));
  const selectedSourceMeta = API_SOURCES.find((s) => s.id === source) ?? API_SOURCES[0];

  const resolveCandidateWithOverride = (cand: ImportCandidate): ImportCandidate => {
    const chosenId = focusedCategory ? focusedCategory.id : targetTypeOverride;
    if (chosenId === 'auto') return cand;
    const cat = getCategoryMeta(categories, chosenId);
    return {
      ...cand,
      type: cat.id,
      unitLabel: cat.defaultUnit,
      accentColor: cat.accentColor,
    };
  };

  const handleApiSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setApiLoading(true);
    setApiError('');
    try {
      const res = await fetch(
        `/api/import/search?source=${encodeURIComponent(source)}&q=${encodeURIComponent(query.trim())}`
      );
      const data = (await res.json()) as { results?: ImportCandidate[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Search failed');
      setApiResults(data.results ?? []);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to reach external API.');
    } finally {
      setApiLoading(false);
    }
  };

  const handleScrape = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scrapeUrl.trim()) return;
    setScrapeLoading(true);
    setScrapeError('');
    setScrapedCandidate(null);
    try {
      const res = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: scrapeUrl.trim() }),
      });
      const data = (await res.json()) as { candidate?: ImportCandidate; error?: string };
      if (!res.ok) throw new Error(data.error || 'Scrape failed');
      if (data.candidate) setScrapedCandidate(data.candidate);
    } catch (err) {
      setScrapeError(err instanceof Error ? err.message : 'Failed to extract page metadata.');
    } finally {
      setScrapeLoading(false);
    }
  };

  const handleQuickSave = async (candidate: ImportCandidate) => {
    const resolved = resolveCandidateWithOverride(candidate);
    setSavingId(resolved.externalId);
    try {
      await onImportDirect(resolved);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6">
      <div className="mb-6 border-b border-[#1E2B3A] pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#EDF1F5]">
          {focusedCategory
            ? `Import ${focusedCategory.plural} via API or URL`
            : 'Import via Live APIs or Scrape Any URL'}
        </h1>
        <p className="mt-1 text-sm text-[#8BA0B2]">
          {focusedCategory
            ? `Pull live records or scrape webpages and save them directly into your ${focusedCategory.label} catalog.`
            : 'Pull real records for anime, donghua, dramas, manhwa, games, films, or books—and assign them to any medium in your database.'}
        </p>
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-1">
          <button
            type="button"
            onClick={() => setMode('api')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'api'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
            }`}
          >
            Live API Search
          </button>
          <button
            type="button"
            onClick={() => setMode('scrape')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'scrape'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
            }`}
          >
            URL Metadata Scraper
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="import-as-select" className="text-[#8BA0B2] whitespace-nowrap">
            Save Imported As:
          </label>
          {focusedCategory ? (
            <span className="rounded-md border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 py-1.5 font-semibold text-[var(--accent)]">
              {focusedCategory.label} (Focus Locked)
            </span>
          ) : (
            <select
              id="import-as-select"
              value={targetTypeOverride}
              onChange={(e) => setTargetTypeOverride(e.target.value)}
              className="rounded-md border border-[#243447] bg-[#151F2E] px-3 py-1.5 text-xs text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="auto">Auto-Detect Medium</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {mode === 'api' ? (
        <div>
          <form
            onSubmit={(e) => void handleApiSearch(e)}
            className="mb-6 grid grid-cols-1 gap-3 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-4 sm:grid-cols-12"
          >
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1.5">Data Source</label>
              <select
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  setApiResults([]);
                  setApiError('');
                }}
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
              >
                {API_SOURCES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1.5">Search Query</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E859B]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={selectedSourceMeta.placeholder}
                  className="w-full rounded-md border border-[#243447] bg-[#0B1622] py-2 pl-9 pr-3 text-sm text-[#EDF1F5] placeholder-[#647A90] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-end sm:col-span-2">
              <button
                type="submit"
                disabled={apiLoading || !query.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
              >
                {apiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                <span>Fetch</span>
              </button>
            </div>
          </form>

          {apiError && (
            <div className="mb-6 rounded-md border border-[#E85D75]/40 bg-[#E85D75]/10 px-4 py-3 text-sm text-[#F4A6B4]">
              {apiError}
            </div>
          )}

          {apiResults.length === 0 && !apiLoading ? (
            <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] px-6 py-12 text-center">
              <p className="font-display text-base font-semibold text-[#EDF1F5]">
                Ready to query {selectedSourceMeta.label}
              </p>
              <p className="mt-1 text-xs text-[#8BA0B2]">
                Search above to fetch live metadata, covers, release dates, and descriptions—then save directly into your database.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {apiResults.map((rawCand) => {
                const cand = resolveCandidateWithOverride(rawCand);
                const alreadySaved = existingTitles.has(cand.title.toLowerCase());
                const meta = getCategoryMeta(categories, cand.type);
                return (
                  <article
                    key={cand.externalId}
                    className="flex gap-4 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-4"
                  >
                    <div className="h-36 w-24 shrink-0 overflow-hidden rounded border border-[#243447]">
                      <MediaCover entry={{ id: cand.externalId, ...cand }} categories={categories} />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-base font-semibold text-[#EDF1F5] line-clamp-1">
                            {cand.title}
                          </h3>
                          <span className="font-mono text-xs font-semibold text-[var(--accent)] tabular-nums shrink-0">
                            {cand.meanScore}%
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#8BA0B2] truncate">
                          {meta.label}
                          {cand.origin ? ` · ${cand.origin}` : ''} · {cand.year ?? 'TBA'} · {cand.creator}
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-[#B7C6D4] line-clamp-3">
                          {cand.description}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 pt-2 border-t border-[#1E2B3A]">
                        <button
                          type="button"
                          disabled={savingId === cand.externalId || alreadySaved}
                          onClick={() => void handleQuickSave(cand)}
                          className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            alreadySaved
                              ? 'bg-[#4CCA51]/15 text-[#4CCA51] cursor-default'
                              : 'bg-[var(--accent)] text-[var(--accent-ink)] hover:brightness-110'
                          }`}
                        >
                          {savingId === cand.externalId ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : alreadySaved ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          <span>{alreadySaved ? 'In Database' : `Save as ${meta.label}`}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onCustomizeDraft(cand)}
                          className="inline-flex items-center gap-1.5 rounded border border-[#243447] px-3 py-1.5 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit Before Saving</span>
                        </button>

                        {cand.externalUrl && (
                          <a
                            href={cand.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-auto text-xs text-[#8BA0B2] hover:text-[var(--accent)]"
                            aria-label={`View ${cand.title} external source`}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="max-w-3xl">
          <form
            onSubmit={(e) => void handleScrape(e)}
            className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5"
          >
            <label className="block text-xs font-medium text-[#8BA0B2] mb-2">
              Target Webpage URL (MyDramaList, Wikipedia, IMDb, Steam, Goodreads, AniList, or any site)
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E859B]" />
                <input
                  type="url"
                  required
                  value={scrapeUrl}
                  onChange={(e) => setScrapeUrl(e.target.value)}
                  placeholder="https://en.wikipedia.org/wiki/Link_Click"
                  className="w-full rounded-md border border-[#243447] bg-[#0B1622] py-2 pl-9 pr-3 text-sm text-[#EDF1F5] placeholder-[#647A90] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={scrapeLoading || !scrapeUrl.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {scrapeLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
                <span>Scrape Metadata</span>
              </button>
            </div>
            <p className="mt-2.5 text-xs text-[#7D93A8]">
              Safely extracts OpenGraph tags, meta descriptions, cover images, and Schema.org JSON-LD blocks server-side.
            </p>
          </form>

          {scrapeError && (
            <div className="mt-4 rounded-md border border-[#E85D75]/40 bg-[#E85D75]/10 px-4 py-3 text-sm text-[#F4A6B4]">
              {scrapeError}
            </div>
          )}

          {scrapedCandidate && (() => {
            const resolved = resolveCandidateWithOverride(scrapedCandidate);
            const meta = getCategoryMeta(categories, resolved.type);
            return (
              <div className="mt-6 flex flex-col gap-5 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5 sm:flex-row">
                <div className="h-48 w-36 shrink-0 overflow-hidden rounded border border-[#243447]">
                  <MediaCover entry={{ id: resolved.externalId, ...resolved }} categories={categories} />
                </div>

                <div className="flex flex-1 flex-col justify-between">
                  <div>
                    <p className="text-xs text-[var(--accent)]">{resolved.source}</p>
                    <h3 className="mt-1 font-display text-xl font-bold text-[#EDF1F5]">
                      {resolved.title}
                    </h3>
                    <p className="mt-1 text-xs text-[#8BA0B2]">
                      Medium: {meta.label} · {resolved.year ?? 'Year unknown'} · {resolved.creator}
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-[#C9D6E2]">
                      {resolved.description}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#1E2B3A] pt-4">
                    <button
                      type="button"
                      disabled={savingId === resolved.externalId}
                      onClick={() => void handleQuickSave(resolved)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:brightness-110 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Save as {meta.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onCustomizeDraft(resolved)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#243447] px-4 py-2 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Review & Edit Fields</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
