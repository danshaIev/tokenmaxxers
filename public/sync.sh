#!/usr/bin/env bash
# tokenmaxxers.dev local usage collector.
#
# PRIVACY: this reads ONLY counts/categories from your local agentic-coding tools
# (token totals, message/session/tool-call counts, model names, hour/day buckets,
# line-acceptance numbers, and file EXTENSIONS for the per-tool language mix). It
# never reads or uploads prompt text, code, file contents, file paths, file names,
# or project names. All SQLite
# access is read-only (immutable). It NEVER reads or transmits a full-scope GitHub
# token: identity is proven with a read:user OAuth device-flow token (or, as a
# fallback, just your username derived locally via gh).
set -euo pipefail

API_BASE="${TOKENMAXXERS_API:-https://tokenmaxxers.dev}"
if [[ -n "${TOKENMAXXERS_API:-}" && "$TOKENMAXXERS_API" != "https://tokenmaxxers.dev" ]]; then
  echo "warning: TOKENMAXXERS_API override reroutes the GitHub OAuth flow and your upload to ${API_BASE}" >&2
fi
DRY_RUN=false
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    -h | --help)
      echo "usage: sync.sh [--dry-run]"
      exit 0
      ;;
  esac
done

command -v python3 >/dev/null 2>&1 || {
  echo "python3 is required" >&2
  exit 1
}

# ANSI styling — only when stderr is a real terminal, so piping `| bash` to a
# file or another process stays free of escape codes.
if [ -t 2 ]; then
  C_RESET=$'\033[0m'; C_DIM=$'\033[2m'; C_BOLD=$'\033[1m'
  C_AMBER=$'\033[38;5;214m'; C_GREEN=$'\033[38;5;42m'; C_RED=$'\033[38;5;203m'
else
  C_RESET=''; C_DIM=''; C_BOLD=''; C_AMBER=''; C_GREEN=''; C_RED=''
fi

echo "${C_DIM}collecting usage from claude / codex / cursor (read-only)…${C_RESET}" >&2

