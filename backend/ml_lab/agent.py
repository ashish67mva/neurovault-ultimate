"""Agentic AI: thought -> action -> observation loop with tools (retrieval, calculator, fault model, DNA GC)."""
import re, pathlib, joblib, pandas as pd
try:
    from . import rag_pipeline as rag
except ImportError:  # run as a script
    import rag_pipeline as rag
MODEL = pathlib.Path(__file__).resolve().parents[1] / "models" / "fault_rf.joblib"
def calc(e):
    if not re.fullmatch(r"[\d\s+\-*/().%]+", e): return "unsafe expression"
    return str(eval(e, {"__builtins__": {}}))
def fault_risk(t, v, b=60, l=60, lat=28):
    return f"{joblib.load(MODEL).predict_proba(pd.DataFrame([[t, v, b, l, lat]], columns=["temp_c", "vibration_g", "battery_pct", "load_pct", "latency_ms"]))[0][1]:.2f}"
def gc(seq):
    s = seq.upper(); return f"{100 * (s.count('G') + s.count('C')) / len(s):.1f}% GC over {len(s)} nt"
def run(q):
    trace, obs = [], []
    def act(thought, tool, arg, fn):
        r = fn(arg); trace.append((thought, f"{tool}({arg})", r)); obs.append(r); return r
    m = re.search(r"[\d.]+\s*[-+*/]\s*[\d.()+\-*/\s]+", q)
    if m: act("The question contains arithmetic.", "calculator", m.group().strip(), calc)
    d = re.search(r"\b[ACGTacgt]{8,}\b", q)
    if d: act("A DNA sequence is present.", "gc_content", d.group(), gc)
    t, v = re.search(r"temp\w*\D{0,3}([\d.]+)", q, re.I), re.search(r"vib\w*\D{0,3}([\d.]+)", q, re.I)
    if t and v: act("Telemetry given, so estimate fault risk.", "fault_risk", f"{t[1]},{v[1]}", lambda a: fault_risk(*map(float, a.split(","))))
    ans, hits = rag.answer(q)
    trace.append(("Look up supporting knowledge.", f"search_kb({q!r})", "; ".join(h[0] for h in hits))); obs.append(ans)
    return {"trace": trace, "answer": " | ".join(obs)}
if __name__ == "__main__":
    r = run(input("Task: "))
    for th, a, o in r["trace"]: print(f"Thought: {th}\n Action: {a}\n Observation: {o}")
    print("Answer:", r["answer"])
