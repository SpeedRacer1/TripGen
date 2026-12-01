---
name: weekly-brief
description: "Compile TripGen's weekly CEO brief from GitHub PRs/Issues and Gmail TripGen-Beta, update the Weekly Scorecard Sheet, and batch <=5 CEO approvals."
---

# Weekly CEO Brief Playbook

1. Pull the last 7 days of merged PRs, open `priority:p0`/`priority:p1` Issues, and `status:needs-ceo-approval` items via `gh`.
2. Pull unread `TripGen-Beta` feedback threads via `gmail readonly` (never send emails).
3. Update the single-tab `TripGen — Weekly Scorecard` Google Sheet with current milestone/KPI status.
4. Draft a 1-page Weekly Brief in the `TripGen HQ` Google Drive folder containing:
   - Scorecard highlights (RAG status)
   - Top beta feedback themes
   - Proposed Top 3 priorities for next week
   - Batch approval queue (`<= 5` items, each with a 3-line summary + recommended option)
