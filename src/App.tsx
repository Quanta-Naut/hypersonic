import { useEffect, useRef } from "react";
import { InstallPrompt } from "@/components/InstallPrompt";
import { LoginScreen } from "@/components/LoginScreen";
import { MobileNav } from "@/components/MobileNav";
import { NowPlayingModal } from "@/components/NowPlayingModal";
import { PlayerBar } from "@/components/PlayerBar";
import { QueuePanel } from "@/components/QueuePanel";
import { Sidebar } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { TrackInfoModal } from "@/components/TrackInfoModal";
import { useGlobalShortcuts } from "@/lib/shortcuts";
import { useApp } from "@/state/AppContext";
import { AlbumView } from "@/views/AlbumView";
import { ArtistView } from "@/views/ArtistView";
import { FavoritesView } from "@/views/FavoritesView";
import { HistoryView } from "@/views/HistoryView";
import { HomeView } from "@/views/HomeView";
import { LibraryView } from "@/views/LibraryView";
import { MadeForYouView } from "@/views/MadeForYouView";
import { PlaylistView } from "@/views/PlaylistView";
import { PlaylistsView } from "@/views/PlaylistsView";
import { RecentlyAddedView } from "@/views/RecentlyAddedView";
import { SearchView } from "@/views/SearchView";
import { SettingsView } from "@/views/SettingsView";

function ViewRouter() {
  const { view } = useApp();

  switch (view.kind) {
    case "home":
      return <HomeView />;
    case "search":
      return <SearchView key={view.query} query={view.query} />;
    case "library":
      return <LibraryView key={view.tab} tab={view.tab} />;
    case "album":
      return <AlbumView key={view.id} id={view.id} />;
    case "artist":
      return <ArtistView key={view.id} id={view.id} />;
    case "playlists":
      return <PlaylistsView />;
    case "playlist":
      return <PlaylistView key={view.id} id={view.id} />;
    case "made-for-you":
      return <MadeForYouView key={view.mode ?? "foryou"} initialMode={view.mode} />;
    case "favorites":
      return <FavoritesView />;
    case "history":
      return <HistoryView />;
    case "recently-added":
      return <RecentlyAddedView />;
    case "settings":
      return <SettingsView />;
  }
}

function AppShell() {
  const { view } = useApp();
  const scrollRef = useRef<HTMLElement | null>(null);

  useGlobalShortcuts();

  // Reset scroll (and page state) on navigation while keeping the player alive.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [view]);

  return (
    <>
      <div className="relative flex min-h-0 flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <main ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-6xl">
              <ViewRouter />
            </div>
          </main>
        </div>
        <QueuePanel />
        <NowPlayingModal />
        <TrackInfoModal />
      </div>
      <PlayerBar />
      <MobileNav />
      <InstallPrompt />
    </>
  );
}

function App() {
  const { checking, config } = useApp();

  if (checking) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-mute">
        Connecting…
      </div>
    );
  }

  if (!config) return <LoginScreen />;

  return <AppShell />;
}

export default App;