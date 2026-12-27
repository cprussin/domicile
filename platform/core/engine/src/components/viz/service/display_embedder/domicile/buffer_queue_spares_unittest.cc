// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

// A BufferQueue with SpareBuffers: patch 0442.

#include <set>
#include <string_view>

#include "base/memory/scoped_refptr.h"
#include "base/test/task_environment.h"
#include "base/time/time.h"
#include "components/viz/common/resources/shared_image_format.h"
#include "components/viz/service/display/render_pass_alpha_type.h"
#include "components/viz/service/display_embedder/buffer_queue.h"
#include "components/viz/test/fake_skia_output_surface.h"
#include "components/viz/test/test_context_provider.h"
#include "gpu/command_buffer/common/mailbox.h"
#include "gpu/command_buffer/common/shared_image_usage.h"
#include "gpu/command_buffer/common/sync_token.h"
#include "gpu/ipc/common/surface_handle.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/gfx/color_space.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"

namespace viz {
namespace {

constexpr gfx::Size kSize(30, 30);
constexpr gfx::Rect kSmall(0, 0, 10, 10);
constexpr base::TimeDelta kFrame = base::Milliseconds(16);

// Keeps which buffers there are.
class CountingOutputSurface : public FakeSkiaOutputSurface {
 public:
  CountingOutputSurface() : FakeSkiaOutputSurface(BoundProvider()) {}

  gpu::Mailbox CreateSharedImage(SharedImageFormat format,
                                 const gfx::Size& size,
                                 const gfx::ColorSpace& color_space,
                                 RenderPassAlphaType alpha_type,
                                 gpu::SharedImageUsageSet usage,
                                 std::string_view debug_label,
                                 gpu::SurfaceHandle surface_handle) override {
    const gpu::Mailbox mailbox = gpu::Mailbox::Generate();
    images_.insert(mailbox);
    return mailbox;
  }

  void DestroySharedImage(const gpu::Mailbox& mailbox) override {
    EXPECT_EQ(images_.erase(mailbox), 1u);
    flushed_ = false;
  }

  gpu::SyncToken Flush() override {
    flushed_ = true;
    return gpu::SyncToken();
  }

  bool Has(const gpu::Mailbox& mailbox) const {
    return images_.contains(mailbox);
  }
  size_t count() const { return images_.size(); }
  // Whether the GPU thread was told of every image destroyed.
  bool flushed() const { return flushed_; }

 private:
  static scoped_refptr<ContextProvider> BoundProvider() {
    scoped_refptr<TestContextProvider> provider =
        TestContextProvider::CreateGLES();
    provider->BindToCurrentSequence();
    return provider;
  }

  std::set<gpu::Mailbox> images_;
  bool flushed_ = true;
};

class BufferQueueSparesTest : public testing::Test {
 protected:
  void SetUp() override {
    queue_.Reshape(kSize, gfx::ColorSpace::CreateSRGB(),
                   RenderPassAlphaType::kPremul, SinglePlaneFormat::kBGRA_8888);
  }

  // Draws `damage` and shows it. Returns the buffer drawn to.
  gpu::Mailbox Draw(const gfx::Rect& damage = kSmall) {
    const gpu::Mailbox mailbox = queue_.GetCurrentBuffer();
    queue_.UpdateBufferDamage(damage);
    queue_.SwapBuffers();
    queue_.SwapBuffersComplete(/*did_present=*/true);
    return mailbox;
  }

  // Swaps with nothing drawn, as when only a window is captured.
  void SwapNothing() {
    queue_.SwapBuffers();
    queue_.SwapBuffersComplete(/*did_present=*/true);
  }

  // Draws a frame every `apart` for `duration`.
  void DrawFor(base::TimeDelta duration, base::TimeDelta apart) {
    for (base::TimeDelta at; at < duration; at += apart) {
      Draw();
      environment_.FastForwardBy(apart);
    }
  }

