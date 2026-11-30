# Network policy

`endpoints.json` lists every network address Domicile's own shipped code
names. Both halves of the network lockdown read it:

- **Before merge**, the security gate's `new-endpoint` rule holds a pull
  request whose code names an address this file doesn't list for that
  package. A change to this directory is itself a `sensitive-path` finding, so
  a new address merges only with a signed approval of its one-entry diff. See
  [test/security](/test/security/README.md).
- **At run time**, the engine's choke point allows the requests the desktop
  makes on its own only to the `fetched` entries. It is report-only until
  the reports run clean.

Each entry is an endpoint: a URL with its query and fragment dropped and each
interpolation written `{}`.

```json
"https://oauth2.googleapis.com/token": {
  "kind": "fetched",
  "packages": ["shells/manganese/bar-modules/gmail"],
  "why": "The Gmail bar item: trades the sign-in code, and later the refresh token, for an access token."
}
```

| `kind` | Meaning |
|---|---|
| `fetched` | The desktop sends a request to it on its own: the only kind the choke point allows. |
| `opened` | Only ever handed to Domicile's open path (`browser.open`, `openPrivate`, `domicile open`), which loads it as a page in a window: a link the user presses, a search they type, an app they start, a window that loads hidden like Messages. Domicile's code never requests it any other way. |
| `not-fetched` | Text that only looks like a URL, which nothing requests: an XML namespace, a schema id, an OAuth scope name, help text, an address printed for the user. |
| `build-only` | Fetched only by a build or maintenance script, never by a desktop. |

- `packages` is generated. `kind` and `why` are written by hand: `why` says
  what reaches the endpoint and what it carries.
- Regenerate after a code change:

  ```sh
  bun test/security/src/tree-endpoints.ts > endpoints.json.new &&
    mv endpoints.json.new platform/core/network-policy/endpoints.json
  ```

  A new endpoint comes out with an empty `kind` and `why`, and
  `test/security/tests/test-endpoints-match-the-tree.sh` fails until both are
  filled in.
- An endpoint whose host is built at run time, such as `https://{}` for an
  address the user typed, stands for any host, and is a different thing in
  each place that builds it. So it is listed file by file, each with its own
  `kind`, `why` and generated `uses` (how many lines there name it), and no
  file may make it `fetched`:

  ```json
  "https://{}": {
    "files": {
      "shells/manganese/address/src/typed-address.ts": {
        "kind": "opened",
        "uses": 1,
        "why": "The address bar: a host the user typed, opened as a page."
      }
    }
  }
  ```

  A use in any other file is a `new-endpoint` finding, and one more in a
  listed file changes its `uses` here, which is a `sensitive-path` finding.
- Addresses built entirely at run time, from a variable with no literal (a
  site's favicon), can't be listed here; the choke point is what sees those.
