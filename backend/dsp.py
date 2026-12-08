"""Server-side DSP helpers (used by /api/bandpower and tests). Mirrors frontend/bci-core.js."""
import numpy as np
from scipy.signal import welch, butter, sosfiltfilt, iirnotch, filtfilt

BANDS = {"delta": (1, 4), "theta": (4, 8), "alpha": (8, 12), "beta": (13, 30), "gamma": (30, 45)}
TARGET_FS = 250

def resample_chunk(x: np.ndarray, fs: float, target: int = TARGET_FS) -> np.ndarray:
    """Linear-interpolate a (channels, n) chunk from fs to target Hz (Muse 256 Hz, Ganglion 200 Hz -> 250 Hz)."""
    if x.shape[1] == 0 or abs(fs - target) < 1e-6:
        return x
    m = max(1, int(round(x.shape[1] * target / fs)))
    src, dst = np.linspace(0, 1, x.shape[1]), np.linspace(0, 1, m)
    return np.vstack([np.interp(dst, src, ch) for ch in x])

def preprocess(x: np.ndarray, fs: float = TARGET_FS, mains: float = 50.0) -> np.ndarray:
    sos = butter(4, [1, 45], btype="band", fs=fs, output="sos")
    b, a = iirnotch(mains, 30, fs)
    return sosfiltfilt(sos, filtfilt(b, a, x, axis=-1), axis=-1)

def bandpowers(x: np.ndarray, fs: float = TARGET_FS) -> dict:
    """x: (channels, n). Returns absolute band power (uV^2) per channel via Welch PSD."""
    f, p = welch(preprocess(x, fs), fs=fs, nperseg=min(x.shape[1], 256), axis=-1)
    df = f[1] - f[0]
    return {k: [float(p[c][(f >= lo) & (f <= hi)].sum() * df) for c in range(x.shape[0])] for k, (lo, hi) in BANDS.items()}
