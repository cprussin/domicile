---
---

The security gate reads `child_process`, `cluster` and native code however they are reached (`import()`, `require`, a re-export, `Reflect`), and code the reader cannot see (`bun:ffi`, `node:vm`, `node:module`, `node:wasi`, `.node` addons, `process.dlopen`, `process.binding`), and any member reached by a name built from parts.
