# The assistant

`domicile-assistant` is the assistant built into the desk. The user says what
they want; it uses their apps for them, in windows of its own, on the user's
ChatGPT plan or an API key of theirs.

It is a user service, not a part of the compositor. The shell draws it.

## How it works

1. The shell sends what the user asked over D-Bus.
2. The assistant asks a model, with the tools `domicile mcp` serves.
3. It runs the tools the model calls and sends back what they answer, until the
   model is done.

It drives the desk through [`domicile mcp --ask-first`](CLI.md#asking-first), as
any other agent does: it has its own pointer and keyboard, and the bar shows it
while it works.

## Being let in

It asks to use the desk through the dialog every agent asks through. A shell
that already told the user what the assistant can do can answer for them:

- The shell puts a random `pass` in its `Ask`. The assistant hands it on as
  `DOMICILE_AGENT_PASS`, and it comes back on the dialog's request, which only
  the shell can read. So the shell knows the assistant by the pass, never by
  its name, which any program can take.
- Manganese lets each pass in once, and says so on its sign-in card.
- **Stop** in the bar ends that: the same ask gets the dialog. So does a user
  who gave it windows instead of the desk, until they give it the desk again.
- Without a pass, the user answers the dialog.
- It stays in until its turn ends. An agent that says nothing for two minutes is
  [let go](AGENTS.md), so the assistant pings `domicile mcp` while it thinks or
  tries a desktop.

## Signing in

- Sign in with ChatGPT, in the browser. It uses the plan's own limits.
- The sign-in is kept in the user's keyring (the Secret Service). Without a
  keyring it can't sign in.
- Signing out forgets it, and ends it at OpenAI.

## Using another model

With an API key, kept in the same keyring, it can think with a model of
OpenAI's, Claude, Gemini, or any that OpenRouter runs. The user pays for each
use.

- What it uses is `Ask`'s `model`:

  | `model` | What it thinks with |
  |---|---|
  | None | The ChatGPT plan when signed in. Without it, the first there is a key for of OpenAI, Claude, Gemini and OpenRouter. |
  | `openai`, `claude`, `gemini`, `openrouter` | Their usual model: `gpt-6-sol`, `claude-opus-5-6`, `gemini-pro-latest`, `openrouter/auto`. `openai` uses the plan when signed in. |
  | A model id | That one. An id with a `/` is OpenRouter's, `claude-…` is Claude's, `gemini-…` is Gemini's, and any other OpenAI's. |

- The [second model](#what-it-asks-about) is a small one of the same company's.
  OpenRouter has none, so the model that works judges too.
- The conversation goes on when the model changes. The new one gets all of it
  but the old one's own reasoning.
- Claude Opus 5.6 needs an account that keeps data for 30 days. For a request
  Claude's safety filters stop, Anthropic answers with another Claude model.
- Any program the user runs can set a key, as it can in the keyring itself. No
  program can read one back from the assistant.

## Talking live

With an OpenAI API key, the user can talk with it as on a call: they and it can
talk over each other. OpenAI bills each minute.

- `Call` connects to OpenAI's Live API (`gpt-live-1.2`). The sound is
  [`domicile-voice --call`](SPEECH.md#domicile-voice)'s.
- The voice model has no tools. When the user wants something done, it hands
  over, and what they said is a turn as any other: with the model of their
  choice, and every step [asked about](#what-it-asks-about) as ever. So a page
  that talks the voice round has only talked.
- The voice is told what is being done and what came of it, and says it.
- While a step waits, the microphone is not sent and nothing said counts. Only
  a press answers.
- The second model is told what the user said without what the voice said too:
  the microphone may have heard the speakers.
- A call ends with `HangUp`, 30 s after the shell last sent `Call`, or after
  two minutes in which the user says nothing and nothing is done.

## What the model's company gets

This goes to whoever runs the model: OpenAI, Anthropic, Google, or OpenRouter
and the company it picks.

- What the user asks, and which window they were in, unless they chose not to
  share it. Only its id goes with the ask: a page picks its own title, so that
  would be a page speaking in the user's place.
- What each tool answers: the text of windows it reads, pictures it takes, and
  the output of programs it runs. All of it is sent again with each step until
  the conversation is cleared, older pictures aside. In a long one, the oldest
  steps' answers and long texts are left out.
- On a call, OpenAI also gets the microphone's sound, the last 20 things said
  before it, and what came of each turn, whoever's model did it.
- OpenAI stores none of it as an API response (`store: false`). The plan's or
  the API's own data terms apply.

Private windows never reach it, as for every agent.

## What it asks about

The rules in [Asking first](AGENTS.md#asking-first) find the steps, and the
page can't talk them round, since they read the window and not the model's word.

| Step | What happens |
|---|---|
| Sends, pays, deletes, publishes | The user is asked, always. |
| Types into a page, or opens an address | A second model judges whether it gives the site something the user didn't mean it to have. The user is asked unless it answers `ALLOW`. An address the user wrote themselves just opens. |
| A program, code in a page, a file, a press on something with no name, a change in the shell or Settings, showing a desktop it made | The same. |
| Anything else | It runs. |

- After a yes, the step is read again. If the page changed what it does, the
  user is asked again. One that changes after a third yes is refused.
- A yes can cover later steps, until the conversation is cleared: typing and
  addresses on one site, or the very same program, code or file. Never a send, a
  payment or a deletion: the same **Send** sends anything to anyone, and the
  page is what says to whom.
- It can't run the shell's `assistant` and `dictation` commands, so it can't
  talk to itself.

- Stopped from the bar, or refused, the turn ends. The assistant can't ask to be
  let in again: the user's next message does.
- A turn pauses after 100 rounds, until the user says to go on, since each costs
  them.

The second model sees what the user asked, the assistant's own account of what
it did, the step, and what the assistant typed in that window. More than 8,000
characters of that go to the user instead. It never sees a page, a file or a
program's output.

With `programs` off:

- `exec`, `browser_eval`, `browser_choose_files`, the shell's `exec` command,
  local files and the Files app's addresses (`domicile://files/…`) are refused.
- Every unread step asks the user, since Enter in a terminal runs a program too.

Limits:

- The second model can be wrong. It is one layer: Stop, the bar's pill and the
  user watching are others.
- The words that find a send are English, and a page can name a button
  anything.
- Single letters pressed one at a time in a page's field don't ask, and could
  spell something out. The next step that asks shows them.
- `withheld` hides a window from the assistant's tools. A program it runs could
  still find it.

## Making a desktop

The user describes a desktop; the assistant writes it, tries it where they can't
see it, and shows it to them. Its tools for that, beside the desk's:

| Tool | What |
|---|---|
| `desktop_guide` | Reads Domicile's own documents, a section at a time. |
| `list_desktops`, `read_desktop` | The desktops it made, and their files. |
| `write_desktop`, `change_desktop` | Writes `.ts`, `.tsx`, `.css` and `.svg` files under a desktop's `src/`. |
| `try_desktop` | Builds and runs it on a hidden desk, and answers its errors and a picture. |
| `show_desktop` | [Tries it](architecture/TRYING-A-SHELL.md) on the user's desk, with their windows open. |

- Each is a shell of its own in `~/.local/share/domicile/desktops/`, which
  `domicile` runs like any other. Settings lists them under Shells, with the
  picture taken when each was last shown.
- **Changes** the user types on the card over it start a turn with these tools
  alone, for that desktop alone. Showing the result asks nothing.
  - The user sees whole changes only: when one fails or they press **Stop**, its
    files go back to what is on screen, and the card says so.
  - **Undo** shows the version before the last change, without the model.
  - Another step waiting for a yes gets a no, since a tried desktop can't ask.
- **Showing one** asks as [above](#what-it-asks-about). The first time, Domicile
  also [asks the user](SHELL-PERMISSIONS.md#before-your-shell-first-runs). It is
  refused until the desktop ran as it is.
- **Changing one the user was shown**, or ran from Settings, asks as well, before
  a file is written: it may be the one they use, and the next start runs its files. Letting it use
  more always asks the user. The card's changes ask nothing, as they asked for
  them.
- Its [permissions](SHELL-PERMISSIONS.md) are the ones a bar, a launcher and
  windows need, never one that reads the user's own things. Its build installs
  nothing (`"installs": false`), and opens no other file of the user's
  (`"outside": false`).
- Once the user edits its `package.json`, the assistant leaves that desktop
  alone, since they may have let it do more.
- **The hidden desk** has an empty home, no session bus and no network: what it
  loads comes from the assistant's three sample websites. Stop ends it.
- A desktop that shows websites can open an address of its own choosing once the
  user sees it, never before.

## For shells

`@domicile-desktop/sdk/assistant` wraps all of this. Without it:

`com.domicile_desktop.Assistant` on the session bus, object
`/com/domicile_desktop/Assistant`, interface `com.domicile_desktop.Assistant1`.
D-Bus starts it on the first call. Only the desktop's own process may call it,
but for `Account`, `Keys`, `SetKey` and `SignOut`, which Settings calls.

| Member | What |
|---|---|
| `State() → s` | What to show, in JSON. |
| `Account() → s` | `State`'s `account`, in JSON. |
| `Keys() → s` | `State`'s `keys`, in JSON. |
| `SetKey(s provider, s key)` | Keeps an API key for `openai`, `claude`, `gemini` or `openrouter`. An empty one forgets it. |
| `Changed` | Signal: read `State` again. It carries nothing, since any program can hear it. |
| `SignIn() → s` | Starts signing in and answers the page to open. |
| `CancelSignIn()` | Gives it up. |
| `SignOut()` | Signs out and clears the conversation. |
| `Ask(s request)` | Starts a turn. During one, joins it, and says no to a step that waits. |
| `Answer(s id, s answer)` | Answers `State`'s `ask`: `no`, `yes`, or `yes-from-now-on` for what its `again` covers. An old `id` does nothing. |
| `Call(s request)` | Starts a call, or keeps the one there is going ([Talking live](#talking-live)). `request` is `Ask`'s, whose `text` is not used. The next turn goes by the latest, so give each a `pass` of its own. |
| `HangUp()` | Ends the call. What it had the assistant do goes on. |
| `Stop()` | Ends the turn and its hold on the desk, right away. |
| `Clear()` | Stops, and forgets the conversation. |

`Ask`'s request, in JSON:

| Field | What |
|---|---|
| `text` | What the user asked. |
| `window` | The id of the window they were in, or `null`. |
| `pass` | What its request to use the desk comes with ([Being let in](#being-let-in)), or `null`. |
| `withheld` | Ids of windows it may not see. |
| `programs` | Whether it may run programs, read files and run code in pages. |
| `model` | What to think with ([Using another model](#using-another-model)), or `null`. |

`State`'s answer:

| Field | What |
|---|---|
| `account` | `kind`: `unknown`, `signed-out`, `signing-in`, or `signed-in` with `email`. |
| `keys` | Whose API keys it has: any of `openai`, `claude`, `gemini` and `openrouter`. |
| `phase` | `idle`, `working` or `asking`. |
| `entries` | The conversation: `kind` is `you`, `said` or `did`, each with `text`; `did` has `status`: `running`, `done` or `failed`. |
| `ask` | `{id, what, wrote, again}`, or `null`: the step that waits, what the assistant typed in that window, and the later steps a yes could cover, or `null`. |
| `call` | `kind`: `connecting`, or `on` with `heard`, what the user is saying. `null` without a call. |
| `failure` | `{kind, detail}`, or `null`: `signed-out`, `limit-reached`, `unreachable`, `refused`, `desk`, `keyring`, `key` for an API key that was turned down, or `sound` for a call without a microphone or speakers. |
