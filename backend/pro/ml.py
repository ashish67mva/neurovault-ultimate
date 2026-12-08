"""Mental-state classifier on EEG band-power features + affect fusion. Retrainable per user."""
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from . import dsp
from .sources import Simulated

LABELS = ["relaxed", "focused", "drowsy", "stressed"]
FACE_VA = {"happy": (.8, .5), "surprised": (.2, .8), "sad": (-.7, -.3), "angry": (-.7, .7), "neutral": (0, 0), "tired": (-.1, -.6)}

def window_features(x, fs, line):
    f = dsp.preprocess(x, fs, line)
    return dsp.features(dsp.band_powers(f[:, -int(2 * fs):], fs))

class StateModel:
    def __init__(self, fs=250, line=50):
        self.fs, self.line = fs, line; self.X, self.y = [], []; self.user_X, self.user_y = [], []
        self.pipe = None; self.fit_synthetic()
    def fit_synthetic(self, per=40):
        self.X, self.y = [], []
        for s in LABELS:
            sim = Simulated(seed=hash(s) % 10000, fs=self.fs, line_hz=self.line)
            sim.cur = dict(Simulated.STATES[s]); sim.state = s
            for _ in range(per):
                self.X.append(window_features(sim.generate(self.fs * 4, smooth=False), self.fs, self.line)); self.y.append(s)
        self.fit()
    def fit(self):
        X = np.array(self.X + self.user_X * 3); y = np.array(self.y + self.user_y * 3)
        self.pipe = make_pipeline(StandardScaler(), LogisticRegression(max_iter=500, C=2.0)).fit(X, y)
        self.acc = float(self.pipe.score(X, y))
    def add_user(self, feat, label):
        self.user_X.append(feat); self.user_y.append(label)
    def predict(self, feat):
        p = self.pipe.predict_proba(feat[None])[0]
        return {c: round(float(v), 3) for c, v in zip(self.pipe.classes_, p)}

def eeg_affect(bp):
    """Frontal alpha asymmetry -> valence proxy; beta/alpha -> arousal proxy. Weak, noisy signals: use as one input only."""
    e = 1e-6
    asym = np.log(bp[1, 2] + e) - np.log(bp[0, 2] + e)
    ar = np.log((bp[:, 3].mean() + e) / (bp[:, 2].mean() + e))
    return float(np.tanh(asym * 2)), float(np.tanh(ar))

def fuse(eeg_va, face=None, text=None):
    parts = [(eeg_va, .25)]
    if face: parts.append((FACE_VA.get(face, (0, 0)), .45))
    if text is not None: parts.append(((text, abs(text) * .5), .30))
    w = sum(p[1] for p in parts)
    v = sum(p[0][0] * p[1] for p in parts) / w; a = sum(p[0][1] * p[1] for p in parts) / w
    lab = ("excited" if a > 0 else "content") if v > .15 else (("angry/stressed" if a > 0 else "sad/low") if v < -.15 else ("alert" if a > .2 else "calm"))
    return {"valence": round(v, 2), "arousal": round(a, 2), "label": lab, "inputs": ["eeg"] + (["face"] if face else []) + (["text"] if text is not None else [])}
