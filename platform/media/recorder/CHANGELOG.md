# @domicile-desktop/recorder

## 0.0.1

### Patch Changes

- 4e5685b: The screen recorder can't reach the network or start programs while it records.
- ae3f757: A resumed screen recording shows what changed while it was paused from the resume, instead of the picture from before the pause until the source next changes.
- 9456add: A recording whose window or monitor changes size goes on, scaled into the size it started with, instead of failing with an unfinished file.
- e9f60a5: Unplugging the microphone or losing the headset while recording the screen no longer ends the recording. The rest records without it.
