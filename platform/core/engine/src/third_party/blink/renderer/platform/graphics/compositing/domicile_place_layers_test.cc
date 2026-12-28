// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/renderer/platform/graphics/compositing/domicile_place_layers.h"

#include <utility>

#include "base/unguessable_token.h"
#include "cc/layers/content_layer_client.h"
#include "cc/layers/layer.h"
#include "cc/layers/picture_layer.h"
#include "cc/layers/surface_layer.h"
#include "cc/paint/display_item_list.h"
#include "components/viz/common/surfaces/frame_sink_id.h"
#include "components/viz/common/surfaces/local_surface_id.h"
#include "components/viz/common/surfaces/surface_id.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "third_party/blink/renderer/platform/heap/persistent.h"
#include "third_party/blink/renderer/platform/testing/paint_property_test_helpers.h"
#include "third_party/blink/renderer/platform/testing/test_paint_artifact.h"
#include "ui/gfx/geometry/point_f.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"
#include "ui/gfx/geometry/transform.h"

namespace blink {

namespace {

constexpr gfx::Size kViewport(400, 300);
constexpr gfx::Size kContents(400, 3000);

}  // namespace

class DomicilePlaceLayersTest : public testing::Test {
 protected:
  void SetUp() override {
    layers_->SetSurfaceSize(kViewport);
    // The page itself is scrolled, which no place may follow.
    ScrollPageTo(100);
  }

  void ScrollPageTo(int y) {
    contents_ = CreateScrollTranslation(t0(), s0(), 0, -y,
                                        gfx::Rect(kViewport), kContents,
                                        /*overflow_clip=*/nullptr);
  }

  PropertyTreeState Viewport() const { return PropertyTreeState::Root(); }
  PropertyTreeState Contents() const {
    return PropertyTreeState(*contents_, c0(), e0());
  }

  void Update(TestPaintArtifact& artifact) {
    layers_->Update(artifact.Build(), Viewport(), Contents(), kViewport);
  }

  // What the layers under the page's scale are.
  const cc::LayerList& Drawings() const {
    return layers_->Root()->children()[0]->children();
  }

