# `domicile://`: serving the shell without a port

The engine serves the shell page from a custom scheme, `domicile://`, and the
page reaches the compositor through the desktop handed to its `Shell`. No TCP
port is open.
Patches `0008`, `0009`, `0126` and `0405`.

## Why

- The shell's JavaScript needs a real origin. `file:` has none (no WebSocket,
  restricted `fetch`), and JavaScript cannot open a unix socket.
- The compositor's control channel is the desktop's control plane. It accepts
  `Spawn { command }` (run any command) and synthetic `Key` and
  `PointerButton` events into any window. It reports every window title and
  every keystroke (`AppTitled`, `Displays`, `Modifiers`).
- A loopback port exposes that to every process on the machine. An `Origin`
  check stops other browser pages but not `curl`, which forges any header. With
  no port, the only way in is the compositor's socket under
  `XDG_RUNTIME_DIR`, which is mode 700 and owned by the user.

Do not add a loopback server for a page that needs a channel. Use this scheme
and the binding.

## `domicile://shell/`

- A shell that may do only what it lists is served from
  `domicile://shell-<id>/` instead, and everything here holds for it too
  (`IsShellOrigin`). `<id>` is the first 32 hex digits of the SHA-256 of its
  package's spec (`ShellHostFor`).
  - Its storage is its own.
  - Only the shell served now has an address: another shell's would run this
    one's code with what the other stored.
  - A swap to another host is a new page in another process, with no crossfade.
    The launcher always opens `domicile://shell/`, and patch 0459 takes it to
    the shell's host.
- A standard scheme that is neither web-safe nor CORS-enabled. It has a real
  origin, and web content cannot navigate to it.
- Registered through `ContentClient::AddAdditionalSchemes`, and in each
  renderer as supporting the Fetch API, so a document `fetch()`es its own
  files (the splash reads `progress.json`).
- Only a `domicile://` document or worker gets a subresource factory for the
  scheme, bound to its origin (`ShellURLLoaderFactory::CreateForPage`). A
  renderer writes its own requests, so their initiator is not believed. The
  shell's files go only to `domicile://shell` and an app's only to its own
  origin, whether by `fetch()`, `XMLHttpRequest` or `<img>`. Navigations are gated by the scheme
  not being web-safe and by `MayShowInWebView`.
- The shell's page cannot leave it: `ShellNavigationThrottle` cancels a
  navigation it starts to any other address, in its window or a new one. A site
  goes in a `<webview>`.
