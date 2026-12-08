# Architecture

`app/sources.py` Simulated / BrainFlow / Serial (ESP32) / LSL, each returns (channels x samples) in µV.
`app/dsp.py` preprocess (notch, band-pass, CAR) · Welch band power · features · artifact flags · SSVEP CCA scoring.
`app/ml.py` StateModel (scaler + logistic regression, retrains with user calibration) · affect fusion.
`app/nlp.py` VADER sentiment, optional transformer emotion model, Claude phrase composition.
`app/main.py` Engine thread at 4 Hz over a 10 s ring buffer · REST + WebSocket `/ws` · CSV recorder.
`static/index.html` dashboard: EEG scope, band bars, scalp map, state, SSVEP flicker UI, MediaPipe face expression, NLP, valence/arousal.
`scripts/train_eegnet.py` PyTorch EEGNet on PhysioNet motor imagery.

Data flow per 250 ms: read -> ring buffer -> last 4 s filtered -> last 2 s band power -> features -> classifier; last 4 s occipital -> CCA; fuse with latest face and text -> JSON frame -> WebSocket.
Extending: add a `Source` subclass; swap `StateModel` for a PyTorch model (ONNX) in `ml.py`; add REST routes in `main.py`.
