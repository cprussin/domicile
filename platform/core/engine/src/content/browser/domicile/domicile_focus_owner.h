// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CONTENT_BROWSER_DOMICILE_DOMICILE_FOCUS_OWNER_H_
#define CONTENT_BROWSER_DOMICILE_DOMICILE_FOCUS_OWNER_H_

#include <memory>

#include "base/functional/callback_forward.h"
#include "base/memory/ref_counted.h"
#include "base/memory/scoped_refptr.h"
#include "components/input/render_widget_host_view_input.h"
#include "content/public/browser/domicile_focus_owner.h"

namespace content {

class RenderWidgetHostImpl;

// The owner of the focus of the page `widget` is in, through every outer
// WebContents, or null. See SetDomicileFocusOwner.
DomicileFocusOwner* DomicileFocusOwnerFor(RenderWidgetHostImpl* widget);

// A press whose turn in the targeter's queue came on `root`, the view of a page
// with an owner of its focus, or null for a page without one. On landing it
// tells the owner, which focuses the WebContents the press landed in once it
// settles: at once, or for a press on the shell once its renderer acknowledged
// it.
std::unique_ptr<input::RenderWidgetHostViewInput::DomicilePressTicket>
StartDomicilePress(RenderWidgetHostImpl* root);

// A press on `root` that DevTools asks the targeter for the widget of: `data`
// is set as the page's targeter comes to what is queued right after this.
// Started any earlier, a key ahead of it in that queue would wait for it.
using DomicilePressInTurn = base::RefCountedData<
    std::unique_ptr<input::RenderWidgetHostViewInput::DomicilePressTicket>>;
scoped_refptr<DomicilePressInTurn> StartDomicilePressInTurn(
    RenderWidgetHostImpl* root);

// The newest serial the owner of the page `widget` is in gave an input, or 0
// for a page without one, and for a widget that isn't in the shell's process: a
// site would learn from it how much the user clicks and types elsewhere. Every
// input to the shell carries it (ui::LatencyInfo::domicile_serial), so the
// shell's asks count the inputs before it.
uint64_t DomicileInputSerial(RenderWidgetHostImpl* widget);

// Whether a key arriving at `widget` now may go at once: nothing is ahead of
// it. If not, the caller hands the key to DomicileKeyInTurn next.
bool DomicileKeyGoesNow(RenderWidgetHostImpl* widget);

// Runs `send`, a key DomicileKeyGoesNow kept, in its turn: after the pointer
// events the page's targeter holds before it, and once the page's owner lets
// it go. Pointer events after it wait for it.
void DomicileKeyInTurn(RenderWidgetHostImpl* widget, base::OnceClosure send);

// Runs `send` for text an input method composed, or its preedit, as a key at
// `widget` goes: in its turn, and not when a native window has the keys.
// `adds` is false for the end of a preedit, which goes in any case.
void DomicileSendText(RenderWidgetHostImpl* widget,
                      bool adds,
                      base::OnceClosure send);

}  // namespace content

#endif  // CONTENT_BROWSER_DOMICILE_DOMICILE_FOCUS_OWNER_H_
