"""Train EEGNet (Lawhern et al., 2018) on PhysioNet EEG Motor Movement/Imagery (left vs right hand imagery).
Real public data, real deep learning. pip install torch mne ; python scripts/train_eegnet.py
Output: models/eegnet_mi.pt. Typical cross-subject accuracy is ~60-75 %: motor imagery from 3-8 scalp channels is noisy."""
import os, numpy as np, torch, torch.nn as nn, mne
from mne.datasets import eegbci
mne.set_log_level("WARNING")

def load(subjects=range(1, 11), runs=(4, 8, 12)):
    X, y = [], []
    for s in subjects:
        raws = [mne.io.read_raw_edf(f, preload=True) for f in eegbci.load_data(s, runs)]
        raw = mne.concatenate_raws(raws); eegbci.standardize(raw)
        raw.filter(4., 38., verbose=False); ev, _ = mne.events_from_annotations(raw, event_id=dict(T1=0, T2=1))
        ep = mne.Epochs(raw, ev, tmin=.5, tmax=3.5, baseline=None, preload=True, picks=mne.pick_types(raw.info, eeg=True))
        X.append(ep.get_data()[:, :, :480] * 1e6); y.append(ep.events[:, 2])
    X = np.concatenate(X).astype("float32"); y = np.concatenate(y).astype("int64")
    return (X - X.mean(-1, keepdims=True)) / (X.std(-1, keepdims=True) + 1e-6), y

class EEGNet(nn.Module):
    def __init__(self, ch=64, T=480, n=2, F1=8, D=2, F2=16):
        super().__init__()
        self.b1 = nn.Sequential(nn.Conv2d(1, F1, (1, 64), padding=(0, 32), bias=False), nn.BatchNorm2d(F1),
                                nn.Conv2d(F1, F1 * D, (ch, 1), groups=F1, bias=False), nn.BatchNorm2d(F1 * D), nn.ELU(), nn.AvgPool2d((1, 4)), nn.Dropout(.5))
        self.b2 = nn.Sequential(nn.Conv2d(F1 * D, F1 * D, (1, 16), padding=(0, 8), groups=F1 * D, bias=False), nn.Conv2d(F1 * D, F2, 1, bias=False),
                                nn.BatchNorm2d(F2), nn.ELU(), nn.AvgPool2d((1, 8)), nn.Dropout(.5))
        self.fc = nn.LazyLinear(n)
    def forward(self, x): return self.fc(self.b2(self.b1(x.unsqueeze(1))).flatten(1))

if __name__ == "__main__":
    X, y = load(); idx = np.random.default_rng(0).permutation(len(X)); k = int(.8 * len(X))
    Xt, yt, Xv, yv = map(torch.tensor, (X[idx[:k]], y[idx[:k]], X[idx[k:]], y[idx[k:]]))
    m = EEGNet(ch=X.shape[1], T=X.shape[2]); m(Xt[:2]); opt = torch.optim.Adam(m.parameters(), 1e-3)
    for ep in range(60):
        m.train(); p = torch.randperm(len(Xt))
        for i in range(0, len(p), 32):
            b = p[i:i + 32]; opt.zero_grad(); nn.functional.cross_entropy(m(Xt[b]), yt[b]).backward(); opt.step()
        m.eval()
        with torch.no_grad(): acc = (m(Xv).argmax(1) == yv).float().mean().item()
        if ep % 5 == 0: print(f"epoch {ep:2d}  val acc {acc:.3f}")
    os.makedirs("models", exist_ok=True); torch.save(m.state_dict(), "models/eegnet_mi.pt"); print("saved models/eegnet_mi.pt")
