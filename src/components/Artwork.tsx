import { useEffect, useState } from "react";
import { useApp } from "@/state/AppContext";
import { MusicIcon } from "@/components/icons";

interface ArtworkProps {
  art?: string;
  alt?: string;
  size?: number;
  className?: string;
}

/** Cover art with a music-note placeholder for missing images. */
export function Artwork({
  art,
  alt = "",
  size = 400,
  className = "",
}: ArtworkProps) {
  const { client } = useApp();
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [art]);

  if (!art || !client || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-hover ${className}`}
        role="img"
        aria-label={alt}
      >
        <MusicIcon size={Math.max(24, size * 0.3)} className="opacity-40" />
      </div>
    );
  }

  return (
    <img
      src={client.coverUrl(art, size)}
      alt={alt}
      loading="lazy"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
