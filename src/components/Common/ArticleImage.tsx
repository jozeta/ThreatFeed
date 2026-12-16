import React, { useState } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { getEditorialPlaceholder } from '../../utils/imagePlaceholder';
import { displayImageUrl, IMAGE_WIDTH } from '../../services/images';
import { ShieldAlert, Terminal, Cpu, Smartphone, Laptop, BookOpen, ShieldCheck } from 'lucide-react';

interface ArticleImageProps {
  src?: string;
  alt: string;
  sourceName: string;
  category: string;
  aspectClass?: string;
  className?: string;
  /** Widest the image is shown (CSS px, 2x screens included): a smaller rendition is asked for where the host supports it */
  targetWidth?: number;
  /** false: render nothing (instead of the placeholder) when there is no image to show */
  placeholder?: boolean;
}

export const ArticleImage: React.FC<ArticleImageProps> = ({
  src,
  alt,
  sourceName,
  category,
  aspectClass = 'aspect-video',
  className = '',
  targetWidth = IMAGE_WIDTH.card,
  placeholder: showPlaceholder = true,
}) => {
  const { settings } = useSettings();
  // URLs that failed to load: the smaller rendition first, then the feed's own URL, then the placeholder
  const [failed, setFailed] = useState<string[]>([]);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  // If user disabled images in settings
  if (settings.imageBehavior === 'hidden') {
    return null;
  }

  const smaller = displayImageUrl(src, targetWidth, settings.noRemoteImages, window.location.origin);
  const imageUrl = [smaller, smaller === undefined ? undefined : src].find((u): u is string => !!u && !failed.includes(u));
  const isLoaded = loadedUrl === imageUrl;

  if (!imageUrl && !showPlaceholder) return null;

  const placeholder = getEditorialPlaceholder(sourceName, category);

  if (!imageUrl) {
    const catLower = category.toLowerCase();
    return (
      <div
        className={`w-full overflow-hidden flex flex-col items-center justify-center relative select-none ${aspectClass} ${className}`}
        style={{ background: placeholder.bgGradient }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent pointer-events-none" />
        <div className="flex flex-col items-center text-center p-4 z-10">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center mb-2.5 opacity-80 border border-white/10"
            style={{ backgroundColor: `${placeholder.accent}22`, color: placeholder.accent }}
          >
            {catLower.includes('vuln') ? (
              <ShieldAlert className="w-5 h-5" />
            ) : catLower.includes('red') ? (
              <Terminal className="w-5 h-5" />
            ) : catLower.includes('platform') || catLower.includes('consumer') ? (
              <Smartphone className="w-5 h-5" />
            ) : catLower.includes('guide') || catLower.includes('how') ? (
              <BookOpen className="w-5 h-5" />
            ) : catLower.includes('privacy') ? (
              <ShieldCheck className="w-5 h-5" />
            ) : catLower.includes('tech') ? (
              <Laptop className="w-5 h-5" />
            ) : (
              <Cpu className="w-5 h-5" />
            )}
          </div>
          <span className="font-mono text-[10px] tracking-widest font-semibold opacity-70 uppercase text-white/80">
            {placeholder.label}
          </span>
          <span className="text-xs font-serif italic text-white/50 mt-0.5 max-w-[200px] truncate">
            {sourceName}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative w-full overflow-hidden bg-theme-surface ${aspectClass} ${className}`}>
      {/* Loading Skeleton */}
      {!isLoaded && (
        <div className="absolute inset-0 bg-theme-card animate-pulse" />
      )}
      <img
        key={imageUrl}
        src={imageUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setLoadedUrl(imageUrl)}
        onError={() => setFailed((list) => [...list, imageUrl])}
        className={`w-full h-full object-cover transition-all duration-500 ease-out group-hover:scale-105 ${
          isLoaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};
