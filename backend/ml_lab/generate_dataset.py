"""Synthetic robot-fleet telemetry (seeded) + the RAG knowledge base. Run: python generate_dataset.py"""
import json, pathlib, numpy as np, pandas as pd
ROOT = pathlib.Path(__file__).resolve().parents[2]; D = ROOT / "frontend" / "data"; D.mkdir(exist_ok=True)
rng = np.random.default_rng(42); N = 3000; i = np.arange(N)
df = pd.DataFrame({
    "timestamp": pd.date_range("2026-01-01", periods=N, freq="30min"),
    "robot": rng.choice(["MVA-Alpha", "MVA-Beta", "MVA-Gamma", "MVA-Delta"], N),
    "task": rng.choice(["Assembly", "Inspection", "Logistics", "Surgery-Assist", "Agri-Scan"], N),
    "temp_c": 48 + 8 * np.sin(i / 48 * 2 * np.pi) + rng.normal(0, 3.5, N),
    "vibration_g": np.abs(rng.normal(.85, .28, N)),
    "battery_pct": np.clip(100 - (i % 240) / 2.4 + rng.normal(0, 2, N), 5, 100),
    "load_pct": np.clip(rng.normal(58, 18, N), 0, 100),
    "latency_ms": np.abs(rng.normal(28, 8, N))})
logit = .30 * (df.temp_c - 53) + 3.0 * (df.vibration_g - 1.05) + .02 * (df.load_pct - 60) - .012 * (df.battery_pct - 50) - 1.6
df["fault"] = (rng.random(N) < 1 / (1 + np.exp(-logit))).astype(int)
df["success_rate"] = np.clip(.98 - .004 * np.maximum(df.temp_c - 55, 0) - .03 * df.vibration_g - .25 * df.fault + rng.normal(0, .02, N), .3, 1)
df.assign(timestamp=df.timestamp.astype(str)).round(3).to_csv(D / "robot_telemetry.csv", index=False)
KB = [
 ("Platform", "NeuroVault Omega is the MVA Robotics Innovation Org research platform combining robotics, AI, quantum and biotech labs in the browser."),
 ("Swarm robotics", "Swarm agents follow three local rules: separation avoids crowding, alignment matches heading, cohesion steers toward neighbours. No leader is needed."),
 ("Reinforcement learning", "Q-learning updates Q(s,a) toward reward plus discounted best future value. The robot learns routes from reward alone without a map."),
 ("Path planning", "A* search expands nodes by cost so far plus a heuristic estimate to the goal. Dijkstra uses no heuristic. Greedy best-first uses only the heuristic."),
 ("Kalman filter", "A Kalman filter predicts with a motion model then corrects with each noisy measurement, weighting by uncertainty, giving smoother and more accurate tracking."),
 ("Inverse kinematics", "FABRIK solves robot arm inverse kinematics by dragging the chain from the gripper to the base and back, keeping every link length fixed."),
 ("Transformer attention", "Self-attention computes softmax of query times key transpose over root dk, then mixes value vectors. Multiple heads learn different relations."),
 ("RAG", "Retrieval augmented generation splits documents into chunks, embeds them, retrieves the top matches for a question and gives them to an LLM as grounded context."),
 ("Agentic AI", "An agent loops through thought, action and observation, calling tools such as search, calculators and predictive models until it can answer."),
 ("Quantum computing", "A qubit holds amplitudes for 0 and 1. Hadamard makes superposition, CNOT creates entanglement, and measurement collapses the state with probability equal to amplitude squared."),
 ("CRISPR", "CRISPR-Cas9 uses a 20 nucleotide guide RNA next to an NGG PAM site to cut DNA about 3 bases upstream of the PAM, enabling targeted edits."),
 ("Predictive maintenance", "A model trained on temperature, vibration, load and battery telemetry estimates the probability of a robot fault so maintenance can be scheduled early."),
 ("Raspberry Pi automation", "A Raspberry Pi reads sensors over GPIO, applies rules such as fan on above 60 C or stop when an obstacle is near, and logs telemetry for analytics."),
 ("Power BI", "Power BI loads robot_telemetry.csv, models date and robot dimensions, and uses DAX measures such as fault rate and average success for dashboards."),
 ("AGI", "Artificial general intelligence refers to systems that match humans across many tasks. Current research focuses on reasoning, memory, tool use and safe alignment."),
]
json.dump([{"id": k, "title": t, "text": x} for k, (t, x) in enumerate(KB)], open(D / "knowledge_base.json", "w"), indent=1)
print(df.shape, "fault rate", round(df.fault.mean(), 3))
