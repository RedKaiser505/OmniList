import { useState } from 'react';
import { Check, ExternalLink, Globe, Loader2, Pencil, Plus, Search } from 'lucide-react';
import { MEDIA_TYPE_META, type ImportCandidate, type MediaEntry } from '../types.ts';
import { MediaCover } from './MediaCover.tsx';

interface ImportScrapeViewProps {
  existingMedia: MediaEntry[];
  onImportDirect: (candidate: ImportCandidate) => Promise<void>;
  onCustomizeDraft: (candidate: ImportCandidate) => void;
}

const API_SOURCES = [
  { id: 'anilist-anime', label: 'AniList (Anime)', placeholder: 'e.g. Cowboy Bebop, Frieren, Evangelion' },
  { id: 'anilist-manga', label: 'AniList (Manga)', placeholder: 'e.g. Vagabond, Berserk, Monster' },
  { id: 'tvmaze', label: 'TVMaze (Series)', placeholder: 'e.g. Severance, Dark, Twin Peaks' },
  { id: 'openlibrary', label: 'Open Library (Books)', placeholder: 'e.g. Dune, Neuromancer, Piranesi' },
  { id: 'itunes-film', label: 'iTunes (Films)', placeholder: 'e.g. Blade Runner, Spirited Away, Dune' },
  { id: 'wikipedia', label: 'Wikipedia (Games & Any)', placeholder: 'e.g. Elden Ring, Hollow Knight, Disco Elysium' },
];

