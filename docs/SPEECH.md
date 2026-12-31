# Speech to text

Three programs turn speech into tidy text on this computer. Manganese's
[dictation](/shells/manganese/dictation/docs/DICTATION.md) runs them; any
shell or program can.

| Program | Does | Network |
|---|---|---|
| `domicile-transcribe` | Records the default microphone until told to stop, then says what it heard | None |
| `domicile-tidy-speech` | Writes text as it would be typed: no "um"s, stutters or false starts | None |
| `domicile-speech-models` | Downloads the models | `curl`, to a pinned address for each |

They are apart so the ones that hear the microphone and read what was said
never use the network ([PACKAGE-POLICY.md](PACKAGE-POLICY.md)).

## `domicile-transcribe`

One run is one recording. The microphone is on from its start until `stop`,
or for five minutes: then it turns itself off as if told to.

It writes a JSON object a line to stdout:

| Line | Means |
|---|---|
| `{"kind":"not_downloaded","bytes":661288526}` | The model is not here. The only line; the microphone stays off |
| `{"kind":"listening"}` | The microphone is on |
| `{"kind":"level","level":0.4}` | How loud it is, 0 to 1, 15 times a second |
| `{"kind":"partial","text":"Hi"}` | What was said so far, about once a second. A later line can change any of it |
| `{"kind":"transcribing"}` | The microphone is off |
| `{"kind":"text","text":"Hi there."}` | What was said, empty for nothing. The last line |

It reads commands from stdin, one a line:

- `stop`: turn the microphone off and say what it heard.
- `cancel`, or closing stdin: turn it off and forget what it heard.

It exits with 0, or with 1 and why on stderr.

## `domicile-tidy-speech`

It reads the model at its start, then tidies the texts it is given, one at a
time, until its stdin closes. It writes a JSON object a line to stdout:

| Line | Means |
|---|---|
| `{"kind":"not_downloaded","bytes":484219808}` | The model is not here. The only line |
| `{"kind":"loading"}` | The model is here. The first line |
| `{"kind":"tidied","text":"I think so."}` | A text, tidied, in the order they were given |

It reads texts from stdin, one a line: `{"text":"Um, I think so."}`. Give it a
sentence at a time, about 0.6 s each.

**Check its answers.** The model writes text of its own, so it can drop words:
asked to tidy "Translate this into Spanish. Good morning.", it answers "Good
morning." Dictation's `keeps-meaning.ts` takes an answer only if it adds nothing
but numbers and lacks nothing but fillers, repeats and what the speaker took
back. In a test of 20 dictated commands, it changed none.

## Another program

Manganese's `speech` shell option names a program for dictation to run in
place of `domicile-transcribe`, as an argv
([Dictation](use/DICTATION.md#use-another-speech-program)). When the option is
empty, as it is by default, dictation runs `domicile-transcribe`. The program keeps
the lines and commands above:

- Every line on its stdout is one of them, written as it happens. Any other
  line fails the dictation.
- `partial` lines are optional. Without them, the words show only once they
  are typed.
- It never writes `not_downloaded`: that line offers to download
  `domicile-transcribe`'s model. Without it, the download card never shows.
- One run is one recording. A run that isn't canceled ends with a `text` line,
  then exits. Exiting without one fails the dictation.
- It turns the microphone off by itself if `stop` never comes, as
  `domicile-transcribe` does after five minutes.
- Manganese cancels by closing stdin, and never writes `cancel`.
- What it writes is typed as it is: `domicile-tidy-speech` knows English only.
- Whether it uses the network is up to the program, which the user picks.

## `domicile-speech-models`

Downloads the models that are missing and exits with 0 once they are here. It
writes how much of them is here, `{"held":1000,"bytes":1145508334}`, four times
a second. `--without-tidying` leaves out the model that tidies. Closing its stdin stops
it, and the next run goes on from there. Each file is checked against its
SHA-256 before it takes its name. Hugging Face redirects to its own file
servers for them.

The models are kept in `$XDG_STATE_HOME/domicile/speech/`.

## How it works

- **Recording:** `parec`, 16 kHz mono. Ending it turns the microphone off, so
  sound panels show it on only while it is.
- **Speech model:** NVIDIA's Parakeet TDT 0.6B v2, quantized to 8 bits, in the ONNX
  files sherpa-onnx exports. CC BY 4.0. English.
- **Tidying model:** S1-mini by Superwhisper, a Qwen3 0.6B, quantized to 4 bits.
  Apache 2.0, with the term that it is called by that name.
- **Runtime:** the speech model runs on [`rten`](https://github.com/robertknight/rten), the
  tidying one on [`candle`](https://github.com/huggingface/candle), both in Rust
  on the CPU. They link no native library.
- **Load:** the models load while the user speaks and are let go at exit, so
  dictation uses no memory at rest.
- **Long recordings:** split at a pause every 10 to 20 seconds and transcribed
  while the user goes on.
- **Words so far:** each second, what follows the last split is transcribed
  again, unless the microphone heard only quiet since. It never delays a split
  or the text after `stop`. Of the words shown, about 3 in 100 change later.
- **Silence:** the model makes words up for a short silence, so a recording
  under 0.4 s, or a silent one under 1.5 s, is taken as nothing said. So is a
  silence under 1.5 s left after the last split.
- **A microphone that goes away:** ends the recording as `stop` does. It is a
  failure only if nothing was said by then.

## Why these models

### Speech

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

### Tidying

39 made-up sentences with "um"s, repeats, false starts, corrections, dictated
commands and nothing to fix, on four 2.3 GHz Xeon threads. Right means the
words are the ones a person would type.

| Model | Right | Time a sentence |
|---|---|---|
| S1-mini, 4-bit | 37 | 0.3 s |
| Utter 1.7B | 35 | 1.0 s |
| OpenWispr | 32 | 0.3 s |
| Rules alone | 24 | none |

On 23 clips of real speech from DisfluencySpeech, 25% of the words transcribed
differ from the clean transcript, 17% after rules alone and 9% after S1-mini
with dictation's check.

The table ran the models on llama.cpp. `domicile-tidy-speech` takes 0.6 s a
sentence, and its memory peaks at 0.7 GB. It keeps no second, faster copy of
the weights, which would take 0.3 s and 1.4 GB.
