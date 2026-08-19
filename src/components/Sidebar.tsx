import { useState } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  HeartIcon,
  HomeIcon,
  LibraryIcon,
  ListIcon,
  SparklesIcon,
} from "@/components/icons";
import { viewIsOn, type View } from "@/lib/router";
import { useApp } from "@/state/AppContext";

const SIDEBAR_KEY = "hypersonic:sidebar";

export function Sidebar() {
  const { navigate, view } = useApp();
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(SIDEBAR_KEY) === "collapsed",
  );

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem(SIDEBAR_KEY, next ? "collapsed" : "expanded");
  };

  const go = (view: View) => {
    navigate(view);
  };

  const navBtn = `flex w-full items-center gap-3 rounded-lg py-2 text-sm transition ${
    collapsed ? "justify-center px-0" : "px-3 text-left"
  }`;

  return (
    <aside
      className={`hidden shrink-0 flex-col border-r border-edge bg-surface transition-[width] duration-200 md:flex ${
        collapsed ? "w-[72px]" : "w-[264px]"
      }`}
    >
      {/* Logo */}
      <div className={`flex h-14 items-center ${collapsed ? "justify-center" : "px-4"} gap-2 border-b border-edge`}>
        <span className="text-lg leading-none text-accent">◆</span>
        {!collapsed && (
          <span className="font-display text-lg tracking-tight text-strong">HyperSonic</span>
        )}
      </div>

      {/* Scrollable nav */}
      <nav className="min-h-0 flex-1 overflow-y-auto p-2">
        <button
          type="button"
          aria-label="Home"
          title={collapsed ? "Home" : undefined}
          onClick={() => go({ kind: "home" })}
          className={`${navBtn} ${view.kind === "home" ? "bg-hover text-strong" : "text-primary hover:bg-hover"}`}
        >
          <HomeIcon size={19} className={view.kind === "home" ? "text-accent" : ""} />
          {!collapsed && <span className="truncate">Home</span>}
        </button>

        <button
          type="button"
          aria-label="Library"
          title={collapsed ? "Library" : undefined}
          onClick={() => go({ kind: "library", tab: "albums" })}
          className={`${navBtn} ${viewIsOn(view, "library") ? "bg-hover text-strong" : "text-primary hover:bg-hover"}`}
        >
          <LibraryIcon
            size={19}
            className={viewIsOn(view, "library") ? "text-accent" : ""}
          />
          {!collapsed && <span className="truncate">Library</span>}
        </button>

        <button
          type="button"
          aria-label="Playlists"
          title={collapsed ? "Playlists" : undefined}
          onClick={() => go({ kind: "playlists" })}
          className={`${navBtn} ${
            view.kind === "playlists" || view.kind === "playlist"
              ? "bg-hover text-strong"
              : "text-primary hover:bg-hover"
          }`}
        >
          <ListIcon
            size={19}
            className={
              view.kind === "playlists" || view.kind === "playlist" ? "text-accent" : ""
            }
          />
          {!collapsed && <span className="truncate">Playlists</span>}
        </button>

        <button
          type="button"
          aria-label="Favorites"
          title={collapsed ? "Favorites" : undefined}
          onClick={() => go({ kind: "favorites" })}
          className={`${navBtn} ${view.kind === "favorites" ? "bg-hover text-strong" : "text-primary hover:bg-hover"}`}
        >
          <HeartIcon size={19} className={view.kind === "favorites" ? "text-accent" : ""} />
          {!collapsed && <span className="truncate">Favorites</span>}
        </button>

        <button
          type="button"
          aria-label="History"
          title={collapsed ? "History" : undefined}
          onClick={() => go({ kind: "history" })}
          className={`${navBtn} ${view.kind === "history" ? "bg-hover text-strong" : "text-primary hover:bg-hover"}`}
        >
          <ClockIcon size={19} className={view.kind === "history" ? "text-accent" : ""} />
          {!collapsed && <span className="truncate">History</span>}
        </button>

        <button
          type="button"
          aria-label="Recently added"
          title={collapsed ? "Recently Added" : undefined}
          onClick={() => go({ kind: "recently-added" })}
          className={`${navBtn} ${view.kind === "recently-added" ? "bg-hover text-strong" : "text-primary hover:bg-hover"}`}
        >
          <SparklesIcon
            size={19}
            className={view.kind === "recently-added" ? "text-accent" : ""}
          />
          {!collapsed && <span className="truncate">Recently Added</span>}
        </button>
      </nav>

      {/* Footer */}
      <div className="flex flex-col gap-0.5 border-t border-edge p-2">
        <button
          type="button"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand" : "Collapse"}
          onClick={toggleCollapse}
          className={`${navBtn} text-mute hover:bg-hover`}
        >
          {collapsed ? <ChevronRightIcon size={19} /> : <ChevronLeftIcon size={19} />}
          {!collapsed && <span className="truncate">Collapse sidebar</span>}
        </button>
      </div>
    </aside>
  );
}