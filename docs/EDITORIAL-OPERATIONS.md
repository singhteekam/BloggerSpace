# Editorial Studio: running it

How to run, check and undo the AI editorial workflow. The design and its rules are in
[ARCHITECTURE.md §4.9.2](../ARCHITECTURE.md). Current progress is not written here: `/admin/ai-editorial` shows it live.
Never put tokens, task ids or draft text in this file.

## The ten sections (`/admin/ai-editorial?tab=…`)

| Section | `tab` | What it is for |
|---|---|---|
| Overview | `overview` | live run, next start, run blogs, campaign, what needs the owner |
| Work Queue | `queue` | batches; waiting, processing, failed and finished jobs; run, order, preset, cancel |
| Blog Library | `library` | all blogs, search, filters, bulk actions (the old `/admin/content-quality` leads here) |
| New Blogs | `topics` | own topic, notes, search for ideas; shortlist, merge, dismiss, private draft |
| Review Center | `review` | open questions first, filter by subject and gap; read a draft, compare, approve, send back, next |
| Publishing Planner | `planner` | lock, calendar, plan generator, publish now, undo (the old `/admin/publish` leads here) |
| Analytics | `analytics` | measured figures only |
| Activity | `activity` | runs with their log, events |
| Settings | `settings` | campaign length, times, weekdays, daily limit, order, writing options, visuals |
| Connections | `connections` | cloud tasks, tests, allowed domains |

Everything works on a phone. On a phone the bar holds Overview, Queue, Blogs and Review; the others are under **More**.

## Batches and the campaign: two different things

- **A batch** is a fixed list of 1 to 50 blogs that the owner confirms once: *Run waiting* (adds none), *Improve next* (untouched archived
  blogs) or *Run selected*. The dialog shows the exact number, preset, cloud runs and what is left out. It works while the campaign is off.
- The first group of up to 5 starts at once. `editorialQueueTick` (every 10 minutes) starts each next group. Phone and laptop can be off.
- One cloud run at a time. Batches confirmed by hand go before the campaign. Pause, Resume, Cancel waiting and Retry are on the batch.
- **The campaign** is the clock. It begins only with *Start campaign* and a confirmation that shows the whole calendar.
  15, 30 or any number of days, start times (default 06:00, 10:00, 14:00, 18:00 Indian time), weekdays and a daily limit are settings.
- Each day's number is what is left divided by the days left, never above the limit: 1,185 in 30 days is 40 for 15 days, then 39.
  Manual work counts. A missed start time is not made up for on the same day. After the last start time of a day, day 1 is the next day.
- A failed blog is tried three times with growing pauses. When the plan limit refuses a start, everything waits; the preset never changes by itself.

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

1. Queue → **Run waiting** → 5. Read the drafts. Compare the plan usage on claude.ai before and after.
2. Overview → **Start campaign…** → check days, times, limit and the calendar → confirm. It is refused until a run of that preset has really improved a blog.
3. **Pause** stops new runs. **Stop after this blog** ends the current run too. Finished drafts are kept.

When the plan limit is reached, the start is refused and the queue waits (30 minutes, then longer). It never buys usage.

## New blogs

Every subject is welcome; being nontechnical is never a reason to leave a blog out. Older "off topic" holds are only marked for another look
(Overview → *Judge the subject again*). Nothing is restored by that.

1. **New Blogs** → *My own topic*, *From my notes* or *Discover ideas* (5 to 10 topics, one cloud run).
2. An idea shows the pages Claude read with the date, the nearest matches, the open question, what has to be checked and a possible picture.
   Without a web search it says **Web check pending**; add pages you trust. It is never called unique on the internet.
3. Shortlist → answer missing personal facts → **Create private draft**. The draft appears in the Review Center. It has no public page.

First-person experience comes only from the owner's notes. New blogs have the same daily limit as the campaign, counted apart.

## Pictures

*Visuals* is Automatic, None, Diagram, Table or Illustration. Claude sends data, not drawings; `server/utils/visuals.js` checks labels, order and
values against the text and draws a static picture with caption, source and a text version. A wrong optional picture is left out, a wrong
required one is reported. Routes are always marked as schematic. Photos come only from the owner, with rights confirmed.

## Review and publish

1. Review Center → open a draft → read → checklist and a note → **Approve and next**. Approval publishes nothing. It belongs to that exact
   text and its pictures: any later change needs a new approval and stops the planned entry.
2. Several at once: only drafts that were opened and marked as read, from the Blog Library.
3. Planner → **Generate publishing plan** → adjust → confirm. A plan can be made while the lock is on.
4. To let it go out: **Unlock…** (type UNLOCK), then switch publishing automation on. Both are off by default.
   One entry per check, never closer than the smallest gap. An entry that is more than 12 hours late, or came due while locked or switched
   off, is not published on its own any more; move it. Unlocking never releases a pile.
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
- Studio polling: every 30 seconds during a run, every 2 minutes while automation or a batch is on, otherwise none; none in a hidden tab.
- Lists come in pages without the text of the blogs. A text is loaded only when a blog is opened.
- Measured in December 2026: the site itself uses about 199,000 vCPU seconds a month, a little over the 180,000 free ones. 1,185
  blogs in a month add roughly 15,000 (worker calls, ticks, dashboard): under 1 USD. There is no per-blog cost and no paid AI service.
  Analytics shows the measured runs, times, retries and an estimate with its assumptions. What cannot be measured is called unknown.

## Deploy and roll back

Backend first, then the frontend (push to `main`).

- **Backend:** `firebase deploy --only functions:bloggerspacebackend2,functions:editorialQueueTick`. Back: Cloud Run →
  `bloggerspacebackend2` → Revisions → 100 % to the previous revision.
- **Frontend:** Firebase console → App Hosting → `bloggerspace` → roll back to the previous build. Roll the frontend back first:
  an older studio works with the newer backend, not the other way round.
- **Published by mistake:** Planner → History → Undo. It restores the earlier text and status.
- **Drafts** need no rollback: they are separate versions and change nothing public.
- **Data:** collections are only added to: `publishingslots`, `editorialbatches`, `topicideas`. A backend from before 24 December 2026 does not know
  the lock. One from before batches does not continue them: their jobs stay in the queue as ordinary waiting blogs.

The worker first decides whether a blog deserves the work. Near duplicates, texts that only repeat the documentation and texts that need the author's own
experience end early, without a draft: *Duplicate*, *Merge candidate*, *Not suitable* or *Needs author confirmation* with questions. *Needs a fact check* means that a
draft exists and something in it is not proven.

`server/editorial/worker-prompt.md` holds the instructions of all four cloud tasks. After a change, update the tasks too; a deployment does not.
The rule about which articles deserve a draft is `WORTH` in `server/utils/editorialRules.js`. It travels with each job, so it needs only a deployment.

## Design preview

The public redesign lives on the branch `redesign`. A second App Hosting backend, `bloggerspace-preview`, shows it behind a password. It is
deployed from local source (branch `redesign-preview`), never from `main`: read-only, no ads, no visit counting, `noindex`, no shared caching.
Release: merge `redesign` (not `redesign-preview`) into `main` after the owner approves it. Delete the preview backend afterwards.
