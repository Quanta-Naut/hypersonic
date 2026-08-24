import type { LibraryTab } from "@/lib/router";
import { AlbumsView } from "@/views/AlbumsView";
import { ArtistsView } from "@/views/ArtistsView";
import { GenresView } from "@/views/GenresView";
import { SongsView } from "@/views/SongsView";
import { useApp } from "@/state/AppContext";

const TABS: { value: LibraryTab; label: string }[] = [
  { value: "albums", label: "Albums" },
  { value: "artists", label: "Artists" },
  { value: "songs", label: "Songs" },
  { value: "genres", label: "Genres" },
];

export function LibraryView({ tab }: { tab: LibraryTab }) {
  const { navigate } = useApp();

  return (
    <div className="p-4 pb-10 sm:p-6">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-1">
        <h1 className="page-title">Library</h1>
        <div className="flex gap-x-5 gap-y-1 pb-1.5">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => navigate({ kind: "library", tab: t.value })}
              className={`label border-b pb-1 transition ${
                tab === t.value
                  ? "border-accent text-strong"
                  : "border-transparent hover:text-strong"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-6">
        {tab === "albums" && <AlbumsView />}
        {tab === "artists" && <ArtistsView />}
        {tab === "songs" && <SongsView />}
        {tab === "genres" && <GenresView />}
      </div>
    </div>
  );
}