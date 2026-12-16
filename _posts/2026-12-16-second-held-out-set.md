---
layout: post
tags: [benchmark]
title: "A second held-out set: 66%, and the route checks still near zero"
description: On 15 public repositories pinned before any results were seen, 426 of stillopen's 649 findings were true. Most checks held up on new code; the three route checks did not.
---

The [first held-out set](/2026/12/held-out-results/) measured 30.9%, and the fixes made against it moved its 13 repositories into the tuning set. This is the second: 15 more public repositories, chosen by fixed rules, pinned, run once on the current checks, and labelled before any check was changed.

## The set

The selection rules: at least 100 stars, pushed to since June 2025, not archived or a fork, under 650 MB of history, and Next.js, Express or FastAPI with Supabase or Stripe in a dependency file. Ten candidates were dropped by those rules before anything ran, seven for their stack and three for size. That left seven starter templates and eight open-source products.

One repository is a collection of about 40 near-identical template apps, and it produced 328 of the 649 findings. Each copy of a flaw counts as its own finding, so the figures below are given with and without it.

## The result

| | Findings | True | Precision |
|---|--:|--:|--:|
| All 15 repositories | 649 | 426 | 65.6% |
| Without the template collection | 321 | 194 | 60.4% |
| Mean of the 15 per-repository figures | | | 52.9% |
| The 7 templates | 373 | 253 | 67.8% |
| The 8 products | 276 | 173 | 62.7% |

The higher figure than last time comes mostly from the mix of checks. The split that mattered on the first set is still there:

| Checks | First held-out set | Second held-out set |
|---|--:|--:|
| AUTH-008, APP-003 and PW-011 | 6 of 190, 3.2% | 5 of 107, 4.7% |
| All the others | 119 of 214, 55.6% | 421 of 542, 77.7% |

Route checks made up 47% of the first set's findings and 16% of this one's. Outside the template collection they were right once in 73 findings.

By check, for those with five findings or more:

| Check | What it looks for | Findings | True | Precision |
|---|---|--:|--:|--:|
| CFG-004 | Raw error messages sent to callers | 199 | 121 | 61% |
| SEC-004 | Secrets in URLs or logs | 104 | 96 | 92% |
| APP-003 | GET routes that change data | 74 | 2 | 3% |
| CI-003 | Unpinned third-party actions | 51 | 44 | 86% |
| AUTH-003 | Open redirects | 43 | 43 | 100% |
| PAY-002 | Access granted on checkout without a paid status | 41 | 41 | 100% |
| WH-003 | Webhook events processed again when repeated | 41 | 40 | 98% |
| AUTH-008 | Writing routes with no check of who is calling | 29 | 0 | 0% |
| SEC-002 | Privileged keys outside the server's secret store | 17 | 17 | 100% |
| AB-001 | Sign-in and code routes with no rate limit | 7 | 3 | 43% |
| AB-003 | AI routes with no rate limit | 7 | 4 | 57% |
| AUTH-006 | Admin decided by something the user can change | 5 | 4 | 80% |
| AB-005 | Blocking calls in async handlers | 5 | 5 | 100% |

AUTH-003, PAY-002 and WH-003 found the same flaw in each copy of the template collection, which accounts for 39 or 40 of each check's findings. Without the collection, CFG-004 falls to 12 of 27 (44%): six of its false positives are a single-user app returning errors to its only user, and three are the project's own error types answered with a 4xx status.

## Why the route checks still fail

The causes the first set showed (wrapper chains, membership lookups before an update, router prefixes, logging helpers and 405 stubs) account for 3 of the 102 false positives here. New causes account for most of the rest:

