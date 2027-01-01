export type MediaType = string;

export type ReleaseStatus = 'RELEASING' | 'FINISHED' | 'UPCOMING' | 'HIATUS';

export type ListStatus = 'CURRENT' | 'COMPLETED' | 'PLANNING' | 'PAUSED' | 'DROPPED';

export interface MediaCategoryDef {
  id: string;
  label: string;
  plural: string;
  currentVerb: string;
  defaultUnit: string;
  defaultFormat: string;
  accentColor: string;
}

export interface MediaCastMember {
  name: string;
  role: string;
  note?: string;
}

export interface MediaEntry {
  id: string;
  title: string;
  nativeTitle?: string;
  type: MediaType;
  format: string;
  origin?: string;
  status: ReleaseStatus;
  year: number | null;
  unitsTotal: number | null;
  unitLabel: string;
  creator: string;
  genres: string[];
  tags: string[];
  description: string;
  coverImage: string;
  accentColor: string;
  bannerGradient?: string;
  meanScore: number;
  popularity: number;
  sourceLabel: string;
  externalUrl?: string;
  cast?: MediaCastMember[];
  relatedIds?: string[];
  isCustom?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserListItem {
  mediaId: string;
  status: ListStatus;
  score: number;
  progress: number;
  rewatches: number;
  favorite: boolean;
  notes: string;
  updatedAt: string;
}

export interface ActivityRecord {
  id: string;
  kind: 'added_entry' | 'imported_entry' | 'scraped_entry' | 'list_update' | 'progress' | 'favorite';
  mediaId: string;
  mediaTitle: string;
  mediaType: MediaType;
  summary: string;
  createdAt: string;
}

export interface DatabasePayload {
  categories: MediaCategoryDef[];
  media: MediaEntry[];
  list: Record<string, UserListItem>;
  activity: ActivityRecord[];
}

export interface ImportCandidate {
  externalId: string;
  source: string;
  title: string;
  nativeTitle?: string;
  type: MediaType;
  format: string;
  origin?: string;
  status: ReleaseStatus;
  year: number | null;
  unitsTotal: number | null;
  unitLabel: string;
  creator: string;
  genres: string[];
  tags: string[];
  description: string;
  coverImage: string;
  accentColor: string;
  meanScore: number;
  externalUrl?: string;
}

export interface MediaDraft {
  id?: string;
  title: string;
  nativeTitle: string;
  type: MediaType;
  customTypeName?: string;
  format: string;
  origin: string;
  status: ReleaseStatus;
  year: string;
  unitsTotal: string;
  unitLabel: string;
  creator: string;
  genres: string;
  tags: string;
  description: string;
  coverImage: string;
  accentColor: string;
  meanScore: string;
  sourceLabel: string;
  externalUrl: string;
}

export const DEFAULT_CATEGORIES: MediaCategoryDef[] = [
  {
    id: 'anime',
    label: 'Anime',
    plural: 'Anime',
    currentVerb: 'Watching',
    defaultUnit: 'Episodes',
    defaultFormat: 'TV Series',
    accentColor: '#3DB4F2',
  },
  {
    id: 'donghua',
    label: 'Donghua',
    plural: 'Donghua',
    currentVerb: 'Watching',
    defaultUnit: 'Episodes',
    defaultFormat: 'ONA',
    accentColor: '#38BDF8',
  },
  {
    id: 'drama',
    label: 'Drama',
    plural: 'Dramas',
    currentVerb: 'Watching',
    defaultUnit: 'Episodes',
    defaultFormat: 'Drama Series',
    accentColor: '#F472B6',
  },
  {
    id: 'manga',
    label: 'Manga',
    plural: 'Manga',
    currentVerb: 'Reading',
    defaultUnit: 'Chapters',
    defaultFormat: 'Manga',
    accentColor: '#E85D75',
  },
  {
    id: 'manhwa',
    label: 'Manhwa',
    plural: 'Manhwa',
    currentVerb: 'Reading',
    defaultUnit: 'Chapters',
    defaultFormat: 'Webtoon',
    accentColor: '#A78BFA',
  },
  {
    id: 'game',
    label: 'Game',
    plural: 'Games',
    currentVerb: 'Playing',
    defaultUnit: 'Hours',
    defaultFormat: 'Action RPG',
    accentColor: '#9281F7',
  },
  {
    id: 'film',
    label: 'Film',
    plural: 'Films',
    currentVerb: 'Watching',
    defaultUnit: 'Minutes',
    defaultFormat: 'Feature Film',
    accentColor: '#F79A63',
  },
  {
    id: 'series',
    label: 'Series',
    plural: 'Series',
    currentVerb: 'Watching',
    defaultUnit: 'Episodes',
    defaultFormat: 'Drama Series',
    accentColor: '#4CCA51',
  },
  {
    id: 'book',
    label: 'Book',
    plural: 'Books',
    currentVerb: 'Reading',
    defaultUnit: 'Pages',
    defaultFormat: 'Novel',
    accentColor: '#E1B555',
  },
];

export function getCategoryMeta(
  categories: MediaCategoryDef[],
  typeId: string
): MediaCategoryDef {
  const found = categories.find((c) => c.id === typeId);
  if (found) return found;
  const fallbackName = typeId
    ? typeId
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
    : 'Media';
  return {
    id: typeId || 'custom',
    label: fallbackName,
    plural: fallbackName,
    currentVerb: 'Tracking',
    defaultUnit: 'Units',
    defaultFormat: 'Standard',
    accentColor: '#3DB4F2',
  };
}

export const LIST_STATUS_LABELS: Record<ListStatus, string> = {
  CURRENT: 'In Progress',
  COMPLETED: 'Completed',
  PLANNING: 'Planning',
  PAUSED: 'Paused',
  DROPPED: 'Dropped',
};

export const RELEASE_STATUS_LABELS: Record<ReleaseStatus, string> = {
  RELEASING: 'Ongoing',
  FINISHED: 'Completed',
  UPCOMING: 'Upcoming',
  HIATUS: 'Hiatus',
};