# ---------------------------------------------------------------------------
# 1. COLLECT — emit one UnifiedUsage (schemaVersion 2) JSON object on stdout.
#    Each tool degrades gracefully if its data is absent.
# ---------------------------------------------------------------------------
PAYLOAD=$(python3 - <<'PY'
import json, os, glob, re, subprocess
from datetime import datetime, timezone

HOME = os.path.expanduser("~")
TODAY = datetime.now().astimezone().strftime("%Y-%m-%d")

def parse_dt(s):
    """Return (YYYY-MM-DD, local_hour) for an ISO timestamp, or None."""
    if not isinstance(s, str) or len(s) < 10:
        return None
    try:
        t = s.strip()
        if t.endswith("Z"):
            t = t[:-1] + "+00:00"
        dt = datetime.fromisoformat(t)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt = dt.astimezone()
        return (dt.strftime("%Y-%m-%d"), dt.hour)
    except Exception:
        try:
            return (s[:10], int(s[11:13]))
        except Exception:
            return None

def new_model():
    return {"input": 0, "output": 0, "cacheRead": 0, "cacheCreation": 0, "reasoning": 0, "messages": 0}

def ext_only(path):
    """PRIVACY: reduce a file path to ONLY its lowercased extension (no leading
    dot, max 20 chars), or "". The path, file name, directory, project name and
    file contents are read transiently and immediately discarded — only the bare
    extension (e.g. "ts", "py") is ever returned or stored."""
    try:
        return os.path.splitext(os.path.basename(path))[1].lstrip(".").lower()[:20]
    except Exception:
        return ""

def collect_strings(obj, out, depth=0):
    """Flatten nested str/list/dict values into a bounded list of strings."""
    if depth > 6 or len(out) > 5000:
        return
    if isinstance(obj, str):
        out.append(obj)
    elif isinstance(obj, list):
        for it in obj:
            collect_strings(it, out, depth + 1)
    elif isinstance(obj, dict):
        for v in obj.values():
            collect_strings(v, out, depth + 1)

claude = codex = cursor = None
claude_daily, claude_hours = {}, {}
codex_daily, codex_hours = {}, {}
cursor_daily = {}

# ---- Claude Code: stream every transcript line, accumulate usage only ----
try:
    proj_dir = os.path.join(HOME, ".claude", "projects")
    files = glob.glob(os.path.join(proj_dir, "**", "*.jsonl"), recursive=True)
    if files:
        models, sessions, projects = {}, set(), set()
        claude_ext = {}  # file-extension -> edit count (language mix; extension ONLY)
        tool_calls = messages = 0
        for fp in files:
            projects.add(os.path.basename(os.path.dirname(fp)))  # counted only, name never stored
            try:
                with open(fp, "r", errors="ignore") as f:
                    for line in f:
                        # cheap prefilter so we json-parse only assistant usage lines
                        if '"usage"' not in line or '"assistant"' not in line:
                            continue
                        try:
                            o = json.loads(line)
                        except Exception:
                            continue
                        if o.get("type") != "assistant":
                            continue
                        msg = o.get("message") or {}
                        usage = msg.get("usage")
                        if not isinstance(usage, dict):
                            continue
                        model = msg.get("model") or "unknown"
                        if model == "<synthetic>":
                            continue
                        inp = usage.get("input_tokens", 0) or 0
                        out = usage.get("output_tokens", 0) or 0
                        cc = usage.get("cache_creation_input_tokens", 0) or 0
                        cr = usage.get("cache_read_input_tokens", 0) or 0
                        m = models.setdefault(model, new_model())
                        m["input"] += inp; m["output"] += out
                        m["cacheCreation"] += cc; m["cacheRead"] += cr
                        m["messages"] += 1
                        messages += 1
                        # tool-call count only (never reads tool input/text)
                        n_tools = 0
                        content = msg.get("content")
                        if isinstance(content, list):
                            for c in content:
                                if isinstance(c, dict) and c.get("type") == "tool_use":
                                    n_tools += 1
                                    # For file-editing tools, take ONLY the file
                                    # EXTENSION (e.g. "ts") for the language mix —
                                    # never the path, file name, directory, or contents.
                                    if c.get("name") in ("Edit", "Write", "MultiEdit", "NotebookEdit", "Create"):
                                        ti = c.get("input")
                                        if isinstance(ti, dict):
                                            fpath = ti.get("file_path") or ti.get("notebook_path") or ti.get("path")
                                            if isinstance(fpath, str):
                                                ext = ext_only(fpath)  # extension ONLY
                                                if ext:
                                                    claude_ext[ext] = claude_ext.get(ext, 0) + 1
                        tool_calls += n_tools
                        sid = o.get("sessionId")
                        if sid:
                            sessions.add(sid)
                        pd = parse_dt(o.get("timestamp"))
                        if pd:
                            ds, hh = pd
                            claude_hours[str(hh)] = claude_hours.get(str(hh), 0) + 1
                            d = claude_daily.setdefault(ds, {"tokens": 0, "messages": 0, "toolCalls": 0, "sessions": set()})
                            d["tokens"] += inp + out + cc + cr
                            d["messages"] += 1
                            d["toolCalls"] += n_tools
                            if sid:
                                d["sessions"].add(sid)
            except Exception:
                continue
        if models:
            ci = sum(m["input"] for m in models.values())
            co = sum(m["output"] for m in models.values())
            ccr = sum(m["cacheRead"] for m in models.values())
            ccc = sum(m["cacheCreation"] for m in models.values())
            claude = {
                "totalTokens": ci + co + ccr + ccc,
                "input": ci, "output": co, "cacheRead": ccr, "cacheCreation": ccc,
                "messages": messages, "sessions": len(sessions),
                "toolCalls": tool_calls, "projectCount": len(projects),
                "models": models, "byExt": claude_ext,
            }
            cdates = sorted(claude_daily.keys())
            if cdates:
                claude["firstDate"] = cdates[0]
                claude["lastDate"] = cdates[-1]
            # collapse per-day session sets to counts for the merged series
            claude_daily = {
                ds: {"tokens": v["tokens"], "messages": v["messages"],
                     "toolCalls": v["toolCalls"], "sessions": len(v["sessions"])}
                for ds, v in claude_daily.items()
            }
except Exception:
    pass

# ---- Codex: parse rollout token_count / function_call / agent_message events ----
try:
    files = glob.glob(os.path.join(HOME, ".codex", "sessions", "**", "rollout-*.jsonl"), recursive=True)
    if files:
        models = {}
        codex_ext = {}  # file-extension -> apply_patch count (language mix; extension ONLY)
        sessions = tool_calls = 0
        in_sum = out_sum = reason_sum = cached_sum = 0
        for fp in files:
            had_data = False
            file_date = None
            cur_model = "unknown"
            try:
                with open(fp, "r", errors="ignore") as f:
                    for line in f:
                        if ('"token_count"' not in line and '"function_call"' not in line
                                and '"agent_message"' not in line and '"model"' not in line):
                            continue
                        try:
                            o = json.loads(line)
                        except Exception:
                            continue
                        p = o.get("payload")
                        if not isinstance(p, dict):
                            continue
                        if p.get("model"):
                            cur_model = p.get("model")
                        ptype = p.get("type")
                        pd = parse_dt(o.get("timestamp"))
                        ds = pd[0] if pd else None
                        hh = pd[1] if pd else None
                        if ds and file_date is None:
                            file_date = ds
                        if ptype == "token_count":
                            info = p.get("info") or {}
                            ltu = info.get("last_token_usage")
                            if not isinstance(ltu, dict):
                                continue
                            di = ltu.get("input_tokens", 0) or 0
                            dca = ltu.get("cached_input_tokens", 0) or 0
                            do = ltu.get("output_tokens", 0) or 0
                            dr = ltu.get("reasoning_output_tokens", 0) or 0
                            # reasoning is a subset of output_tokens; report disjoint output
                            do_disjoint = do - dr if do >= dr else 0
                            m = models.setdefault(cur_model, new_model())
                            m["input"] += di
                            m["cacheRead"] += dca
                            m["output"] += do_disjoint
                            m["reasoning"] += dr
                            in_sum += di; cached_sum += dca
                            out_sum += do_disjoint; reason_sum += dr
                            had_data = True
                            if ds:
                                codex_hours[str(hh)] = codex_hours.get(str(hh), 0) + 1
                                d = codex_daily.setdefault(ds, {"tokens": 0, "messages": 0, "toolCalls": 0, "sessions": 0})
                                d["tokens"] += di + do  # actual billed delta (input + output)
                        elif ptype == "function_call":
                            tool_calls += 1
                            if ds:
                                d = codex_daily.setdefault(ds, {"tokens": 0, "messages": 0, "toolCalls": 0, "sessions": 0})
                                d["toolCalls"] += 1
                            # Best-effort language mix: pull ONLY file EXTENSIONS from
                            # apply_patch headers ("*** Add/Update/Delete File: <path>").
                            # The path is read transiently and immediately reduced to its
                            # extension via ext_only() — a path/file name/contents is NEVER
                            # placed into the payload. try/except so a schema mismatch in
                            # any Codex version can never break the run.
                            try:
                                raw = p.get("arguments")
                                if isinstance(raw, str):
                                    try:
                                        raw = json.loads(raw)
                                    except Exception:
                                        pass
                                strings = []
                                collect_strings(raw, strings)
                                for mm in re.finditer(r"\*\*\* (?:Add|Update|Delete) File: (.+)", "\n".join(strings)):
                                    ex = ext_only(mm.group(1).strip())  # extension ONLY
                                    if ex:
                                        codex_ext[ex] = codex_ext.get(ex, 0) + 1
                            except Exception:
                                pass
                        elif ptype == "agent_message":
                            m = models.setdefault(cur_model, new_model())
                            m["messages"] += 1
                            if ds:
                                d = codex_daily.setdefault(ds, {"tokens": 0, "messages": 0, "toolCalls": 0, "sessions": 0})
                                d["messages"] += 1
            except Exception:
                continue
            if had_data:
                sessions += 1
                if file_date:
                    d = codex_daily.setdefault(file_date, {"tokens": 0, "messages": 0, "toolCalls": 0, "sessions": 0})
                    d["sessions"] += 1
        if models:
            codex = {
                "totalTokens": in_sum + out_sum + reason_sum,
                "input": in_sum, "output": out_sum, "reasoning": reason_sum,
                "cachedInput": cached_sum,
                "sessions": sessions, "toolCalls": tool_calls,
                "models": models,
            }
            if codex_ext:
                codex["byExt"] = codex_ext  # language mix — extensions only, when present
            xdates = sorted(codex_daily.keys())
            if xdates:
                codex["firstDate"] = xdates[0]
                codex["lastDate"] = xdates[-1]
except Exception:
    pass

# ---- Cursor: read-only SQLite (line-acceptance + ai-code-block extension mix) ----
def sqlite_rows(dbpath, query):
    if not os.path.exists(dbpath):
        return []
    uri = "file:" + dbpath + "?immutable=1"  # immutable => never writes the DB
    try:
        out = subprocess.run(["sqlite3", uri, query], capture_output=True, text=True, timeout=30)
        if out.returncode != 0:
            return []
        return [r for r in out.stdout.splitlines() if r != ""]
    except Exception:
        return []

try:
    state_db = os.path.join(HOME, "Library", "Application Support", "Cursor",
                            "User", "globalStorage", "state.vscdb")
    track_db = os.path.join(HOME, ".cursor", "ai-tracking", "ai-code-tracking.db")

    lines_sugg = lines_acc = tab_acc = comp_acc = 0
    for r in sqlite_rows(state_db, "SELECT value FROM ItemTable WHERE key LIKE 'aiCodeTracking.dailyStats.v1.%';"):
        try:
            v = json.loads(r)
        except Exception:
            continue
        ts = v.get("tabSuggestedLines", 0) or 0
        ta = v.get("tabAcceptedLines", 0) or 0
        cs = v.get("composerSuggestedLines", 0) or 0
        ca = v.get("composerAcceptedLines", 0) or 0
        lines_sugg += ts + cs
        lines_acc += ta + ca
        tab_acc += ta
        comp_acc += ca
        dt = v.get("date")
        if dt:
            cursor_daily[dt] = cursor_daily.get(dt, 0) + ta + ca

    byext, ai_blocks = {}, 0
    for r in sqlite_rows(track_db, "SELECT fileExtension||char(9)||count(*) FROM ai_code_hashes GROUP BY fileExtension;"):
        parts = r.rsplit("\t", 1)
        if len(parts) != 2:
            continue
        ext, cnt = parts[0], parts[1]
        try:
            cnt = int(cnt)
        except Exception:
            continue
        ext = (ext or "none")[:20]  # extension only — language mix, not a path
        byext[ext] = byext.get(ext, 0) + cnt
        ai_blocks += cnt

    cur_first = cur_last = None
    mm = sqlite_rows(track_db, "SELECT min(timestamp)||char(9)||max(timestamp) FROM ai_code_hashes;")
    if mm:
        pr = mm[0].split("\t")
        if len(pr) == 2 and pr[0] and pr[1]:
            try:
                cur_first = datetime.fromtimestamp(int(pr[0]) / 1000).astimezone().strftime("%Y-%m-%d")
                cur_last = datetime.fromtimestamp(int(pr[1]) / 1000).astimezone().strftime("%Y-%m-%d")
            except Exception:
                pass

    if lines_sugg or lines_acc or ai_blocks or byext:
        cursor = {
            "linesSuggested": lines_sugg, "linesAccepted": lines_acc,
            "tabAccepted": tab_acc, "composerAccepted": comp_acc,
            "aiCodeBlocks": ai_blocks, "byExt": byext,
        }
        if cur_first:
            cursor["firstDate"] = cur_first
        if cur_last:
            cursor["lastDate"] = cur_last
except Exception:
    pass

# ---- Merge into UnifiedUsage ----
tools, toolsPresent = {}, []
if claude:
    tools["claude"] = claude; toolsPresent.append("claude")
if codex:
    tools["codex"] = codex; toolsPresent.append("codex")
if cursor:
    tools["cursor"] = cursor; toolsPresent.append("cursor")

hourCounts = {}
for src in (claude_hours, codex_hours):
    for k, v in src.items():
        hourCounts[k] = hourCounts.get(k, 0) + v

all_dates = set(claude_daily) | set(codex_daily) | set(cursor_daily)
daily_list = []
for ds in sorted(all_dates):
    c = claude_daily.get(ds) or {}
    x = codex_daily.get(ds) or {}
    u = cursor_daily.get(ds, 0)
    daily_list.append({
        "date": ds,
        "tokens": c.get("tokens", 0) + x.get("tokens", 0),
        "messages": c.get("messages", 0) + x.get("messages", 0),
        "sessions": c.get("sessions", 0) + x.get("sessions", 0),
        "toolCalls": c.get("toolCalls", 0) + x.get("toolCalls", 0),
        "linesAccepted": u,
    })
daily_list = daily_list[-90:]  # trim to last 90 days

def msum(m):
    return m["input"] + m["output"] + m["cacheRead"] + m["cacheCreation"] + m["reasoning"]

top, topv = None, 0
combined = list((claude["models"].items() if claude else [])) + list((codex["models"].items() if codex else []))
for name, m in combined:
    s = msum(m)
    if s > topv:
        topv, top = s, name
topModel = top.replace("claude-", "")[:30] if top else None

ct = claude["totalTokens"] if claude else 0
xt = codex["totalTokens"] if codex else 0
codex_noncached = max(0, (codex["input"] if codex else 0) - (codex["cachedInput"] if codex else 0))
totals = {
    "tokens": ct + xt,
    "input": (claude["input"] if claude else 0) + codex_noncached,
    "output": (claude["output"] if claude else 0) + (codex["output"] if codex else 0) + (codex["reasoning"] if codex else 0),
    "cacheRead": (claude["cacheRead"] if claude else 0) + (codex["cachedInput"] if codex else 0),
    "cacheCreation": (claude["cacheCreation"] if claude else 0),
    "messages": (claude["messages"] if claude else 0) + sum(m["messages"] for m in (codex["models"].values() if codex else [])),
    "sessions": (claude["sessions"] if claude else 0) + (codex["sessions"] if codex else 0),
    "toolCalls": (claude["toolCalls"] if claude else 0) + (codex["toolCalls"] if codex else 0),
    "linesAccepted": (cursor["linesAccepted"] if cursor else 0),
}

first_candidates = []
try:
    sc = os.path.join(HOME, ".claude", "stats-cache.json")
    if os.path.exists(sc):
        with open(sc) as f:
            scd = json.load(f)
        fsd = scd.get("firstSessionDate")
        if isinstance(fsd, str) and len(fsd) >= 10:
            first_candidates.append(fsd[:10])
except Exception:
    pass
for t in (claude, codex, cursor):
    if t and t.get("firstDate"):
        first_candidates.append(t["firstDate"])
firstSessionDate = min(first_candidates) if first_candidates else None

payload = {
    "schemaVersion": 2,
    "tools": tools,
    "totals": totals,
    "hourCounts": hourCounts,
    "dailyActivity": daily_list,
    "toolsPresent": toolsPresent,
    "lastComputedDate": TODAY,
}
if topModel:
    payload["topModel"] = topModel
if firstSessionDate:
    payload["firstSessionDate"] = firstSessionDate

print(json.dumps(payload, separators=(",", ":")))
PY
)

