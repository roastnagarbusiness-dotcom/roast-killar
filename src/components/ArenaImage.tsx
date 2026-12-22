import { useEffect, useState } from 'react';
import { Crosshair } from 'lucide-react';
import { fetchMediaAsset } from '../lib/db';

interface ArenaImageProps {
  src?: string;
  mediaId?: string;
  alt: string;
  className?: string;
}

const mediaCache = new Map<string, string>();

export function ArenaImage({ src, mediaId, alt, className = '' }: ArenaImageProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string>(src || '');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (src) {
      setResolvedUrl(src);
      return;
    }
    if (!mediaId) {
      setResolvedUrl('');
      return;
    }
    const cached = mediaCache.get(mediaId);
    if (cached) {
      setResolvedUrl(cached);
      return;
    }
    let active = true;
    fetchMediaAsset(mediaId).then((asset) => {
      if (!active) return;
      if (asset?.dataUrl) {
        mediaCache.set(mediaId, asset.dataUrl);
        setResolvedUrl(asset.dataUrl);
      } else {
        setFailed(true);
      }
    });
    return () => {
      active = false;
    };
  }, [src, mediaId]);

  if (!resolvedUrl || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#181C24] via-[#12151B] to-[#1D1612] text-slate-500 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Crosshair className="w-8 h-8 text-[#F97316]/50 mb-2" />
        <span className="text-xs font-medium tracking-wide text-slate-400 px-3 text-center truncate max-w-full">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
