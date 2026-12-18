---
layout: post
tags: [checks]
title: An MCP sign-in check that lets callers without a key through
description: mcp-handler's withMcpAuth runs an MCP server's tools for requests with no bearer token unless required is set to true. What 30 apps that use it do, and the check that looks for it.
---

A SaaS app that offers an MCP server gives AI clients a list of tools to call: search the customer's records, export a report, refund a payment. On Next.js, many of these servers are built with [mcp-handler](https://github.com/vercel/mcp-handler), whose `withMcpAuth` puts a sign-in check in front of the server:

```ts
const authHandler = withMcpAuth(handler, verifyToken, options);
export { authHandler as GET, authHandler as POST };
```

`verifyToken` gets the bearer token, when there is one, and returns the caller or nothing. What happens when it returns nothing depends on one option.

## The default

In [the wrapper's source](https://github.com/vercel/mcp-handler/blob/42c523f5d4e9c1dddc090b47f4409500efb06492/src/auth/auth-wrapper.ts), `required` defaults to false, and a request with no caller goes on to the handler:

```ts
required = false,
...
if (required && !authInfo) {
  throw new OAuthError(OAuthErrorCode.InvalidToken, "No authorization provided");
}
if (!authInfo) {
  return handler(req);
}
```

So a request that sends no Authorization header reaches the MCP handler, and `tools/list` and `tools/call` work for it as they do for a signed-in client. Version 1.1.0 [behaves the same](https://github.com/vercel/mcp-handler/blob/v1.1.0/src/auth/auth-wrapper.ts). Setting `requiredScopes` does not change this on its own: scopes are checked only after a token has been verified. The package's [authorization guide](https://github.com/vercel/mcp-handler/blob/main/docs/AUTHORIZATION.md) passes `required: true` in its examples; the README describes `withMcpAuth` as verifying bearer tokens and answering 401 and 403, without naming the option.

An open default is a reasonable choice for servers that serve public data to anyone and more to signed-in clients. It is a problem when the tools assume the wrapper already turned strangers away.

## What 30 apps do

To see whether this happens in practice, a search of public GitHub code for `createMcpHandler` and `withMcpAuth` was narrowed to repositories that are not forks, templates or demos, were pushed to in 2026 and have 10 or more stars, and the MCP files of 30 multi-user apps among them were read. Nothing was run and nothing was sent to any app.

- 9 pass `required: true`.
- 1 leaves the default, and its tools refuse anyway: the route keeps the caller in a request-scoped store (`AsyncLocalStorage`), and every tool reads it from there and throws when it is empty. Only `tools/list` answers a stranger.
- 1 sets `required: false` on purpose: its tools serve public data, and admin tools are registered only after the token and the caller's rights are checked.
- 1 has no key check on its MCP route at all, which its own task list already records as work to do.
- The other 18 use other wrappers or their own token handling. Where their tool code was read, in six apps, the tools take the caller from the request and refuse without one; many apps keep their tools in files this read did not follow.

This read found no app where a stranger could run a tool that reaches private data, though it did not follow every tool's code. The open default is uncommon here, and the one app that kept it closed the gap in its tools. That makes it a candidate for a narrow check rather than a broad one.

## The check

[AUTH-011](https://github.com/stillopen/stillopen/blob/main/skills/stillopen/checks/AUTH-011.md) reads JavaScript and TypeScript files that import `withMcpAuth` (or its deprecated name `experimental_withMcpAuth`) from `mcp-handler` or `@vercel/mcp-adapter`, and reports a call only when all three hold:

- its options leave out `required: true`;
- the key check can answer "no caller": it returns nothing, `undefined` or `null` on some path, or runs off its end. A key check that throws instead lets nothing through, because the wrapper answers a throw with 401;
- no tool reads who is calling: no `authInfo`, no request `auth` and no `AsyncLocalStorage` in the route or the project modules it imports.

A key check the analysis cannot read, such as one imported from a package, still leaves the default open, so the call is reported at medium confidence.

The first version reported the one app above that leaves the default, because its tools read the caller through the request-scoped store. That is now counted as reading the caller, and the check reports none of the 30. Since it was fixed against this sample, that says nothing about its precision; it has no measured precision yet.

The fix is one option:

```diff
-const authHandler = withMcpAuth(handler, verifyToken);
+const authHandler = withMcpAuth(handler, verifyToken, { required: true });
```

The [demo app](https://github.com/stillopen/stillopen/blob/main/demo/PLANTED.md) has the flaw planted in its reports agent's MCP server, with `requiredScopes` set and `required` left out, and its fixed twin passes `required: true`.

## In the logs

The check's Sigma rule looks for MCP tool calls the app answered with no caller. It needs the app to log, for each request to the MCP route, the MCP method and the caller's user id when there is one:

```yaml
detection:
    selection:
        route|expand: '%mcp_routes%'
        mcp_method: tools/call
        status: 200
        user_id: null
    condition: selection
```

In the demo's logs, an unknown address lists the tools and calls `list_reports` six times; the rule finds all six, and the reports agent's own calls, which carry its id, stay quiet. You can run that hunt on the [Try it](/try/) page.
