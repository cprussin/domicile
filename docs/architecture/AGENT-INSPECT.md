# Agent inspect and script: opt-in tiers for a connected agent

An agent the user lets in can see and drive a page. Two tiers the user turns
on per session let it go further: **inspect** reads the page's console
messages and requests, and **script** runs script in it. Both are off by
default and shown on the agent's pill.

## Problem

`devtools` sends only the methods `kDevToolsMethods` names
(`platform/core/engine/src/components/domicile/browser/command_protocol.h`),
and none is in `Runtime`, `Log` or `Network`. An agent debugging the user's
local page sees a button do nothing and cannot read the error or the failed
request behind it.

## Design

### The tier

```rust
/// How deep into a page an agent may go, each tier holding the ones before.
#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum AgentTier {
    /// Read and drive a page.
    #[default]
    Drive,
    /// Also read its console messages, exceptions and requests.
    Inspect,
    /// Also run script in it.
    Script,
}
```

- `AgentTier` lives in the protocol crate. A `tier` field, `#[serde(default)]`
  and skipped at `Drive`, goes beside the reach everywhere the reach goes:
  `PortalAnswer::Agent`, `AgentDialog`, `AgentSession`, `ConnectedAgent`,
  `SystemReply::Agent` and `SystemEvent::AgentReach`. A shell that does not
  know tiers answers `Drive` and draws as it does.
- In `domicile-launch`, `Response::Agent` and `AgentLetIn`
  (`platform/core/launch/src/control.rs`) carry it too. `domicile agent`
  prints each change as an `AgentLetIn` line, so the line gains `tier`:
  `{"session":12,"type":"desk","tier":"inspect"}`. `domicile mcp` reads every
  line as an `AgentLetIn`, and `Grant` gains `tier` beside `reach`.
- `Door::let_in` (`platform/agents/core/src/lib.rs`) takes the tier from the
  answer. A tier is never remembered: a remembered agent comes in at `Drive`,
  and `agents.json` is unchanged.

### The tools

| Tool | Tier | Answers |
|---|---|---|
| `browser_console` | inspect | Console messages and uncaught exceptions: level, text, source address and line. Takes `from`, with a cap as `browser_text` has. |
| `browser_requests` | inspect | One line per request: method, address, status or failure, resource type. Takes `from`. |
| `browser_evaluate` | script | The expression's value as JSON, or the exception's text. |

- Each takes `window` and `view` as `browser_text` does
  (`platform/agents/mcp/src/browser.rs`).
- `guarded` (`platform/agents/mcp/src/lib.rs`) reads the tier once per call,
  as it reads the reach, and checks it after `within` and before `called`. A
  call above the tier is refused with where to turn it on: Change in the
  agent's pill.
- The tools are always listed, so a refused call explains itself.

### The engine

Three own methods beside `Domicile.loading`, added to `kDevToolsMethods`:

```text
Domicile.consoleMessages -> {"messages":[{"level":"error","text":"...","url":"...","line":12}]}
Domicile.requests -> {"requests":[{"method":"GET","url":"...","status":404,"type":"Fetch"}]}
Domicile.evaluate {"expression":"..."} -> {"value":...} or {"exception":"..."}
```

No raw `Runtime.`, `Log.` or `Network.` method is added. They are carried out
next to `SendDevToolsToBrowserWindow` in
`platform/core/engine/src/chrome/browser/domicile/domicile_agent_devtools.cc`.

- **Console:** a one-shot client like `OneMethod` attaches, sends
  `Runtime.enable` and `Log.enable`, collects the replayed
  `Runtime.consoleAPICalled`, `Runtime.exceptionThrown` and `Log.entryAdded`
  until both answer, then detaches. No client stays attached.
- **Requests:** `Network.enable` reports only later requests, so a client is
  kept per page from its first `Domicile.requests` call until the page closes,
  as `ElectronDevToolsClient` (`domicile_electron_page_control.cc`) is kept.
  It keeps the last 500 from `Network.requestWillBeSent`, `responseReceived`
  and `loadingFailed`: method, address without userinfo, status or
  `errorText`, and `type`. It reads no headers and no bodies, so it holds no
  cookie or authorization value. The first call starts the list, so an agent
  reloads the page to see a load's requests.
