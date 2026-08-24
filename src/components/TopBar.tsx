import { useMemo, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  ChevronRightIcon,
  DiscIcon,
  LogoutIcon,
  MoonIcon,
  MusicIcon,
  SearchIcon,
  SettingsIcon,
  SunIcon,
  UsersIcon,
} from "@/components/icons";
import { Artwork } from "@/components/Artwork";
import { formatTime } from "@/lib/format";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import type { Album, Artist, SearchResult, Song } from "@/api/subsonic";

type DropdownItem =
  | { kind: "song"; song: Song }
  | { kind: "album"; album: Album }
  | { kind: "artist"; artist: Artist };

function initials(name: string): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function TopBar() {
  const { client, config, online, navigate, toggleTheme, logout, view } = useApp();
  const { play } = usePlayer();
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const searchWrapRef = useRef<HTMLFormElement | null>(null);
  const searchSeq = useRef(0);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(t)) setMenuOpen(false);
      if (searchWrapRef.current && !searchWrapRef.current.contains(t)) {
        setOpen(false);
        setActiveIdx(-1);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  useEffect(() => {
    const onFocusSearch = () => searchRef.current?.focus();
    window.addEventListener("tut:focus-search", onFocusSearch);
    return () => window.removeEventListener("tut:focus-search", onFocusSearch);
  }, []);

  useEffect(() => {
    if (view.kind === "search") setQuery(view.query);
  }, [view]);

  // Debounced live search; stale responses are dropped via an incrementing seq.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setOpen(false);
      setResults(null);
      setSearching(false);
      setActiveIdx(-1);
      return;
    }
    setActiveIdx(-1);
    const seq = ++searchSeq.current;
    const id = window.setTimeout(async () => {
      if (!client) return;
      setSearching(true);
      try {
        const r = await client.search3(q, { albums: 5, artists: 5, songs: 5 });
        if (searchSeq.current !== seq) return;
        setResults(r);
        setOpen(true);
      } catch {
        if (searchSeq.current === seq) setResults(null);
      } finally {
        if (searchSeq.current === seq) setSearching(false);
      }
    }, 220);
    return () => window.clearTimeout(id);
  }, [query, client]);

  const items = useMemo<DropdownItem[]>(() => {
    const out: DropdownItem[] = [];
    for (const s of results?.songs ?? []) out.push({ kind: "song", song: s });
    for (const a of results?.albums ?? []) out.push({ kind: "album", album: a });
    for (const a of results?.artists ?? []) out.push({ kind: "artist", artist: a });
    return out;
  }, [results]);

  const close = () => {
    setOpen(false);
    setActiveIdx(-1);
  };

  const activate = (item: DropdownItem) => {
    close();
    if (item.kind === "song") play([item.song], 0);
    else if (item.kind === "album") navigate({ kind: "album", id: item.album.id });
    else navigate({ kind: "artist", id: item.artist.id });
  };

  const openAll = () => {
    const q = query.trim();
    if (!q) return;
    close();
    navigate({ kind: "search", query: q });
  };

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    openAll();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === "ArrowDown" && open && items.length) {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp" && open && items.length) {
      e.preventDefault();
      setActiveIdx((i) => (i <= 0 ? items.length - 1 : i - 1));
    } else if (e.key === "Enter" && open && activeIdx >= 0 && items[activeIdx]) {
      e.preventDefault();
      activate(items[activeIdx]);
    } else if (e.key === "Escape" && open) {
      setOpen(false);
      setActiveIdx(-1);
    }
  };

  const username = config?.username ?? "";
  const dark = config?.theme === "dark";

  return (
    <header
      className="px-safe sticky top-0 z-20 flex items-center gap-2 border-b border-edge px-3 py-2 backdrop-blur md:grid md:grid-cols-[minmax(0,1fr)_minmax(min(34rem,60vw),42rem)_minmax(0,1fr)] md:px-4"
      style={{ background: "rgb(var(--surface) / 0.9)" }}
    >
      <div className="hidden md:block" />

      <form
        ref={searchWrapRef}
        className="relative min-w-0 flex-1"
        onSubmit={submitSearch}
        onKeyDown={onKeyDown}
      >
        <SearchIcon
          size={15}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute"
        />
        <input
          ref={searchRef}
          className="input-field focus:!border-[rgb(var(--border)/0.16)] !pl-8 !text-base md:!text-[0.95rem]"
          placeholder="Search songs, albums and artists"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim()) setOpen(true);
          }}
        />

        {open && (
          <div
            role="listbox"
            aria-label="Search results"
            className="absolute left-1/2 top-full z-40 mt-2 w-full -translate-x-1/2 overflow-hidden rounded-xl border border-edge bg-card shadow-2xl"
          >
            <div className="max-h-[min(60vh,380px)] overflow-y-auto overscroll-contain">
              {(() => {
                let cursor = -1;
                const nextIdx = () => ++cursor;
                return (
                  <>
                    {results?.songs?.length ? (
                      <>
                        <div className="label px-3 pb-1 pt-2.5">Songs</div>
                        {results.songs.map((s) => {
                          const i = nextIdx();
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => activate({ kind: "song", song: s })}
                              onMouseEnter={() => setActiveIdx(i)}
                              role="option"
                              aria-selected={i === activeIdx}
                              className={`flex w-full items-center gap-3 px-3 py-1.5 text-left transition ${
                                i === activeIdx ? "bg-hover" : ""
                              }`}
                            >
                              <Artwork
                                art={s.coverArt}
                                size={80}
                                alt=""
                                className="h-9 w-9 shrink-0 rounded-md object-cover"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-strong">
                                  {s.title}
                                </span>
                                <span className="block truncate text-xs text-mute">
                                  {s.artist}
                                  {s.album ? ` · ${s.album}` : ""}
                                </span>
                              </span>
                              {s.duration != null && (
                                <span className="shrink-0 text-xs tabular-nums text-mute">
                                  {formatTime(s.duration)}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </>
                    ) : null}

                    {results?.albums?.length ? (
                      <>
                        <div className="label px-3 pb-1 pt-2.5">Albums</div>
                        {results.albums.map((a) => {
                          const i = nextIdx();
                          return (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => activate({ kind: "album", album: a })}
                              onMouseEnter={() => setActiveIdx(i)}
                              role="option"
                              aria-selected={i === activeIdx}
                              className={`flex w-full items-center gap-3 px-3 py-1.5 text-left transition ${
                                i === activeIdx ? "bg-hover" : ""
                              }`}
                            >
                              <Artwork
                                art={a.coverArt}
                                size={160}
                                alt=""
                                className="h-9 w-9 shrink-0 rounded-md object-cover"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-strong">
                                  {a.name}
                                </span>
                                <span className="block truncate text-xs text-mute">{a.artist}</span>
                              </span>
                              <DiscIcon size={14} className="shrink-0 text-mute" />
                            </button>
                          );
                        })}
                      </>
                    ) : null}

                    {results?.artists?.length ? (
                      <>
                        <div className="label px-3 pb-1 pt-2.5">Artists</div>
                        {results.artists.map((a) => {
                          const i = nextIdx();
                          return (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => activate({ kind: "artist", artist: a })}
                              onMouseEnter={() => setActiveIdx(i)}
                              role="option"
                              aria-selected={i === activeIdx}
                              className={`flex w-full items-center gap-3 px-3 py-1.5 text-left transition ${
                                i === activeIdx ? "bg-hover" : ""
                              }`}
                            >
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                                <UsersIcon size={15} />
                              </span>
                              <span className="min-w-0 flex-1 truncate text-sm font-medium text-strong">
                                {a.name}
                              </span>
                            </button>
                          );
                        })}
                      </>
                    ) : null}

                    {!searching && items.length === 0 && (
                      <div className="px-3 py-8 text-center text-sm text-mute">
                        <MusicIcon size={22} className="mx-auto mb-2 opacity-40" />
                        No matches for &ldquo;{query.trim()}&rdquo;
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            {searching && items.length === 0 && (
              <div className="border-t border-edge px-3 py-2 text-xs text-mute">Searching…</div>
            )}

            {items.length > 0 && (
              <button
                type="button"
                onClick={openAll}
                className="flex w-full items-center justify-center gap-1 border-t border-edge px-3 py-2 text-xs font-semibold text-accent transition hover:bg-hover"
              >
                See all results <ChevronRightIcon size={13} />
              </button>
            )}
          </div>
        )}
      </form>

      <div className="flex min-w-0 items-center justify-end gap-2">
        {/* Connection indicator: status dot with a hover tooltip */}
        <span
          tabIndex={0}
          aria-live="polite"
          className="group relative flex h-8 w-8 cursor-default items-center justify-center rounded-full outline-offset-2 transition focus-visible:outline"
        >
          <span
            aria-hidden
            className={`relative h-2 w-2 rounded-full transition ${online ? "bg-success" : "bg-error"}`}
            style={online ? { boxShadow: "0 0 0 3px rgb(var(--color-success) / 0.22)" } : undefined}
          />
          <span
            role="tooltip"
            className="pointer-events-none absolute right-0 top-full z-30 mt-2 w-max origin-top-right scale-95 rounded-lg border border-edge bg-card px-3 py-2 opacity-0 shadow-xl transition duration-150 group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:scale-100 group-hover:opacity-100"
          >
            <span className="flex items-center gap-2">
              <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${online ? "bg-success" : "bg-error"}`} />
              <span className="text-xs font-semibold text-strong">
                {online ? "Connected" : "Offline"}
              </span>
            </span>
            <span className="block pt-0.5 text-[0.68rem] leading-snug text-mute">
              {online
                ? config?.navidromeBase
                  ? `Reaching ${config.navidromeBase}`
                  : "Demo server available"
                : "Unable to connect to the server"}
            </span>
          </span>
        </span>
        {!online && (
          <button type="button" className="btn btn-ghost !py-1 !px-2.5 text-xs" onClick={() => window.location.reload()}>
            Retry
          </button>
        )}

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label="User menu"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-edge bg-card text-xs font-semibold text-strong transition hover:border-edge-strong hover:bg-hover"
            onClick={() => setMenuOpen((o) => !o)}
          >
            {initials(username)}
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-10 z-30 w-44 min-w-fit overflow-hidden rounded-lg border border-edge bg-card shadow-lg">
              <div className="border-b border-edge px-3 py-2">
                <div className="truncate text-sm font-semibold text-strong">{username}</div>
                <div className="truncate text-[0.68rem] text-mute">{config?.navidromeBase || "demo"}</div>
              </div>
              <button
                type="button"
                aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-primary transition hover:bg-hover"
                onClick={() => {
                  setMenuOpen(false);
                  toggleTheme();
                }}
              >
                {dark ? <SunIcon size={16} /> : <MoonIcon size={16} />}
                {dark ? "Light mode" : "Dark mode"}
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-primary transition hover:bg-hover"
                onClick={() => {
                  setMenuOpen(false);
                  navigate({ kind: "settings" });
                }}
              >
                <SettingsIcon size={16} />
                Settings
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-primary transition hover:bg-hover"
                onClick={logout}
              >
                <LogoutIcon size={16} />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}