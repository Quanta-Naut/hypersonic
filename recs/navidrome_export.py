"""
Navidrome export adapter
========================

Reads a real Navidrome instance's SQLite database directly and produces the
two DataFrames the engine expects:

    interactions   [item_id, event_type, timestamp]
    item_metadata  [item_id, title, artist, genre, album, tags, release_year]

Navidrome keeps its whole world in one SQLite file (`navidrome.db`), and
since a single-user deployment is exactly ONE person's own instance, reading
that file is the cleanest, most complete source of truth:

    play_activity   -> "play" / "full_listen" / "repeat_play" events
    annotation      -> "favorite" events (starred flag + rating)
    playlist_tracks -> "playlist_add" events
    media_file      -> song metadata (title/artist/genre/album/year/duration)

What we can't get from the DB: "skip". Navidrome only records plays that
actually started and finished-or-were-replaced; it does not record that you
skipped a song at second 3. That signal has to come from the client (see
`client_events()` below), which is the one place that actually knows a skip
happened.

The adapter is written defensively against schema drift: every table access
checks the actual columns via PRAGMA before assuming a shape, so it degrades
gracefully across Navidrome versions instead of crashing on a renamed column.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Optional

import pandas as pd


EVENT_WEIGHTS = {
    "play": 1.0,
    "repeat_play": 2.0,
    "favorite": 4.0,
    "playlist_add": 3.0,
    "skip": -1.0,
    "full_listen": 1.5,
}

# A track counts as a "full listen" if the played portion reached this
# fraction of its duration.
FULL_LISTEN_FRACTION = 0.8
# Two plays of the SAME track inside this window count as a repeat.
REPEAT_WINDOW_MINUTES = 30


# --------------------------------------------------------------------------
# Schema helpers
# --------------------------------------------------------------------------

def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    """The set of column names actually present on `table` (schema drift-safe)."""
    try:
        rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    except sqlite3.OperationalError:
        return set()
    return {r[1] for r in rows}


def _table_exists(conn: sqlite3.Connection, table: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)
    ).fetchone()
    return row is not None


def _read(conn: sqlite3.Connection, table: str, cols: list[str]) -> pd.DataFrame:
    """Read only the columns that exist; missing ones become None."""
    present = _columns(conn, table)
    keep = [c for c in cols if c in present]
    missing = {c: None for c in cols if c not in present}
    if not keep:
        return pd.DataFrame({c: [] for c in cols})
    df = pd.read_sql(f"SELECT {', '.join(keep)} FROM {table}", conn)
    for k, v in missing.items():
        df[k] = v
    return df


# --------------------------------------------------------------------------
# Metadata
# --------------------------------------------------------------------------

def export_metadata(conn: sqlite3.Connection) -> pd.DataFrame:
    """Song metadata from `media_file`, joined to artist/album names.

    Navidrome's `media_file` already denormalizes artist/album/genre, so the
    joins are only used to fill gaps when the denormalized columns are empty.
    """
    if not _table_exists(conn, "media_file"):
        raise ValueError("no media_file table — is this really a Navidrome DB?")

    mf = _read(
        conn,
        "media_file",
        ["id", "title", "artist", "album", "genre", "year", "duration",
         "artist_id", "album_id"],
    )

    def _name(conn, table: str, id_col: str, id_val) -> Optional[str]:
        if id_val is None:
            return None
        row = conn.execute(
            f"SELECT name FROM {table} WHERE {id_col}=?", (id_val,)
        ).fetchone()
        return row[0] if row else None

    meta = mf.rename(columns={"id": "item_id", "year": "release_year"}).copy()
    meta["artist"] = meta.apply(
        lambda r: r["artist"] or _name(conn, "artist", "id", r["artist_id"]), axis=1
    )
    meta["album"] = meta.apply(
        lambda r: r["album"] or _name(conn, "album", "id", r["album_id"]), axis=1
    )

    # Navidrome has no tag system; synthesize a crude tag bag from genre +
    # album so ContentSimilarity has something beyond artist/genre to chew on.
    meta["tags"] = (
        meta["genre"].fillna("")
        + " " + meta["album"].fillna("")
    ).str.strip().str.lower()

    cols = ["item_id", "title", "artist", "genre", "album", "tags", "release_year"]
    for c in cols:
        if c not in meta.columns:
            meta[c] = None
    return meta[cols]


# --------------------------------------------------------------------------
# Interactions
# --------------------------------------------------------------------------

def export_interactions(conn: sqlite3.Connection) -> pd.DataFrame:
    """Every interaction the DB can prove, mapped to engine event types."""
    events: list[dict] = []

    # -- plays ---------------------------------------------------------
    # play_activity has timestamp + play_duration; duration lives on the song.
    if _table_exists(conn, "play_activity"):
        pa = _read(
            conn,
            "play_activity",
            ["media_file_id", "timestamp", "play_duration", "player_id"],
        )
        dur = _read(conn, "media_file", ["id", "duration"]).rename(
            columns={"id": "media_file_id"}
        )
        pa = pa.merge(dur, on="media_file_id", how="left", suffixes=("", "_song"))

        pa = pa.sort_values("timestamp").reset_index(drop=True)
        for _, r in pa.iterrows():
            if pd.isna(r["timestamp"]) or pd.isna(r["media_file_id"]):
                continue
            ts = pd.Timestamp(r["timestamp"])
            events.append({"item_id": r["media_file_id"], "event_type": "play",
                           "timestamp": ts})
            # full listen: played enough of the song
            sd = r.get("duration_song") or r.get("duration")
            pd_ = r.get("play_duration")
            if sd and pd_ and pd_ >= FULL_LISTEN_FRACTION * sd:
                events.append({"item_id": r["media_file_id"], "event_type": "full_listen",
                               "timestamp": ts})

        # repeat_play: same track started again within a short window
        if len(pa) >= 2:
            prev = None
            prev_ts = None
            for _, r in pa.iterrows():
                ts = pd.Timestamp(r["timestamp"])
                if prev is not None and r["media_file_id"] == prev:
                    if prev_ts is not None and (ts - prev_ts) <= pd.Timedelta(
                        minutes=REPEAT_WINDOW_MINUTES
                    ):
                        events.append({"item_id": r["media_file_id"],
                                       "event_type": "repeat_play", "timestamp": ts})
                prev = r["media_file_id"]
                prev_ts = ts

    # -- favorites -----------------------------------------------------
    # Modern Navidrome: annotation(item_id, starred, starred_at, rating)
    if _table_exists(conn, "annotation"):
        ann = _read(conn, "annotation",
                    ["item_id", "starred", "starred_at", "rating"])
        fav = ann[(ann["starred"] == 1) | (ann["starred"] == True)]  # noqa: E712
        for _, r in fav.iterrows():
            ts = pd.Timestamp(r["starred_at"]) if pd.notna(r.get("starred_at")) else None
            if ts is None:
                continue
            events.append({"item_id": r["item_id"], "event_type": "favorite",
                           "timestamp": ts})
    # Older Navidrome: star_rating(media_file_id, star)
    elif _table_exists(conn, "star_rating"):
        sr = _read(conn, "star_rating", ["media_file_id", "created_at"])
        for _, r in sr.iterrows():
            ts = pd.Timestamp(r["created_at"]) if pd.notna(r.get("created_at")) else None
            if ts is None:
                continue
            events.append({"item_id": r["media_file_id"], "event_type": "favorite",
                           "timestamp": ts})

    # -- playlist membership -------------------------------------------
    if _table_exists(conn, "playlist_tracks"):
        pt = _read(conn, "playlist_tracks", ["playlist_id", "media_file_id"])
        pl = _read(conn, "playlist", ["id", "created_at", "updated_at"])
        ts_map = {}
        if not pl.empty:
            ts_col = "updated_at" if "updated_at" in pl.columns else "created_at"
            ts_map = dict(zip(pl["id"], pd.to_datetime(pl[ts_col])))
        for _, r in pt.iterrows():
            ts = ts_map.get(r["playlist_id"])
            if ts is None or pd.isna(ts) or pd.isna(r["media_file_id"]):
                continue
            events.append({"item_id": r["media_file_id"], "event_type": "playlist_add",
                           "timestamp": ts})

    if not events:
        return pd.DataFrame(columns=["item_id", "event_type", "timestamp"])
    df = pd.DataFrame(events).drop_duplicates(
        ["item_id", "event_type", "timestamp"]
    ).sort_values("timestamp").reset_index(drop=True)
    df["timestamp"] = pd.to_datetime(df["timestamp"])
    return df


# --------------------------------------------------------------------------
# Client-side telemetry (the events Navidrome can never record)
# --------------------------------------------------------------------------

def client_events(payload: list[dict]) -> pd.DataFrame:
    """Fold in client-reported events into the same shape as the DB events.

    `payload` is a list of {"item_id", "event_type", "timestamp"} where
    event_type is one of the EVENT_WEIGHTS keys, e.g.:

        [{"item_id": "track-123", "event_type": "skip",
          "timestamp": "2026-08-19T14:03:00"},
         {"item_id": "track-123", "event_type": "full_listen",
          "timestamp": "2026-08-19T14:05:00"}]

    The web client (HyperSonic) can collect these locally — it's the only
    component that sees a skip happen, so this is the one gap the Navidrome
    DB genuinely cannot fill.
    """
    df = pd.DataFrame(payload)
    df["timestamp"] = pd.to_datetime(df["timestamp"])
    df = df[df["event_type"].isin(EVENT_WEIGHTS)]
    return df


# --------------------------------------------------------------------------
# One-call entry point
# --------------------------------------------------------------------------

def export_navidrome(db_path: str | Path) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Open a Navidrome SQLite DB and return (interactions, item_metadata).

    Ready to feed straight into HybridRecommender.fit(). Pass the same file
    Modal's volume mounts, e.g. /data/navidrome.db.
    """
    db_path = Path(db_path)
    if not db_path.exists():
        raise FileNotFoundError(f"no Navidrome DB at {db_path}")
    conn = sqlite3.connect(str(db_path))
    try:
        interactions = export_interactions(conn)
        metadata = export_metadata(conn)
        return interactions, metadata
    finally:
        conn.close()


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("usage: python navidrome_export.py /path/to/navidrome.db")
        sys.exit(1)
    inter, meta = export_navidrome(sys.argv[1])
    print(f"interactions: {len(inter)} rows, {inter['event_type'].nunique()} event types")
    print(f"   events: {inter['event_type'].value_counts().to_dict()}")
    print(f"metadata: {len(meta)} songs")
    print(meta.head())