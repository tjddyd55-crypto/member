# Bugbot review focus

This file does **not** control when Bugbot runs. Triggering is set in the Cursor dashboard (prefer "Run only when mentioned") and, as a fallback, in `.cursor/config/bugbot.yaml` (`oncePerPr`). Manual phrases are `cursor review` or `bugbot run`.

Keep reviews short and focused. Do not spend the review on typography, copy wording, or stylesheet-only nits.

Prioritize real defects in:

- Accounting totals, carry-over, and double-counting
- Schema/migrations (additive-only; no data rewrites)
- Membership access control and cross-group isolation
- Personal data exposure in logs, APIs, or public repos
- Authentication and session handling
- Payments and entitlement bypass
- SMS / messaging APIs and approved sender numbers

Verify findings against the diff before reporting. Skip issues that are style-only or already covered by existing tests when no behavioral bug remains.

See `docs/agent/DECISIONS.md` D-21 and `docs/agent/TEST_RESULTS.md` (Bugbot 기록).
