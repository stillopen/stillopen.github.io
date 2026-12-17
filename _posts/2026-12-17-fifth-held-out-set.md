---
layout: post
tags: [benchmark]
title: "A fifth held-out set: 38.8%, and 109 judgement calls"
description: On 15 more public repositories, 101 of stillopen's 260 labelled findings were true. Across five held-out sets, 773 of 1927 were. Almost half of this set's verdicts were judgement calls, so its range is wide.
---

The [fourth held-out set](/2026/12/fourth-held-out-set/) measured 18.0%, and the fixes made against it moved its repositories into the tuning set. This fifth set was picked by the same script and rules, run once on the checks as they stood after those fixes, and labelled before anything changed.

## The set

The rules were unchanged, but the pool had to widen again: the earlier sets had used up most of the templates the searches found. Before any check ran, the script gained more searches for starter kits and boilerplates, and it now reads each repository's topics as well as its description when deciding whether it is a template or not an app at all. Three candidates were then left out by hand, also before any check ran: a library, a repository whose code was already in another app in the corpus, and a course project. Eight products and seven templates came out. Three of the templates have Python back ends. Every repository finished within the time limit, and one template produced no findings.

## The result

| | Findings | True | Precision |
|---|--:|--:|--:|
| All 15 repositories | 261 | 101 | 38.8% |
| Without the largest (117 findings) | 144 | 73 | 51.0% |
| Mean of the 14 per-repository figures | | | 53.6% |
| The 7 templates | 47 | 27 | 57.4% |
| The 8 products | 214 | 74 | 34.7% |

One line was reported twice under one id, a secret and a token in the same URL, and both are true. The scorer pairs each label with one finding, so the copy is left unlabelled and the precision is over 260. Counting it, the figure is 39.1%. A check should not report one line twice under one id, and that is now on the list to fix.

109 verdicts were judgement calls, more than in any earlier set. If every one went the other way, precision would fall to 32.7% or rise to 74.6%. Most of that range comes from one repository, an asset-tracking platform with 117 findings, and from two calls on its database functions:

- **15 functions locked down outside the migrations.** A migration kept in another folder makes them callable only with the server key, and the app's generated database types show that folder was applied. The check reads only the Supabase migrations folder. Labelled false.
- **15 functions that can never be created.** They are in a migration PostgreSQL would refuse, because one function lists a parameter without a default after one with a default, so the whole file fails. Labelled false.

Both groups trust a user id the caller passes. Labelled the other way, that repository's DB-005 findings would go from 1 true in 50 to 31.

By check, for those with five findings or more:

| Check | What it looks for | Findings | True | Precision |
|---|---|--:|--:|--:|
| CFG-004 | Raw error messages sent to callers | 61 | 42 | 69% |
| DB-005 | Privileged database functions anyone can call | 54 | 2 | 4% |
| APP-003 | GET routes that change data | 27 | 2 | 7% |
| AUTH-008 | Writing routes with no check of who is calling | 16 | 6 | 38% |
| SEC-004 | Secrets in URLs or logs | 16 | 8 | 53% |
| DB-001 | Tables without row-level security, or policies always true | 14 | 3 | 21% |
| CI-003 | Unpinned third-party actions in CI | 13 | 10 | 77% |
| AUTH-003 | Redirects to a target from the request | 8 | 8 | 100% |
| AB-003 | Costly routes with no rate limit | 7 | 7 | 100% |
| PW-011 | Records fetched by id with no owner check | 6 | 0 | 0% |
| AUTH-001 | Auth clients that take session tokens from the URL | 5 | 0 | 0% |
| AUTH-006 | Admin decided by something the user can change | 5 | 1 | 20% |
| DB-003 | Users can change their own plan, role or credits | 5 | 0 | 0% |

## Five sets together

| Checks | Set 1 | Set 2 | Set 3 | Set 4 | Set 5 | All five |
|---|--:|--:|--:|--:|--:|--:|
| AUTH-008, APP-003 and PW-011 | 6 of 190 | 5 of 107 | 8 of 106 | 11 of 154 | 8 of 49 | 38 of 606, 6.3% |
| All the others | 119 of 214 | 421 of 542 | 55 of 185 | 47 of 169 | 93 of 211 | 735 of 1321, 55.6% |
| Every check | 30.9% | 65.6% | 21.6% | 18.0% | 38.8% | 773 of 1927, 40.1% |