- **Evaluate:** `Runtime.evaluate` with `returnByValue` and `awaitPromise`,
  under the same 10-second patience as every `devtools` call.
- **Refused:** private windows, which no agent drives; window `shell`; and
  any page whose address is not http or https, which covers `domicile:`
  pages, extension pages and local files.

### The shell

- `AgentDialog` (`shells/manganese/portal-dialogs/agent/src/AgentDialog.tsx`)
  gains two `Switch` rows under the reach, off at first: "Read console and
  requests" and "Run script in pages". Turning on the second turns on the
  first; turning off the first turns off the second. A change starts from the
  session's tier.
- The pill (`shells/manganese/bar-modules/agents/src/Agents.tsx`) carries a
  mark while a tier is on, and its "can see and use" line names the tier.
- Settings' `apps/settings/src/pages/AgentsPage.tsx` lists it.

## Key decisions

- **One ordered tier over two switches,** because script can read what
  inspect reads by wrapping `console` and `fetch`. Script without inspect
  would promise a limit that does not hold.
- **A `tier` field beside `AgentReach` over new reach variants,** because the
  reach says which windows and the tier says how deep. Every existing match
  on `AgentReach` stays as it is.
- **Own engine methods over allowlisting raw `Runtime.enable`,
  `Network.enable` and `Runtime.evaluate`,** because the one-shot `devtools`
  command carries no events, and raw `Network` events carry headers. Shaping
  the answer in the engine keeps redaction out of the caller's hands.
- **`domicile mcp` enforces the tier, as it does the reach,** and the engine
  enforces what holds for every caller: private windows, the shell, http and
  https only, the request list's shape. The desk guards consent, not a
  hostile process ([AGENTS.md](../AGENTS.md)).
- **Console by a one-shot client, requests by a kept one,** because the
  console's history replays and requests' does not. A client kept on every
  page from the moment the tier turns on costs more, and the engine does not
  know the tier.
- **A tier is never remembered,** because the agent's name is its own
  unchecked word, and a remembered script tier would go to anything using
  that name.
- **Out:** storage and cookies; the `Target` and `Browser` domains; local
  files; tiers per site; request and response bodies.

## Plan

- [ ] protocol: `AgentTier` on the answer, dialog, session, listing, reply
      and event; both wire schemas; the SDK's codecs in
      `platform/sdk/core/src/desktop/portal-wire.ts`
- [ ] agents core: `Door::let_in` and a change carry the tier; a remembered
      agent comes in at `Drive`
- [ ] launch and MCP: `Response::Agent` and `AgentLetIn` carry the tier;
      `Grant.tier`; `guarded` refuses a call above it with a reason
- [ ] manganese and Settings: the dialog's switches; the pill and
      `AgentsPage` show the tier
- [ ] engine and MCP: `Domicile.consoleMessages` and `browser_console`
- [ ] engine and MCP: the kept client, `Domicile.requests` and
      `browser_requests`
- [ ] engine and MCP: `Domicile.evaluate` and `browser_evaluate`
- [ ] docs: [CLI.md](../CLI.md) lists each tier's methods;
      [AGENTS.md](../AGENTS.md) and [use/AGENTS.md](../use/AGENTS.md)
      describe the dialog
- [ ] MCP: `open` with an address under "Only these windows"; the window it
      opens joins the reach

## Open questions

- **Every http and https page, or loopback only?** Recommend every page: the
  tier is per session and shown, and a loopback rule fails a dev server
  reached by a LAN name.
- **Does the request list keep query strings?** Recommend keeping them, with
  userinfo dropped: the query is what makes a failed request debuggable,
  though it can carry a token.
- **Does script ship?** Recommend landing inspect first. Script is one more
  variant and one more tool on the same path.
- **Does the desk refuse a tier method sent with `devtools --agent <session>`
  for a session without the tier?** Recommend no, as for the reach.
