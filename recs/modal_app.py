"""
Modal deployment for a SINGLE PERSON's own recommendation engine.
================================================================

This file is meant to be deployed once per user, into THAT user's own
Modal account -- not centrally by whoever wrote this code. There is no
user_id anywhere: one deployment = one person's library and history.
Nobody else's data ever enters this app, because there's only ever one
person's data in it to begin with.

CPU only, on purpose -- ALS/CF/content-similarity is linear algebra, not
deep learning. No GPU config appears anywhere in this file.

--------------------------------------------------------------------
DEPLOY (run these with YOUR OWN Modal account/API key, not anyone else's)
--------------------------------------------------------------------
    pip install modal
    modal token set --token-id <your-id> --token-secret <your-secret>
    modal deploy modal_app.py

    # or non-interactively (e.g. from an app that collects the pasted key):
    MODAL_TOKEN_ID=<id> MODAL_TOKEN_SECRET=<secret> modal deploy modal_app.py

Trigger a (re)train run manually:
    modal run modal_app.py::train --db-path /data/navidrome.db

`modal deploy` prints your endpoint's URL, e.g.:
    https://<you>--pixelplayer-recs-web.modal.run
That URL, plus your own Modal auth, is entirely yours -- it lives in your
account, billed against your own $30/month free credits.

Data flow
---------
The Navidrome SQLite DB is mounted into the Modal volume once (or synced
periodically), then train() reads it directly via navidrome_export.py.
Skips and other client-only events are optional extras that the web client
can POST to /ingest, buffered locally and merged into the next retrain.
--------------------------------------------------------------------
"""

import modal

# engine.py and navidrome_export.py sit next to this file; Modal auto-mounts
# the local directory. If your Modal SDK version doesn't pick it up
# automatically, add: .add_local_python_source("engine", "navidrome_export")
image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install("numpy", "scipy", "scikit-learn", "pandas", "fastapi[standard]")
)

volume = modal.Volume.from_name("pixelplayer-recs-vol", create_if_missing=True)
MODEL_PATH = "/data/model.pkl"
DB_PATH = "/data/navidrome.db"
CLIENT_EVENTS_PATH = "/data/client_events.csv"

app = modal.App("pixelplayer-recs", image=image)


# ---------------------------------------------------------------------
# Training -- your data, your account, CPU only
# ---------------------------------------------------------------------

def load_data(client_events_csv: str | None = None):
    """
    Read the real Navidrome DB mounted in the volume and merge in any
    client-reported events (skips, full-listens, ...) that the DB can't
    see. Falls back to a small synthetic set so the app is runnable out of
    the box when no DB is mounted yet.
    """
    import os

    import navidrome_export as nx

    if os.path.exists(DB_PATH):
        interactions, item_metadata = nx.export_navidrome(DB_PATH)
    else:
        print("no navidrome.db mounted — using tiny synthetic demo data")
        return _synthetic_data()

    if client_events_csv and os.path.exists(client_events_csv):
        import pandas as pd

        extra = nx.client_events(pd.read_csv(client_events_csv).to_dict("records"))
        if not extra.empty:
            interactions = pd.concat([interactions, extra], ignore_index=True)

    return interactions, item_metadata


def _synthetic_data():
    """Stand-in so the pipeline runs before a real DB is mounted."""
    import numpy as np
    import pandas as pd

    rng = np.random.default_rng(0)
    artists = ["Taylor Swift", "Lana Del Rey", "Lorde", "Billie Eilish", "SZA",
               "The Weeknd", "Phoebe Bridgers"]
    genres = ["pop", "dream pop", "indie pop", "alt r&b", "indie folk"]

    items = []
    for i in range(60):
        items.append({
            "item_id": f"trk_{i}",
            "title": f"Track {i}",
            "artist": rng.choice(artists),
            "genre": rng.choice(genres),
            "album": f"Album {i // 6}",
            "tags": " ".join(rng.choice(
                ["moody", "upbeat", "acoustic", "synth", "sad", "summer"], size=2)),
            "release_year": int(rng.integers(2012, 2026)),
        })
    item_metadata = pd.DataFrame(items)

    events = ["play", "repeat_play", "favorite", "playlist_add", "skip", "full_listen"]
    rows = []
    base_time = pd.Timestamp("2026-06-20 09:00:00")
    for s in range(15):
        session_start = base_time + pd.Timedelta(
            days=int(rng.integers(0, 60)), hours=int(rng.integers(0, 14)))
        fav = rng.choice(artists, size=2, replace=False)
        biased = item_metadata[item_metadata["artist"].isin(fav)]["item_id"].tolist()
        others = item_metadata["item_id"].tolist()
        n_plays = int(rng.integers(3, 12))
        for j in range(n_plays):
            item = rng.choice(biased) if (biased and rng.random() < 0.75) else rng.choice(others)
            rows.append({
                "item_id": item,
                "event_type": rng.choice(events),
                "timestamp": session_start + pd.Timedelta(minutes=int(j * int(rng.integers(2, 6)))),
            })
    interactions = pd.DataFrame(rows)
    return interactions, item_metadata


