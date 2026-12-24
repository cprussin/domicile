// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_WINDOW_DRAG_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_WINDOW_DRAG_H_

namespace domicile {

// Drags what a native window drags over the browser's pages, so one can take
// it. See "Drag and drop" in docs/architecture/A-DESKTOP-ON-A-TTY.md in the
// Domicile repository.
//
// The compositor says what the window's `wl_data_device` drag carries
// (`window_drag`). While the button that started it is down, the browser runs
// a drag of its own, which any page takes as one from another program. Over a
// native window the shell's page says each step (`drag`), and the compositor
// moves the window's own.
//
// Starts it: the control channel's sink. Once, from StartDesk, on the UI
// thread.
void StartWindowDrags();

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_WINDOW_DRAG_H_
