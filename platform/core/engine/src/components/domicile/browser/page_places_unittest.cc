// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_places.h"

#include <memory>
#include <optional>
#include <string>
#include <tuple>
#include <utility>
#include <vector>

#include "base/functional/bind.h"
#include "base/run_loop.h"
#include "base/test/task_environment.h"
#include "base/unguessable_token.h"
#include "components/domicile/browser/page_sinks.h"
#include "components/domicile/mojom/frame_sink_broker.mojom.h"
#include "components/domicile/mojom/page_places.mojom.h"
#include "components/viz/common/surfaces/frame_sink_id.h"
#include "components/viz/common/surfaces/local_surface_id.h"
#include "mojo/public/cpp/bindings/associated_receiver.h"
#include "mojo/public/cpp/bindings/pending_associated_receiver.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "services/viz/public/mojom/compositing/compositor_frame_sink.mojom.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/gfx/geometry/size.h"
#include "ui/gfx/geometry/vector2d_f.h"

namespace domicile {
namespace {

using testing::ElementsAre;

constexpr gfx::Vector2dF kBy(20.f, 1800.f);
constexpr gfx::Size kSize(640, 480);

viz::LocalSurfaceId ASurface() {
  return viz::LocalSurfaceId(1, base::UnguessableToken::Create());
}

// A page's main frame: its end of each place, and what each was asked.
class FakePage : public mojom::PagePlaces {
 public:
  class Place : public mojom::PagePlace {
   public:
    Place(mojo::PendingReceiver<mojom::PagePlace> receiver,
          mojo::PendingRemote<mojom::PagePlaceHost> host)
        : receiver_(this, std::move(receiver)), host_(std::move(host)) {
      receiver_.set_disconnect_handler(base::BindOnce(
          [](bool* closed) { *closed = true; }, base::Unretained(&closed_)));
    }

    // Asks for a frame sink, as its compositor does.
    void Connect() {
      mojo::PendingRemote<viz::mojom::CompositorFrameSink> sink;
      mojo::PendingRemote<viz::mojom::CompositorFrameSinkClient> client;
      std::ignore = client.InitWithNewPipeAndPassReceiver();
      host_->Connect(sink.InitWithNewPipeAndPassReceiver(), std::move(client));
    }

    // mojom::PagePlace:
    void Embedded(const viz::LocalSurfaceId& local_surface_id,
                  const gfx::Size& size) override {
      surfaces.emplace_back(local_surface_id, size);
    }
    void ScrollBy(const gfx::Vector2dF& by) override { scrolls.push_back(by); }
    void Swap() override { ++swaps; }

    bool closed() const { return closed_; }

    std::vector<std::pair<viz::LocalSurfaceId, gfx::Size>> surfaces;
    std::vector<gfx::Vector2dF> scrolls;
    int swaps = 0;

   private:
    bool closed_ = false;
    mojo::Receiver<mojom::PagePlace> receiver_;
    mojo::Remote<mojom::PagePlaceHost> host_;
  };

  explicit FakePage(mojo::PendingAssociatedReceiver<mojom::PagePlaces> pipe) {
    pipe.EnableUnassociatedUsage();
    receiver_.Bind(std::move(pipe));
  }

  // mojom::PagePlaces:
  void Open(mojo::PendingReceiver<mojom::PagePlace> place,
            mojo::PendingRemote<mojom::PagePlaceHost> host) override {
    places.push_back(
        std::make_unique<Place>(std::move(place), std::move(host)));
  }

  std::vector<std::unique_ptr<Place>> places;

 private:
  mojo::AssociatedReceiver<mojom::PagePlaces> receiver_{this};
};

// The broker: which sinks were made for which <app>, and how each ended.
class FakePageSinks : public PageSinks {
 public:
  struct Sink {
    std::string app_id;
    mojo::Remote<mojom::SurfaceObserver> observer;
    // Set once it ended.
    std::optional<bool> replaced;
  };

