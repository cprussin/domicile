// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/viz/service/display/domicile/pixel_for_pixel.h"

#include <memory>
#include <optional>

#include "components/viz/common/quads/compositor_render_pass.h"
#include "components/viz/common/quads/shared_quad_state.h"
#include "components/viz/common/quads/texture_draw_quad.h"
#include "mojo/public/cpp/test_support/test_utils.h"
#include "services/viz/public/cpp/compositing/compositor_render_pass_mojom_traits.h"
#include "services/viz/public/mojom/compositing/compositor_render_pass.mojom.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/rect_f.h"
#include "ui/gfx/geometry/size.h"
#include "ui/gfx/geometry/test/geometry_util.h"
#include "ui/gfx/geometry/transform.h"

namespace viz::domicile {
namespace {

constexpr float kTolerance = 0.001f;

// A window at `x`, `y` of a page laid out at 1.5, on a monitor at `scale`.
gfx::Transform OnMonitor(float x, float y, float scale) {
  gfx::Transform transform = gfx::Transform::MakeScale(scale / 1.5f);
  transform.Translate(x, y);
  return transform;
}

// Where a window showing `texels` in its `box` is drawn.
gfx::RectF Drawn(const gfx::Transform& to_target,
                 const gfx::Size& box,
                 std::optional<gfx::Size> texels,
                 const gfx::Transform& to_root = gfx::Transform()) {
  SharedQuadState state;
  state.quad_to_target_transform = to_target;
  TextureDrawQuad quad;
  quad.shared_quad_state = &state;
  quad.rect = gfx::Rect(box);
  quad.domicile_texels = texels;
  DrawPixelForPixel(quad, to_root, state);
  return state.quad_to_target_transform.MapRect(gfx::RectF(quad.rect));
}

TEST(PixelForPixelTest, AWindowPartWayIntoAPixelStartsOnOne) {
  // 100 pixels at 11.33, 16.67.
  EXPECT_RECTF_NEAR(
      Drawn(OnMonitor(17, 25, 1.f), gfx::Size(150, 150), gfx::Size(100, 100)),
      gfx::RectF(11, 17, 100, 100), kTolerance);
}

TEST(PixelForPixelTest, ABufferAFractionOffItsBoxIsNotStretched) {
  // The box is 80.8 by 79.2 pixels.
  EXPECT_RECTF_NEAR(
      Drawn(OnMonitor(0, 0, 1.2f), gfx::Size(101, 99), gfx::Size(80, 80)),
      gfx::RectF(0, 0, 80, 80), kTolerance);
}

TEST(PixelForPixelTest, ABufferALogicalUnitPastItsBoxIsNotSqueezed) {
  EXPECT_RECTF_NEAR(
      Drawn(OnMonitor(0, 0, 1.2f), gfx::Size(100, 100), gfx::Size(82, 80)),
      gfx::RectF(0, 0, 82, 80), kTolerance);
}

TEST(PixelForPixelTest, APortraitMonitorTurnsTheTexelsToo) {
  const gfx::Transform to_target =
      gfx::Transform::Make90degRotation() * OnMonitor(17, 25, 1.f);
  EXPECT_RECTF_NEAR(Drawn(to_target, gfx::Size(150, 300), gfx::Size(100, 200)),
                    gfx::RectF(-217, 11, 200, 100), kTolerance);
}

TEST(PixelForPixelTest, AWindowDrawnForAnotherMonitorStillFillsItsBox) {
  const gfx::Transform to_target = OnMonitor(17, 25, 1.f);
  EXPECT_EQ(Drawn(to_target, gfx::Size(150, 150), gfx::Size(150, 150)),
            to_target.MapRect(gfx::RectF(150, 150)));
}

TEST(PixelForPixelTest, ATiltedWindowIsLeftAlone) {
  gfx::Transform to_target;
  to_target.Rotate(10);
  EXPECT_EQ(Drawn(to_target, gfx::Size(100, 100), gfx::Size(100, 100)),
            to_target.MapRect(gfx::RectF(100, 100)));
}

TEST(PixelForPixelTest, AWindowInAPassThatIsResampledIsLeftAlone) {
  const gfx::Transform to_target = OnMonitor(17, 25, 1.f);
  const gfx::RectF untouched = to_target.MapRect(gfx::RectF(150, 150));
  for (const gfx::Transform& to_root :
       {gfx::Transform::MakeScale(0.8f),
        gfx::Transform::MakeTranslation(0.5f, 0.f)}) {
    EXPECT_EQ(
        Drawn(to_target, gfx::Size(150, 150), gfx::Size(100, 100), to_root),
        untouched);
  }
}

// An image or a video of a page's own.
TEST(PixelForPixelTest, ATextureThatIsNoWindowsIsLeftAlone) {
  const gfx::Transform to_target = OnMonitor(17, 25, 1.f);
  EXPECT_EQ(Drawn(to_target, gfx::Size(150, 150), std::nullopt),
            to_target.MapRect(gfx::RectF(150, 150)));
}

// The engine library sends the quad and viz draws it, in two processes.
TEST(PixelForPixelTest, VizHearsHowManyTexelsAWindowShows) {
  const gfx::Rect box(150, 150);
  auto pass = CompositorRenderPass::Create();
  pass->SetNew(CompositorRenderPassId{1}, box, box, gfx::Transform());
  SharedQuadState* state = pass->CreateAndAppendSharedQuadState();
  TextureDrawQuad* quad = pass->CreateAndAppendDrawQuad<TextureDrawQuad>();
  quad->SetNew(state, box, box, /*needs_blending=*/false, ResourceId(1),
               gfx::PointF(), gfx::PointF(1.f, 1.f), SkColors::kTransparent,
               /*nearest=*/false, /*secure_output=*/false,
               gfx::ProtectedVideoType::kClear,
               /*is_tex_coords_normalized=*/true);
  quad->domicile_texels = gfx::Size(100, 100);

  std::unique_ptr<CompositorRenderPass> heard;
  ASSERT_TRUE(mojo::test::SerializeAndDeserialize<mojom::CompositorRenderPass>(
      pass, heard));
  EXPECT_EQ(
      TextureDrawQuad::MaterialCast(heard->quad_list.front())->domicile_texels,
      gfx::Size(100, 100));
}

}  // namespace
}  // namespace viz::domicile
