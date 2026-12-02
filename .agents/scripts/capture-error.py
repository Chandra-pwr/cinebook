#!/usr/bin/env python3
"""PostToolUse hook: records failed run_command calls into docs/.pending-errors.log."""
import json
import os
import sys
from datetime import datetime, timezone


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print("{}")
        return

    error = payload.get("error")
    if not error:
        print("{}")
        return

    tool_call = payload.get("toolCall") or {}
    args = tool_call.get("args") or {}
    cmd = str(args.get("CommandLine") or "").strip().replace("\n", " ")

    # Script runs with cwd = directory containing hooks.json (<repo>/.agents)
    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    log_path = os.path.join(repo_root, "docs", ".pending-errors.log")
    os.makedirs(os.path.dirname(log_path), exist_ok=True)

    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(log_path, "a", encoding="utf-8") as f:
        f.write(f"{ts} | cmd={cmd[:200]} | error={error}\n")

    print("{}")


if __name__ == "__main__":
    main()
