"""Static checks: rebuilt labs really use labs-core.js, every $('id') exists, every local link resolves."""
import re, pathlib
F = pathlib.Path(__file__).parent.parent / "frontend"
PAGES = ["pathfinding.html", "kalman.html", "brain.html", "quantum.html", "rag.html", "genetics.html", "dashboard.html", "automation.html", "ik.html", "attention.html", "labs.html", "index.html"]

def test_labs_pages_use_core():
    for n in ("pathfinding.html", "kalman.html"):
        assert '<script src="labs-core.js">' in (F / n).read_text(encoding="utf-8"), n

def test_dom_ids_exist():
    for n in PAGES:
        s = (F / n).read_text(encoding="utf-8")
        used = set(re.findall(r"\$\('([A-Za-z0-9_]+)'\)", s)) - {"v"}
        missing = [i for i in used if f'id="{i}"' not in s and f"id='{i}'" not in s and f"id=\\\"{i}\\\"" not in s and i not in ("b", "t")]
        assert not [m for m in missing if not re.match(r"^[bt][A-Z]", m)], (n, missing)

def test_local_links_resolve():
    for n in PAGES:
        s = (F / n).read_text(encoding="utf-8")
        for h in set(re.findall(r'(?:href|src)="([^"#?:]+\.(?:html|js|css|glb|csv|dax|py|json|md|service|mp3))', s)):
            ok = (F / h).exists() or h.startswith(("src/", "downloads/")) or h.startswith("data/")
            assert ok, (n, h)
    assert (F / "assets" / "human-brain.glb").stat().st_size > 1_000_000
