# Screenshots and recordings

## Screenshots

Press Print, or pick **Screenshot** in the launcher. Then choose a monitor, a
window, or drag out an area.

![Taking a screenshot](../media/tour-screenshots.png)

![Drawing on a screenshot](../media/tour-markup.png)

- The picture is saved in `Pictures/Screenshots`.
- Press Ctrl+C in the picker to copy it instead of saving it.
- **Mark up** draws on the pick before you save or copy it: pen,
  highlighter, arrows, boxes, circles, text, and a solid box to hide what's
  private. **Select on screen** shows the same tools beside your area, so
  you draw on it in place. Ctrl+Z undoes a mark.
- To select an area from the keyboard, press Enter in **Select on screen**.
  Arrow keys move the area, with Ctrl they size it, and with Shift they go
  further. Enter takes it.
- From a terminal: `domicile screenshot`. `domicile screenshot <file>` saves
  every monitor at once, without asking.

## Recordings

Pick **Screen Record** in the launcher, or run `domicile screen-record`. Choose
a monitor, a window or an area, and it records, with its sound.

- **Microphone**, under the list, records your voice too: the default
  microphone or one by name. It's mixed into the sound, or, with **Keep my
  voice on its own track**, written as a second track for editing; most
  players play only the first. The next recording starts with the same
  choice.
- A small toolbar pauses, resumes, stops or discards it. The toolbar is left
  out of the recording.
- The video is saved in `Videos/Screen recordings`.
- From a terminal, `domicile screen-record --display DP-1 --no-sound
  --seconds 30` records that monitor without the picker, without its sound,
  for 30 seconds. `--window` and `--area` record a window or an area.
  [The CLI](../CLI.md#domicile-screen-record-options) has the rest.

## Sharing your screen

When an app or a site asks to share your screen, you pick what to share in
the same picker. While it shares, a red pill in the [top bar](TOP-BAR.md)
says so; click it to stop.

A window you share on its own also has a red outline and a **Shared** tag, whose
**Stop** ends the share. While you can't see it, its tab has a red icon and its
workspace's number in the bar a red dot. People on the call see neither the
outline nor the tag.

To show another window without starting the share again, go to it and click
**Share this window** on its top edge. The people on the call see the new
window, and hear it if they heard the last one. **Switch back** on the notice
undoes it.

- A browser window shared in place of an app shows without its sound.
- A web call sharing a browser window moves only to another browser window, not
  to an app. A call that asks to stay on one window shows no button.

Neither works while the screen is locked.
