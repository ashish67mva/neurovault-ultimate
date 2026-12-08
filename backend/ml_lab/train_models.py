"""Train fault models (RandomForest, neural net MLP, IsolationForest), export metrics + dashboard data."""
import json, pathlib, joblib, numpy as np, pandas as pd
from sklearn.ensemble import RandomForestClassifier, IsolationForest
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
ROOT = pathlib.Path(__file__).resolve().parents[2]
df = pd.read_csv(ROOT / "frontend" / "data" / "robot_telemetry.csv", parse_dates=["timestamp"])
F = ["temp_c", "vibration_g", "battery_pct", "load_pct", "latency_ms"]
Xtr, Xte, ytr, yte = train_test_split(df[F], df.fault, test_size=.25, random_state=7, stratify=df.fault)
def score(m):
    p = m.predict_proba(Xte)[:, 1]
    return {"accuracy": round(accuracy_score(yte, p > .5), 3), "f1": round(f1_score(yte, p > .5), 3), "auc": round(roc_auc_score(yte, p), 3)}
rf = RandomForestClassifier(300, max_depth=8, class_weight="balanced", random_state=7).fit(Xtr, ytr)
nn = make_pipeline(StandardScaler(), MLPClassifier((16, 8), max_iter=800, random_state=7)).fit(Xtr, ytr)
lr = make_pipeline(StandardScaler(), LogisticRegression()).fit(Xtr, ytr)
iso = IsolationForest(contamination=.08, random_state=7).fit(Xtr); flag = iso.predict(Xte) == -1
metrics = {"RandomForest": score(rf), "NeuralNet (MLP 16-8)": score(nn), "LogisticRegression": score(lr),
           "IsolationForest": {"flagged": round(float(flag.mean()), 3), "precision": round(float(yte[flag].mean()), 3) if flag.any() else 0}}
(ROOT / "backend" / "models").mkdir(exist_ok=True); joblib.dump(rf, ROOT / "backend" / "models" / "fault_rf.joblib")
json.dump(metrics, open(ROOT / "frontend" / "data" / "model_metrics.json", "w"), indent=1)
sc, co = lr[0], lr[1]
d = df.iloc[::3]; rk, tk = sorted(df.robot.unique()), sorted(df.task.unique()); t0 = df.timestamp.min()
NV = {"robots": rk, "tasks": tk, "metrics": metrics, "imp": dict(zip(F, map(lambda v: round(float(v), 3), rf.feature_importances_))),
      "lr": {"f": F, "mean": sc.mean_.round(4).tolist(), "scale": sc.scale_.round(4).tolist(), "coef": co.coef_[0].round(4).tolist(), "b": round(float(co.intercept_[0]), 4)},
      "rows": [[rk.index(r.robot), tk.index(r.task), int((r.timestamp - t0).days), round(r.temp_c, 1), round(r.vibration_g, 2), int(r.fault), round(r.success_rate, 3)] for r in d.itertuples()],
      "KB": json.load(open(ROOT / "frontend" / "data" / "knowledge_base.json"))}
open(ROOT / "frontend" / "data" / "dashboard_data.js", "w").write("window.NV=" + json.dumps(NV, separators=(",", ":")) + ";")
print(json.dumps(metrics, indent=1))
