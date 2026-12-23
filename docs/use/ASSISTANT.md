# The assistant

Press Meta+I and type what you want done. Or hold Meta+I, say it, and let go.
The assistant uses your apps to do it, in windows of its own, while you keep
working.

- It shows each step, with a picture of the window it is in. **Watch it work**
  goes there. **Stop** ends it at once.
- Press Meta+I while it works to change its course.
- It asks before it sends, pays, deletes or publishes. Only a press on the card
  answers.
- It also asks when a site would get something you may not mean it to have. Turn
  on **Don't ask again** to allow that site until you close the conversation.
- It can run programs, change your files and run code in pages. A second model
  checks those steps first, and you are asked about any it isn't sure of.
- Close forgets the conversation. Escape puts the card away and keeps it.

## Hands-free

Press Meta+Shift+I and talk. It answers when you pause, and keeps listening.
Press Meta+Shift+I again or **Stop listening** to end it.

- Speak over it to interrupt it, or while it works to change its course. If your
  speakers are loud and you are quiet, it may miss you.
- It hears anyone in the room. Risky steps still need a press, and it doesn't
  listen while it asks about one.

## Sign in

The assistant runs on your ChatGPT plan and counts toward its limits. The first
time you press Meta+I, sign in with ChatGPT. Your sign-in is kept in your
keyring.

Signing in gives it full control of your desktop, as you can give
[any agent](AGENTS.md). If you stop it from the bar, your desktop asks before
letting it back in.

To talk to it, download speech recognition once, 661 MB. [Dictation](DICTATION.md)
uses the same one.

When you talk to it, it reads its answer aloud. The first time, it offers the
voice, 132 MB. Press Meta+I or **Stop talking** to quiet it.

## Privacy

- OpenAI gets what you ask, and the text, pictures and output of the windows and
  programs the assistant uses.
- It sees the window you were in when you pressed Meta+I. Press **Don't share**
  to hide it.
- It never sees private windows.
- Your voice is turned into text on your own computer. Only the text is sent.
  Its answers are read aloud there too.

## Settings

On the Assistant page of Settings, where you also sign out, or in the config:

```json
{
  "shell_options": {
    "assistant": {
      "model": "",
      "programs": false,
      "shareWindow": false,
      "speak": false
    }
  }
}
```

- `model`: an OpenAI model. Empty lets the assistant pick.
- `programs`: whether it may run programs, change files and run code in pages.
- `shareWindow`: whether it sees the window you are in unless you say no.
- `speak`: whether it reads its answers aloud when you talked to it.
