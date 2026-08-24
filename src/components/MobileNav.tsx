import { HomeIcon, LibraryIcon, ListIcon, SearchIcon } from "@/components/icons";
import { useApp } from "@/state/AppContext";

export function MobileNav() {
  const { view, navigate } = useApp();

  const items = [
    {
      label: "Home",
      icon: <HomeIcon size={20} />,
      active: view.kind === "home",
      go: () => navigate({ kind: "home" }),
    },
    {
      label: "Search",
      icon: <SearchIcon size={20} />,
      active: view.kind === "search",
      go: () => navigate({ kind: "search", query: "" }),
    },
    {
      label: "Library",
      icon: <LibraryIcon size={20} />,
      active: view.kind === "library",
      go: () => navigate({ kind: "library", tab: "albums" }),
    },
    {
      label: "Playlists",
      icon: <ListIcon size={20} />,
      active: view.kind === "playlists" || view.kind === "playlist",
      go: () => navigate({ kind: "playlists" }),
    },
  ];

  return (
    <nav
      aria-label="Primary"
      className="grid grid-cols-4 border-t border-edge bg-card pb-safe md:hidden"
    >
      {items.map((i) => (
        <button
          key={i.label}
          type="button"
          onClick={i.go}
          aria-current={i.active ? "page" : undefined}
          className={`flex min-h-[3.25rem] flex-col items-center justify-center gap-0.5 py-2 text-[0.65rem] font-medium transition ${
            i.active ? "text-accent" : "text-mute"
          }`}
        >
          {i.icon}
          {i.label}
        </button>
      ))}
    </nav>
  );
}