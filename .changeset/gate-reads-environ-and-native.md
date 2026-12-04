---
---

The security gate now reads these as uses its package's policy must list: a process's environ file (however its path is escaped or ended), `environ` and `__environ`, `getenv` through libc or an aliased `env!`, compiled-in variables, loaded libraries and `dlsym` (also handed on, as `&dlopen`), Rust `extern` blocks, raw identifiers, `asm!` and C++ `asm`, `include_bytes!` of an unpinned path, `$x!` in `macro_rules!`, `link_section`/`no_mangle`/`export_name`, C++ `constructor` attributes and `main`'s `envp`, and C++ macro bodies.
