import { Artwork } from "@/components/Artwork";
import { ShuffleIcon } from "@/components/icons";
import { SongList } from "@/components/SongList";
import { ErrorView, LoadingView } from "@/components/States";
import { shuffle } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";

export function AlbumView({ id }: { id: string }) {
  const { client, navigate } = useApp();
  const { play } = usePlayer();
  const { data, loading, error, retry } = useAsync(
    () => client!.getAlbum(id),
    [client, id],
  );

  if (loading) return <LoadingView />;
  if (error || !data) return <ErrorView message={error?.message} onRetry={retry} />;
  const album = data;

  return (
    <div className="p-4 sm:p-6">
      <div className="flex flex-col gap-6 sm:flex-row">
        <Artwork
          art={album.coverArt}
          alt={album.name}
          size={400}
          className="aspect-square w-44 shrink-0 rounded-xl object-cover shadow-lg sm:w-56"
        />
        <div className="flex flex-col justify-end gap-2">
          <div className="label">Album</div>
          <h1 className="font-display text-3xl leading-tight tracking-tight text-strong sm:text-4xl">
            {album.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-mute">
            {album.artistId ? (
              <button
                type="button"
                onClick={() => navigate({ kind: "artist", id: album.artistId })}
                className="font-medium text-strong hover:underline"
              >
                {album.artist}
              </button>
            ) : (
              <span className="font-medium text-strong">{album.artist}</span>
            )}
            {album.year != null && <span>· {album.year}</span>}
            {album.genre != null && <span>· {album.genre}</span>}
            {album.songCount != null && (
              <span>· {album.songCount} songs</span>
            )}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => play(album.songs)}
            >
              Play
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => play(shuffle(album.songs))}
            >
              <ShuffleIcon size={16} />
              Shuffle
            </button>
          </div>
        </div>
      </div>

      <div className="mt-8">
        <SongList songs={album.songs} showArtist />
      </div>
    </div>
  );
}