# ---- summary + guard ----
NTOOLS=$(printf '%s' "$PAYLOAD" | python3 -c 'import json,sys; print(len(json.load(sys.stdin).get("toolsPresent",[])))')
printf '%s' "$PAYLOAD" | python3 -c '
import json,sys
d=json.load(sys.stdin); t=d.get("totals",{})
tty=sys.stderr.isatty()
def s(code): return code if tty else ""
R=s("\033[0m"); B=s("\033[1m"); D=s("\033[2m"); A=s("\033[38;5;214m")
def fmt(n):
    for u,x in ((1e9,"B"),(1e6,"M"),(1e3,"K")):
        if n>=u: return "%.1f%s"%(n/u,x)
    return str(n)
tools=", ".join(d.get("toolsPresent",[])) or "none"
print("  %stools%s      %s%s%s"%(D,R,A,tools,R))
print("  %stokens%s     %s%s%s"%(D,R,B+A,fmt(t.get("tokens",0)),R))
print("  %ssessions%s %s%s%s   %smessages%s %s%s%s   %stool calls%s %s%s%s"%(D,R,B,format(t.get("sessions",0),","),R,D,R,B,format(t.get("messages",0),","),R,D,R,B,format(t.get("toolCalls",0),","),R))
la=t.get("linesAccepted",0)
if la: print("  %slines accepted%s %s%s%s"%(D,R,B,format(la,","),R))
m=d.get("topModel")
if m: print("  %stop model%s  %s%s%s"%(D,R,A,m,R))
' >&2

