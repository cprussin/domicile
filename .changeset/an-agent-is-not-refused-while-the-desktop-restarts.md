---
"@domicile-desktop/agents": patch
"@domicile-desktop/mcp": patch
"@domicile-desktop/launch": patch
"domicile": patch
---

An agent that calls a tool while the compositor or its shell restarts is told to try again, instead of that you refused it, and its next call asks you. `domicile agent` exits 3 when you refuse the agent, as when you stop it, and 1 when the desktop is away.
