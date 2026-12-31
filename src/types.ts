export type MediaType = 'anime' | 'manga' | 'game' | 'film' | 'series' | 'book';

export type ReleaseStatus = 'RELEASING' | 'FINISHED' | 'UPCOMING' | 'HIATUS';

export type ListStatus = 'CURRENT' | 'COMPLETED' | 'PLANNING' | 'PAUSED' | 'DROPPED';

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
  format: string;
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

export const MEDIA_TYPE_META: Record<
  MediaType,
  { label: string; plural: string; currentVerb: string; defaultUnit: string; defaultFormat: string }
> = {
  anime: {
    label: 'Anime',
    plural: 'Anime',
    currentVerb: 'Watching',
    defaultUnit: 'Episodes',
    defaultFormat: 'TV Series',
  },
  manga: {
    label: 'Manga',
    plural: 'Manga',
    currentVerb: 'Reading',
    defaultUnit: 'Chapters',
    defaultFormat: 'Manga',
  },
  game: {
    label: 'Game',
    plural: 'Games',
    currentVerb: 'Playing',
    defaultUnit: 'Hours',
    defaultFormat: 'Action RPG',
  },
  film: {
    label: 'Film',
    plural: 'Films',
    currentVerb: 'Watching',
    defaultUnit: 'Minutes',
    defaultFormat: 'Feature Film',
  },
  series: {
    label: 'Series',
    plural: 'Series',
    currentVerb: 'Watching',
    defaultUnit: 'Episodes',
    defaultFormat: 'Drama Series',
  },
  book: {
    label: 'Book',
    plural: 'Books',
    currentVerb: 'Reading',
    defaultUnit: 'Pages',
    defaultFormat: 'Novel',
  },
};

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
