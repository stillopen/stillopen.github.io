---
layout: post
tags: [benchmark]
title: "A third held-out set: 22%, and what three sets say together"
description: On 14 more public repositories, 63 of stillopen's 291 findings were true. Across all three held-out sets, 614 of 1344 were, and the route checks stayed near 5% on every one.
---

The [second held-out set](/2026/12/second-held-out-set/) measured 65.6%, and the fixes made against it moved its 15 repositories into the tuning set. This is the third, picked and measured the same way. It came out far lower, and the three sets together say more than any one of them.

## The set

This time a script did the picking and kept a record of every candidate it passed over and why. The rules were those of the second set: at least 100 stars, pushed to since June 2025, not archived or a fork, at most 650 MB, and Next.js, Express or FastAPI with Supabase or Stripe in a dependency file. One rule was added before the search ran: a repository with ten or more Next.js apps is left out, so one collection cannot outweigh the rest as one did last time.

The rules were amended twice after dry runs, before any check ran on the picks. The first run picked a Supabase client library, a sync database and a course of exercises, and the second a deprecated set of helpers. stillopen audits apps, so a repository whose name or description says it is a library, an SDK, a client, helpers, a database, a course or a tutorial, or deprecated, is now left out.

That left eight products and seven templates, all on Next.js. One product, with about 11,000 TypeScript files, did not finish within the benchmark's 15 minutes, so 14 were measured. A scan that slow on a large codebase is a limit of its own.

## The result

| | Findings | True | Precision |
|---|--:|--:|--:|
| All 14 repositories | 291 | 63 | 21.6% |
| Without the largest (118 findings) | 173 | 49 | 28.3% |
| Mean of the 13 per-repository figures | | | 39.0% |
| The 7 templates | 81 | 29 | 35.8% |
| The 7 products | 210 | 34 | 16.2% |

77 of the verdicts, 26%, were judgement calls. If every one went the other way, precision would fall to 15.1% or rise to 41.6%.

By check, for those with four findings or more:

| Check | What it looks for | Findings | True | Precision |
|---|---|--:|--:|--:|
| CFG-004 | Raw error messages sent to callers | 84 | 33 | 39% |
| APP-003 | GET routes that change data | 67 | 2 | 3% |
| AUTH-008 | Writing routes with no check of who is calling | 36 | 6 | 17% |
| DB-001 | Tables without row-level security, or policies always true | 29 | 0 | 0% |
| DB-005 | Privileged database functions anyone signed in can call | 28 | 0 | 0% |
| PAY-011 | Account deletion that leaves billing running | 6 | 0 | 0% |
| CI-003 | Unpinned third-party actions | 5 | 5 | 100% |
| SEC-004 | Secrets in URLs or logs | 5 | 3 | 60% |
| AUTH-001 | Auth clients that take tokens from the URL | 4 | 1 | 25% |
| AB-001 | Sign-in and code routes with no rate limit | 4 | 3 | 75% |
| AB-003 | AI routes with no rate limit | 4 | 3 | 75% |

## What three sets say together

| Checks | Set 1 | Set 2 | Set 3 | All three |
|---|--:|--:|--:|--:|
| AUTH-008, APP-003 and PW-011 | 6 of 190 | 5 of 107 | 8 of 106 | 19 of 403, 4.7% |
| All the others | 119 of 214 | 421 of 542 | 55 of 185 | 595 of 941, 63.2% |
| Every check | 30.9% | 65.6% | 21.6% | 614 of 1344, 45.7% |

The route checks are the one stable result: near 5% on every set. Everything else swings with which repositories are in the set. The second set's 66% came largely from one product's 93 tokens in URLs and a template collection. This set's 22% comes from the route checks as usual, and from two database checks barely tested before, with 57 findings and none true. The sets added up are the better estimate, and the overview now shows that figure beside the latest.

## Why it was low

- **The database checks read migrations too literally.** DB-005 missed a migration that revokes access to every function in a loop inside a DO block (15), and reported functions that check the caller themselves before doing anything (12, judgement calls). DB-001 reported tables that are public by design, game data the app itself publishes to anyone (24), and read migrations from an archive folder the project never applies (5).
- **Cron routes.** APP-003 and CFG-004 reported routes that answer 401 unless the request carries the cron secret (22 and 15), and AUTH-008 reported cron GET routes that only answer 405 (11), a shape APP-003 already knows.
- **Names again.** `createDb`, which only builds a database client, and two other helpers were read as writes (13).
- **Admin-only routes.** CFG-004 reported admin routes whose errors only an administrator could see (18).

One route with no sign-in, which reads every user's records and runs any of their jobs at the owner's cost, was not reported at all: a false negative, which precision cannot show.

## What the numbers mean

- About half of stillopen's findings are true across the three sets, and precision varies more with the codebase than with any fix made so far.
- The route-authorization checks are at 4.7% over 403 findings. Their findings are leads to read, not results.
- The next fixes follow from the causes above: read a revoke in a loop, recognise a cron secret and a 405 stub in every check, and tell a client factory from a write. These 14 repositories then join the tuning set, and a fourth held-out set is needed.
- Labelling found real flaws again, among them an account takeover in a template and cross-account writes in a product. They are being reported to the maintainers privately first (see [Disclosure](/disclosure/)).

## How the verdicts were made

The 291 verdicts were drafted by Claude in eight parallel batches, each finding judged against its check's own document and the code at the pinned commit. The flaws headed for disclosure were read in the code a second time. None of the verdicts has been confirmed by a person yet.

## Update, 16 December: the database fixes

Three of the causes above were fixed the same day:

- **A revoke in a loop.** A DO block that revokes EXECUTE from each function a query of `pg_proc` finds now closes them, as a revoke on all functions in the schema would. Any condition the check cannot read, or anything else in the loop, and the block still counts for nothing.
- **Archived migrations.** Files in a folder inside `supabase/migrations` are no longer read, since the Supabase CLI applies only the files directly in it.
- **A service-role policy.** A policy whose only condition is `auth.role() = 'service_role'` no longer counts as letting users update a row.

On these 14 repositories, findings went from 291 to 270: 21 false positives gone, all 63 true positives kept, and the tuning set unchanged. Two causes were left as they are, because both are judgements about intent the code cannot show: tables tied to users that the app publishes on purpose (24), and database functions that check the caller themselves (12).

By the rule above, these repositories have joined the tuning set, now 66 repositories at 54.1%. This post's 21.6%, and 45.7% across the three sets, stay the honest held-out figures until a fourth set is measured.

The fourth set has now been measured: [A fourth held-out set](/2026/12/fourth-held-out-set/).
