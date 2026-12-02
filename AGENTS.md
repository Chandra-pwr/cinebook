# CineBook Workspace Rules

## Automatic Error-Based Learning (`docs/error-based-learning.md`)

`docs/error-based-learning.md` is git-ignored so every developer/cloner maintains their own local log instead of inheriting someone else's history.

Whenever an error occurs during work in this repository (either a failed `run_command` / build / test / lint step OR an error pasted by the user) and you diagnose and solve it:

1. If `docs/error-based-learning.md` does **not** exist yet (e.g., on a fresh clone), create it automatically by copying `docs/error-based-learning.template.md` to `docs/error-based-learning.md`.
2. **Automatically append** a concise entry to `docs/error-based-learning.md` inside the `<!-- AUTO-LOGGED-ERRORS-START -->` section before finishing the task (do not ask for permission first; skip only if an identical error entry already exists).
3. Use this exact format for each new entry:
   ```markdown
   ### [YYYY-MM-DD] <Short Error Title>
   - **Where:** <service / tool / file path>
   - **Error:** `<exact error message or command failure>`
   - **Root Cause:** <1-2 line explanation of why it failed>
   - **Solution:** <exact fix applied or command run>
   ```
4. Never log secrets, passwords, tokens, or real AWS account IDs in `docs/error-based-learning.md`, and never force-add `docs/error-based-learning.md` to Git.
5. If `docs/.pending-errors.log` exists and contains the error that was just resolved, remove the resolved line from `docs/.pending-errors.log`.

## Repository Guardrails

- Never hardcode AWS Account IDs, passwords, or tokens in tracked files; use placeholders (`<ACCOUNT_ID>`, `<PASSWORD>`) or Secrets/env vars.
- Never run destructive infrastructure commands (`terraform apply`, `terraform destroy`, `kubectl delete`, `helm uninstall`, `docker system prune`, `rm -rf`) autonomously.
