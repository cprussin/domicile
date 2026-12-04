---
---

The security gate now reads these as uses its package's policy must list: a process's environ file (however its path is escaped), `environ` and `__environ`, `getenv` through libc or an aliased `env!`, compiled-in variables, loaded libraries and `dlsym`, and Rust `extern` blocks.