  Persistent<TransformPaintPropertyNode> contents_;
  Persistent<DomicilePlaceLayers> layers_ =
      MakeGarbageCollected<DomicilePlaceLayers>();
};

TEST_F(DomicilePlaceLayersTest, WhatScrollsIsDrawnAtThePlaceNotThePages) {
  TestPaintArtifact artifact;
  artifact.Chunk(Contents()).RectDrawing(gfx::Rect(0, 1000, 400, 50),
                                         Color::kBlack);
  Update(artifact);
  ASSERT_EQ(Drawings().size(), 1u);
  EXPECT_EQ(Drawings()[0]->position(), gfx::PointF(0, 1000));

  layers_->SetPlace(gfx::PointF(0, 900));

  EXPECT_EQ(Drawings()[0]->position(), gfx::PointF(0, 100));
  EXPECT_EQ(Drawings()[0]->bounds(), gfx::Size(400, 50));
}

TEST_F(DomicilePlaceLayersTest, AFixedHeaderStaysWhereThePageHasIt) {
  TestPaintArtifact artifact;
  artifact.Chunk(Contents())
      .RectDrawing(gfx::Rect(0, 0, 400, 3000), Color::kWhite)
      .Chunk(Viewport())
      .RectDrawing(gfx::Rect(0, 10, 400, 40), Color::kBlack);
  Update(artifact);

  layers_->SetPlace(gfx::PointF(0, 900));

  ASSERT_EQ(Drawings().size(), 2u);
  EXPECT_EQ(Drawings()[0]->position(), gfx::PointF(0, -900));
  EXPECT_EQ(Drawings()[1]->position(), gfx::PointF(0, 10));
}

TEST_F(DomicilePlaceLayersTest, APlaceStaysInThePage) {
  TestPaintArtifact artifact;
  artifact.Chunk(Contents()).RectDrawing(gfx::Rect(0, 0, 400, 3000),
                                         Color::kWhite);
  Update(artifact);

  layers_->SetPlace(gfx::PointF(50, 5000));
  EXPECT_EQ(layers_->Place(), gfx::PointF(0, 2700));

  layers_->SetPlace(gfx::PointF(-10, -10));
  EXPECT_EQ(layers_->Place(), gfx::PointF());
}

// A shell that scrolls by less than a pixel at a time still gets there.
TEST_F(DomicilePlaceLayersTest, APartOfAPixelCounts) {
  EXPECT_EQ(layers_->PlaceInPage(), gfx::PointF());
  layers_->SetPlace(gfx::PointF(0, 700));
  EXPECT_EQ(layers_->PlaceInPage(), gfx::PointF(0, 700));

  TestPaintArtifact artifact;
  artifact.Chunk(Contents()).RectDrawing(gfx::Rect(0, 0, 400, 3000),
                                         Color::kWhite);
  Update(artifact);

  layers_->SetPlace(gfx::PointF(0, 700.25f));
  EXPECT_EQ(layers_->PlaceInPage(), gfx::PointF(0, 700.25f));
  EXPECT_EQ(layers_->Place(), gfx::PointF(0, 700));
}

// A page has one layout, so a surface of another width scales it.
TEST_F(DomicilePlaceLayersTest, AHalfWideSurfaceShowsThePageAtHalfSize) {
  TestPaintArtifact artifact;
  artifact.Chunk(Contents()).RectDrawing(gfx::Rect(0, 0, 400, 3000),
                                         Color::kWhite);
  Update(artifact);

  layers_->SetSurfaceSize(gfx::Size(200, 300));
  layers_->SetPlace(gfx::PointF(0, 5000));

  EXPECT_EQ(layers_->Root()->children()[0]->transform(),
            gfx::Transform::MakeScale(0.5f));
  // The surface shows 600 of the page's pixels.
  EXPECT_EQ(layers_->Place(), gfx::PointF(0, 2400));
}

TEST_F(DomicilePlaceLayersTest, OnlyWhatThePageRepaintsIsDrawnAgain) {
  TestPaintArtifact before;
  before.Chunk(Contents()).RectDrawing(gfx::Rect(0, 0, 400, 50), Color::kWhite);
  Update(before);
  const auto list = [this] {
    return static_cast<cc::PictureLayer&>(*Drawings()[0])
        .client()
        ->PaintContentsToDisplayList();
  };
  const scoped_refptr<cc::DisplayItemList> drawn = list();

  // Neither drawing's scroll offset is a repaint.
  layers_->SetPlace(gfx::PointF(0, 900));
  Update(before);
  EXPECT_EQ(list(), drawn);

  TestPaintArtifact after;
  after.Chunk(before.Client(0))
      .Properties(Contents())
      .RectDrawing(gfx::Rect(0, 0, 400, 50), Color::kBlack);
  before.Client(0).Invalidate();
  Update(after);
  EXPECT_NE(list(), drawn);
}

// A frame from another process, or a video, draws itself.
TEST_F(DomicilePlaceLayersTest, ASurfaceInThePageIsShownAgain) {
  const viz::SurfaceId surface(
      viz::FrameSinkId(1, 2),
      viz::LocalSurfaceId(1, base::UnguessableToken::Create()));
  auto page_layer = cc::SurfaceLayer::Create();
  page_layer->SetBounds(gfx::Size(200, 100));
  page_layer->SetSurfaceId(surface, cc::DeadlinePolicy::UseDefaultDeadline());
  TestPaintArtifact artifact;
  artifact.ForeignLayerChunk(page_layer, gfx::Point(20, 1000))
      .Properties(Contents());
  Update(artifact);

  layers_->SetPlace(gfx::PointF(0, 900));

  ASSERT_EQ(Drawings().size(), 1u);
  EXPECT_EQ(Drawings()[0]->position(), gfx::PointF(20, 100));
  EXPECT_EQ(Drawings()[0]->bounds(), gfx::Size(200, 100));
  const cc::SurfaceLayer* shown =
      Drawings()[0]->children()[0]->AsSurfaceLayer();
  ASSERT_TRUE(shown);
  EXPECT_NE(shown, page_layer.get());
  EXPECT_EQ(shown->surface_id(), surface);
}

// A canvas's cc layer is in the page's tree, and can be in no other.
TEST_F(DomicilePlaceLayersTest, AnotherLayerOfThePagesIsLeftOut) {
  auto page_layer = cc::Layer::Create();
  page_layer->SetBounds(gfx::Size(200, 100));
  TestPaintArtifact artifact;
  artifact.ForeignLayerChunk(page_layer, gfx::Point()).Properties(Contents());

  Update(artifact);

  EXPECT_TRUE(Drawings().empty());
}

}  // namespace blink
