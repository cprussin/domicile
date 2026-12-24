// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_PRINT_PICTURES_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_PRINT_PICTURES_H_

namespace domicile {

// Draws the pages every print dialog on the desktop shows, an application's
// as well as a web page's, in Chrome's sandboxed PDF reader. Once.
void StartPrintPictures();

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_PRINT_PICTURES_H_
