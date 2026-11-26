# limitwatch.py RUN_DIR... (from Riverheart's ~/ai-runs/riverheart/tools/limitwatch.py, 2026-11-24): exits when a workflow agent in one of these run folders hits a Claude
# usage limit (or a journal records a failure), so the lead can move the work to wfrun.mjs.
# Only lines written after it starts count. Gives up after 4 hours.
import json, os, pathlib, re, sys, time
POLL = float(os.environ.get('LIMITWATCH_POLL_S', '30'))
LIMIT = re.compile(r"(hit your|reached your|limit reached|usage limit|out of .{0,20}usage)", re.I)
dirs = [pathlib.Path(d) for d in sys.argv[1:]]
seen = {}
def files():
    for d in dirs:
        yield from d.glob("agent-*.jsonl")
        yield d / "journal.jsonl"
for f in files():
    seen[f] = f.stat().st_size if f.exists() else 0
start = time.time()
while time.time() - start < 4 * 3600:
    for f in list(files()):
        if not f.exists():
            continue
        size = f.stat().st_size
        old = seen.get(f, 0)
        if size <= old:
            continue
        with open(f, "rb") as fh:
            fh.seek(old)
            chunk = fh.read().decode("utf-8", "replace")
        seen[f] = size
        for line in chunk.splitlines():
            try:
                d = json.loads(line)
            except Exception:
                continue
            if f.name == "journal.jsonl":
                if d.get("type") == "failed":
                    print(f"FAILED in {f.parent.name}: {d.get('label') or d.get('key')}")
                    sys.exit(0)
                continue
            if d.get("type") not in ("assistant", "system"):
                continue
            msg = d.get("message") or {}
            content = msg.get("content") if isinstance(msg, dict) else None
            texts = []
            if isinstance(content, str):
                texts.append(content)
            elif isinstance(content, list):
                texts += [c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text"]
            if isinstance(d.get("content"), str):
                texts.append(d["content"])
            for t in texts:
                if LIMIT.search(t) and (d.get("isApiErrorMessage") or len(t) < 400):
                    print(f"LIMIT in {f.parent.name}/{f.name}: {t[:300]}")
                    sys.exit(0)
    time.sleep(POLL)
print("no limit seen in 4 hours")
