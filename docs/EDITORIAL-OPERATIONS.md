# Editorial Studio: running it

How to connect, run, check and undo the AI editorial workflow. The design and its rules are in
[ARCHITECTURE.md §4.9.2](../ARCHITECTURE.md). Current progress is not written here: `/admin/ai-editorial` shows it live
(queue, day, target, failed articles, projection). Never put tokens, task ids or draft text in this file.

## What runs where

| Part | Where | Can it publish? |
|---|---|---|
| Dashboard | `/admin/ai-editorial`, `/admin/content-quality`, `/admin/publish` | only `/admin/publish`, by an admin's own click |
| Queue and API | `bloggerspacebackend2`, MongoDB (`editorialsettings`, `editorialjobs`, `editorialruns`, `editorialevents`) | no |
| Scheduler | `editorialQueueTick`, every 10 minutes | no |
| Writer | a Claude cloud task on the owner's subscription | no |

Database change: the four collections above were added, `contentreviews` got an `editorial` part, and `blogrevisions` got the source
`AI_WORKER`. No existing field was changed or removed, so an older backend version still works with the same data.

## Presets

| Preset | Model, effort | Use it for |
|---|---|---|
| Economy | Haiku 5.5, low | sorting articles, simple grammar |
| **Balanced** (default) | Sonnet 5.6, medium | normal improvements |
| Advanced | Sonnet 5.6, high | technical articles with code |
| Premium | Opus 5.6, high | difficult reasoning, reviews. Uses the plan fastest |
| Custom | the owner's own cloud task | anything else |

Models that are billed to usage credits are blocked. API keys are refused.

## Connect it (once, by the owner)

1. claude.ai/code → new cloud environment with **Custom** network access. The Connection tab lists the allowed domains to copy.
2. Open the cloud task of the preset → Edit → choose that environment.
3. Same task → Trigger → API → generate a token. It is shown once.
4. `/admin/ai-editorial?tab=connection` → paste the address and the token of that preset.

A cloud task needs no repository and no connectors. Keep both empty.

## Pilot, then campaign

1. Add five articles by hand and start one run. Nothing else has to be switched on.
2. Read the drafts. Compare the plan usage on claude.ai before and after the run.
3. Set the daily target from that measurement, then press **Start**. The default is 15 days and an automatic target; the
   overview says honestly when the measured speed does not reach it.
4. **Pause** stops new runs, **Stop after this article** also ends the current one. Both keep all finished drafts.

When the plan limit is reached, the start is refused and the queue waits (30 minutes, then longer). It never buys usage.

## When something fails

| You see | Do |
|---|---|
| "The token is not valid any more" | generate a new token for that task and connect again |
| "The cloud task is switched off" | open the task on claude.ai and enable it |
| Run started, no article claimed | the environment blocks our backend address: check its domain list |
| Article "Failed" after three attempts | read the reason in Activity, change the note or the preset, press Retry |
| The dashboard cannot reach the API | `/admin/site-health` |

## Turn it off

Pause in the dashboard. To remove access completely: disconnect the presets, and delete the tokens on claude.ai.
Removing `EDITORIAL_TOKEN_KEY` from `server/.env` and deploying makes the stored tokens unreadable.

## Cost

One small scheduled function (within the free Cloud Scheduler jobs) and a few database reads every 10 minutes. The writer uses the
existing Claude subscription. There is no per-article cost.

## Roll back

- **Backend:** Cloud Run → `bloggerspacebackend2` → Revisions → send 100 % to the previous revision. Delete `editorialQueueTick` if
  the queue must stop completely.
- **Frontend:** Firebase console → App Hosting → `bloggerspace` → roll back to the previous build.
- **Published by mistake:** `/admin/publish` → Earlier publications → Undo. It restores the earlier text and status.
- **Drafts** need no rollback: they are separate versions and change nothing public.

## Design preview

The public redesign lives on the branch `redesign`. A second App Hosting backend, `bloggerspace-preview`, shows it behind a password. It is
deployed from local source (branch `redesign-preview`), never from `main`: read-only, no ads, no visit counting, `noindex`, no shared caching.
Release: merge `redesign` (not `redesign-preview`) into `main` after the owner approves it. Delete the preview backend afterwards.
