# @domicile-desktop/test-harness-stories

## 0.0.1

### Patch Changes

- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 6b23c21: A Storybook harness stopped by SIGINT, SIGTERM or SIGHUP, as turbo stops its other tasks once one fails, dies of the signal rather than failing as though its page had closed.
