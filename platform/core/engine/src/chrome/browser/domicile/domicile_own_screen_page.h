// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_OWN_SCREEN_PAGE_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_OWN_SCREEN_PAGE_H_

#include <string_view>

#include "base/values.h"
#include "content/public/browser/web_contents_delegate.h"

namespace content {
class WebContents;
}  // namespace content

class GURL;

namespace domicile {

// Domicile's own pages, which it draws above the shell.
enum class OwnPage {
  // What a shell may do, on Domicile's own screen.
  kQuestion,
  // The card over a shell the user is trying.
  kTrial,
};

// What one of the pages says to the browser.
class OwnScreenPageListener {
 public:
  // The page runs, and can be shown what to ask.
  virtual void PageReady() = 0;
  // The page drew it. The trial's card says its size: see `TrialCardBounds`.
  virtual void PageDrew(const base::ListValue& drew) = 0;
  // The user answered. See `OwnScreenQuestion::Read` and `TrialCardAnswer`.
  virtual void PageAnswered(const base::ListValue& answer) = 0;
  // The page wants something of the user's folders. See `AnswerFolders`.
  virtual void PageAskedFolders(int id, base::DictValue ask) {}
  // The user is done typing in the trial's card.
  virtual void PageTyped() {}

 protected:
  virtual ~OwnScreenPageListener() = default;
};

// Keeps one of the pages from opening anything over itself, or taking a drop.
class OwnScreenPageDelegate : public content::WebContentsDelegate {
 public:
  bool HandleContextMenu(content::RenderFrameHost& frame,
                         const content::ContextMenuParams& params) override;
  bool ShouldSuppressDialogs(content::WebContents* source) override;
  bool CanDragEnter(content::WebContents* source,
                    const content::DropData& data,
                    blink::DragOperationsMask allowed) override;
};

// Registers the pages, at `chrome://domicile-own-screen/`, whose files are in
// the directory --domicile-own-screen-root names. A chrome:// page is in a
// process no other page shares, and neither a shell nor a <webview> can open or
// embed it. One opened any other way than by `LoadOwnScreenPage` hears nothing.
void RegisterOwnScreenPage();

// Where `page` is.
GURL OwnScreenPageUrl(OwnPage page);

// Loads `page` in `contents`, which tells `listener`. Both must outlive the
// page.
void LoadOwnScreenPage(content::WebContents& contents,
                       OwnPage page,
                       OwnScreenPageListener& listener);

// Calls the function `ask` that the page in `contents` defines, with what to
// show: an `OwnScreenQuestion`, or `kAskAboutTrial` with a `TrialCardForPage`.
// The trial's page takes a new one in place of the last.
void AskOwnScreenPage(content::WebContents& contents,
                      std::string_view ask,
                      const base::DictValue& asked);

// Gives the page the reply to what it asked of the user's folders as `id`.
void TellOwnScreenPageFolders(content::WebContents& contents,
                              int id,
                              const base::DictValue& reply);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_OWN_SCREEN_PAGE_H_
