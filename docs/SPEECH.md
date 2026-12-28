# Speech

Three programs turn speech into text and back on this computer. Manganese's
[dictation](/shells/manganese/dictation/docs/DICTATION.md) and
[assistant](/shells/manganese/assistant/docs/ASSISTANT.md) run them; any shell
or program can.

| Program | Does | Network |
|---|---|---|
| `domicile-speech` | Records the default microphone until told to stop, then says what it heard | None |
| `domicile-voice` | Reads text aloud on the default output | None |
| `domicile-speech-model` | Downloads the models of the other two | `curl`, to pinned addresses |

They are apart so `domicile-speech`, which hears the microphone, never uses
the network ([PACKAGE-POLICY.md](PACKAGE-POLICY.md)).

## `domicile-speech`

One run is one recording. The microphone is on from its start until `stop`,
or for five minutes: then it turns itself off as if told to,
but with `--until-pause`.

- `--live`: also says what it heard so far.
- `--until-pause`: waits for someone to speak, however long, and stops itself
  about 1.25 s after they do. It also records what the default output plays, to
  take that out of what the microphone hears.

It writes a JSON object a line to stdout:

| Line | Means |
|---|---|
| `{"kind":"not_downloaded","bytes":661288526}` | The model is not here. The only line; the microphone stays off |
| `{"kind":"listening"}` | The microphone is on |
| `{"kind":"level","level":0.4}` | How loud it is, 0 to 1, 15 times a second |
| `{"kind":"begun"}` | Someone began to speak, with `--until-pause`. What they said from a second before is kept |
| `{"kind":"partial","text":"Hi"}` | What was said so far, with `--live`. Later words can change it |
| `{"kind":"transcribing"}` | The microphone is off |
| `{"kind":"text","text":"Hi there."}` | What was said, empty for nothing. The last line |

It reads commands from stdin, one a line:

- `stop`: turn the microphone off and say what it heard.
- `cancel`, or closing stdin: turn it off and forget what it heard.

It exits with 0, or with 1 and why on stderr.

## Another program

Manganese's `speech` shell option names a program for dictation to run in
place of `domicile-speech`, as an argv
([Dictation](use/DICTATION.md#use-another-speech-program)). When the option is
empty, as it is by default, dictation runs `domicile-speech`. The program keeps
the lines and commands above:

- Every line on its stdout is one of them, written as it happens. Any other
  line fails the dictation.
- It never writes `not_downloaded`: that line offers to download
  `domicile-speech`'s model. Without it, the download card never shows.
- One run is one recording. A run that isn't canceled ends with a `text` line,
  then exits. Exiting without one fails the dictation.
- It turns the microphone off by itself if `stop` never comes, as
  `domicile-speech` does after five minutes.
- Manganese cancels by closing stdin, and never writes `cancel`.
- Whether it uses the network is up to the program, which the user picks.
## `domicile-voice`

One run reads one answer aloud, in English. It reads commands from stdin, one a
line:

- `say <text>`: say this after what came before.
- `end`: there is no more. It exits once all is said.
- Closing stdin: go quiet at once and exit.

It writes a JSON object a line to stdout:

| Line | Means |
|---|---|
| `{"kind":"not_downloaded","bytes":131889583}` | The voice is not here. The only line |
| `{"kind":"speaking"}` | The first sound is playing |

It exits with 0, or with 1 and why on stderr.

`domicile-voice --call` is the sound of a call instead: it plays stdin, and
writes what the microphone hears to stdout, without what the speakers play.
Both are raw: mono, 16-bit little-endian, 24 kHz. It ends with stdin.

## `domicile-speech-model`

Downloads what is missing and exits with 0 once the model is here: the one
`domicile-speech` runs, or `domicile-voice`'s for `domicile-speech-model voice`. It writes
`{"held":1000,"bytes":661288526}` four times a second. Closing its stdin stops
it, and the next run goes on from there. Each file is checked against its
SHA-256 before it takes its name. Hugging Face redirects to its own file
servers for them.

Each model is kept in a directory of its own in `$XDG_STATE_HOME/domicile/speech/`.

## How it hears

- **Recording:** `parec`, 16 kHz mono. Ending it turns the microphone off, so
  sound panels show it on only while it is.
- **Model:** NVIDIA's Parakeet TDT 0.6B v2, quantized to 8 bits, in the ONNX
  files sherpa-onnx exports. CC BY 4.0. English.
- **Runtime:** [`rten`](https://github.com/robertknight/rten), in Rust, on the
  CPU. It links no native library.
- **Load:** the model loads while the user speaks and is let go at exit, so
  dictation uses no memory at rest.
- **Long recordings:** split at a pause every 10 to 20 seconds and transcribed
  while the user goes on.
- **Live words:** what was said since the last split is transcribed again about
  once a second, less often as it grows, and never while a finished piece waits.
- **Over the speakers:** WebRTC's echo canceller, in
  [`sonora`](https://github.com/dignifiedquire/sonora)'s Rust, takes out what
  they play. A voice keeps most of its loudness then, and theirs doesn't, which
  tells the two apart. For the first second they play, all is taken for theirs.
  In 192 simulated rooms they were never taken for the user, who was missed only
  when at least 14 dB quieter than they were or barely over the room's noise. No
  real room was measured.
- **Pauses:** speech is what is well over the quietest level of the last 5 s, so
  a fan is taken for silence. A second voice in the room is not, and holds the
  pause off.
- **Waiting:** the model is read once someone speaks, so waiting takes little
  memory.
- **Silence:** the model makes words up for a short silence, so a recording
  under 0.4 s, or a silent one under 1.5 s, is taken as nothing said. So is a
  silence under 1.5 s left after the last split.
- **A microphone that goes away:** ends the recording as `stop` does. It is a
  failure only if nothing was said by then.

## How it reads aloud

- **Model:** Kyutai's [Pocket TTS](https://github.com/kyutai-labs/pocket-tts),
  quantized to 8 bits, in the ONNX files KevinAHM exports. CC BY 4.0. English.
- **Voice:** "Alba MacKenna", from Kyutai's voices. CC BY 4.0.
- **Runtime:** `rten`, as above.
- **Playing:** `pacat`, 24 kHz mono. Ending it goes quiet at once.
- **Long texts:** cut at sentences into parts of up to 50 tokens, which is what
  the model was made for.
- **Speed:** on a 4-core 2.1 GHz Xeon, the first sound plays 0.4 s after the
  program starts, and the rest keeps ahead of it. One thread makes the speech
  and one decodes it: together they take longer than the speech lasts.

## Why this speech model

100 clips of FLEURS `en_us`, on one 2.1 GHz Xeon thread. Word error rate after
Whisper's text normalizer; time is seconds of work per second of speech.

| Model | Word errors | Time | Memory |
|---|---|---|---|
| Parakeet TDT 0.6B v2, 8-bit | 5.2% | 0.27 | 1.1 GB |
| Whisper base.en | 8.4% | 0.22 | 0.8 GB |
| Moonshine v2 base | 13.9% | 0.09 | 0.4 GB |
| Moonshine v2 tiny | 19.3% | 0.05 | 0.3 GB |

The table ran every model on ONNX Runtime. With `rten` on two threads, 7 s of
speech is ready about 0.8 s after `stop`, and memory peaks at 0.7 GB.
