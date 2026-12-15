---
"@domicile-desktop/benchmarks": patch
---

Slack starts with no link on every desktop and is timed to its first-run screen (the measure `slackLaunchSeconds` is now `slackFirstScreenSeconds`, so runs from before this no longer summarize at all); the sign-in link goes to the running app afterward, untimed, and the browser starts 30 s after the signed-in client loads. Launch retries, and the summary's list of them, are gone. Another desktop's animation callbacks outrunning its refresh are noted under the frame-rate table instead of holding the night back; no late-frame or key-lag gap beside such a desktop is called, whichever way it goes. Each shown page now counts what kept asking it to draw over the window (frame callback loops, animations started or running, SVG animation elements); a night where such a desktop's page counted any, or where Domicile's callbacks ran fast, still isn't published.
