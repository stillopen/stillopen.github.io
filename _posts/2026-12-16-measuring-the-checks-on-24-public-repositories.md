---
layout: post
tags: [benchmark]
title: Measuring the checks on 24 public repositories
description: What a labelled benchmark of 24 public SaaS repositories showed about stillopen's checks, including the gap precision could not show.
---

A check that reports too much gets ignored, and one that misses things gives false comfort. To find out which of those stillopen's checks do, they were run over 24 public repositories on its stack, and every finding was given a verdict: true or false positive.

## Setup

- **The repositories.** 24 public starter templates and open-source products built on Next.js, Express or FastAPI with Supabase or Stripe, each pinned to a commit so every run reads the same code.
- **The checks.** Only the deterministic ones, through `tools/bench_checks.py` in the stillopen repository. They read the code and run nothing in it, so a run needs no network and no model tokens. All 24 take a few minutes.
- **The verdicts.** One per finding, matched to later runs by repository, check, file and line. They are kept private, since some describe flaws that are not fixed yet.

The verdicts so far were drafted by Claude reading the code, and none has been confirmed by a person yet. Treat the numbers below as provisional.

## The first run

The first run reported 252 findings: 129 true and 123 false, a precision of 51%.

The 123 false positives came from 48 causes, most of them in how the checks read code rather than in what they look for. A helper was found by its bare name anywhere in the project, so one file's `handlePOST` was blamed for another file's code. A list of webhook event names was read as a branch. Express routers mounted two levels deep had their path prefixes dropped. Fixing the causes, not the individual findings, brought the run to 143 findings: 133 true and 10 false, with every true positive still reported.

## What precision does not show

Precision only measures what a tool reports. It says nothing about what the tool never looked at.

Counting files, not findings, showed the larger problem. Most checks start from the list of API routes, and that list was built only from `app/` and `pages/api/` at the repository's root. A monorepo keeps its app in a folder of its own, such as `apps/web`, and none of its routes were read. Across the 24 repositories there were 743 route files, and the checks saw 99 of them: 13%. One product with 378 route files produced no findings at all.

Routes are now read from each Next.js app's own folder, found by a `package.json` that depends on `next` or by a `next.config` file, and each app's middleware counts for its own routes only.

## New routes, new false positives

Reading the missing routes nearly doubled the findings, and the new ones had their own false positives.

| Run | Findings | True | False | Not yet labelled |
|---|--:|--:|--:|--:|
| First run | 252 | 129 | 123 | 0 |
| False-positive causes fixed | 143 | 133 | 10 | 0 |
| Routes read in monorepos | 264 | 133 | 10 | 121 |
| Use timestamps left out | 194 | 133 | 10 | 51 |
| TypeScript type parameters read | 182 | 133 | 10 | 39 |

- **Use timestamps.** 60 of the new findings were one write: a wrapper that every API route goes through records when an API key was last used. The check for GET routes that change data now leaves out an update that only sets fields such as `lastUsed` or `updatedAt` to the current time. The live scan still treats such a route as one that writes, and does not request it.
- **Type parameters.** A helper written with TypeScript type parameters, `const f = <T>(err: unknown) => ...` or `function f<T>(...)`, was invisible to the analysis, so a call to it was judged by its name alone. These forms, and constants with a declared type such as `const handler: NextApiHandler = ...`, are now read.

## What the numbers mean

- The 93% precision is measured on the repositories the fixes were made against, so it is optimistic.
- 13 more repositories are pinned as a held-out set. Their findings will be labelled before any further change to the checks, and none will be tuned against.
- 39 findings from the latest run are not labelled yet.

Some of the true positives are real flaws in public code. They are being reported to the maintainers first, and will be written about here once they are fixed or the disclosure period has passed.

## Update, 16 December

The 39 findings were labelled the same day: 14 true and 25 false. Precision on the tuning set is now 80.8%: 182 findings, 147 true and 35 false. Most of the new false positives are writes behind a check the analysis does not recognise yet: a cron route's secret, an OAuth callback's single-use state, a webhook's IP allowlist. The 14 true positives are sample routes that change billing data for whoever calls them, with no check of who is calling. The [overview](/) shows the latest numbers.
