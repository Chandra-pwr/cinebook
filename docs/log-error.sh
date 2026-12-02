#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 4 ]]; then
  echo "Usage: $0 <where> <error> <root_cause> <solution>"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOC_FILE="${SCRIPT_DIR}/error-based-learning.md"
TEMPLATE_FILE="${SCRIPT_DIR}/error-based-learning.template.md"
TODAY="$(date +%Y-%m-%d)"

WHERE="$1"
ERROR_MSG="$2"
ROOT_CAUSE="$3"
SOLUTION="$4"

# On a fresh clone, initialize a brand-new local error-based-learning.md from template
if [[ ! -f "$DOC_FILE" ]]; then
  if [[ -f "$TEMPLATE_FILE" ]]; then
    cp "$TEMPLATE_FILE" "$DOC_FILE"
  else
    cat <<'EOF' > "$DOC_FILE"
# CineBook — Error-Based Learning & Troubleshooting Log

<!-- AUTO-LOGGED-ERRORS-START -->
<!-- AUTO-LOGGED-ERRORS-END -->
EOF
  fi
fi

python3 - "$DOC_FILE" "$TODAY" "$WHERE" "$ERROR_MSG" "$ROOT_CAUSE" "$SOLUTION" <<'EOF'
import sys

doc_path, today, where, err, cause, sol = sys.argv[1:7]
with open(doc_path, "r", encoding="utf-8") as f:
    content = f.read()

marker = "<!-- AUTO-LOGGED-ERRORS-END -->"
entry = (
    f"### [{today}] {where} Error\n"
    f"- **Where:** {where}\n"
    f"- **Error:** `{err}`\n"
    f"- **Root Cause:** {cause}\n"
    f"- **Solution:** {sol}\n\n"
)

if marker in content:
    updated = content.replace(marker, entry + marker, 1)
else:
    updated = content.rstrip() + "\n\n" + entry

with open(doc_path, "w", encoding="utf-8") as f:
    f.write(updated)
EOF

echo "Logged error + solution to ${DOC_FILE}"