  // PageSinks:
  viz::FrameSinkId MakePageSink(
      const std::string& app_id,
      mojo::PendingRemote<mojom::SurfaceObserver> observer,
      mojo::PendingReceiver<viz::mojom::CompositorFrameSink> sink,
      mojo::PendingRemote<viz::mojom::CompositorFrameSinkClient> client)
      override {
    sinks.push_back(std::make_unique<Sink>());
    sinks.back()->app_id = app_id;
    sinks.back()->observer.Bind(std::move(observer));
    return viz::FrameSinkId(0, sinks.size());
  }

  void EndPageSink(const viz::FrameSinkId& frame_sink_id,
                   bool replaced) override {
    Sink& sink = *sinks.at(frame_sink_id.sink_id() - 1);
    EXPECT_FALSE(sink.replaced.has_value());
    sink.replaced = replaced;
  }

  std::vector<std::unique_ptr<Sink>> sinks;
};

class PagePlacesTest : public testing::Test {
 protected:
  void RunUntilIdle() { base::RunLoop().RunUntilIdle(); }

  // Opens `id` and has the page connect it.
  void OpenConnected(const base::UnguessableToken& id) {
    ASSERT_TRUE(places_->Open(id));
    RunUntilIdle();
    page().places.back()->Connect();
    RunUntilIdle();
  }

  // The page the <webview> shows now.
  FakePage& page() { return *pages_.back(); }

