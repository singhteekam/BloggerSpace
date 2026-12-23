# Editorial Studio: running it

How to run, check and undo the AI editorial workflow. The design and its rules are in
[ARCHITECTURE.md §4.9.2](../ARCHITECTURE.md). Current progress is not written here: `/admin/ai-editorial` shows it live.
Never put tokens, task ids or draft text in this file.

## The nine sections (`/admin/ai-editorial?tab=…`)

| Section | `tab` | What it is for |
|---|---|---|
| Overview | `overview` | live run, Run now, campaign, what needs the owner |
| Work Queue | `queue` | waiting, processing, failed and finished jobs; run, order, preset, cancel |
| Blog Library | `library` | all blogs, search, filters, bulk actions (the old `/admin/content-quality` leads here) |
| Review Center | `review` | read a draft, compare, approve, send back, next |
| Publishing Planner | `planner` | lock, calendar, plan generator, publish now, undo (the old `/admin/publish` leads here) |
| Analytics | `analytics` | measured figures only |
| Activity | `activity` | runs with their log, events |
| Settings | `settings` | campaign length, hours, order, writing options |
| Connections | `connections` | cloud tasks, tests, allowed domains |

Everything works on a phone. On a phone the last four and the planner are under **More**.

## Run now, automation, campaign: three different things

- **Run now** takes up to ten blogs that already wait. It works while automation is off and never adds a blog.
- **Automation** starts the next run by itself (`editorialQueueTick`, every 10 minutes) while it is on and work is due.
- **Campaign** is the clock. It begins only when the owner presses *Start campaign* and confirms.

"Claude was started" is not "a blog is finished". The run card shows separately: started, contact made, blog in work, draft saved.

## What each person or part can do

| Part | Where | Can it publish? |
|---|---|---|
| Studio | `/admin/ai-editorial` | only an admin, only an approved draft, only while the lock is off |
| Queue and API | `bloggerspacebackend2`, MongoDB `editorial*`, `publishingslots` | no |
| Scheduler | `editorialQueueTick` | only entries of a confirmed plan, with the lock off **and** publishing automation on |
| Writer | a Claude cloud task on the owner's subscription | no |

## Presets

| Preset | Model, effort | Use it for |
|---|---|---|
| Economy | Haiku 5.5, low | sorting blogs, simple grammar |
| **Balanced** (default) | Sonnet 5.6, medium | normal improvements |
| Advanced | Sonnet 5.6, high | technical blogs with code |
| Premium | Opus 5.6, high | difficult reasoning. Uses the plan fastest |
| Custom | the owner's own cloud task | anything else |

Models that are billed to usage credits are blocked. API keys are refused. Claude does not tell us how much of the plan is
left, so the studio shows no balance.

## Connect a preset (once, by the owner)

1. claude.ai/code → cloud environment with **Custom** network access. *Connections* lists the domains to copy.
2. Open the cloud task of the preset → Edit → choose that environment. No repository, no connectors.
3. Same task → Trigger → API → generate a token. It is shown once.
4. *Connections* → paste the address and the token → **Test connection**. The test starts Claude for a moment and touches no blog.

## Pilot, then campaign

1. Run five blogs by hand. Read the drafts. Compare the plan usage on claude.ai before and after.
2. Overview → **Start campaign…** → check days, blogs per day, preset → confirm. The default is 15 days, target calculated from what is left.
3. **Pause** stops new runs. **Stop after this blog** ends the current run too. Finished drafts are kept.

When the plan limit is reached, the start is refused and the queue waits (30 minutes, then longer). It never buys usage.

## Review and publish

1. Review Center → open a draft → read → checklist and a note → **Approve and next**. Approval publishes nothing.
2. Several at once: only drafts that were opened and marked as read, from the Blog Library.
3. Planner → **Generate publishing plan** → adjust → confirm. A plan can be made while the lock is on.
4. To let it go out: **Unlock…** (type UNLOCK), then switch publishing automation on. Both are off by default.
   An entry more than 12 hours late is not published any more; move it.
5. The lock also holds back member blogs, admin blogs and restored blogs. Corrections of public blogs, archiving and undo still work.

## When something fails

Every failed run shows its reason and the next step. Failed jobs keep their place; **Retry** starts them again.

| You see | Do |
|---|---|
| Claude started but could not reach the backend | allowed domains of the cloud environment, then Retry. A run without contact is closed after 10 minutes, or at once with **End run** |
| Plan limit reached | wait for the reset. Nothing was bought |
| The saved key is not valid | new token for that task, connect again |
| The cloud task is switched off | switch it on at claude.ai |
| Blog failed after three attempts | read the reason, change note or preset, Retry |
| The dashboard cannot reach the API | `/admin/site-health` |

## Turn it off

Pause automation. To remove access: disconnect the presets and delete the tokens on claude.ai.
Removing `EDITORIAL_TOKEN_KEY` from `server/.env` and deploying makes the stored tokens unreadable.

## Cost rules (Firebase and Google Cloud)

- The backend starts the cloud task and returns. No function waits while Claude writes; Claude calls back.
- One scheduler for queue and publishing. Never one per blog. An idle tick reads one settings document and logs nothing.
- Minimum instances stay 0 everywhere. No Cloud Tasks, Pub/Sub or extra service.
- Studio polling: every 30 seconds during a run, every 2 minutes while automation is on, otherwise none; none in a hidden tab.
- Lists come in pages without the text of the blogs. A text is loaded only when a blog is opened.
- Measured in December 2026: the site itself uses about 199,000 vCPU seconds a month, a little over the 180,000 free ones. 1,185
  blogs in a month add roughly 15,000 (worker calls, ticks, dashboard): under 1 USD. There is no per-blog cost and no paid AI service.

## Deploy and roll back

Backend first, then the frontend (push to `main`).

- **Backend:** `firebase deploy --only functions:bloggerspacebackend2,functions:editorialQueueTick`. Back: Cloud Run →
  `bloggerspacebackend2` → Revisions → 100 % to the previous revision.
- **Frontend:** Firebase console → App Hosting → `bloggerspace` → roll back to the previous build. Roll the frontend back first:
  an older studio works with the newer backend, not the other way round.
- **Published by mistake:** Planner → History → Undo. It restores the earlier text and status.
- **Drafts** need no rollback: they are separate versions and change nothing public.
- **Data:** collections are only added to. `publishingslots` is new, `editorialsettings` got `publishing`. An older backend ignores
  both, which also means that it does not know the lock.

`server/editorial/worker-prompt.md` holds the instructions of all four cloud tasks. After a change, update the tasks too; a deployment does not.

## Design preview

The public redesign lives on the branch `redesign`. A second App Hosting backend, `bloggerspace-preview`, shows it behind a password. It is
deployed from local source (branch `redesign-preview`), never from `main`: read-only, no ads, no visit counting, `noindex`, no shared caching.
Release: merge `redesign` (not `redesign-preview`) into `main` after the owner approves it. Delete the preview backend afterwards.