- Loaded through `ContentBrowserClient::CreateNonNetworkNavigationURLLoaderFactory`
  (navigation), `RegisterNonNetworkSubresourceURLLoaderFactories`
  (subresources) and `RegisterNonNetworkWorkerMainResourceURLLoaderFactories`
  (a dedicated or shared worker's main script, which the browser fetches).
- `--domicile-shell-root` and `--domicile-shell-module` say what to serve, and
  `--domicile-shell-package` the package it is, `--domicile-shell-name` that
  package's name for itself, `--domicile-shell-bundled` that it came with
  Domicile, `--domicile-shell-permissions` (comma-separated) what it lists,
  absent when it has no list, and
  `--domicile-shell-origins` (comma-separated) what else the page may load
  from.
- Requests must resolve inside the shell root. Directory listings are off.
- Shell files and the document are served `Cache-Control: no-store`. Blink
  otherwise reuses non-HTTP responses across documents, and a rebuilt shell
  keeps its file names.
- The document and every shell file carry one `Content-Security-Policy`
  (`components/domicile/browser/shell_content_security_policy.cc`). The files
  carry it because a worker takes its policy from its own script's response,
  not from the page.
  - Scripts: only files under the shell root run, so markup the shell renders
    from outside cannot run script with the desktop. Those files may compile
    WebAssembly ([SHELL-PACKAGING.md](/docs/SHELL-PACKAGING.md#scripts)).
  - Everything else it loads: only the shell's own files, `domicile:`,
    `data:`, `blob:` and the origins the shell's `package.json` names
    ([SHELL-PACKAGING.md](/docs/SHELL-PACKAGING.md#network)).
  - No Trusted Types: `require-trusted-types-for 'script'` would refuse
    `new Worker(url)` and `innerHTML`, which shells use, and `script-src`
    already stops an injected script.
- They also carry a `Connection-Allowlist` of the shell's origin, `domicile://home`
  (for a file in a frame) and the ones it names. It stops what a Content-Security-Policy doesn't see, since a host
  name alone can carry data out:
  - Connections ahead of a load: `<link rel=preconnect>`, a link being pressed,
    and a navigation `ShellNavigationThrottle` then cancels.
  - WebRTC, which has no address to name.
  - `redirects=allow` lets a named origin redirect. The Content-Security-Policy
    checks where to.
  - Chromium answers a navigation it blocks with an error page, which would
    replace the desktop. Patch 0519 cancels it.

The fork writes the shell's HTML document
(`components/domicile/browser/shell_url_loader_factory.cc`). It sets:

- a charset, so the page is not decoded by guesswork
- a viewport, so the engine does not lay out for a phone
- a root with no margin, so the page fills the area the compositor assigned it
- a `domicile-shell-module` meta naming the shell module. The document runs no
  script: Blink's `DomicileShell` imports the module once the document is
  parsed and calls `Shell(document.body, domicile)`
- `@view-transition { navigation: auto }`. `load_shell` navigates the shell
  window (a renderer-initiated replacement, not a reload), so the shell before,
  such as the splash, crossfades into the new one over 600 ms
- no frame until `Shell` returns. Blink's `DomicileShell` holds the document's
  rendering until then, so the crossfade is into the shell, not an empty white
  page

## Frames in the shell's page

A frame that would have the shell's origin has an opaque one instead, as from
`CSP: sandbox`: an empty frame, a `srcdoc`, a `blob:` or a file of the shell's
own. The page and the frame can't reach into each other, and the frame has none
of the shell's storage or interfaces (patch 0461).

- The flag is on the document, not the frame, so what the frame shows next
  doesn't inherit it. Chrome's PDF viewer doesn't run under it. A frame inside
  such a document does inherit it.
- `NavigationRequest::ComputePoliciesToCommit` sets it for a navigation.
  `RenderFrameHostImpl::InitializePolicyContainerHost` and
  `WebLocalFrameImpl::CreateChildFrame` set it for the empty document a frame
  starts on, one in each process, and must agree.
- `domicile://home/` has an origin of its own, so a PDF from there still shows.
- `DomicileShell` runs no shell in a frame.

## Dev server

`domicile dev <entry>` serves a shell from its source with Vite, for hot
module replacement
([WRITING-A-SHELL.md](/docs/WRITING-A-SHELL.md#hot-module-replacement)). The
page stays on `domicile://shell/`, so it keeps its origin, its CSP and its
capabilities, and no TCP port opens.

- The builder runs Vite's dev server on a unix socket in `XDG_RUNTIME_DIR`,
  mode 600 (`tools/builder/src/serve.ts`).
- `load_shell` with `"dev_server": true`, or `--domicile-shell-dev-server` at
  launch, makes the shell root that socket. The supervisor passes the switch
  again when it restarts the engine.
- The engine still writes the document. It imports `domicile-dev-shell.js`,
  which runs what Vite's plugins add to a page (its client, React's Fast
  Refresh preamble), then exports the entry's `Shell`.
- Every other request under `domicile://shell/` goes to the socket as one
  HTTP/1.0 request on its own connection, with its path, query, method and
  body. The response streams back as it arrives, with `Cache-Control:
  no-store` and the shell's policy in place of the server's
  (`components/domicile/browser/shell_dev_server.{h,cc}`).
- A WebSocket to the page's own origin is not possible, so Vite's client gets
  its updates from one long `GET /@domicile/hmr`, one JSON message per line,
  and sends its messages with `POST /@domicile/hmr?client=<id>`.
- When the dev server is gone, the page's imports fail, and the engine logs
  why.

## `domicile://home/`

The user's home directory, for launcher previews (an `<img>`, `<video>` or PDF
of a file search found). Beyond the shell root's containment it refuses:

- any path containing a dotfile (the file index uses the same rule)
- any request that is not from `domicile://shell`, so nothing else can probe
  which files exist. The shell may `fetch()` from home.
- a shell whose `package.json` doesn't list `files`
  ([SHELL-PERMISSIONS.md](/docs/SHELL-PERMISSIONS.md)), and every worker
- every request while the desk is locked

## `domicile://app-<id>/`

An app module's files ([APP-MODULES.md](APP-MODULES.md)), one host per app.

- `<id>` is the first 32 hex digits of the SHA-256 of the app's root, so each
  directory has its own origin and storage
  (`components/domicile/browser/app_roots.h`).
- Served only for an app `run_app` added. The bare root is a document the
  engine writes, naming the module in a `domicile-app-module` meta; Blink's
  `DomicileApp` calls its `main`.
- Files are served `Cache-Control: no-store`, as the shell's are. No
  Content-Security-Policy: an app sets its own.
- Cross-origin isolated, as the shell is. See
  [Cross-origin isolation](#cross-origin-isolation).
- Shown only in the window `run_app` opened for it
  (`WebViewGuest::PinToApp`). `MayShowInWebView` and the guest's navigation
  throttle refuse it in any other `<webview>`.
- The shell's interfaces bind only for `domicile://shell`'s origin. An app
  binds `AppChannel` instead: system calls only.

## Cross-origin isolation

`domicile://shell` and every `domicile://app-<id>` are cross-origin isolated,
always, with no headers.

- `crossOriginIsolated` is true and `SharedArrayBuffer` exists, in the page and
  its workers. Threaded wasm and tools that check `crossOriginIsolated`, such
  as the TypeScript service, work.
- Nothing is enforced: no COOP, COEP or Document-Isolation-Policy. What the
  page loads is not checked for CORP, so images, fetches and iframes from other
  origins load as before.
- These pages run with the desktop's trust, as a native program does, so they
  are trusted with shared memory. `<webview>` pages and `domicile://home` are
  not isolated.
- `ContentBrowserClient::IsCrossOriginIsolatedByEmbedder` names the origins
  (`IsCrossOriginIsolatedOrigin`). `NavigationRequest` then isolates the
  document as Document-Isolation-Policy does: its own process and a concrete
  isolation key (patch 0225).

## The control channel

- `--domicile-control-socket` names the compositor's socket. The engine holds
  it, not the page.
- `components/domicile/mojom/control_channel.mojom` defines the protocol.
- [CONTROL-CHANNEL.md](/platform/core/engine/docs/CONTROL-CHANNEL.md) has
  the details.
