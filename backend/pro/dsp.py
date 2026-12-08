"""Signal processing: filtering, band power, features, artifact flags, SSVEP (CCA)."""
import numpy as np
from scipy.signal import butter, iirnotch, sosfiltfilt, filtfilt, welch

BANDS = {"delta": (1, 4), "theta": (4, 8), "alpha": (8, 13), "beta": (13, 30), "gamma": (30, 45)}
BN = list(BANDS)

def preprocess(x, fs, line_hz=50.0):
    """x: (ch, n) microvolts. Notch + 1-45 Hz zero-phase bandpass + common average reference."""
    x = np.asarray(x, float)
    x = x - x.mean(axis=1, keepdims=True)
    if line_hz < fs / 2 - 1:
        b, a = iirnotch(line_hz, 30, fs)
        x = filtfilt(b, a, x, axis=1)
    sos = butter(4, [1, min(45, fs / 2 - 1)], btype="band", fs=fs, output="sos")
    x = sosfiltfilt(sos, x, axis=1)
    return x - x.mean(axis=0, keepdims=True)

def band_powers(x, fs):
    """Relative band power per channel -> (ch, 5)."""
    f, p = welch(x, fs, nperseg=min(x.shape[1], int(fs)), axis=1)
    tot = p[:, (f >= 1) & (f <= 45)].sum(axis=1) + 1e-12
    return np.stack([p[:, (f >= lo) & (f < hi)].sum(axis=1) / tot for lo, hi in BANDS.values()], axis=1)

def features(bp):
    """bp: (8,5) relative powers -> feature vector for the state classifier."""
    d, t, a, b, g = bp.mean(axis=0)
    e = 1e-6
    return np.array([d, t, a, b, g, np.log((a + e) / (b + e)), np.log((t + e) / (b + e)),
                     b / (a + t + e), bp[[4, 5, 6, 7], 2].mean(), bp[[0, 1], 3].mean()])

def artifacts(raw, fs):
    """Quality flags from the last second of raw data."""
    w = raw[:, -int(fs):]
    w = w - w.mean(axis=1, keepdims=True)
    p2p = np.ptp(w, axis=1)
    hf = np.abs(np.diff(w, axis=1)).mean(axis=1)
    return {"blink": bool(p2p[:2].max() > 90), "muscle": bool(hf[:4].mean() > 9.0),
            "bad_channels": [int(i) for i in np.where(p2p > 250)[0]], "p2p": [round(float(v), 1) for v in p2p]}

def cca_ssvep(x, fs, freqs, harmonics=2):
    """Canonical-correlation SSVEP decoder. x: (ch, n) posterior channels. Returns max canonical corr per target."""
    t = np.arange(x.shape[1]) / fs
    X = x.T - x.T.mean(axis=0)
    Qx, _ = np.linalg.qr(X)
    out = []
    for f in freqs:
        Y = np.column_stack([fn(2 * np.pi * h * f * t) for h in range(1, harmonics + 1) for fn in (np.sin, np.cos)])
        Qy, _ = np.linalg.qr(Y - Y.mean(axis=0))
        out.append(float(np.linalg.svd(Qx.T @ Qy, compute_uv=False)[0]))
    return out

def ssvep_scores(x, fs, freqs, harmonics=2, off=(-2.0, -1.0, 1.0, 2.0)):
    """SNR-style CCA: target correlation minus the mean correlation at neighbouring frequencies.
    Removes the broadband low-frequency bias that plain CCA has (1/f background, theta, alpha)."""
    scores = []
    for f in freqs:
        c = cca_ssvep(x, fs, [f] + [f + o for o in off], harmonics)
        scores.append(c[0] - float(np.mean(c[1:])))
    return scores
