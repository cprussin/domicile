---
"@domicile-desktop/sandbox": patch
---

Allow code loaded outside the runtime sandbox module graph to construct sealed built-in classes through `instance.constructor` (such as Node's `http.get(..., { agent: false })`), while keeping compartments and bound compartment functions refused.
