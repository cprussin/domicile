# The assistant's card

Draws the [`domicile-assistant`](/docs/ASSISTANT.md) service, through
`@domicile-desktop/sdk/assistant`. `create-assisting.ts` holds what the card
knows, `card.ts` picks the card, and `Assistant.tsx` draws it.

## The chord

`assistant()` holds one chord, Meta+I by default:

- A tap opens the text box. A tap while it has the keyboard puts it away, words
  kept.
- Held 250 ms, it turns the microphone on through
  [`domicile-speech`](/docs/SPEECH.md), and letting go sends what was said. So
  a tap never turns the microphone on.

`assistantHandsFree()`, Meta+Shift+I by default, talks with it hands-free: it
listens until a pause and sends, over and over, also while it works and while it
reads an answer aloud.

- Speaking over an answer quiets it at once. Five words in a row of that answer
  are dropped, as its own voice: a page it read from could be in them.
- The card stays as it was until someone speaks.
- The microphone is off while it asks about a step, so nobody in the room
  answers it.
- A failure ends it, as do the chords, **Stop listening**, closing the card and
  locking the desktop.

With the `liveVoice` option, hands-free is a [call](/docs/ASSISTANT.md#talking-live)
to OpenAI instead, and the card says who hears:

- The service has the microphone and the speakers, and nothing is read aloud
  here.
- The card keeps the call going every 10 s, and at once when what the user
  allows changes. Each turn gets a pass of its own.
- Whatever ends hands-free hangs up.
- Without an OpenAI key, the card says that it takes one and leads to Settings.

The service starts on the first press, not with the desktop: it may ask for the
keyring.

## Which card shows

| When | Card |
|---|---|
| Signed out | Sign in |
| Nothing asked yet | The text box |
| The chord is held, Talk is pressed, or hands-free | Listening with the words so far, then Writing |
| A turn is under way | Working, with its steps and a picture of its window |
| A risky step waits | The question, with what the assistant wrote |
| The turn is over | What it said, or why it could not |

A turn under way shows even once the card was put away. Close forgets the
conversation; Escape and a press outside only put it away.

## Answers read aloud

`create-speaking.ts` reads the answer to what was said, not typed, through
[`domicile-voice`](/docs/SPEECH.md#domicile-voice), once the turn is over.

- The chord, a new ask, **Stop talking** and putting the card away quiet it. It
  is always quiet before the microphone goes on, or it would hear itself.
  Hands-free, [`domicile-speech`](/docs/SPEECH.md#how-it-hears) tells them apart.
- The voice's download is offered once a session, on the answer it would have
  read. It goes on while the card is away.
- The `speak` option turns it off.

## Being let in

Signing in is where the user gives it the desktop, so `ownAgents` answers its
dialog for them, by the [pass](/docs/ASSISTANT.md#being-let-in) each ask makes.
`stored-narrowing.ts` remembers a user who gave it only windows.

## The keyboard

- The card has it only while its text box is called for (`typing`), which counts
  as an open panel.
- A question never takes it, so a key meant for a window can't answer. Meta+I
  then moves to **Don't**. Speech never answers either: it changes the
  assistant's course.
- **Allow** can't be pressed for its first half second, so a click meant for
  what was there can't answer.
- An agent with full control of the desktop could press **Allow**, as it could
  run anything the assistant would. The assistant itself can't: it waits for
  the answer.

## Windows

The window the user is in goes along, unless they or the `shareWindow` option
say no; then its id goes as `withheld`. A private window is never named.

The card is left out of recordings and casts, and hidden while locked.
