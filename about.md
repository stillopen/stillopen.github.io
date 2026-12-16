---
layout: default
title: About
permalink: /about/
---
# About

[stillopen](https://github.com/stillopen/stillopen) audits SaaS applications built on Next.js, Express or FastAPI with Supabase, Stripe and Vercel. It looks for flaws specific to that stack: authorization decided on the client, webhooks that are not verified or not idempotent, tables without row-level security, paywalls enforced only in the UI, prices taken from the client, and CI workflows that expose secrets to untrusted code. It runs as a Claude Code skill or as a command-line tool, on the Python standard library alone.

This site holds notes about it: how its checks are measured, what those measurements turned up, and flaws found in public code once the maintainers have had time to fix them (see [Disclosure](/disclosure/)).

The numbers here come from a benchmark of public repositories, each pinned to a commit, and a verdict on every finding: true or false positive. The verdicts are kept private, because they describe flaws that may not be fixed yet. Each post says how many of them a person has checked.

The site is built with Jekyll on GitHub Pages. Built with Claude Code.
