# @domicile-desktop/showcase-kit

What the [showcase shells](../README.md) share: how a desktop behaves, with no
look of its own. Each shell's stylesheet dresses the plain elements it draws.

| Path | What |
|---|---|
| `src/desk.tsx` | The desk's windows, apps and pages in one list, and which has the keyboard. |
| `src/AppView.tsx`, `src/PagePane.tsx` | An app's window, and a browser window from its toolbar down. |
| `src/usePageQuestion.ts`, `src/QuestionForm.tsx` | Every question a page asks, in one shape and one form. |
| `src/page-commands.ts`, `src/page-problem.ts` | A browser window's keys and menu, and what to say when a page fails. |
| `src/ShellDialogs.tsx`, `src/dialog-theme.ts` | The dialogs apps ask for, in the shell's colors. |
| `src/notices.ts`, `src/NoticeBody.tsx` | Notifications, and which are up now. |
| `src/LockSheets.tsx`, `src/LockForm.tsx` | The locked desk. |
| `src/floating.ts`, `src/drag.ts`, `src/Handles.tsx` | Moving and resizing windows. |
| `src/finder.ts`, `src/installed-apps.ts`, `src/launch.ts` | What a launcher finds, and opening it. |
| `src/shell-commands.ts` | A shell's keys and `domicile send-shell`, as one stream of commands. |
| `src/readouts.ts`, `src/sound.ts`, `src/clock.ts` | Battery, network, volume and time. |
| `src/kept.ts`, `src/useKept.ts` | What a shell remembers between runs. |

```sh
bun run turbo test --filter @domicile-desktop/showcase-kit
```
