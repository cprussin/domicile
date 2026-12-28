---
"@domicile-desktop/builder": minor
"@domicile-desktop/sdk": minor
"@domicile-desktop/sdk-vite": minor
"@domicile-desktop/test-security": patch
---

Each package in a shell or app module `shellBuild` builds gets only what it was
granted. An npm dependency has no desktop, network or storage; grant one the
network in your `package.json`:
`"policy": { "dependencies": { "some-weather": { "network": { "why": "…" } } } }`.
The page's built-ins are frozen, and `window.open`, WebRTC and
`XMLHttpRequest` are refused to code with a policy. A module no package owns
fails the build. `@domicile-desktop/sdk/policy-schema` builds the schema of a
package's `policy` from the caller's zod.
