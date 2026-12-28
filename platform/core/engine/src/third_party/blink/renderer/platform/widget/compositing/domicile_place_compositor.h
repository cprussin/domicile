// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef THIRD_PARTY_BLINK_RENDERER_PLATFORM_WIDGET_COMPOSITING_DOMICILE_PLACE_COMPOSITOR_H_
#define THIRD_PARTY_BLINK_RENDERER_PLATFORM_WIDGET_COMPOSITING_DOMICILE_PLACE_COMPOSITOR_H_

#include <memory>

#include "base/functional/callback.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "base/task/single_thread_task_runner.h"
#include "cc/trees/layer_tree_host_delegate.h"
#include "cc/trees/layer_tree_host_single_thread_delegate.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "services/viz/public/mojom/compositing/compositor_frame_sink.mojom-blink-forward.h"
#include "third_party/blink/renderer/platform/platform_export.h"
#include "third_party/skia/include/core/SkColor.h"
#include "ui/gfx/geometry/size.h"

namespace cc {
class AnimationHost;
class Layer;
class LayerTreeHost;
struct CommitState;
}  // namespace cc

namespace gpu {
class GpuChannelHost;
}  // namespace gpu

namespace viz {
class LocalSurfaceId;
}  // namespace viz

namespace blink {

// Composites one more drawing of a page (DomicilePlaceLayers) to a surface of
// its own, beside the page's own compositor. It takes no input and runs no
// page code: its layers change only when the page paints or the shell scrolls
// it.
class PLATFORM_EXPORT DomicilePlaceCompositor final
    : public cc::LayerTreeHostDelegate,
      public cc::LayerTreeHostSingleThreadDelegate,
      public cc::LayerTreeHostSchedulingDelegate {
 public:
  // Connects the drawing to viz. Runs again if the GPU process or its context
  // is lost. Nothing is drawn from then until the next SetSurface.
  using Connect = base::RepeatingCallback<void(
      mojo::PendingReceiver<viz::mojom::blink::CompositorFrameSink>,
      mojo::PendingRemote<viz::mojom::blink::CompositorFrameSinkClient>)>;

  // `root` is the tree's root. `screen` and `scale` are the page's screen's.
  DomicilePlaceCompositor(
      scoped_refptr<cc::Layer> root,
      const gfx::Size& screen,
      float scale,
      scoped_refptr<base::SingleThreadTaskRunner> main_thread,
      Connect connect);
  DomicilePlaceCompositor(const DomicilePlaceCompositor&) = delete;
  DomicilePlaceCompositor& operator=(const DomicilePlaceCompositor&) = delete;
  ~DomicilePlaceCompositor() override;

  // Draws `size` pixels to `surface` from now on.
  void SetSurface(const viz::LocalSurfaceId& surface, const gfx::Size& size);

  // The color past the page's end.
  void SetBackgroundColor(SkColor4f color);

  // cc::LayerTreeHostDelegate:
  void WillBeginMainFrame() override {}
  void BeginMainFrame(const viz::BeginFrameArgs&) override {}
  void BeginMainFrameNotExpectedSoon() override {}
  void BeginMainFrameNotExpectedUntil(base::TimeTicks) override {}
  void DidBeginMainFrame() override {}
  void WillUpdateLayers() override {}
  void DidUpdateLayers() override {}
  void DidObserveFirstScrollDelay(int,
                                  base::TimeDelta,
                                  base::TimeTicks) override {}
  void OnDeferMainFrameUpdatesChanged(bool) override {}
  void OnDeferCommitsChanged(bool, cc::PaintHoldingReason) override {}
  void OnCommitRequested() override {}
  void UpdateLayerTreeHost() override {}
  void ApplyViewportChanges(const cc::ApplyViewportChangesArgs&) override {}
  void UpdateCompositorScrollState(const cc::CompositorCommitData&) override {}
  void UpdateAnimatedImageState(const cc::CompositorCommitData&) override {}
  void RequestNewLayerTreeFrameSink() override;
  void DidInitializeLayerTreeFrameSink() override {}
  void DidFailToInitializeLayerTreeFrameSink() override;
  void WillCommit(const cc::CommitState&) override {}
  void DidCommit(int, base::TimeTicks, base::TimeTicks) override {}
  void DidCommitAndDrawFrame(int) override {}
  void DidCompletePageScaleAnimation(int) override {}
  void DidPresentCompositorFrame(uint32_t,
                                 const viz::FrameTimingDetails&) override {}
  void RecordStartOfFrameMetrics() override {}
  void RecordEndOfFrameMetrics(base::TimeTicks,
                               cc::ActiveFrameSequenceTrackers) override {}
  std::unique_ptr<cc::BeginMainFrameMetrics> GetBeginMainFrameMetrics()
      override;
  void NotifyCompositorMetricsTrackerResults(
      cc::CustomTrackerResults) override {}

  // cc::LayerTreeHostSingleThreadDelegate:
  void DidSubmitCompositorFrame() override {}
  void DidLoseLayerTreeFrameSink() override {}

  // cc::LayerTreeHostSchedulingDelegate:
  void DidRunBeginMainFrame() override {}

 private:
  void OnGpuChannel(scoped_refptr<gpu::GpuChannelHost> channel);

  const Connect connect_;
  const scoped_refptr<base::SingleThreadTaskRunner> main_thread_;
  const std::unique_ptr<cc::AnimationHost> animation_host_;
  std::unique_ptr<cc::LayerTreeHost> host_;
  base::WeakPtrFactory<DomicilePlaceCompositor> weak_factory_{this};
};

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_RENDERER_PLATFORM_WIDGET_COMPOSITING_DOMICILE_PLACE_COMPOSITOR_H_
