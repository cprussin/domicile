# @domicile-desktop/mcp

## 0.1.0

### Minor Changes

- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.

### Patch Changes

- 3768ae7: An agent that calls a tool while the compositor or its shell restarts is told to try again, instead of that you refused it, and its next call asks you. `domicile agent` exits 3 when you refuse the agent, as when you stop it, and 1 when the desktop is away.
- 8fa0909: `domicile devtools` sends `Input.synthesizeTapGesture` and `Input.synthesizeScrollGesture`, so an agent or a test can tap and swipe a page made for fingers.
- 67fafaf: A web page, picture or PDF an agent opens from disk opens on the agent's own
  workspace, as a link does. `open` answers with the window a file opened in, or
  says that none of the agent's showed it.
- 0f3235c: `browser_key`'s `Space` sends the DOM key `" "`, so it presses a page's focused button or checkbox.
- 38f7d43: An agent you share only some windows with can't close a window without naming it, so narrowing what an agent reaches holds for the window its keyboard was in too.
- b204582: After an agent's `open` or `exec` with `show_to_user` fails, its next window opens on its own workspace. A `batch` says when a view it pressed in waits on a file chooser.
- 7370d0d: `browser_text` reads a page that lays out a node the engine computes no style
  for, such as Wikipedia's, instead of saying its layout can't be read.
- 7b71771: `browser_text` marks a heading with its `#`s on a line of its own even when a
  page lays it out inline, such as Wikipedia's section headings, unless it is in
  a table's cell. `browser_snapshot`
  of a ref that lists nothing says so instead of answering empty.
- 8fa0909: `domicile devtools` opens Chrome DevTools, console included, on the shell's page or a browser window's, in a browser window of its own. The agents' command is renamed `domicile call-devtools`, and agents can't drive a DevTools window.
- 8731989: `browser_type` with no `ref` fills in the date or time field that has focus, in the page or in a frame of its site. It answered `typed` and left the field empty.
- 0d63588: GTK apps start with the desktop's icon theme, font and other settings, not only when one changes. A sandboxed editor can save the file it opened. A document printed on another paper size is laid out for that paper. A file dialog that asks for text files also shows Markdown, JSON and code. An agent you stopped or refused stays out until you tell it to ask again.
- 3292415: A window an agent types, keys, navigates or acts in by ref shows as the agent's, as one it clicks does.
- 49efd10: Agents read what a page shows in a frame of its own site, such as an embedded editor or form, and are told of a frame they can't read.
