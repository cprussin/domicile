// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_places.h"

#include <string>
#include <utility>
#include <vector>

#include "base/strings/strcat.h"
#include "components/domicile/browser/page_sinks.h"
#include "components/domicile/mojom/frame_sink_broker.mojom.h"
#include "components/viz/common/surfaces/frame_sink_id.h"
#include "components/viz/common/surfaces/local_surface_id.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "ui/gfx/geometry/size.h"

namespace domicile {

std::string PagePlaceAppId(const base::UnguessableToken& id) {
  return base::StrCat({mojom::kPagePlaceAppIdPrefix, id.ToString()});
}

// One place. It has a frame sink once the page connects one, and keeps the last
// across pages, so the shell shows the old page until the new one draws.
class PagePlaces::Place : public mojom::PagePlaceHost,
                          public mojom::SurfaceObserver {
 public:
  Place(std::string app_id, PageSinks& sinks)
      : app_id_(std::move(app_id)), sinks_(sinks) {}
  Place(const Place&) = delete;
  Place& operator=(const Place&) = delete;
  ~Place() override { EndSink(/*replaced=*/true); }

  void Open(mojom::PagePlaces& page) {
    place_.reset();
    host_receiver_.reset();
    page.Open(place_.BindNewPipeAndPassReceiver(),
              host_receiver_.BindNewPipeAndPassRemote());
  }

  void ScrollBy(const gfx::Vector2dF& by) { place_->ScrollBy(by); }
  void Swap() { place_->Swap(); }

  // The shell is done with it, so no <app> waits for it to come back.
  void Close() { EndSink(/*replaced=*/false); }

  // mojom::PagePlaceHost:
  void Connect(mojo::PendingReceiver<viz::mojom::CompositorFrameSink> sink,
               mojo::PendingRemote<viz::mojom::CompositorFrameSinkClient>
                   client) override {
    // A new one each time: viz refuses a surface that was already drawn, and
    // the shell gives a new sink a new surface.
    EndSink(/*replaced=*/true);
    frame_sink_id_ = sinks_->MakePageSink(
        app_id_, surface_receiver_.BindNewPipeAndPassRemote(), std::move(sink),
        std::move(client));
  }

  // mojom::SurfaceObserver:
  void OnSurfaceEmbedded(const viz::LocalSurfaceId& local_surface_id,
                         const gfx::Size& size,
                         double scale,
                         double zoom) override {
    place_->Embedded(local_surface_id, size);
  }
  // The page draws into buffers of its own.
  void OnBufferReleased(uint64_t buffer_id) override {}
  void OnSurfaceShown(bool shown) override {}

 private:
  void EndSink(bool replaced) {
    if (frame_sink_id_.is_valid()) {
      surface_receiver_.reset();
      sinks_->EndPageSink(std::exchange(frame_sink_id_, viz::FrameSinkId()),
                          replaced);
    }
  }

  const std::string app_id_;
  const raw_ref<PageSinks> sinks_;
  viz::FrameSinkId frame_sink_id_;
  mojo::Remote<mojom::PagePlace> place_;
  mojo::Receiver<mojom::PagePlaceHost> host_receiver_{this};
  mojo::Receiver<mojom::SurfaceObserver> surface_receiver_{this};
};

PagePlaces::PagePlaces(BindPage bind_page, PageSinks& sinks)
    : bind_page_(std::move(bind_page)), sinks_(sinks) {}

PagePlaces::~PagePlaces() = default;

bool PagePlaces::Open(const base::UnguessableToken& id) {
  auto [place, opened] = places_.try_emplace(id);
  if (!opened) {
    return false;
  }
  if (!page_) {
    bind_page_.Run(page_.BindNewEndpointAndPassReceiver());
  }
  place->second = std::make_unique<Place>(PagePlaceAppId(id), *sinks_);
  place->second->Open(*page_);
  return true;
}

bool PagePlaces::ScrollBy(const base::UnguessableToken& id,
                          const gfx::Vector2dF& by) {
  auto place = places_.find(id);
  if (place == places_.end()) {
    return false;
  }
  place->second->ScrollBy(by);
  return true;
}

bool PagePlaces::Swap(const base::UnguessableToken& id) {
  auto place = places_.find(id);
  if (place == places_.end()) {
    return false;
  }
  place->second->Swap();
  return true;
}

bool PagePlaces::Close(const base::UnguessableToken& id) {
  auto place = places_.find(id);
  if (place == places_.end()) {
    return false;
  }
  place->second->Close();
  places_.erase(place);
  return true;
}

std::vector<std::string> PagePlaces::AppIds() const {
  std::vector<std::string> ids;
  for (const auto& [id, place] : places_) {
    ids.push_back(PagePlaceAppId(id));
  }
  return ids;
}

void PagePlaces::PageChanged() {
  page_.reset();
  if (places_.empty()) {
    return;
  }
  bind_page_.Run(page_.BindNewEndpointAndPassReceiver());
  for (auto& [id, place] : places_) {
    place->Open(*page_);
  }
}

}  // namespace domicile