  base::test::TaskEnvironment environment_{
      base::test::TaskEnvironment::TimeSource::MOCK_TIME};
  CountingOutputSurface surface_;
  BufferQueue queue_{&surface_, gpu::kNullSurfaceHandle, 3};
};

TEST_F(BufferQueueSparesTest, AStillScreenKeepsOnlyTheBufferShown) {
  DrawFor(base::Seconds(1), kFrame);
  const gpu::Mailbox shown = Draw();
  EXPECT_EQ(surface_.count(), 3u);

  environment_.FastForwardBy(base::Seconds(10));

  EXPECT_EQ(surface_.count(), 1u);
  EXPECT_TRUE(surface_.Has(shown));
  EXPECT_EQ(queue_.GetLastSwappedBuffer(), shown);
  EXPECT_TRUE(surface_.flushed());
  // Nothing wakes a still screen.
  EXPECT_EQ(environment_.GetPendingMainThreadTaskCount(), 0u);
}

TEST_F(BufferQueueSparesTest, AClockKeepsTwoBuffersAndMakesNoMore) {
  DrawFor(base::Seconds(20), base::Seconds(1));
  EXPECT_EQ(surface_.count(), 2u);

  const gpu::Mailbox first = Draw();
  environment_.FastForwardBy(base::Seconds(1));
  const gpu::Mailbox second = Draw();
  environment_.FastForwardBy(base::Seconds(1));
  // The one drawn before last lacks only the last frame.
  EXPECT_EQ(queue_.CurrentBufferDamage(), kSmall);
  EXPECT_EQ(Draw(), first);
  environment_.FastForwardBy(base::Seconds(1));
  EXPECT_EQ(Draw(), second);
}

TEST_F(BufferQueueSparesTest, AStillScreenThatMovesGetsABufferAFrame) {
  Draw();
  environment_.FastForwardBy(base::Seconds(10));
  ASSERT_EQ(surface_.count(), 1u);

  // A new buffer holds nothing, so the frame draws the whole screen.
  EXPECT_EQ(queue_.CurrentBufferDamage(), gfx::Rect(kSize));
  Draw();
  EXPECT_EQ(surface_.count(), 2u);
  environment_.FastForwardBy(kFrame);
  Draw();
  EXPECT_EQ(surface_.count(), 3u);
}

TEST_F(BufferQueueSparesTest, AFrameDrawnBeforeTheLastIsShownGetsABuffer) {
  Draw();
  environment_.FastForwardBy(base::Seconds(10));
  ASSERT_EQ(surface_.count(), 1u);

  const gpu::Mailbox first = queue_.GetCurrentBuffer();
  queue_.SwapBuffers();
  const gpu::Mailbox second = queue_.GetCurrentBuffer();
  queue_.SwapBuffers();
  EXPECT_NE(first, second);
  EXPECT_EQ(surface_.count(), 3u);

  // Neither is free while it waits to be shown.
  environment_.FastForwardBy(base::Seconds(20));
  EXPECT_TRUE(surface_.Has(first));
  EXPECT_TRUE(surface_.Has(second));
  queue_.SwapBuffersComplete(/*did_present=*/true);
  queue_.SwapBuffersComplete(/*did_present=*/true);
}

TEST_F(BufferQueueSparesTest, AResizedStillScreenDrawsAtItsNewSize) {
  Draw();
  environment_.FastForwardBy(base::Seconds(10));
  ASSERT_EQ(surface_.count(), 1u);

  queue_.Reshape(gfx::Size(40, 40), gfx::ColorSpace::CreateSRGB(),
                 RenderPassAlphaType::kPremul, SinglePlaneFormat::kBGRA_8888);
  EXPECT_EQ(queue_.CurrentBufferDamage(), gfx::Rect(40, 40));
  Draw();
  environment_.FastForwardBy(base::Seconds(10));
  EXPECT_EQ(surface_.count(), 1u);
}

TEST_F(BufferQueueSparesTest, AFrameAfterACaptureOfAStillScreenSparesTheShown) {
  const gpu::Mailbox shown = Draw();
  environment_.FastForwardBy(base::Seconds(10));
  SwapNothing();

  EXPECT_EQ(queue_.GetLastSwappedBuffer(), shown);
  EXPECT_EQ(queue_.CurrentBufferDamage(), gfx::Rect(kSize));
  EXPECT_NE(Draw(), shown);
}

TEST_F(BufferQueueSparesTest, AFrameLongAfterACaptureSparesTheShown) {
  const gpu::Mailbox shown = Draw();
  SwapNothing();
  environment_.FastForwardBy(base::Seconds(10));
  EXPECT_EQ(surface_.count(), 1u);
  EXPECT_TRUE(surface_.Has(shown));

  EXPECT_NE(Draw(), shown);
}

TEST_F(BufferQueueSparesTest, FramesInFlightAfterACaptureSpareTheShown) {
  DrawFor(base::Seconds(20), base::Seconds(1));
  const gpu::Mailbox shown = Draw();
  SwapNothing();
  environment_.FastForwardBy(base::Seconds(1));

  EXPECT_NE(queue_.GetCurrentBuffer(), shown);
  queue_.SwapBuffers();
  environment_.FastForwardBy(kFrame);
  EXPECT_NE(queue_.GetCurrentBuffer(), shown);
}

TEST_F(BufferQueueSparesTest, AFrameShownLateFreesTheSpares) {
  DrawFor(base::Seconds(1), kFrame);
  const gpu::Mailbox late = queue_.GetCurrentBuffer();
  queue_.SwapBuffers();
  environment_.FastForwardBy(base::Seconds(20));
  queue_.SwapBuffersComplete(/*did_present=*/true);

  EXPECT_EQ(surface_.count(), 1u);
  EXPECT_TRUE(surface_.Has(late));
}

}  // namespace
}  // namespace viz
