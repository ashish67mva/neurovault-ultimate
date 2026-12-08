"""EEG sources. Every source returns (channels, samples) in microvolts from read()."""
import time, numpy as np
from scipy.signal import lfilter, lfilter_zi

CH = ["Fp1", "Fp2", "C3", "C4", "P3", "P4", "O1", "O2"]   # OpenBCI Cyton 10-20 default montage
PB, PA = [0.049922035, -0.095993537, 0.050612699, -0.004408786], [1, -2.494956002, 2.017265875, -0.522189400]

class Source:
    fs = 250; ch = CH
    def read(self): raise NotImplementedError
    def set_state(self, s): pass
    def set_stim(self, f): pass
    def close(self): pass

class Simulated(Source):
    """Physiologically-shaped synthetic EEG: 1/f background, rhythms, blinks, EMG, mains hum, SSVEP."""
    STATES = {
        "relaxed":  dict(d=.8, t=.8, a=2.4, b=.6, g=.3, emg=0),
        "focused":  dict(d=.6, t=.7, a=.8, b=2.0, g=.6, emg=.1),
        "drowsy":   dict(d=2.2, t=2.0, a=1.0, b=.4, g=.2, emg=0),
        "stressed": dict(d=.5, t=.8, a=.5, b=2.4, g=1.3, emg=.8)}
    W = {"d": np.ones(8), "t": np.ones(8), "a": np.array([.3, .3, .6, .6, 1, 1, 1.6, 1.6]), "b": np.ones(8),
         "g": np.array([1.5, 1.5, 1, 1, .7, .7, .5, .5])}
    BASE = {"d": 8, "t": 5, "a": 7, "b": 3, "g": 1}
    FREQ = {"d": 2.0, "t": 6.0, "a": 10.0, "b": 20.0, "g": 38.0}

    def __init__(self, seed=None, fs=250, line_hz=50):
        self.fs = fs; self.line = line_hz; self.rng = np.random.default_rng(seed)
        self.state = "relaxed"; self.cur = dict(self.STATES["relaxed"]); self.k = 0; self.stim = None
        self.ph = {k: self.rng.uniform(0, 6.28, 8) for k in self.FREQ}
        self.zi = [lfilter_zi(PB, PA) * 0 for _ in range(8)]
        self.t_last = time.time()
    def set_state(self, s):
        if s in self.STATES: self.state = s
    def set_stim(self, f): self.stim = f
    def generate(self, n, smooth=True):
        t = (self.k + np.arange(n)) / self.fs; self.k += n
        tgt = self.STATES[self.state]
        if smooth:
            for key in self.cur: self.cur[key] += (tgt[key] - self.cur[key]) * min(1.0, n / self.fs / 3)
        x = np.zeros((8, n))
        for i in range(8):
            pink, self.zi[i] = lfilter(PB, PA, self.rng.standard_normal(n), zi=self.zi[i])
            sig = pink * 6.0
            mod = .75 + .25 * np.sin(2 * np.pi * .17 * t + i)
            for key, f in self.FREQ.items():
                wob = max(.3, .05 * f) / .05   # frequency wanders +-6% (real rhythms are narrowband, not pure tones)
                phase = 2 * np.pi * f * t - wob * np.cos(2 * np.pi * .05 * t + i + self.ph[key][i]) + self.ph[key][i]
                sig = sig + self.cur[key] * self.BASE[key] * self.W[key][i] * np.sin(phase) * mod
            sig = sig + 1.5 * np.sin(2 * np.pi * self.line * t)
            if self.cur["emg"] > 0 and i < 4:
                sig = sig + np.diff(self.rng.standard_normal(n + 1)) * 6 * self.cur["emg"] * (1.4 if i < 2 else .8)
            x[i] = sig
        if self.rng.random() < .25 * n / self.fs:   # eye blink: slow frontal deflection
            k = np.arange(n); pulse = 140 * np.exp(-((k - self.rng.integers(0, max(1, n))) / (.1 * self.fs)) ** 2)
            x[0] += pulse; x[1] += pulse * .95; x[2:4] += pulse * .25
        if self.stim:
            for i, a in ((6, 3.0), (7, 3.0), (4, 1.2), (5, 1.2)):
                x[i] += a * np.sin(2 * np.pi * self.stim * t) + .5 * a * np.sin(2 * np.pi * 2 * self.stim * t)
        return x
    def read(self):
        now = time.time(); n = int((now - self.t_last) * self.fs)
        if n <= 0: return np.zeros((8, 0))
        n = min(n, self.fs * 2); self.t_last = now
        return self.generate(n)

class BrainFlowSource(Source):
    """Any BrainFlow board: OpenBCI Cyton/Ganglion/Ultra Cortex, Muse, Neurosity, ... (board_id -1 = synthetic)."""
    def __init__(self, board_id=-1, serial_port="", mac=""):
        from brainflow.board_shim import BoardShim, BrainFlowInputParams
        p = BrainFlowInputParams(); p.serial_port = serial_port; p.mac_address = mac
        self.b = BoardShim(int(board_id), p); self.b.prepare_session(); self.b.start_stream()
        self.fs = BoardShim.get_sampling_rate(int(board_id))
        self.idx = BoardShim.get_eeg_channels(int(board_id))[:8]
        try: self.ch = BoardShim.get_eeg_names(int(board_id))[:len(self.idx)]
        except Exception: self.ch = CH[:len(self.idx)]
    def read(self): return np.asarray(self.b.get_board_data())[self.idx]
    def close(self):
        try: self.b.stop_stream(); self.b.release_session()
        except Exception: pass

class SerialSource(Source):
    """Our ESP32 + ADS1299 firmware and OpenBCI Cyton: 33-byte packets 0xA0 seq 8xint24 6 aux 0xC0."""
    SCALE = 4.5 / 24 / (2 ** 23 - 1) * 1e6   # microvolts per count at gain 24
    def __init__(self, port, baud=115200):
        import serial
        self.s = serial.Serial(port, baud, timeout=.02); self.buf = bytearray(); self.fs = 250
    def read(self):
        self.buf += self.s.read(4096); out = []
        while len(self.buf) >= 33:
            if self.buf[0] != 0xA0 or self.buf[32] != 0xC0: self.buf.pop(0); continue
            p = self.buf[:33]; del self.buf[:33]
            out.append([int.from_bytes(p[2 + 3 * c:5 + 3 * c], "big", signed=True) * self.SCALE for c in range(8)])
        return np.array(out).T if out else np.zeros((8, 0))
    def close(self): self.s.close()

class LSLSource(Source):
    def __init__(self):
        from pylsl import StreamInlet, resolve_stream
        s = resolve_stream("type", "EEG", timeout=5)
        if not s: raise RuntimeError("no LSL EEG stream found")
        self.inl = StreamInlet(s[0]); self.fs = int(s[0].nominal_srate())
    def read(self):
        c, _ = self.inl.pull_chunk(timeout=0.0, max_samples=2048)
        return np.array(c)[:, :8].T if c else np.zeros((8, 0))
