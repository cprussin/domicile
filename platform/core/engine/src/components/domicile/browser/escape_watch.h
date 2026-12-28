// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ESCAPE_WATCH_H_
#define COMPONENTS_DOMICILE_BROWSER_ESCAPE_WATCH_H_

#include "base/functional/callback.h"
#include "base/scoped_observation.h"
#include "base/timer/timer.h"
#include "content/public/browser/render_widget_host.h"
#include "content/public/browser/render_widget_host_observer.h"

namespace domicile {

// Waits for a page to answer an Escape pressed in it, for an extension's popup,
// which Escape closes unless its page uses the key. A page that hangs answers
// no key, so it could keep its popup open for good.
class EscapeWatch final : public content::RenderWidgetHost::InputEventObserver,
                          public content::RenderWidgetHostObserver {
 public:
  // Runs `unanswered` if `widget`, which is about to get the key, says nothing
  // of it for a second. `list` is whether it is a `<select>`'s open list, which
  // answers by closing. Destroying this forgets it.
  EscapeWatch(content::RenderWidgetHost& widget,
              bool list,
              base::OnceClosure unanswered);
  EscapeWatch(const EscapeWatch&) = delete;
  EscapeWatch& operator=(const EscapeWatch&) = delete;
  ~EscapeWatch() override;

  // content::RenderWidgetHost::InputEventObserver:
  void OnInputEventAck(const content::RenderWidgetHost& widget,
                       blink::mojom::InputEventResultSource source,
                       blink::mojom::InputEventResultState state,
                       const blink::WebInputEvent& event) override;

  // content::RenderWidgetHostObserver:
  void RenderWidgetHostDestroyed(content::RenderWidgetHost* widget) override;

 private:
  const bool list_;
  base::OneShotTimer timer_;
  base::ScopedObservation<content::RenderWidgetHost,
                          content::RenderWidgetHost::InputEventObserver>
      input_{this};
  base::ScopedObservation<content::RenderWidgetHost,
                          content::RenderWidgetHostObserver>
      widget_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ESCAPE_WATCH_H_