  base::test::SingleThreadTaskEnvironment task_environment_;
  FakePageSinks sinks_;
  // Every page asked for places, in order.
  std::vector<std::unique_ptr<FakePage>> pages_;
  std::unique_ptr<PagePlaces> places_ = std::make_unique<PagePlaces>(
      base::BindRepeating(
          [](std::vector<std::unique_ptr<FakePage>>* pages,
             mojo::PendingAssociatedReceiver<mojom::PagePlaces> pipe) {
            pages->push_back(std::make_unique<FakePage>(std::move(pipe)));
          },
          base::Unretained(&pages_)),
      sinks_);
  const base::UnguessableToken id_ = base::UnguessableToken::Create();
  const base::UnguessableToken other_id_ = base::UnguessableToken::Create();
};

TEST_F(PagePlacesTest, APageHearsNothingUntilAPlaceOpens) {
  places_->PageChanged();
  RunUntilIdle();

  EXPECT_TRUE(pages_.empty());
}

TEST_F(PagePlacesTest, OnePageIsDrawnAtSeveralPlaces) {
  ASSERT_TRUE(places_->Open(id_));
  ASSERT_TRUE(places_->Open(other_id_));
  RunUntilIdle();

  EXPECT_EQ(pages_.size(), 1u);
  EXPECT_EQ(page().places.size(), 2u);
}

TEST_F(PagePlacesTest, AnAppShowsAPlaceByItsId) {
  OpenConnected(id_);

  ASSERT_EQ(sinks_.sinks.size(), 1u);
  EXPECT_EQ(sinks_.sinks[0]->app_id, "page-place:" + id_.ToString());
  EXPECT_EQ(PagePlaceAppId(id_), sinks_.sinks[0]->app_id);
  EXPECT_THAT(places_->AppIds(), ElementsAre(PagePlaceAppId(id_)));
}

TEST_F(PagePlacesTest, ThePageDrawsTheSurfaceTheShellShows) {
  OpenConnected(id_);
  const viz::LocalSurfaceId surface = ASurface();

  sinks_.sinks[0]->observer->OnSurfaceEmbedded(surface, kSize, /*scale=*/2.0,
                                               /*zoom=*/1.0);
  RunUntilIdle();

  EXPECT_THAT(page().places[0]->surfaces,
              ElementsAre(std::pair(surface, kSize)));
}

TEST_F(PagePlacesTest, OnlyThePlaceScrolledScrolls) {
  ASSERT_TRUE(places_->Open(id_));
  ASSERT_TRUE(places_->Open(other_id_));

  ASSERT_TRUE(places_->ScrollBy(other_id_, kBy));
  RunUntilIdle();

  EXPECT_THAT(page().places[0]->scrolls, ElementsAre());
  EXPECT_THAT(page().places[1]->scrolls, ElementsAre(kBy));
}

TEST_F(PagePlacesTest, OnlyThePlaceSwappedSwaps) {
  ASSERT_TRUE(places_->Open(id_));
  ASSERT_TRUE(places_->Open(other_id_));

  ASSERT_TRUE(places_->Swap(other_id_));
  RunUntilIdle();

  EXPECT_EQ(page().places[0]->swaps, 0);
  EXPECT_EQ(page().places[1]->swaps, 1);
}

// Viz refuses a surface already drawn on another sink, so the shell must hear
// that the old one ended before it shows the new.
TEST_F(PagePlacesTest, AnotherConnectionReplacesTheSink) {
  OpenConnected(id_);

  page().places[0]->Connect();
  RunUntilIdle();

  ASSERT_EQ(sinks_.sinks.size(), 2u);
  EXPECT_EQ(sinks_.sinks[0]->replaced, true);
  EXPECT_FALSE(sinks_.sinks[0]->observer.is_connected());
  EXPECT_EQ(sinks_.sinks[1]->app_id, sinks_.sinks[0]->app_id);
  EXPECT_EQ(sinks_.sinks[1]->replaced, std::nullopt);
}

TEST_F(PagePlacesTest, AClosedPlaceEndsForGood) {
  OpenConnected(id_);

  EXPECT_TRUE(places_->Close(id_));
  RunUntilIdle();

  EXPECT_TRUE(page().places[0]->closed());
  EXPECT_EQ(sinks_.sinks[0]->replaced, false);
}

TEST_F(PagePlacesTest, APlaceNeverConnectedClosesWithNoSink) {
  ASSERT_TRUE(places_->Open(id_));

  EXPECT_TRUE(places_->Close(id_));

  EXPECT_TRUE(sinks_.sinks.empty());
}

// The shell keeps showing the old page until the new one draws.
TEST_F(PagePlacesTest, ANewPageIsDrawnAtEachPlace) {
  OpenConnected(id_);

  places_->PageChanged();
  RunUntilIdle();

  ASSERT_EQ(pages_.size(), 2u);
  EXPECT_TRUE(pages_[0]->places[0]->closed());
  EXPECT_EQ(page().places.size(), 1u);
  EXPECT_EQ(sinks_.sinks[0]->replaced, std::nullopt);

  page().places[0]->Connect();
  RunUntilIdle();

  ASSERT_EQ(sinks_.sinks.size(), 2u);
  EXPECT_EQ(sinks_.sinks[0]->replaced, true);
}

// A shell surface can change size after its page went and before the next one
// opens. The next hears its own surface.
TEST_F(PagePlacesTest, ASurfaceForThePageBeforeReachesNoNewPage) {
  OpenConnected(id_);
  places_->PageChanged();
  RunUntilIdle();
  page().places[0]->Connect();
  RunUntilIdle();

  const viz::LocalSurfaceId surface = ASurface();
  sinks_.sinks[0]->observer->OnSurfaceEmbedded(ASurface(), kSize, 1.0, 1.0);
  sinks_.sinks[1]->observer->OnSurfaceEmbedded(surface, kSize, 1.0, 1.0);
  RunUntilIdle();

  EXPECT_THAT(page().places[0]->surfaces,
              ElementsAre(std::pair(surface, kSize)));
}

// The element opens its places again in the page that takes this one's place.
TEST_F(PagePlacesTest, PlacesLeftOpenMayComeBack) {
  OpenConnected(id_);

  places_.reset();

  EXPECT_EQ(sinks_.sinks[0]->replaced, true);
}

TEST_F(PagePlacesTest, APlaceOpensOnceAndClosesOnce) {
  ASSERT_TRUE(places_->Open(id_));
  EXPECT_FALSE(places_->Open(id_));
  EXPECT_FALSE(places_->ScrollBy(other_id_, kBy));
  EXPECT_FALSE(places_->Swap(other_id_));
  EXPECT_FALSE(places_->Close(other_id_));
  ASSERT_TRUE(places_->Close(id_));
  EXPECT_FALSE(places_->ScrollBy(id_, kBy));
  EXPECT_FALSE(places_->Swap(id_));
  EXPECT_FALSE(places_->Close(id_));
}

}  // namespace
}  // namespace domicile
