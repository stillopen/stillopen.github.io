---
layout: post
tags: [benchmark]
title: "Held-out results: 31% on code the checks had never seen"
description: On 13 public repositories pinned before any results were seen, 125 of stillopen's 404 findings were true. Three route-authorization checks account for most of the gap.
---

The [first benchmark post](/2026/12/measuring-the-checks-on-24-public-repositories/) measured the checks on 24 repositories they had been fixed against, and said that number was optimistic. This is the number that is not: 13 more public repositories, pinned before any of their results were seen, run once, and labelled before any check was changed.

## The set

Five starter templates and eight open-source products, on Next.js, FastAPI, Supabase and Stripe. Two candidates that no longer used Supabase or Stripe were dropped by the selection rule before anything ran. One template produced no findings.

## The result

404 findings: 125 true and 279 false, a precision of 30.9%. On the tuning set the same checks score 80.8%.

The gap is not spread evenly. It sits in three checks:

| Checks | Findings | True | Precision |
|---|--:|--:|--:|
| AUTH-008, APP-003 and PW-011 | 190 | 6 | 3.2% |
| All the others | 214 | 119 | 55.6% |

By check, for those with five findings or more:

| Check | What it looks for | Findings | True | Precision |
|---|---|--:|--:|--:|
| CI-003 | Unpinned third-party actions | 41 | 41 | 100% |
| AB-003 | AI routes with no rate limit | 12 | 10 | 83% |
| CFG-004 | Raw error messages sent to callers | 64 | 43 | 67% |
| SEC-004 | Secrets in URLs or logs | 29 | 16 | 55% |
| AUTH-008 | Writing routes with no check of who is calling | 90 | 2 | 2% |
| PW-011 | Records fetched by id with no owner check | 34 | 1 | 3% |
| APP-003 | GET routes that change data | 66 | 3 | 5% |
| WH-002 | Webhook secret checks that can be skipped | 10 | 0 | 0% |
| PAY-003 | Entitlement checks that fail open | 9 | 0 | 0% |
| PAY-011 | Account deletion that leaves billing running | 8 | 0 | 0% |
| AUTH-006 | Admin decided by something the user can change | 6 | 2 | 33% |
| AUTH-003 | Open redirects | 5 | 2 | 40% |
| WH-004 | Webhook errors swallowed and answered 200 | 5 | 2 | 40% |
| AB-001 | Sign-in and code routes with no rate limit | 5 | 0 | 0% |
| SEC-001 | Secrets in client bundles or public env vars | 5 | 0 | 0% |

Templates and products differ less than the checks do: 39% of 23 findings on the templates, 30% of 381 on the products.

## Why the route checks failed

The three route checks decide, for each API route, whether the code around it checks who is calling, owns the record, or changes data. On the tuning set's mostly small apps that code sits in the route. In the held-out products it usually does not:

- **Authorization a few calls away.** A route wrapped in a helper that leads, three or four calls in, to the function that answers 401; a team-membership lookup before an update by id; a dependency declared through a type alias. The analysis follows one step in, and reported the route as open. These three patterns alone account for 60 false positives.
- **Calls that look like writes.** A logging helper that posts to a chat webhook (17), a handler built by a factory whose name starts with "create" that only answers 405 (21), a database commit made only to release a connection before streaming (6).
- **The wrong router prefix.** In one FastAPI product, where every module names its router `router`, 21 findings put their route under another module's prefix, so protections keyed on the real path were missed.

The checks that held up read one thing in one place: a workflow line, a model call and the limiter around it, a response built from an error.

## What the numbers mean

- The route-authorization checks are not reliable on large codebases yet. Their findings are leads to read, not results.
- The fixes are clear from the causes above: follow wrapper chains further, read a membership check before an update as an owner check, stop counting logging helpers and connection commits as writes, and bind a router's prefix where it is mounted.
- Once those fixes are made against these 13 repositories, they become tuning repositories, and an honest estimate will need a new held-out set.
- A few of the true positives are real flaws in maintained products. They are being reported to the maintainers privately first (see [Disclosure](/disclosure/)).

## How the verdicts were made

The 404 verdicts were drafted by Claude in eight parallel batches, each finding judged against its check's own document and the code at the pinned commit, with 51 marked as judgement calls. Four of the claims the largest groups of false positives rest on were checked against the code a second time. None has been confirmed by a person yet.

## Update, 16 December: the first fixes

Three of the causes above were fixed the same day, and measured on all 37 repositories:

- **Router prefixes.** FastAPI includes were bound by a file's stem, so every module called `endpoints.py` shared one entry. Routes are now bound to the module their import names, and a parent router's own prefix joins its children's paths. The same shortcut had a worse side that precision could not show: one include's auth dependency counted as protecting every router with the same file name, which could hide a route that is open. A router reached more than one way now counts as protected only if every way is.
- **Helpers judged by their name.** A function of the project is now judged by what its body does, so a factory called `createMethodNotAllowedHandler` that only answers 405 is no longer a write.
- **Logging helpers.** What a project's own `log()` reaches, such as a post to a chat webhook, no longer counts as a GET changing data. The live scan still treats it as a write.

On the 13 repositories above, findings went from 404 to 353: 51 false positives gone and every true positive still reported. Those repositories have now been used to make fixes, so by the rule above they joined the tuning set, and this post's 30.9% stays the honest held-out figure until a new held-out set is measured.

That second set has now been measured: [A second held-out set](/2026/12/second-held-out-set/).
