"""Build a Navidrome-shaped SQLite DB and run the export adapter against it."""
import sqlite3
import tempfile
import os

import pandas as pd

from navidrome_export import export_navidrome

# Build a realistic Navidrome schema (as of current versions)
fd, path = tempfile.mkstemp(suffix=".db")
os.close(fd)
conn = sqlite3.connect(path)

conn.executescript("""
CREATE TABLE artist (
    id TEXT PRIMARY KEY,
    name TEXT,
    full_text TEXT
);
CREATE TABLE album (
    id TEXT PRIMARY KEY,
    name TEXT,
    artist_id TEXT
);
CREATE TABLE media_file (
    id TEXT PRIMARY KEY,
    path TEXT,
    title TEXT,
    album TEXT,
    artist TEXT,
    genre TEXT,
    year INTEGER,
    duration REAL,
    artist_id TEXT,
    album_id TEXT
);
CREATE TABLE play_activity (
    id TEXT PRIMARY KEY,
    player_id TEXT,
    user_id TEXT,
    media_file_id TEXT,
    timestamp DATETIME,
    play_offset REAL,
    play_duration REAL
);
CREATE TABLE annotation (
    user_id TEXT,
    item_id TEXT,
    play_count INTEGER DEFAULT 0,
    rating INTEGER DEFAULT 0,
    starred INTEGER DEFAULT 0,
    starred_at DATETIME,
    PRIMARY KEY (user_id, item_id)
);
CREATE TABLE playlist (
    id TEXT PRIMARY KEY,
    name TEXT,
    created_at DATETIME,
    updated_at DATETIME
);
CREATE TABLE playlist_tracks (
    id TEXT PRIMARY KEY,
    playlist_id TEXT,
    media_file_id TEXT,
    position INTEGER
);
""")

# Two artists, an album, three songs
conn.executemany("INSERT INTO artist VALUES (?,?,?)", [
    ("ar1", "Lana Del Rey", ""),
    ("ar2", "Lorde", ""),
])
conn.executemany("INSERT INTO album VALUES (?,?,?)", [
    ("al1", "Did you know there's a tunnel", "ar1"),
    ("al2", "Melodrama", "ar2"),
])
songs = [
    ("s1", "/m/Lana/1.mp3", "The Grants", "Did you know there's a tunnel", "Lana Del Rey", "dream pop", 2023, 260, "ar1", "al1"),
    ("s2", "/m/Lana/2.mp3", "Did you know there's a tunnel under Ocean Blvd", "Did you know there's a tunnel", "Lana Del Rey", "dream pop", 2023, 270, "ar1", "al1"),
    ("s3", "/m/Lorde/1.mp3", "Green Light", "Melodrama", "Lorde", "pop", 2017, 234, "ar2", "al2"),
]
conn.executemany("INSERT INTO media_file VALUES (?,?,?,?,?,?,?,?,?,?)", songs)

# Play history across 3 sessions
import datetime
t0 = datetime.datetime(2026, 6, 1, 10, 0)
plays = [
    # session 1 (June 1 morning)
    ("p1", "ply1", "u1", "s1", t0, 0, 260),          # full listen
    ("p2", "ply1", "u1", "s2", t0 + datetime.timedelta(minutes=5), 0, 40),  # skip
    ("p3", "ply1", "u1", "s3", t0 + datetime.timedelta(minutes=8), 0, 234),  # full listen
    # session 2 (June 2, >30min gap)
    ("p4", "ply1", "u1", "s1", t0 + datetime.timedelta(days=1, minutes=30), 0, 260),  # repeat + full
    ("p5", "ply1", "u1", "s1", t0 + datetime.timedelta(days=1, minutes=40), 0, 260),  # repeat
    # session 3 (June 3)
    ("p6", "ply1", "u1", "s3", t0 + datetime.timedelta(days=2), 0, 100),  # partial
]
conn.executemany("INSERT INTO play_activity VALUES (?,?,?,?,?,?,?)", plays)

conn.executemany("INSERT INTO annotation VALUES (?,?,?,?,?,?)", [
    ("u1", "s1", 5, 5, 1, datetime.datetime(2026, 6, 1, 11, 0)),
    ("u1", "s3", 2, 0, 0, None),
])
conn.execute("INSERT INTO playlist VALUES ('pl1','Evening','2026-05-15 20:00:00','2026-05-15 20:00:00')")
conn.executemany("INSERT INTO playlist_tracks VALUES (?,?,?,?)", [
    ("pt1", "pl1", "s1", 1),
    ("pt2", "pl1", "s2", 2),
])
conn.commit()
conn.close()

inter, meta = export_navidrome(path)
os.unlink(path)

print("INTERACTIONS")
print(inter.to_string())
print()
print("META")
print(meta.to_string())

# Sanity checks
assert "s1" in meta["item_id"].values
assert meta.loc[meta["item_id"] == "s1", "artist"].iloc[0] == "Lana Del Rey"
assert meta.loc[meta["item_id"] == "s1", "release_year"].iloc[0] == 2023
assert inter["event_type"].value_counts().to_dict() == {
    "play": 6,
    "full_listen": 4,   # s1@10:00, s3@10:08, s1@day2:10:30, s1@day2:10:40
    "repeat_play": 1,   # only the day2 10:40 play is within 30min of the prior
    "favorite": 1,
    "playlist_add": 2,
}
# run the engine on it end-to-end
from engine import HybridRecommender, HybridWeights

eng = HybridRecommender(HybridWeights())
eng.fit(inter, meta)
recs = eng.recommend(n=5)
print("\nRECOMMENDATIONS")
for r in recs:
    print(f"  {r['score']:.3f}  {r['title']} — {r['artist']}")

print("\nAll assertions passed ✅")