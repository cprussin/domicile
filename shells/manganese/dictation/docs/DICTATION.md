# Dictation

**Meta+M**, held, turns the microphone on. Letting go turns it off and types
what was said into the focused window. Source: `src/`.

```
Meta+M down ── `dictation start` ─▶ domicile-transcribe ─ listening, level ─▶ pill
                                                              └ partial ─▶ shown in the editor or over the pill
Meta+M up ──── `dictation stop` ──▶ `stop` ─ transcribing, text ─▶ typed or kept
```

- `create-dictation.ts` holds the state. The programs it runs are in
  [SPEECH.md](/docs/SPEECH.md).
- `useDictation`'s `program`, an argv, runs in place of `domicile-transcribe` when
  it isn't empty ([SPEECH.md](/docs/SPEECH.md#another-program)). Manganese
  takes it from its `speech` option.
- The pill says **Listening** only once the microphone's first samples come,
  and **Writing**, with the microphone off, after.
- `cleansUp` and `showsWords`, manganese's `dictation.cleanUp` and
  `dictation.showWords` options, turn [tidying](#tidying) and words shown as they
  are said on. A dictation reads them as it goes, and the download leaves out the
  model that tidies while `cleansUp` is off.
- The window is the one with the keyboard at the press. If another window, a
  panel or the lock screen has it when the text is ready, nothing is typed and
  a card keeps the text to copy.
- The microphone turns itself off after five minutes, in case the chord's
  release never comes, as when a nested desktop loses the keyboard meanwhile.
- Escape cancels, whichever window has the keyboard. It is grabbed only while
  a dictation is under way. Locking the desk cancels too.
- The pill and cards take no keyboard and are left out of captures.

## Tidying

`create-tidier.ts` has [`domicile-tidy-speech`](/docs/SPEECH.md#domicile-tidy-speech)
tidy a dictation while it goes on:

- **A sentence at a time**, once another follows it, so little is left at the
  end. "No, Wednesday" stays with the sentence it corrects (`sentences.ts`).
- **Checked:** an answer that adds words or loses ones not taken back is dropped
  (`keeps-meaning.ts`).
- **Without the program**, or for an answer dropped, only "um"s and stutters go
  (`without-fillers.ts`). Words not tidied yet show this way too.
- The text waits five seconds at most once the microphone is off.
- What another speech program hears is typed as it is, since the model knows
  English only.

## Typing

`typing.ts` joins the desk as its input method at the press
([TEXT-INPUT.md](/docs/architecture/TEXT-INPUT.md#on-screen-keyboard)) and
leaves once the text is in.

- **An editor that takes text input** gets the text whole, after a space when
  it follows a word. One that says nothing of its text, such as a terminal, gets
  the space when the last dictation went into the same window.
- **Any other window**, or a desk whose input method is another, such as
  fcitx5, gets it as key presses from `domicile type`, once the chord's
  modifiers are up.
- **While the user speaks**, an editor that takes text input shows the words
  so far as provisional text (a preedit), which the text then replaces.
  Canceling takes it back. Only its last 4000 bytes show, the most a Wayland
  message carries.
- **Words the window doesn't show** are above the pill instead: in an editor that
  takes only key presses, one that let go of them, and while another window has
  the keyboard.
- **A secret**, such as in a password field, shows nowhere while it is said.
- **Each text waits** until the editor answered the one before, or 50 ms: foot
  drops one that crosses its answer.
- **An editor that lets go of the provisional text**, as at a click elsewhere in
  the window, may keep it: Chromium does. Nothing more is shown or typed, and
  a card keeps the text to copy.
- Enter is never pressed.

## Setup

The first press finds no model, and a card offers the download of both. The card
can be hidden while it downloads; a press shows it again. With only the speech
model here, dictation works, and a card offers the other one after the first
dictation since the desk started.
