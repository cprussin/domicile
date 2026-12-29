// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PAGE_SINKS_H_
#define COMPONENTS_DOMICILE_BROWSER_PAGE_SINKS_H_

#include <string>

#include "components/domicile/mojom/frame_sink_broker.mojom.h"
#include "components/viz/common/surfaces/frame_sink_id.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "services/viz/public/mojom/compositing/compositor_frame_sink.mojom.h"

namespace domicile {

// Frame sinks for the browser's own drawings of its pages, which a shell shows
// with <app> as it does a window's. The frame sink broker makes them. UI thread
// only.
class PageSinks {
 public:
  // Connects a new sink, which an <app> of `app_id` embeds.
  virtual viz::FrameSinkId MakePageSink(
      const std::string& app_id,
      mojo::PendingRemote<mojom::SurfaceObserver> observer,
      mojo::PendingReceiver<viz::mojom::CompositorFrameSink> sink,
      mojo::PendingRemote<viz::mojom::CompositorFrameSinkClient> client) = 0;

  // Ends a sink. When it is `replaced`, by another of its app id made next, an
  // <app> showing it embeds that one.
  virtual void EndPageSink(const viz::FrameSinkId& frame_sink_id,
                           bool replaced) = 0;

 protected:
  virtual ~PageSinks() = default;
};

// Set once by //content, which owns the broker. The pages are //chrome's and
// this component's.
void SetPageSinks(PageSinks& sinks);
PageSinks& GetPageSinks();

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PAGE_SINKS_H_