if [[ "${NTOOLS:-0}" == "0" ]]; then
  echo "no usage data found for claude, codex, or cursor — nothing to sync" >&2
  exit 1
fi

if $DRY_RUN; then
  echo "(dry run — nothing uploaded)" >&2
  exit 0
fi

# ---------------------------------------------------------------------------
# 2. IDENTITY — prove WHO without ever sending a code/push-capable token.
# ---------------------------------------------------------------------------
echo "${C_DIM}resolving identity…${C_RESET}" >&2
CLIENT_ID=$(curl -fsS --max-time 15 "${API_BASE}/api/config" 2>/dev/null \
  | python3 -c 'import json,sys
try: print(json.load(sys.stdin).get("githubOauthClientId") or "")
except Exception: print("")' || true)

if [[ -n "$CLIENT_ID" ]]; then
  # GitHub OAuth device flow, scope read:user only. This token cannot read code,
  # push, or delete — it only proves identity.
  TOKEN=$(python3 - "$CLIENT_ID" <<'PY'
import json, sys, time, urllib.request, urllib.parse, subprocess, shutil

CLIENT_ID = sys.argv[1]

def post(url, data):
    body = urllib.parse.urlencode(data).encode()
    req = urllib.request.Request(url, data=body,
        headers={"Accept": "application/json", "User-Agent": "tokenmaxxers-sync"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())

def log(*a):
    print(*a, file=sys.stderr)

_TTY = sys.stderr.isatty()
def col(code): return code if _TTY else ""
R = col("\033[0m"); B = col("\033[1m"); DIM = col("\033[2m"); UL = col("\033[4m")
AMBER = col("\033[38;5;214m"); GREEN = col("\033[38;5;42m"); CYAN = col("\033[38;5;39m")

def copy_to_clipboard(text):
    # Best-effort copy. Output suppressed so nothing pollutes the captured token.
    for cmd in (["pbcopy"], ["wl-copy"], ["xclip", "-selection", "clipboard"], ["clip"]):
        if shutil.which(cmd[0]):
            try:
                subprocess.run(cmd, input=text.encode(), check=True,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return True
            except Exception:
                pass
    return False

def open_browser(url):
    # This runs inside $(...), so any stray child stdout would corrupt the token
    # — spawn the OS opener with stdout/stderr sent to /dev/null. macOS/Linux/WSL.
    for cmd in (["open"], ["xdg-open"], ["wslview"]):
        if shutil.which(cmd[0]):
            try:
                subprocess.Popen(cmd + [url],
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return True
            except Exception:
                pass
    return False

def tty_available():
    try:
        open("/dev/tty").close()
        return True
    except Exception:
        return False

def wait_for_enter():
    # stdin is the piped script under `curl | bash`, so read the keypress from
    # the controlling terminal directly.
    try:
        with open("/dev/tty") as tty:
            tty.readline()
    except Exception:
        pass

try:
    dc = post("https://github.com/login/device/code", {"client_id": CLIENT_ID, "scope": "read:user"})
except Exception as e:
    log("device-code request failed:", e); sys.exit(1)

device_code = dc.get("device_code")
user_code = dc.get("user_code")
verification_uri = dc.get("verification_uri", "https://github.com/login/device")
interval = int(dc.get("interval", 5) or 5)
expires_in = int(dc.get("expires_in", 900) or 900)
if not device_code or not user_code:
    log("unexpected device-code response"); sys.exit(1)

copied = copy_to_clipboard(user_code)
log("")
log(f"  {B}GitHub sign-in{R}  {DIM}read-only identity — can't read your code, push, or delete{R}")
log("")
log(f"      {DIM}code{R}   {B}{AMBER}{user_code}{R}" + (f"   {GREEN}✓ copied to clipboard{R}" if copied else ""))
log("")
if tty_available():
    log(f"  {B}Press Enter{R} to open GitHub in your browser" + (", then paste the code" if copied else "") + " …")
    wait_for_enter()
    if open_browser(verification_uri):
        action = "paste the code" if copied else "enter the code"
        log(f"  {DIM}opened{R} {UL}{CYAN}{verification_uri}{R} {DIM}—{R} {action} and click {B}Authorize{R}")
    else:
        log(f"  open {UL}{CYAN}{verification_uri}{R} and enter the code above")
else:
    log(f"  open {UL}{CYAN}{verification_uri}{R} and enter the code above")
log("")
log(f"  {DIM}waiting for authorization…{R}")

deadline = time.time() + expires_in
while time.time() < deadline:
    time.sleep(interval)
    try:
        tok = post("https://github.com/login/oauth/access_token", {
            "client_id": CLIENT_ID,
            "device_code": device_code,
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
        })
    except Exception as e:
        log("poll error:", e); continue
    if tok.get("access_token"):
        print(tok["access_token"])  # ONLY the token reaches stdout
        sys.exit(0)
    err = tok.get("error")
    if err == "authorization_pending":
        continue
    if err == "slow_down":
        interval = int(tok.get("interval", interval + 5) or interval + 5)
        continue
    if err == "expired_token":
        log("code expired — re-run sync"); sys.exit(1)
    if err == "access_denied":
        log("authorization denied"); sys.exit(1)
    log("oauth error:", err or tok); sys.exit(1)
log("timed out waiting for authorization"); sys.exit(1)
PY
)
  # Feed the bearer header via stdin (-H @-) so the token is never visible in the
  # process list (ps), unlike passing it on curl's argv.
  RESPONSE=$(printf 'Authorization: Bearer %s' "$TOKEN" | curl -sS -X POST "${API_BASE}/api/sync" \
    -H @- \
    -H "Content-Type: application/json" \
    --data-binary "$PAYLOAD")
else
  # Fallback: no OAuth app configured server-side. Derive the handle locally with
  # the user's existing gh login (transmits NOTHING but the resolved username).
  # NEVER `gh auth token` — we do not want their full-scope token anywhere.
  echo "${C_DIM}no OAuth client configured; deriving username locally via gh (no token sent)${C_RESET}" >&2
  command -v gh >/dev/null 2>&1 || {
    echo "${C_RED}gh is not installed and no OAuth client is configured${C_RESET}" >&2
    exit 1
  }
  LOGIN=$(gh api user --jq .login 2>/dev/null) || {
    echo "${C_RED}gh is not logged in — run: gh auth login${C_RESET}" >&2
    exit 1
  }
  [[ -n "$LOGIN" ]] || {
    echo "${C_RED}could not determine GitHub username${C_RESET}" >&2
    exit 1
  }
  RESPONSE=$(curl -sS -X POST "${API_BASE}/api/sync" \
    -H "X-Github-Username: ${LOGIN}" \
    -H "Content-Type: application/json" \
    --data-binary "$PAYLOAD")
fi

# ---------------------------------------------------------------------------
# 3. Report rank / profile / share text.
# ---------------------------------------------------------------------------
printf '%s' "$RESPONSE" | python3 -c '
import json,sys
tty=sys.stdout.isatty()
def s(code): return code if tty else ""
R=s("\033[0m"); B=s("\033[1m"); D=s("\033[2m"); UL=s("\033[4m")
A=s("\033[38;5;214m"); GREEN=s("\033[38;5;42m"); CYAN=s("\033[38;5;39m"); ORANGE=s("\033[38;5;208m")
try:
    d=json.load(sys.stdin)
except Exception:
    print("unexpected server response", file=sys.stderr); sys.exit(1)
if d.get("error"):
    print("sync failed: "+str(d.get("error")), file=sys.stderr); sys.exit(1)
vl=(GREEN+"verified"+R) if d.get("verified") else (ORANGE+"unverified"+R)
print("")
print("  %ssynced%s  rank %s#%s%s of %s   (%s)"%(B+GREEN,R,B+A,d.get("rank"),R,d.get("totalOnBoard"),vl))
if d.get("profileUrl"):
    print("  %sprofile%s  %s%s%s"%(D,R,UL+CYAN,d.get("profileUrl"),R))
st=d.get("shareText")
if st:
    print("")
    print("  %s%s%s"%(A,st,R))
'
