import { Plus } from 'lucide-react';
import type { MediaCategoryDef } from '../types.ts';

export type NavTab = 'browse' | 'mylist' | 'import' | 'stats' | 'activity' | 'admin';

interface TopBarProps {
  activeTab: NavTab;
  focusedCategory: MediaCategoryDef | null;
  onNavigate: (tab: NavTab) => void;
  onOpenCreate: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'browse', label: 'Browse' },
  { id: 'mylist', label: 'My List' },
  { id: 'import', label: 'Import & Scrape' },
  { id: 'stats', label: 'Stats' },
  { id: 'activity', label: 'Activity' },
  { id: 'admin', label: 'Admin' },
];

export function TopBar({ activeTab, focusedCategory, onNavigate, onOpenCreate }: TopBarProps) {
  const brandLabel = focusedCategory ? `${focusedCategory.label}List` : 'OmniList';
  const ctaLabel = focusedCategory ? `Add ${focusedCategory.label}` : 'Add Entry';

  return (
    <header className="sticky top-0 z-40 border-b border-[#1E2B3A] bg-[#0B1622]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('browse')}
          className="font-display text-xl font-bold tracking-tight text-[#EDF1F5] whitespace-nowrap shrink-0 hover:text-[var(--accent)] transition-colors cursor-pointer"
        >
          {brandLabel}
        </button>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive ? 'text-[#EDF1F5]' : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-[var(--accent)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{ctaLabel}</span>
          </button>
        </div>
      </div>

      {/* Compact mobile nav strip under 768px */}
      <nav
        className="flex md:hidden items-center gap-4 overflow-x-auto border-t border-[#1A2634] px-4 py-2"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 ${
                isActive ? 'text-[var(--accent)]' : 'text-[#8BA0B2]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
