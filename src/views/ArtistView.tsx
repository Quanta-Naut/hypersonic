import { AlbumCard } from "@/components/AlbumCard";
import { UsersIcon } from "@/components/icons";
import { ErrorView, LoadingView, SectionTitle } from "@/components/States";
import { usePlayAlbum } from "@/hooks/usePlayAlbum";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";

export function ArtistView({ id }: { id: string }) {
  const { client, navigate } = useApp();
  const playAlbum = usePlayAlbum();
  const { data, loading, error, retry } = useAsync(
    () => client!.getArtist(id),
    [client, id],
  );

  if (loading) return <LoadingView />;
  if (error || !data) return <ErrorView message={error?.message} onRetry={retry} />;
  const artist = data;

  return (
    <div className="p-4 sm:p-6">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent/15 text-accent">
        <UsersIcon size={32} />
      </div>
      <h1 className="mt-3 font-display text-3xl leading-tight tracking-tight text-strong sm:text-4xl">
        {artist.name}
      </h1>
      {artist.albumCount != null && (
        <p className="mt-1 text-sm text-mute">{artist.albumCount} albums</p>
      )}

      <SectionTitle>Discography</SectionTitle>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {artist.albums?.map((a) => (
          <AlbumCard
            key={a.id}
            album={a}
            onOpen={() => navigate({ kind: "album", id: a.id })}
            onPlay={() => void playAlbum(a.id)}
          />
        ))}
      </div>
    </div>
  );
}