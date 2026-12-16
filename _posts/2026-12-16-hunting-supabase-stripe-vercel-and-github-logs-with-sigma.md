---
layout: post
tags: [hunting]
title: Hunting Supabase, Stripe, Vercel and GitHub logs with Sigma
description: How stillopen's log hunt runs 205 Sigma rules over a SaaS app's own provider logs, ties each hit back to the flaw it may have used, and says when a quiet result is not a clean one.
---

Most Sigma content targets endpoints and the cloud control planes of AWS, Azure and GCP. A small SaaS app on Supabase, Stripe and Vercel leaves its evidence somewhere else: in Supabase's auth, API and Postgres logs, Stripe's events, Vercel's request and activity logs, and GitHub's repository events. stillopen's log hunt is a Sigma runner for those logs, built so a static audit finding and the hunt for its use sit side by side.

## What it reads

205 Sigma rules run together:

- **The rule of every check.** Each of the 57 checks ships a Sigma rule for the log signals its flaw leaves. A hit on one is shown on that finding in the report, as signs that someone may have used it.
- **A hunt pack of 148 rules**, one folder per log source: Supabase auth and its audit log (25), the API (13), Postgres (25), the pooler, storage and functions (10), web requests from Vercel, nginx or Apache (20), Vercel activity (12), Stripe events and activity (29), GitHub repository events (12), and two chains across sources.
- **Your own rules**, from a folder.

Every pack rule carries ATT&CK tags, ships with events it must match and events it must not, which the test suite runs, and passes pySigma 2.3.0. The full list, with the fields each rule needs, is in [detections.md](https://github.com/stillopen/stillopen/blob/main/docs/detections.md).

## A correlation

55 of the 148 pack rules are Sigma 2.1 correlations, because many of the interesting cases are counts or sequences rather than single events. HUNT-002 fires when a burst of 20 or more refused logins from one address in 10 minutes is followed, within 30 minutes, by a password login from that address that works. Abridged, with its two helper rules summarised in comments:

```yaml
title: Password login works right after many failures
tags: [attack.credential-access, attack.t1110, attack.initial-access, attack.t1078]
correlation:
    type: temporal_ordered
    rules:
        - stillopen_failed_burst_before_login   # event_count >= 20 in 10m, by client_ip
        - stillopen_password_login_ok           # path /token, grant_type password, status 200
    group-by:
        - client_ip
    timespan: 30m
falsepositives:
    - A user who forgot their password and finally remembered it, on a shared address
level: high
```

The runner supports the parts of Sigma these logs need, correlations included (`event_count`, `value_count`, `temporal`, `temporal_ordered`), and refuses anything else with the reason rather than reading it loosely.

## A quiet result is not a clean one

The failure mode that matters most in hunting is silence that looks like safety. The hunt guards against it in three ways:

- A rule that needs a field its log source never produces is not loaded, and is listed with why.
- A rule that ran but whose fields never appeared in these logs is listed under "Fields missing".
- A rule over the app's own logs that looks for an event the logs never had, such as `stripe_webhook_unhandled`, says "these logs never had a stripe_webhook_unhandled event" instead of reporting no signs: the app may simply not log it.

`hunt.py metrics` shows, per source, how many events carry each field the rules read, which is usually the answer to "why did this rule find nothing".

## On the demo logs

The repository ships a generator for three days of synthetic logs with attacks planted in them: 832 events from six sources.

![The hunt's terminal output on the demo logs: a timeline of hits, then a summary by level, address and ATT&CK tactic.](/assets/terminal-hunt.png)

The hunt finds 161 hits from 18 rules. Among them, in order:

- 41 refused logins from one address in 11 minutes (AUTH-007, the check rule for sign-ins without bot defence), then a successful password login from the same address (HUNT-002).
- An anonymous client listing the REST API, then paging through a private table and reading 13 tables in under 6 minutes (HUNT-007, DB-001 and HUNT-008): the table DB-001 found without row-level security, being used.
- Requests carrying the nuclei scanner's user agent, one with a path traversal and one with an SQL injection string in the address (HUNT-012, a known attack tool).
- A free-plan account served a paid report (PW-004, from the app's own logs).
- 26 failed card payments in under 7 minutes (HUNT-017, card testing).

The summary groups hits by level, address, account and ATT&CK tactic. Here, Collection leads with 122 hits, most of them requests to the open table.

## Following a lead

- `timeline.csv` and `timeline.jsonl` come in five column profiles, one of them shaped for Timesketch's import (`message`, `datetime`, `timestamp_desc`).
- `hunt.py pivot` writes the addresses, accounts, user agents, hosts and Stripe customers from the hits at or above a level, one file per kind, ready to search elsewhere.
- `hunt.py logins` shows sign-ins per account and per address, refused and successful.
- `hunt.py search` finds every record matching words, a regular expression, or a field compared the way a rule compares it.

## Getting the logs

`collect.py` fetches them with each provider's own CLI, read-only, and only after the plan it prints is approved. The raw files it keeps are the providers' output as printed, secrets included, so they are evidence to handle with care and delete when done; everything the hunt and the report show from them is redacted.

## Limits

- The hunt sees only what the providers still keep: Supabase 1 day on Free and 7 on Pro, Vercel 1 hour on Hobby and 1 day on Pro, Stripe events 30 days.
- Stripe events and both activity logs carry no IP addresses, and Vercel's CLI request logs carry no client address (a log drain does), so some rules cannot run on them.
- GitHub's organisation audit log needs GitHub Enterprise Cloud's API, so it is not read.
- A hit is a lead to look into, not proof of an attack.
