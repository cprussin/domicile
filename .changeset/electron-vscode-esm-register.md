---
"domicile": patch
---

Run VS Code's `module.register` ESM `vscode` interceptor synchronously via `module.registerHooks`, preventing a Node 26 `import()` deadlock in VS Code-based Electron extension hosts.
