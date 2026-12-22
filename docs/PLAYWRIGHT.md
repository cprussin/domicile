# Scripting the desktop with Playwright

A script drives the desktop's browser windows over the Chrome DevTools
Protocol, as Playwright drives Chrome. It drives your own windows, with your
own sign-ins, so it's off until you turn it on.

## Let a script in

1. Turn it on in the config ([SHELL-CONFIG.md](SHELL-CONFIG.md#agents)):

   ```json
   { "agents": { "debugging": true } }
   ```

2. Run the script. The desktop asks about it as it does an agent
   ([AGENTS.md](AGENTS.md)). Pick **Full control**: a script drives every
   window, so it's refused with only some.
3. While it runs, its name sits in the bar. **Stop** there hangs up on it, and
   so does turning `agents.debugging` off.

## What it reaches

| | |
|---|---|
| Browser windows | Every one, with its frames and workers. |
| The shell's page | Only when asked for. Refuses input and pictures while it shows a private window. |
| Private windows | Never. |
| Cookies | Every site's, in every profile but private ones. |
| A locked desktop | Nothing, until it's unlocked. |

A script can't quit the browser, clear cookies, or change where downloads go:
those are yours. Pages load only `http`, `https` and `data` addresses. The full
list of methods is `debug_pipe_rules.cc`, and
[CONTROL-CHANNEL.md](/platform/core/engine/docs/CONTROL-CHANNEL.md) says why.

## Without Playwright

`domicile debug-pipe` ([CLI.md](CLI.md#domicile-debug-pipe---shell-name))
carries the protocol on stdin and stdout, one JSON message per line, for any
other DevTools client.
