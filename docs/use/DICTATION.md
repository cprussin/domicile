# Dictation

Hold Meta+M and talk. Your words appear at your cursor as you say them,
underlined while they can still change. Let go, and they are typed there, with
punctuation.

Dictation leaves out your "um"s, repeats and false starts: "Let's meet on, let's
meet Tuesday, no, Wednesday" is typed as "Let's meet Wednesday." It keeps your
own words otherwise, and never answers what you say or acts on it.

![A sentence spoken into a note](../media/tour-dictation.png)

- The microphone is on only while you hold the keys. A pill at the bottom of
  the screen is red while it is on and gray once it is off.
- Press Escape, or Cancel on the pill, to throw it away.
- Enter is never pressed, so you can read a message before you send it.
- If you switch windows or click elsewhere before the words are ready, a card
  keeps them for you to copy, until you dictate something else. Some apps also
  keep the words that had appeared.
- Some apps can't show words as you talk. The words appear above the pill, and
  are typed when you let go.
- In a password field, nothing shows until you let go.
- It understands English.

It works in any window you can type in: pages, terminals and apps.

## The first time

The first time you hold Meta+M, a card offers to download what dictation needs,
1.1 GB. If you used dictation before 1.5, a card offers the 484 MB that clean up
what you say. You do this once. If the download stops, it goes on from there.

## Change how it works

On Settings' **Apps** page, both on unless you turn them off:

- **Show words as I talk:** off, nothing shows until you let go.
- **Clean up what I say:** off, every word is typed as you said it, "um"s
  included, and the first download is 661 MB.

A change takes effect the next time you hold the keys.

## Privacy

Your voice is turned into text on your own computer. It is never sent anywhere
or saved, and nothing listens while you aren't holding the keys. Recordings and
shared screens don't show the pill.

## Use another speech program

Dictation can turn speech into text with a program you pick, such as one for
your language. Add the program, then each of its arguments, under
**Speech-to-text program** on Settings' **Apps** page, or:

```json
{ "shell_options": { "speech": ["my-speech", "--model", "small"] } }
```

- Each item is one argument, passed as written, with no shell.
- The program must write the lines and read the commands in
  [Speech to text](../SPEECH.md#another-program).
- When the list is empty, dictation runs the built-in program. What this page
  says of privacy, English, the download and cleaning up holds for that program
  only.

## Use other keys

Bind `dictation()` from
`@domicile-desktop/manganese-window-management/keyboard/commands` to a chord
with Ctrl, Alt or Meta in it. [Add your own](KEYS.md#add-your-own) shows
how.

Speech is recognized by NVIDIA's
[Parakeet TDT 0.6B v2](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2),
used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It is
cleaned up by [S1-mini](https://huggingface.co/superwhisper/s1-mini) by
Superwhisper.
