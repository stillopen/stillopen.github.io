---
layout: post
tags: [benchmark]
title: "A fourth held-out set: 18%, and one repository that produced 132 false alarms"
description: On 15 more public repositories, 58 of stillopen's 323 findings were true. Across four held-out sets, 672 of 1667 were. The route checks are still near 5%, and the rest swing with the codebase.
---

The [third held-out set](/2026/12/third-held-out-set/) measured 21.6%, and the database fixes made against it moved its repositories into the tuning set. This fourth set was picked by the same script and rules, run once on the current checks, and labelled before anything changed.

## The set

The rules were unchanged. Only the pool grew: each search now returns its top 100 repositories instead of its top 40, because the earlier sets had used up most of the templates the smaller pool held. That changed which candidates the rules saw, not the rules, and it was done before any check ran. Eight products and seven templates came out, all on Next.js, and every one finished within the time limit.

## The result

| | Findings | True | Precision |
|---|--:|--:|--:|
| All 15 repositories | 323 | 58 | 18.0% |
| Without the largest (132 findings) | 191 | 57 | 29.8% |
| Mean of the 15 per-repository figures | | | 45.9% |
| The 7 templates | 33 | 10 | 30.3% |
| The 8 products | 290 | 48 | 16.6% |

48 verdicts were judgement calls; if every one went the other way, precision would fall to 13.9% or rise to 28.8%.

One repository, an agent-skills registry, produced 132 findings and one was true. Its cron routes are guarded by a function the route checks do not recognise, and its Cloudflare D1 migrations were read as if they were Supabase.

By check, for those with five findings or more:

| Check | What it looks for | Findings | True | Precision |
|---|---|--:|--:|--:|
| APP-003 | GET routes that change data | 102 | 1 | 1% |
| CFG-004 | Raw error messages sent to callers | 43 | 19 | 44% |
| AUTH-008 | Writing routes with no check of who is calling | 42 | 2 | 5% |
| DB-001 | Tables without row-level security, or policies always true | 38 | 1 | 3% |
| AB-003 | Costly routes with no rate limit | 27 | 5 | 19% |
| SEC-004 | Secrets in URLs or logs | 14 | 1 | 7% |
| PW-011 | Records fetched by id with no owner check | 10 | 8 | 80% |
| DB-005 | Privileged database functions anyone can call | 9 | 4 | 44% |
| PAY-003 | Entitlement checks that fail open | 6 | 0 | 0% |

## Four sets together

| Checks | Set 1 | Set 2 | Set 3 | Set 4 | All four |
|---|--:|--:|--:|--:|--:|
| AUTH-008, APP-003 and PW-011 | 6 of 190 | 5 of 107 | 8 of 106 | 11 of 154 | 30 of 557, 5.4% |
| All the others | 119 of 214 | 421 of 542 | 55 of 185 | 47 of 169 | 642 of 1110, 57.8% |
| Every check | 30.9% | 65.6% | 21.6% | 18.0% | 672 of 1667, 40.3% |

The same picture as before, now on 57 measured repositories: the route checks are near 5% on every set, and everything else depends heavily on the codebase. About 40% of findings are true across the sets added up, which is the figure the overview shows beside the latest.

## Why it was low

- **Guards the route checks do not see.** A secret or session checked one or two calls into a helper whose name the check does not know as a guard, such as `isAutomationAuthorized`: AUTH-008 missed these on 32 findings, and APP-003 and CFG-004 missed cron secrets on 47 more.
- **A different database read as Supabase.** DB-001 read 36 SQLite migrations for a Cloudflare D1 database, which has no anonymous role or row-level security at all, as if they were Postgres.
- **One helper every route calls.** A helper that creates the caller's own user row the first time it is missing made 35 GET routes in one app look like writes.
- **A parameter the analysis ignored.** An auth helper whose email branches only run when a flag is false, while every route but four leaves it at its default true (21).

These are mostly new causes, and most of them sit in two repositories.

## What the numbers mean

- About 40% of findings are true across four held-out sets and 57 repositories. The route checks are at 5.4% over 557 findings and stay leads to read, not results.
- The other checks are right more often than not when pooled (57.8%), but a single repository's conventions can sink a set.
- Labelling found serious real flaws again, among them a self-made administrator through database rules, free plan upgrades, unprotected credit functions and an account takeover in a template. They are being reported to the maintainers privately first (see [Disclosure](/disclosure/)).

## How the verdicts were made

The 323 verdicts were drafted by Claude in eight parallel batches, each finding judged against its check's own document and the code at the pinned commit. The flaws headed for disclosure were read in the code a second time. None of the verdicts has been confirmed by a person yet.

## Update, 17 December: the guard fixes

The largest cause above, a route guarded by a secret the checks did not see, was fixed the next day across three checks:

- **A shared secret gate.** APP-003 and CFG-004 now leave out code that runs only after the request has shown a secret in a header, such as a scheduler's `Authorization: Bearer CRON_SECRET`. The check has to come first, in the same function or the block holding the code, and stop the request when the secret is missing or wrong. It may be written inline, kept in a helper's answer (`if (denied) return denied`), thrown by a helper, or made by a wrapper the route is passed to. A check that only runs in production, sits in another branch, or leaves on a match still counts as no check.
- **Further along the handler's calls.** AUTH-008 now follows the handler's own calls three steps, not one, to find a check of the caller. It will not step into a function given a user id from the request, so a route that trusts a client-supplied id is still reported.
- **Routes that only refuse.** A handler whose one statement answers a fixed 401, 403, 404, 405 or 410 is no longer reported, judged by the code that builds the answer.

The first version was too loose in two ways. A CAPTCHA check and a sign-in wrapper read as secret checks, and the deeper AUTH-008 search trusted a function given a user id from the request. Seven true positives were lost on the tuning set. Requiring a real secret on one side and the request's credential header on the other, and not stepping into such a function, brought six of them back.

On these 15 repositories, findings went from 323 to 241: 82 false positives gone and all 58 true positives kept. On the tuning set, 63 false positives went and one true positive was lost: a cron route's own error reply, which only the holder of the secret sees. The public route that passes that error on is still reported.

The same day, the database checks stopped reading Cloudflare D1 migrations: the folders a wrangler config gives a D1 database hold SQLite, which has no row-level security or roles, and they are now left out. That removed the 36 DB-001 findings above and nothing else. The last two causes followed: APP-003 now leaves out a create that only makes a missing row from nothing the request chose (a lookup, an if that leaves when it found one, then a create of the same key), and APP-003 and AB-003 no longer count code under an if the call can never satisfy, such as a branch on a flag the route leaves at a default that fails it. Together they removed 54 more false positives and kept every true positive; one route's finding moved from the helper to its real write. By the rule above, these repositories have joined the tuning set, now 81 repositories at 54.6%. This post's 18.0%, and 40.3% across the four sets, stay the honest held-out figures until a fifth set is measured.