@app.function(
    volumes={"/data": volume},
    schedule=modal.Period(hours=24),   # retrain daily; tune to how often you listen
    timeout=1800,
    cpu=2.0,
)
def train(db_path: str = DB_PATH, client_events_csv: str | None = CLIENT_EVENTS_PATH):
    import pickle

    from engine import HybridRecommender, HybridWeights

    interactions, item_metadata = load_data(client_events_csv)
    eng = HybridRecommender(HybridWeights())
    eng.fit(interactions, item_metadata)

    with open(MODEL_PATH, "wb") as f:
        pickle.dump(eng, f)
    volume.commit()

    # Client events are consumed by training; clear them so they're not
    # double-counted on the next run.
    import os

    if client_events_csv and os.path.exists(client_events_csv):
        os.remove(client_events_csv)
        volume.commit()

    print(f"Trained on {len(interactions)} events, {len(item_metadata)} tracks.")


# ---------------------------------------------------------------------
# Serving -- one person's endpoint, live scoring per request
# ---------------------------------------------------------------------

_MODEL_CACHE = {}


def _get_model():
    if "engine" not in _MODEL_CACHE:
        import pickle

        volume.reload()
        with open(MODEL_PATH, "rb") as f:
            _MODEL_CACHE["engine"] = pickle.load(f)
    return _MODEL_CACHE["engine"]


@app.function(
    volumes={"/data": volume},
    # min_containers=1,   # uncomment to keep it always warm (costs a little
                          # more of your credits); left off by default so a
                          # single-person app scales to zero between uses.
    timeout=10,
    cpu=1.0,
)
@modal.concurrent(max_inputs=20)
@modal.asgi_app()
def web():
    from fastapi import FastAPI, HTTPException, Query, Request

    web_app = FastAPI()

    def _engine():
        try:
            return _get_model()
        except FileNotFoundError:
            raise HTTPException(
                status_code=503,
                detail="Not trained yet -- run `modal run modal_app.py::train --db-path /data/navidrome.db`",
            )

    @web_app.get("/recommend")
    def recommend(n: int = 10, exclude: str = Query(default="")):
        eng = _engine()
        exclude_ids = [e for e in exclude.split(",") if e]
        return {"recommendations": eng.recommend(n=n, exclude=exclude_ids)}

    @web_app.get("/similar")
    def similar(item_id: str, k: int = 10, method: str = "blend"):
        eng = _engine()
        return {"item_id": item_id, "similar": eng.similar_to(item_id, k=k, method=method)}

    @web_app.post("/ingest")
    async def ingest(request: Request):
        """Buffer client-side events (skips, full-listens, ...) for the next
        retrain. The web client POSTs a list of event dicts here."""
        import csv
        import os

        payload = await request.json()
        if not isinstance(payload, list) or not payload:
            raise HTTPException(status_code=400, detail="expected a non-empty JSON list")

        import navidrome_export as nx

        df = nx.client_events(payload)
        if df.empty:
            raise HTTPException(status_code=400, detail="no valid events in payload")

        # append to a small CSV on the volume; train() drains it
        path = CLIENT_EVENTS_PATH
        write_header = not os.path.exists(path)
        with open(path, "a", newline="") as f:
            df.to_csv(f, index=False, header=write_header)
        volume.commit()
        return {"ingested": len(df)}

    @web_app.get("/health")
    def health():
        return {"status": "ok"}

    return web_app