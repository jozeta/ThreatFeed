import React from 'react';

/** Placeholder rows for the list layouts while the first articles load */
export const ListSkeleton: React.FC<{ thumbnails?: boolean }> = ({ thumbnails = false }) => (
  <div
    role="status"
    aria-label="Loading articles"
    data-thumbnails={thumbnails}
    className={`main-content-container mx-auto px-4 sm:px-6 lg:px-8 py-6 animate-pulse ${thumbnails ? 'space-y-4' : ''}`}
  >
    {thumbnails ? (
      [1, 2, 3, 4].map((i) => (
        <div key={i} className="flex gap-4 p-4 bg-theme-surface rounded-lg border border-theme-border">
          <div className="hidden sm:block w-40 aspect-video bg-theme-card rounded flex-shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-32 bg-theme-card rounded" />
            <div className="h-5 w-11/12 bg-theme-card rounded" />
            <div className="h-4 w-4/5 bg-theme-card rounded" />
          </div>
        </div>
      ))
    ) : (
      <div className="bg-theme-surface rounded-lg border border-theme-border divide-y divide-theme-border/60">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <div key={i} className="px-4 py-3 space-y-2">
            <div className="h-3 w-28 bg-theme-card rounded" />
            <div className="h-4 w-5/6 bg-theme-card rounded" />
          </div>
        ))}
      </div>
    )}
  </div>
);
