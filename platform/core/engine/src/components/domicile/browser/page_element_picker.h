// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PAGE_ELEMENT_PICKER_H_
#define COMPONENTS_DOMICILE_BROWSER_PAGE_ELEMENT_PICKER_H_

#include <cstdint>
#include <map>
#include <optional>
#include <string>
#include <vector>

#include "base/functional/callback.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/raw_ref.h"
#include "base/memory/weak_ptr.h"
#include "base/scoped_multi_source_observation.h"
#include "components/domicile/browser/newest_sender.h"
#include "components/domicile/mojom/page_elements.mojom.h"
#include "content/public/browser/render_widget_host.h"
#include "content/public/browser/render_widget_host_observer.h"
#include "content/public/browser/web_contents_observer.h"
#include "mojo/public/cpp/bindings/associated_receiver.h"
#include "mojo/public/cpp/bindings/associated_remote.h"
#include "ui/gfx/geometry/point_f.h"

namespace blink {
class WebMouseEvent;
}  // namespace blink

namespace content {
class Page;
class RenderFrameHost;
class WebContents;
}  // namespace content

namespace domicile {

// Whether the page answered, and its answer: null for no such element.
using PageElementRead =
    base::OnceCallback<void(bool answered, mojom::PointedElementPtr element)>;

// Reads the element at `at`, or the one `ref` names, in `frame`'s document.
// See WebViewGuest.ElementAt and ElementFor in web_view_guest.mojom.
void ReadElementAt(content::RenderFrameHost& frame,
                   const gfx::PointF& at,
                   PageElementRead read);
void ReadElementFor(content::RenderFrameHost& frame,
                    int32_t ref,
                    PageElementRead read);

// Lets a shell pick elements in a page with the mouse, and outline them.
//
// Picking takes the mouse from the page before the page sees it, as DevTools'
// color picker does (DevToolsEyeDropper): in the browser, on the widget of
// every frame, since an out-of-process frame gets its own events. An embedded
// frame is picked whole, by where the pointer is in the main frame. The wheel
// is not a mouse event there, so the page still scrolls.
//
// Everything a page says is checked with IsAllowed before the shell hears it,
// and what follows the page is sent no faster than the shell hears it.
class PageElementPicker : public content::WebContentsObserver,
                          public content::RenderWidgetHostObserver,
                          public mojom::PageElementsWatcher {
 public:
  // Who hears what is picked. Outlives this.
  class Listener {
   public:
    // `heard` runs once the shell heard it, which the next one waits for.
    virtual void PickHoverChanged(mojom::PointedElementPtr element,
                                  base::OnceClosure heard) = 0;
    virtual void Picked(mojom::PointedElementPtr element) = 0;
    // As PickHoverChanged.
    virtual void OutlinesChanged(mojom::PageOutlinesPtr outlines,
                                 base::OnceClosure heard) = 0;

   protected:
    virtual ~Listener() = default;
  };

  PageElementPicker(content::WebContents& contents, Listener& listener);
  PageElementPicker(const PageElementPicker&) = delete;
  PageElementPicker& operator=(const PageElementPicker&) = delete;
  ~PageElementPicker() override;

  // As WebViewGuest.StartPicking, StopPicking and Outline.
  void Start();
  void Stop();
  void Outline(const std::vector<int32_t>& refs, const std::string& selector);

  // Whether anything is picked or outlined.
  bool IsFollowing() const;

  // content::WebContentsObserver:
  void RenderFrameCreated(content::RenderFrameHost* frame) override;
  void RenderFrameHostChanged(content::RenderFrameHost* old_host,
                              content::RenderFrameHost* new_host) override;
  void PrimaryPageChanged(content::Page& page) override;

  // content::RenderWidgetHostObserver:
  void RenderWidgetHostDestroyed(content::RenderWidgetHost* widget) override;

  // mojom::PageElementsWatcher:
  void Pointed(mojom::PointedElementPtr element) override;
  void Outlined(mojom::PageOutlinesPtr outlines) override;

 private:
  // Takes the mouse of every frame of the page not taken yet.
  void TakeMouse();
  void ReleaseMouse();

  // Answers whether the page is kept from `event`, which is always.
  bool HandleMouse(content::RenderWidgetHost* widget,
                   const blink::WebMouseEvent& event);

  // Where `point` of `widget` is in the main frame, or nothing for a widget
  // that is not on the screen.
  std::optional<gfx::PointF> InMainFrame(content::RenderWidgetHost& widget,
                                         const gfx::PointF& point) const;

  void PointTo(const std::optional<gfx::PointF>& at);
  void PickAnswered(bool answered, mojom::PointedElementPtr element);

  // Opens or closes the watch on the page, as something is followed or not.
  // Closing it clears what the listener last heard.
  bool Outlining() const;
  void UpdateWatch();
  void Unwatch();

  // Tells the listener that nothing is under the pointer, or outlined, if
  // something was.
  void ClearHover();
  void ClearOutlines();

  const raw_ref<Listener> listener_;
  bool picking_ = false;
  std::map<raw_ptr<content::RenderWidgetHost>,
           content::RenderWidgetHost::MouseEventCallback>
      taken_;
  base::ScopedMultiSourceObservation<content::RenderWidgetHost,
                                     content::RenderWidgetHostObserver>
      widgets_{this};

  std::vector<int32_t> refs_;
  std::string selector_;
  // Whether the last each sent was something.
  bool hovering_ = false;
  bool outlining_ = false;
  NewestSender<mojom::PointedElementPtr> hovers_;
  NewestSender<mojom::PageOutlinesPtr> outlines_;

  mojo::AssociatedRemote<mojom::PageElementsWatch> watch_;
  mojo::AssociatedReceiver<mojom::PageElementsWatcher> watcher_{this};

  // Invalidated when picking stops, so a press answered later picks nothing.
  base::WeakPtrFactory<PageElementPicker> picks_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PAGE_ELEMENT_PICKER_H_