- **GET routes that refresh the caller's own state (43 of APP-003's 72 false positives).** A GET that asks a payment or job provider for the caller's subscription or job status, then stores the answer, does change data. That is what APP-003 looks for, but nobody can use it to change anything the user would not see anyway. The check cannot yet tell a refresh from an action.
- **Apps with no accounts (23 of AUTH-008's 29).** One product's local desktop edition listens on loopback for a single user (12), and some apps in the template collection are self-hosted tools that use the operator's own API key (11). A route with no check of the caller is how they are meant to work, and nothing in the code says so in a form the check reads.
- **Bookkeeping in shapes the earlier fix did not cover (17).** A "last used" time set by assigning a SQLAlchemy attribute (9), and a commit that only ends a transaction before a stream (8). The earlier fix covered the JavaScript shapes.

## The judgement calls

178 of the 649 verdicts, 27%, were marked as judgement calls. If every one of them went the other way, precision would fall to 54.1% or rise to 81.5%; without the template collection, the range is 57.0% to 69.5%. The largest groups are all false positives: Stripe webhook routes that return error text only after the signature has been checked (39), single-user apps (29), and errors that can only carry a library's own text (16).

## What changed before this run

Two fixes were made against the tuning set before the held-out set was run, so these numbers include them:

- **AUTH-008** follows a wrapper chain from an exported handler up to four functions deep, through calls and functions passed as arguments, and accepts a check of the caller anywhere on it.
- **PW-011** reads Prisma schemas split over several files. A lookup that ties a record to the caller, followed by a check that returns or throws when it finds nothing, now counts as an owner check for the rest of its block.

On the tuning set they took findings from 535 to 515 and kept every true positive. The second fix also turned up 26 PW-011 findings that the missing schema files had hidden, 2 of them true.

The tuning set now scores 53.2%, below this held-out set. Its findings are 31% route checks, at 15.5% true; its other checks score 70.3%.

## What the numbers mean

- Outside the three route checks, the checks hold on code they were never tuned against: 77.7% of 542 findings, 77.8% without the template collection.
- The route checks are not reliable on products yet: one true finding in 73 outside the collection. Their findings are leads to read, not results.
- The next fixes follow from the causes above: tell a status refresh from an action, count SQLAlchemy use times and session-ending commits as bookkeeping, and give single-user apps a way to say so.
- Once those fixes are made against these 15 repositories, they join the tuning set, and the next honest estimate needs a third held-out set.
- Labelling turned up real flaws in maintained products and templates, among them a critical one that no check reports. They are being reported to the maintainers privately first (see [Disclosure](/disclosure/)).

## How the verdicts were made

The 649 verdicts were drafted by Claude in eight parallel batches, each finding judged against its check's own document and the code at the pinned commit. The flaws headed for disclosure were read in the code a second time. None of the verdicts has been confirmed by a person yet.

## Update, 16 December: the first fixes

Two of the causes above were fixed the same day, with a smaller third:

- **Status refreshes.** An update that only stores what another service just answered is no longer a change. It has to be made under an `if` that tests the answer, with every value taken from the answer or a literal. A value from the request, or a name that is also given one, keeps it a change.
- **Commits with nothing to save.** A SQLAlchemy commit now counts only when the code the route runs (its dependencies, the functions it calls and the ones it hands to another) can leave the session something to save other than a use timestamp.
- **Factory names.** A function named for something it makes in memory, such as `createTrpcClientFromCtx` or `createHealthResponse`, is no longer read as a write.

On these 15 repositories, findings went from 649 to 625: 24 false positives gone, all 426 true positives kept, and nothing new reported. The tuning set did not change. The rules are narrow on purpose. A product whose refresh runs through several helpers (27 findings) is still reported, and so are commits after code that sets attributes of objects the analysis cannot tell from rows. The route checks now stand at 5 true of 83 findings here: the fixes remove noise, they do not make the checks find more.

The single-user apps were left as they are. The local build behind 12 of those findings answers requests from any origin, so a web page open in the user's browser can reach its routes, and a way to declare an app single-user would hide that.

By the rule above, these 15 repositories have joined the tuning set, now 52 repositories at 61.4%, and this post's 65.6% stays the honest held-out figure until a third set is measured.

That third set has now been measured, and the three are read together: [A third held-out set](/2026/12/third-held-out-set/).
