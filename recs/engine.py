"""
Single-user hybrid recommendation engine.
==========================================

Designed to run entirely inside ONE person's own account, on their own
data. There is no `user_id` anywhere in this file -- there's only ever
"this person's" listening history.

Because collaborative filtering normally needs multiple users to find
latent patterns, and here there's only one, the "collaborative" signal
is reframed at SESSION granularity instead of user granularity:

    session A: played X, Y          }
    session B: played Y, Z          }  still a real interaction matrix,
    session C: played X, Y, W       }  still finds "X co-occurs with Y"
                                        patterns -- just within one
                                        person's own history over time,
                                        not across other people.

A listening session is just "things played close together in time"
(configurable gap). This is a well-established technique (session-based
recommenders) and it's the correct way to get CF-style signal without
ever needing a second person's data.

For "what should I play right now", we don't retrain -- we FOLD IN the
person's most recent plays into the trained item-factor space using the
closed-form ALS update (the same math used during training, applied to
one new implicit session on the fly). That gives a live taste vector in
milliseconds without a full retrain.

Components:
  1. SessionItemCF        -- item-item cosine similarity over session x item matrix
  2. ContentSimilarity     -- TF-IDF over artist/genre/tags/album (unchanged from multi-user version)
  3. ImplicitALS           -- latent factor model + fold_in() for live queries
  4. popularity / recency  -- cheap, always-available signals
  5. HybridRecommender     -- orchestrates all of the above, no user_id required
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from dataclasses import dataclass
from typing import Optional
from scipy import sparse
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.preprocessing import normalize


EVENT_WEIGHTS = {
    "play": 1.0,
    "repeat_play": 2.0,
    "favorite": 4.0,
    "playlist_add": 3.0,
    "skip": -1.0,
    "full_listen": 1.5,
}


# --------------------------------------------------------------------------
# Sessionize a single person's raw event stream
# --------------------------------------------------------------------------

def sessionize(interactions: pd.DataFrame, timestamp_col: str = "timestamp",
                gap_minutes: float = 30.0) -> pd.DataFrame:
    """
    Assigns a session_id to every event. A new session starts whenever the
    gap since the previous event exceeds `gap_minutes` -- e.g. you closed
    the app, came back three hours later, that's a new session.
    """
    df = interactions.sort_values(timestamp_col).reset_index(drop=True).copy()
    gap = df[timestamp_col].diff().dt.total_seconds().div(60)
    new_session = gap.isna() | (gap > gap_minutes)
    df["session_id"] = new_session.cumsum()
    return df


def build_interaction_matrix(
    interactions: pd.DataFrame,
    row_col: str = "session_id",
    item_col: str = "item_id",
    event_col: str = "event_type",
    event_weights: dict = EVENT_WEIGHTS,
) -> tuple[sparse.csr_matrix, dict, dict]:
    """Collapse raw events into a session x item confidence matrix."""
    interactions = interactions.copy()
    interactions["weight"] = interactions[event_col].map(event_weights).fillna(1.0)

    rows_ids = sorted(interactions[row_col].unique())
    items = sorted(interactions[item_col].unique())
    row_idx = {r: i for i, r in enumerate(rows_ids)}
    item_idx = {it: i for i, it in enumerate(items)}

    agg = interactions.groupby([row_col, item_col])["weight"].sum().reset_index()
    agg["weight"] = agg["weight"].clip(lower=0)
    agg = agg[agg["weight"] > 0]

    rows = agg[row_col].map(row_idx).values
    cols = agg[item_col].map(item_idx).values
    vals = agg["weight"].values

    mat = sparse.csr_matrix((vals, (rows, cols)), shape=(len(rows_ids), len(items)))
    return mat, row_idx, item_idx


# --------------------------------------------------------------------------
# Session-based item-item CF (mechanically identical to classic item-item
# CF -- only the row semantics differ: sessions, not other people)
# --------------------------------------------------------------------------

class SessionItemCF:
    def __init__(self):
        self.sim: Optional[sparse.csr_matrix] = None
        self.item_idx: dict = {}
        self.idx_item: dict = {}

    def fit(self, interaction_matrix: sparse.csr_matrix, item_idx: dict):
        self.item_idx = item_idx
        self.idx_item = {i: it for it, i in item_idx.items()}
        item_vectors = normalize(interaction_matrix.T, axis=1)
        self.sim = item_vectors @ item_vectors.T
        return self

    def similar_items(self, item_id, k: int = 20) -> list[tuple]:
        if item_id not in self.item_idx or self.sim is None:
            return []
        i = self.item_idx[item_id]
        row = np.asarray(self.sim[i].todense()).ravel()
        row[i] = -1
        top = np.argpartition(-row, min(k, len(row) - 1))[:k]
        top = top[np.argsort(-row[top])]
        return [(self.idx_item[j], float(row[j])) for j in top if row[j] > 0]

    def score_items(self, history_items: list, candidate_items: list) -> dict:
        scores = {c: 0.0 for c in candidate_items}
        if self.sim is None or not history_items:
            return scores
        hist_idx = [self.item_idx[h] for h in history_items if h in self.item_idx]
        if not hist_idx:
            return scores
        for c in candidate_items:
            if c not in self.item_idx:
                continue
            ci = self.item_idx[c]
            sims = self.sim[ci, hist_idx]
            if sparse.issparse(sims):
                sims = sims.todense()
            scores[c] = float(np.asarray(sims).mean())
        return scores


# --------------------------------------------------------------------------
# Content-based similarity (unchanged -- never needed other people anyway)
# --------------------------------------------------------------------------

class ContentSimilarity:
    def __init__(self):
        self.vectorizer = TfidfVectorizer()
        self.matrix = None
        self.item_idx: dict = {}
        self.idx_item: dict = {}

    def fit(self, item_metadata: pd.DataFrame, item_col: str = "item_id"):
        item_metadata = item_metadata.copy()
        text_cols = [c for c in ["artist", "genre", "tags", "album"] if c in item_metadata.columns]
        item_metadata["_text"] = item_metadata[text_cols].fillna("").agg(" ".join, axis=1)

        self.item_idx = {it: i for i, it in enumerate(item_metadata[item_col])}
        self.idx_item = {i: it for it, i in self.item_idx.items()}
        self.matrix = self.vectorizer.fit_transform(item_metadata["_text"])
        return self

    def similar_items(self, item_id, k: int = 20) -> list[tuple]:
        if item_id not in self.item_idx or self.matrix is None:
            return []
        i = self.item_idx[item_id]
        sims = cosine_similarity(self.matrix[i], self.matrix).ravel()
        sims[i] = -1
        top = np.argsort(-sims)[:k]
        return [(self.idx_item[j], float(sims[j])) for j in top if sims[j] > 0]

    def score_items(self, history_items: list, candidate_items: list) -> dict:
        scores = {c: 0.0 for c in candidate_items}
        if self.matrix is None or not history_items:
            return scores
        hist_idx = [self.item_idx[h] for h in history_items if h in self.item_idx]
        if not hist_idx:
            return scores
        cand_idx = [self.item_idx[c] for c in candidate_items if c in self.item_idx]
        if not cand_idx:
            return scores
        sims = cosine_similarity(self.matrix[cand_idx], self.matrix[hist_idx])
        avg = sims.mean(axis=1)
        for c, s in zip([c for c in candidate_items if c in self.item_idx], avg):
            scores[c] = float(s)
        return scores


# --------------------------------------------------------------------------
# Implicit ALS with fold-in for live "current taste" queries
# --------------------------------------------------------------------------

class ImplicitALS:
    def __init__(self, factors: int = 32, regularization: float = 0.1,
                 alpha: float = 40.0, iterations: int = 15, seed: int = 42):
        self.factors = factors
        self.regularization = regularization
        self.alpha = alpha
        self.iterations = iterations
        self.rng = np.random.default_rng(seed)
        self.item_factors: Optional[np.ndarray] = None
        self.item_idx: dict = {}
        self.idx_item: dict = {}

    def fit(self, interaction_matrix: sparse.csr_matrix, item_idx: dict):
        """Trains on the session x item matrix. We keep item_factors (what
        we need to score candidates) but don't bother persisting
        session_factors -- sessions aren't queried again after training,
        only folded-in on the fly for live recommendations."""
        self.item_idx = item_idx
        self.idx_item = {i: it for it, i in item_idx.items()}

        n_sessions, n_items = interaction_matrix.shape
        f = self.factors
        X = self.rng.normal(scale=0.01, size=(n_sessions, f))
        Y = self.rng.normal(scale=0.01, size=(n_items, f))

        C = interaction_matrix.tocsr()
        C.data = 1.0 + self.alpha * C.data
        Ct = C.T.tocsr()
        reg_I = self.regularization * np.eye(f)

        for _ in range(self.iterations):
            YtY = Y.T @ Y
            for u in range(n_sessions):
                start, end = C.indptr[u], C.indptr[u + 1]
                item_ids = C.indices[start:end]
                confs = C.data[start:end]
                if len(item_ids) == 0:
                    continue
                Yu = Y[item_ids]
                Cu_minus_I = confs - 1.0
                A = YtY + (Yu.T * Cu_minus_I) @ Yu + reg_I
                b = (Yu.T * confs) @ np.ones(len(item_ids))
                X[u] = np.linalg.solve(A, b)

            XtX = X.T @ X
            for i in range(n_items):
                start, end = Ct.indptr[i], Ct.indptr[i + 1]
                sess_ids = Ct.indices[start:end]
                confs = Ct.data[start:end]
                if len(sess_ids) == 0:
                    continue
                Xs = X[sess_ids]
                Cu_minus_I = confs - 1.0
                A = XtX + (Xs.T * Cu_minus_I) @ Xs + reg_I
                b = (Xs.T * confs) @ np.ones(len(sess_ids))
                Y[i] = np.linalg.solve(A, b)

        self.item_factors = Y
        return self

    def fold_in(self, item_weights: dict) -> np.ndarray:
        """
        Given {item_id: raw_weight} for recent activity that was NOT part
        of training (e.g. the last 20 minutes of plays), compute a taste
        vector via the same closed-form ALS solve used per-row during
        training -- just applied once, at request time, to a query that
        never gets persisted.
        """
        f = self.factors
        if self.item_factors is None:
            return np.zeros(f)
        item_ids = [i for i in item_weights if i in self.item_idx]
        if not item_ids:
            return np.zeros(f)

        idxs = [self.item_idx[i] for i in item_ids]
        confs = np.array([1.0 + self.alpha * max(item_weights[i], 0.0) for i in item_ids])
        Y = self.item_factors[idxs]
        Cu_minus_I = confs - 1.0
        reg_I = self.regularization * np.eye(f)
        A = Y.T @ Y + (Y.T * Cu_minus_I) @ Y + reg_I
        b = (Y.T * confs) @ np.ones(len(idxs))
        return np.linalg.solve(A, b)

    def score_items(self, taste_vector: np.ndarray, candidate_items: list) -> dict:
        scores = {c: 0.0 for c in candidate_items}
        if self.item_factors is None:
            return scores
        for c in candidate_items:
            if c in self.item_idx:
                scores[c] = float(taste_vector @ self.item_factors[self.item_idx[c]])
        return scores


# --------------------------------------------------------------------------
# Popularity + recency -- purely this person's own play counts / library dates
# --------------------------------------------------------------------------

def popularity_scores(interactions: pd.DataFrame, item_col: str = "item_id") -> dict:
    counts = interactions[item_col].value_counts()
    if counts.max() == counts.min():
        return {k: 1.0 for k in counts.index}
    normed = (counts - counts.min()) / (counts.max() - counts.min())
    return normed.to_dict()


def recency_scores(item_metadata: pd.DataFrame, item_col: str = "item_id",
                    date_col: str = "release_year", current_year: int = 2026,
                    half_life_years: float = 8.0) -> dict:
    scores = {}
    for _, row in item_metadata.iterrows():
        age = max(current_year - row.get(date_col, current_year), 0)
        scores[row[item_col]] = float(0.5 ** (age / half_life_years))
    return scores


# --------------------------------------------------------------------------
# Hybrid orchestrator -- no user_id anywhere
# --------------------------------------------------------------------------

@dataclass
class HybridWeights:
    als: float = 0.35
    session_cf: float = 0.25
    content: float = 0.20
    recency: float = 0.10
    popularity: float = 0.10

    def as_dict(self):
        return {"als": self.als, "session_cf": self.session_cf, "content": self.content,
                "recency": self.recency, "popularity": self.popularity}


class HybridRecommender:
    """One instance = one person's whole library and history. Fit once
    (on their data, in their environment), call .recommend() as often as
    you like -- no user_id, no other people's data ever enters the
    picture."""

    def __init__(self, weights: Optional[HybridWeights] = None,
                 session_gap_minutes: float = 30.0, recent_window: int = 40):
        self.weights = weights or HybridWeights()
        self.session_gap_minutes = session_gap_minutes
        self.recent_window = recent_window  # how many of the most recent events define "current taste"

        self.als = ImplicitALS()
        self.session_cf = SessionItemCF()
        self.content = ContentSimilarity()

        self._interactions: Optional[pd.DataFrame] = None
        self._item_metadata: Optional[pd.DataFrame] = None
        self._popularity: dict = {}
        self._recency: dict = {}
        self._all_items: list = []
        self.COLD_START_THRESHOLD = 10  # total lifetime events below this -> lean on content/popularity

    def fit(self, interactions: pd.DataFrame, item_metadata: pd.DataFrame,
            timestamp_col: str = "timestamp"):
        """
        interactions: DataFrame[item_id, event_type, timestamp] -- ONE person's
                       raw event stream. No user_id column needed.
        item_metadata: DataFrame[item_id, title, artist, genre, album, tags, release_year]
        """
        sessioned = sessionize(interactions, timestamp_col, self.session_gap_minutes)
        self._interactions = sessioned
        self._item_metadata = item_metadata
        self._all_items = item_metadata["item_id"].tolist()

        mat, row_idx, item_idx = build_interaction_matrix(sessioned)
        self.session_cf.fit(mat, item_idx)
        self.als.fit(mat, item_idx)
        self.content.fit(item_metadata)
        self._popularity = popularity_scores(interactions)
        self._recency = recency_scores(item_metadata)
        return self

    def _normalize(self, d: dict) -> dict:
        if not d:
            return d
        vals = np.array(list(d.values()), dtype=float)
        lo, hi = vals.min(), vals.max()
        if hi - lo < 1e-9:
            return {k: 0.0 for k in d}
        return {k: (v - lo) / (hi - lo) for k, v in d.items()}

    def recommend(self, n: int = 10, exclude: Optional[list] = None,
                   exclude_all_time_seen: bool = False,
                   candidate_pool: Optional[list] = None) -> list[dict]:
        """
        exclude_all_time_seen=False (default) is deliberate: for a personal
        library, "played once six months ago" shouldn't permanently disqualify
        a track -- and ALS/session-CF can ONLY score items that appear
        somewhere in the interaction matrix, so blanket-excluding all history
        would leave those two signals nothing to rank (content + recency would
        silently do all the work). We exclude only what's in `exclude` (pass
        the last few things played client-side) plus items in the current
        fold-in window, so "what did I just play" doesn't repeat, without
        starving the CF/ALS signal of candidates.
        """
        assert self._interactions is not None, "call .fit() first"

        all_time_history = self._interactions["item_id"].unique().tolist()
        exclude_set = set(exclude or [])
        if exclude_all_time_seen:
            exclude_set |= set(all_time_history)

        candidates = candidate_pool or self._all_items
        candidates = [c for c in candidates if c not in exclude_set]

        total_events = len(self._interactions)
        is_cold_start = total_events < self.COLD_START_THRESHOLD
        w = self.weights.as_dict()
        if is_cold_start:
            w = {"als": 0.05, "session_cf": 0.05, "content": 0.45,
                 "recency": 0.15, "popularity": 0.30}

        # "current taste" = fold in the most recent N events, freshest first
        recent = self._interactions.sort_values("timestamp", ascending=False).head(self.recent_window)
        recent_weights: dict = {}
        for _, row in recent.iterrows():
            w_ev = EVENT_WEIGHTS.get(row["event_type"], 1.0)
            recent_weights[row["item_id"]] = recent_weights.get(row["item_id"], 0.0) + w_ev
        taste_vector = self.als.fold_in(recent_weights)

        # don't just hand back what's already in the fold-in window
        candidates = [c for c in candidates if c not in recent_weights]

        als_s = self._normalize(self.als.score_items(taste_vector, candidates))
        cf_s = self._normalize(self.session_cf.score_items(all_time_history, candidates))
        ct_s = self._normalize(self.content.score_items(all_time_history, candidates))
        rc_s = {c: self._recency.get(c, 0.0) for c in candidates}
        pop_s = {c: self._popularity.get(c, 0.0) for c in candidates}

        results = []
        for c in candidates:
            score = (
                w["als"] * als_s.get(c, 0.0)
                + w["session_cf"] * cf_s.get(c, 0.0)
                + w["content"] * ct_s.get(c, 0.0)
                + w["recency"] * rc_s.get(c, 0.0)
                + w["popularity"] * pop_s.get(c, 0.0)
            )
            results.append({
                "item_id": c,
                "score": round(float(score), 4),
                "breakdown": {
                    "als": round(als_s.get(c, 0.0), 3),
                    "session_cf": round(cf_s.get(c, 0.0), 3),
                    "content": round(ct_s.get(c, 0.0), 3),
                    "recency": round(rc_s.get(c, 0.0), 3),
                    "popularity": round(pop_s.get(c, 0.0), 3),
                },
            })

        results.sort(key=lambda r: -r["score"])
        top = results[:n]
        meta = self._item_metadata.set_index("item_id")
        for r in top:
            row = meta.loc[r["item_id"]]
            r["artist"] = row.get("artist", "")
            r["title"] = row.get("title", r["item_id"])
        return top

    def similar_to(self, item_id: str, k: int = 10, method: str = "blend") -> list[dict]:
        """'More like this' for a single track -- blends session-CF and
        content similarity. method: 'session_cf' | 'content' | 'blend'."""
        cf_sims = dict(self.session_cf.similar_items(item_id, k=k * 2))
        ct_sims = dict(self.content.similar_items(item_id, k=k * 2))

        if method == "session_cf":
            merged = cf_sims
        elif method == "content":
            merged = ct_sims
        else:
            keys = set(cf_sims) | set(ct_sims)
            merged = {k_: 0.5 * cf_sims.get(k_, 0.0) + 0.5 * ct_sims.get(k_, 0.0) for k_ in keys}

        top = sorted(merged.items(), key=lambda kv: -kv[1])[:k]
        meta = self._item_metadata.set_index("item_id")
        out = []
        for iid, score in top:
            row = meta.loc[iid]
            out.append({"item_id": iid, "title": row.get("title", iid), "artist": row.get("artist", ""),
                        "score": round(float(score), 4)})
        return out


# --------------------------------------------------------------------------
# Demo with synthetic single-user data
# --------------------------------------------------------------------------

def demo():
    rng = np.random.default_rng(0)
    artists = ["Taylor Swift", "Lana Del Rey", "Lorde", "Billie Eilish", "SZA", "The Weeknd", "Phoebe Bridgers"]
    genres = ["pop", "dream pop", "indie pop", "alt r&b", "indie folk"]

    items = []
    for i in range(60):
        items.append({
            "item_id": f"trk_{i}",
            "title": f"Track {i}",
            "artist": rng.choice(artists),
            "genre": rng.choice(genres),
            "album": f"Album {i // 6}",
            "tags": " ".join(rng.choice(["moody", "upbeat", "acoustic", "synth", "sad", "summer"], size=2)),
            "release_year": int(rng.integers(2012, 2026)),
        })
    item_metadata = pd.DataFrame(items)

    # simulate ~15 listening sessions over the last 60 days, each session
    # biased toward 1-2 "current mood" artists
    events = ["play", "repeat_play", "favorite", "playlist_add", "skip", "full_listen"]
    rows = []
    base_time = pd.Timestamp("2026-06-20 09:00:00")
    for s in range(15):
        session_start = base_time + pd.Timedelta(days=int(rng.integers(0, 60)), hours=int(rng.integers(0, 14)))
        fav = rng.choice(artists, size=2, replace=False)
        biased_items = item_metadata[item_metadata["artist"].isin(fav)]["item_id"].tolist()
        other_items = item_metadata["item_id"].tolist()
        n_plays = rng.integers(3, 12)
        for j in range(n_plays):
            item = rng.choice(biased_items) if (biased_items and rng.random() < 0.75) else rng.choice(other_items)
            rows.append({
                "item_id": item,
                "event_type": rng.choice(events),
                "timestamp": session_start + pd.Timedelta(minutes=int(j * rng.integers(2, 6))),
            })
    interactions = pd.DataFrame(rows)

    engine = HybridRecommender()
    engine.fit(interactions, item_metadata)

    print(f"=== Recommendations (based on {len(interactions)} events across this person's history) ===")
    for r in engine.recommend(n=10):
        print(f"  {r['score']:.3f}  {r['title']:<10} — {r['artist']:<16} {r['breakdown']}")

    print("\n=== 'More like trk_0' ===")
    for r in engine.similar_to("trk_0", k=5):
        print(f"  {r['score']:.3f}  {r['title']} — {r['artist']}")


if __name__ == "__main__":
    demo()