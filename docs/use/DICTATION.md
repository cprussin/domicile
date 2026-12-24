# Dictation

Hold Meta+M and talk. Let go, and what you said is typed where your cursor is,
with punctuation.

- The microphone is on only while you hold the keys. A pill at the bottom of
  the screen is red while it is on and gray once it is off.
- Press Escape, or Cancel on the pill, to throw it away.
- Enter is never pressed, so you can read a message before you send it.
- If you switch windows before the words are ready, nothing is typed. A card
  keeps them for you to copy, until you dictate something else.
- It understands English.

It works in any window you can type in: pages, terminals and apps.

## The first time

The first time you hold Meta+M, a card offers to download what dictation needs,
661 MB. You do this once. If the download stops, it goes on from there.

## Privacy

Your voice is turned into text on your own computer. It is never sent anywhere
or saved, and nothing listens while you aren't holding the keys. Recordings and
shared screens don't show the pill.

## Use other keys

Bind `dictation()` from
`@domicile-desktop/manganese-window-management/keyboard/commands` to a chord
with Ctrl, Alt or Meta in it. [Add your own](KEYS.md#add-your-own) shows
how.

Speech is recognized by NVIDIA's
[Parakeet TDT 0.6B v2](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2),
used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
