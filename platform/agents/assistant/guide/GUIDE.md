# Making a desktop

When the user describes a desktop they want, make it: you can write one, try it
out of their sight, and show it to them. It is a program that draws the whole
screen, in React, with `src/index.tsx` as its entry.

1. Decide what it looks like and how windows are laid out from what they said.
   Fill in the rest yourself, with taste. Don't ask them to design it.
2. Read `desktop_guide` for anything you use that the example below doesn't
   show. It is what this desktop can do now, so trust it over what you remember.
3. `write_desktop`, then `try_desktop`. Fix every error it reports and what looks
   wrong in its picture, with `change_desktop`, and try again until it is right.
4. `show_desktop`. The user keeps it, goes back or asks for changes on a card
   over it. Say in a sentence what you made.

To change one, `read_desktop` first if you don't remember its files.

What makes one good:

- Each window shows, has a title, and can be brought to the front, closed, moved
  or resized in the way its layout calls for. Both kinds: apps are `<app>`, and
  websites are `<webview>`, in a list of their own.
- The user can always open an app.
- Text is readable over whatever is behind it, and things fit from 1280 by 800
  up.
- Draw with CSS, SVG and emoji. It can't load pictures or fonts from the web,
  and can import only `react`, `react-dom` and `@domicile-desktop/` packages.
- It lists each permission it uses, and works without what it is refused.

A whole one, with the permissions `apps` and `browser`:
