// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_PRINTING_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_PRINTING_H_

class Profile;

namespace content {
class WebContents;
}  // namespace content

namespace domicile {

// Printing for a page in a <webview>, through the desktop's print dialog.
//
// Chrome's Print Preview is a chrome:// page in a tab-modal dialog, and a
// guest has neither. The page is drawn as Print Preview draws one, and the
// desktop's dialog shows the pages: see domicile_page_print.h and
// docs/PORTALS.md.

// Sends every page's print to the desktop's dialog, and draws the pages other
// applications' print dialogs show. Once.
void StartPrinting();

// Turns Print Preview on in `profile`'s prefs, which older versions turned
// off, so a page's window.print() is drawn for the dialog too. Before any
// renderer starts: Chrome passes the pref to renderers on their command line.
void PrintWithPreview(Profile& profile);

// Gives `guest` Chrome's PrintViewManager, which answers its page's print
// requests. Run on every guest.
void AttachPrinting(content::WebContents& guest);

// Prints `guest`'s page, or the focused frame with a selection. WebViewGuest's
// PrintCallback, set in StartDesk.
void PrintPage(content::WebContents& guest);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_PRINTING_H_