export function ImportScrapeView({
  existingMedia,
  onImportDirect,
  onCustomizeDraft,
}: ImportScrapeViewProps) {
  const [mode, setMode] = useState<'api' | 'scrape'>('api');
  const [source, setSource] = useState('anilist-anime');
  const [query, setQuery] = useState('');
  const [apiResults, setApiResults] = useState<ImportCandidate[]>([]);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiError, setApiError] = useState('');

  const [scrapeUrl, setScrapeUrl] = useState('');
  const [scrapeLoading, setScrapeLoading] = useState(false);
  const [scrapeError, setScrapeError] = useState('');
  const [scrapedCandidate, setScrapedCandidate] = useState<ImportCandidate | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const existingTitles = new Set(existingMedia.map((m) => m.title.toLowerCase()));

  const selectedSourceMeta = API_SOURCES.find((s) => s.id === source) ?? API_SOURCES[0];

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
    setSavingId(candidate.externalId);
    try {
      await onImportDirect(candidate);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6">
      <div className="mb-6 border-b border-[#1E2B3A] pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#EDF1F5]">
          Import via Live APIs or Scrape Any URL
        </h1>
        <p className="mt-1 text-sm text-[#8BA0B2]">
          Pull real records directly from public media APIs or extract structured metadata from any webpage into your own database.
        </p>
      </div>

      {/* Mode Switch */}
      <div className="mb-6 inline-flex items-center gap-1 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-1">
        <button
          type="button"
          onClick={() => setMode('api')}
          className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            mode === 'api' ? 'bg-[#3DB4F2] text-[#08121C]' : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
          }`}
        >
          Live API Search
        </button>
        <button
          type="button"
          onClick={() => setMode('scrape')}
          className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            mode === 'scrape' ? 'bg-[#3DB4F2] text-[#08121C]' : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
          }`}
        >
          URL Metadata Scraper
        </button>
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
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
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
                  className="w-full rounded-md border border-[#243447] bg-[#0B1622] py-2 pl-9 pr-3 text-sm text-[#EDF1F5] placeholder-[#647A90] focus:border-[#3DB4F2] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-end sm:col-span-2">
              <button
                type="submit"
                disabled={apiLoading || !query.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#3DB4F2] px-4 py-2 text-sm font-semibold text-[#08121C] hover:bg-[#5AC2F6] disabled:opacity-50 transition-colors cursor-pointer"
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
              {apiResults.map((cand) => {
                const alreadySaved = existingTitles.has(cand.title.toLowerCase());
                const meta = MEDIA_TYPE_META[cand.type];
                return (
                  <article
                    key={cand.externalId}
                    className="flex gap-4 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-4"
                  >
                    <div className="h-36 w-24 shrink-0 overflow-hidden rounded border border-[#243447]">
                      <MediaCover entry={{ id: cand.externalId, ...cand }} />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-base font-semibold text-[#EDF1F5] line-clamp-1">
                            {cand.title}
                          </h3>
                          <span className="font-mono text-xs font-semibold text-[#3DB4F2] tabular-nums shrink-0">
                            {cand.meanScore}%
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#8BA0B2] truncate">
                          {meta.label} · {cand.year ?? 'TBA'} · {cand.creator}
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
                              : 'bg-[#3DB4F2] text-[#08121C] hover:bg-[#5AC2F6]'
                          }`}
                        >
                          {savingId === cand.externalId ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : alreadySaved ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          <span>{alreadySaved ? 'In Database' : 'Save to DB'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onCustomizeDraft(cand)}
                          className="inline-flex items-center gap-1.5 rounded border border-[#243447] px-3 py-1.5 text-xs font-medium text-[#EDF1F5] hover:border-[#3DB4F2] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit Before Saving</span>
                        </button>

                        {cand.externalUrl && (
                          <a
                            href={cand.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-auto text-xs text-[#8BA0B2] hover:text-[#3DB4F2]"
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
        /* Live URL Metadata Scraper */
        <div className="max-w-3xl">
          <form
            onSubmit={(e) => void handleScrape(e)}
            className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5"
          >
            <label className="block text-xs font-medium text-[#8BA0B2] mb-2">
              Target Webpage URL (Wikipedia, IMDb, Steam, Goodreads, Letterboxd, AniList, or article)
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E859B]" />
                <input
                  type="url"
                  required
                  value={scrapeUrl}
                  onChange={(e) => setScrapeUrl(e.target.value)}
                  placeholder="https://en.wikipedia.org/wiki/Cowboy_Bebop"
                  className="w-full rounded-md border border-[#243447] bg-[#0B1622] py-2 pl-9 pr-3 text-sm text-[#EDF1F5] placeholder-[#647A90] focus:border-[#3DB4F2] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={scrapeLoading || !scrapeUrl.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-[#3DB4F2] px-5 py-2 text-sm font-semibold text-[#08121C] hover:bg-[#5AC2F6] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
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

          {scrapedCandidate && (
            <div className="mt-6 flex flex-col gap-5 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5 sm:flex-row">
              <div className="h-48 w-36 shrink-0 overflow-hidden rounded border border-[#243447]">
                <MediaCover entry={{ id: scrapedCandidate.externalId, ...scrapedCandidate }} />
              </div>

              <div className="flex flex-1 flex-col justify-between">
                <div>
                  <p className="text-xs text-[#3DB4F2]">{scrapedCandidate.source}</p>
                  <h3 className="mt-1 font-display text-xl font-bold text-[#EDF1F5]">
                    {scrapedCandidate.title}
                  </h3>
                  <p className="mt-1 text-xs text-[#8BA0B2]">
                    Detected: {MEDIA_TYPE_META[scrapedCandidate.type].label} · {scrapedCandidate.year ?? 'Year unknown'} · {scrapedCandidate.creator}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-[#C9D6E2]">
                    {scrapedCandidate.description}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#1E2B3A] pt-4">
                  <button
                    type="button"
                    disabled={savingId === scrapedCandidate.externalId}
                    onClick={() => void handleQuickSave(scrapedCandidate)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#3DB4F2] px-4 py-2 text-xs font-semibold text-[#08121C] hover:bg-[#5AC2F6] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Save Directly to Database</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCustomizeDraft(scrapedCandidate)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#243447] px-4 py-2 text-xs font-medium text-[#EDF1F5] hover:border-[#3DB4F2] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Review & Edit Fields</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
