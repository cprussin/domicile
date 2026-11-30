# Capability policy

`capabilities.json` says, for each package of Domicile's own shipped code, what
it may use: the capabilities its code reaches for, and every network address
it names. It is generated from the code, except for each address's `kind` and
`why`, which are written by hand.

```json
"shells/manganese/bar-modules/gmail": {
  "capabilities": ["network"],
  "endpoints": {
    "https://oauth2.googleapis.com/token": {
      "kind": "fetched",
      "why": "The Gmail bar item: trades the sign-in code, and later the refresh token, for an access token."
    }
  }
}
```

Two checks read it:

- **Before merge**, the security gate holds a pull request whose code uses a
  capability (`new-capability`) or names an address (`new-endpoint`) that its
  package lacks here. A change to this directory is itself a `sensitive-path`
  finding, so either merges only with a signed approval of its short diff. See
  [test/security](/test/security/README.md).
- **At run time**, the engine's choke point allows the requests Domicile's own
  code makes only to the `fetched` addresses. It is report-only until the
  reports run clean.

## Capabilities

`network`, `process`, `environment` and `dynamic-global`: see
[test/security/src/capabilities.ts](/test/security/src/capabilities.ts) for
what counts as each.

## Endpoints

An endpoint is a URL with its query and fragment dropped and each
interpolation written `{}`. Hosts reserved for tests and documentation, and
loopback, are left out, as are tests, the website and comments.

| `kind` | Meaning |
|---|---|
| `fetched` | The desktop sends a request to it on its own: the only kind the choke point allows. |
| `opened` | Only ever handed to Domicile's open path (`browser.open`, `openPrivate`, `domicile open`), which loads it as a page in a window: a link the user presses, a search they type, an app they start, a window that loads hidden like Messages. Domicile's code never requests it any other way. |
| `not-fetched` | Text that only looks like a URL, which nothing requests: an XML namespace, a schema id, an OAuth scope name, help text, an address printed for the user. |
| `build-only` | Fetched only by a build or maintenance script, never by a desktop. |

`why` says what reaches the endpoint and what it carries.

An endpoint whose host is built at run time, such as `https://{}` for an
address the user typed, stands for any host. It also carries a generated
`files`: each file of the package that names it, and how many lines there do.
A use in any other file is a `new-endpoint` finding, and one more in a listed
file changes its count here, which is a `sensitive-path` finding. It may never
be `fetched`.

Addresses built entirely at run time, from a variable with no literal (a site's
favicon), can't be listed here; the choke point is what sees those.

## Regenerating

After a code change:

```sh
bun test/security/src/tree-capabilities.ts > capabilities.json.new &&
  mv capabilities.json.new platform/core/capabilities/capabilities.json
```

A new endpoint comes out with an empty `kind` and `why`, and
`test/security/tests/test-capabilities-match-the-tree.sh` fails until both are
filled in.