The route checks were at 16% this time, their best set, but on only 49 findings. Added up they are still near 6%. Everything else stays near 56% added up and swings with the codebase. Across 72 measured repositories, about 40% of findings are true, the same as after four sets.

## Why it was low

- **Database functions closed elsewhere or never made.** The 30 DB-005 findings above: functions locked down by a folder the check does not read, or in a migration that cannot run. Another 13 functions check the signed-in caller themselves before doing anything.
- **A timestamp read as a write.** APP-003 reported 17 GET routes because the API-key check they share records when the key was last used. That write only happens when the request carries a key in a header, which a link on another site cannot send.
- **Error text that can only be a library's.** CFG-004 reported 11 catch blocks that can only see a JSON parse error or a library's fixed text.
- **Public by design.** DB-001 reported 7 tables in a legal-texts app, most of them published texts and reference lists meant for anyone to read, and AUTH-008 reported 6 routes that are open on purpose.

These are mostly new causes again, and more than half of the false positives are in one repository.

## What the numbers mean

- About 40% of findings are true across five held-out sets and 72 repositories, unchanged by this set. The route checks are at 6.3% over 606 findings and stay leads to read, not results.
- The other checks are right more often than not when added up (55.6%), and this set's judgement calls show how much a verdict can depend on facts outside the code the check reads, such as which migrations really ran.
- Labelling found serious real flaws again:
  - every invited interview candidate and their invite token readable with the public key
  - any user making themselves an administrator
  - every customer's chatbot logs readable by any signed-in user
  - a template that returns password reset links in its response
  - an open route that, given a user's id, sends their direct messages to an address the caller picks

  They are being reported to the maintainers privately first (see [Disclosure](/disclosure/)).

## How the verdicts were made

The 261 verdicts were drafted by Claude in seven parallel batches. Each finding was judged against its check's own document and the code at the pinned commit. The most serious flaws were read in the code a second time. None of the verdicts has been confirmed by a person yet. On Windows, one repository holds two interface files whose names differ only in case, so its clone counted as changed. Neither file holds anything a check reads.

## Update, 17 December: the set 5 fixes

The causes above were fixed the same day, apart from one:

- **Migration folders in the order they ran.** A project can keep migrations in more than one folder. The checks replayed them in path order, so a lockdown script in `scripts/migrations` ran before the `supabase/migrations` it locks down, when nothing it names existed yet. Now a folder that names tables or functions only another folder creates runs after it, and a folder whose name says it was replaced (`legacy-migrations`) runs first. The lockdown's loop, which picks its functions by name and grants them back to the service role, is now read as well.
- **A migration PostgreSQL refuses.** A file in `supabase/migrations` holding a function PostgreSQL would refuse is left out, since the Supabase CLI applies each file in one transaction and none of it is made.
- **A use recorded by a database function.** APP-003 already left out an update that only stamps when an API key was last used. It now does the same for a database function called through `rpc` whose body only stamps the time and raises a count of uses.
- **Smaller ones.** SEC-004 reports two secrets on one line as one finding, and no longer reports a public build-time key held in a const first. CI-003 no longer reports actions in steps turned off with `if: false`.

On these 15 repositories, findings went from 261 to 219: 54 false positives gone and all 101 true positives kept. Running the lockdown script in its real place also showed what replaying it first had hidden. In the largest repository, 13 policies are always true for anyone, and 6 of them are real flaws: forged token transfers and prices, execution logs anyone can write, and a table anyone can read and change. They are now labelled. The 81 earlier tuning repositories kept every true positive they had.

The cause left alone is CFG-004's catch blocks that can only see a library's own text. All of them were judgement calls, and telling them apart needs a reading of what each try can throw. That reading would risk the common true positive, a database error thrown on to the catch.

By the rule above, these repositories have joined the tuning set, now 96 repositories at 53.8%. This post's 38.8%, and 40.1% across five sets, stay the honest held-out figures until a sixth set is measured.
