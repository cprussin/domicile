// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/renderer/platform/widget/compositing/domicile_place_compositor.h"

#include <memory>
#include <utility>

#include "base/functional/bind.h"
#include "base/memory/weak_ptr.h"
#include "base/task/sequenced_task_runner.h"
#include "base/task/thread_pool.h"
#include "cc/animation/animation_host.h"
#include "cc/layers/layer.h"
#include "cc/metrics/begin_main_frame_metrics.h"
#include "cc/mojo_embedder/async_layer_tree_frame_sink.h"
#include "cc/paint/paint_worklet_job.h"
#include "cc/paint/paint_worklet_layer_painter.h"
#include "cc/raster/categorized_worker_pool.h"
#include "cc/trees/layer_tree_host.h"
#include "cc/trees/layer_tree_settings.h"
#include "components/viz/common/surfaces/local_surface_id.h"
#include "gpu/command_buffer/client/shared_memory_limits.h"
#include "gpu/command_buffer/common/scheduling_priority.h"
#include "gpu/ipc/client/client_shared_image_interface.h"
#include "gpu/ipc/client/gpu_channel_host.h"
#include "mojo/public/cpp/bindings/direct_receiver.h"
#include "services/viz/public/cpp/gpu/context_provider_command_buffer.h"
#include "services/viz/public/mojom/compositing/compositor_frame_sink.mojom-blink.h"
#include "third_party/blink/public/platform/cross_variant_mojo_util.h"
#include "third_party/blink/public/platform/platform.h"
#include "third_party/blink/renderer/platform/graphics/raster_dark_mode_filter_impl.h"
#include "third_party/blink/renderer/platform/widget/compositing/blink_categorized_worker_pool_delegate.h"
#include "third_party/blink/renderer/platform/widget/compositing/layer_tree_settings.h"
#include "ui/gfx/geometry/rect.h"
#include "url/gurl.h"

namespace blink {

namespace {

// Paints a page's paint worklets blank: their painters answer only the page's
// own compositor. cc takes a page that has any only with a painter. Used on the
// compositor thread, once made.
class BlankPainter final : public cc::PaintWorkletLayerPainter {
 public:
  // cc::PaintWorkletLayerPainter:
  void DispatchWorklets(cc::PaintWorkletJobMap jobs,
                        DoneCallback done) override {
    done_ = std::move(done);
    // A job no one paints is blank.
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE,
        base::BindOnce(&BlankPainter::Done, weak_factory_.GetWeakPtr(),
                       std::move(jobs)));
  }
  bool HasOngoingDispatch() const override { return !!done_; }

 private:
  void Done(cc::PaintWorkletJobMap jobs) {
    std::move(done_).Run(std::move(jobs));
  }

  DoneCallback done_;
  base::WeakPtrFactory<BlankPainter> weak_factory_{this};
};

}  // namespace

DomicilePlaceCompositor::DomicilePlaceCompositor(
    scoped_refptr<cc::Layer> root,
    const gfx::Size& screen,
    float scale,
    scoped_refptr<base::SingleThreadTaskRunner> main_thread,
    Connect connect)
    : connect_(std::move(connect)),
      main_thread_(std::move(main_thread)),
      animation_host_(cc::AnimationHost::CreateMainInstance()) {
  scoped_refptr<base::SingleThreadTaskRunner> compositor_thread =
      Platform::Current()->CompositorThreadTaskRunner();
  cc::LayerTreeSettings settings = GenerateLayerTreeSettings(
      /*is_threaded=*/!!compositor_thread, /*is_for_embedded_frame=*/true,
      /*is_for_scalable_page=*/false, screen, scale);
  // The layers are a plain tree, as a browser window's own are, not Blink's
  // list with property trees made for it.
  settings.use_layer_lists = false;

  cc::LayerTreeHost::InitParams params;
  params.client = this;
  params.scheduling_delegate = this;
  params.settings = &settings;
  params.task_graph_runner = cc::CategorizedWorkerPool::GetOrCreate(
      &BlinkCategorizedWorkerPoolDelegate::Get());
  params.main_task_runner = main_thread_;
  params.mutator_host = animation_host_.get();
  params.dark_mode_filter = &RasterDarkModeFilterImpl::Instance();
  params.image_worker_task_runner = base::ThreadPool::CreateSequencedTaskRunner(
      {base::WithBaseSyncPrimitives(), base::TaskPriority::USER_VISIBLE,
       base::TaskShutdownBehavior::CONTINUE_ON_SHUTDOWN});
  host_ = compositor_thread
              ? cc::LayerTreeHost::CreateThreaded(std::move(compositor_thread),
                                                  std::move(params))
              : cc::LayerTreeHost::CreateSingleThreaded(this,
                                                        std::move(params));
  if (!host_->IsSingleThreaded()) {
    host_->SetPaintWorkletLayerPainter(std::make_unique<BlankPainter>());
  }
  host_->SetRootLayer(std::move(root));
  // Asks for a frame sink, which the shell can then show.
  host_->SetVisible(true);
}

DomicilePlaceCompositor::~DomicilePlaceCompositor() {
  // The layers outlive the tree, and are the drawing's.
  host_->SetRootLayer(nullptr);
}

void DomicilePlaceCompositor::SetSurface(const viz::LocalSurfaceId& surface,
                                         const gfx::Size& size) {
  // The layers are in pixels already.
  host_->SetViewportRectAndScale(gfx::Rect(size), /*device_scale_factor=*/1.f,
                                 surface);
  host_->SetVisible(true);
}

void DomicilePlaceCompositor::SetBackgroundColor(SkColor4f color) {
  host_->set_background_color(color);
}

void DomicilePlaceCompositor::RequestNewLayerTreeFrameSink() {
  Platform::Current()->EstablishGpuChannel(
      base::BindOnce(&DomicilePlaceCompositor::OnGpuChannel,
                     weak_factory_.GetWeakPtr()));
}

// As WidgetBase::FinishRequestNewLayerTreeFrameSink, less what a page's own
// widget reports.
void DomicilePlaceCompositor::OnGpuChannel(
    scoped_refptr<gpu::GpuChannelHost> channel) {
  if (!channel) {
    DidFailToInitializeLayerTreeFrameSink();
    return;
  }

  scoped_refptr<viz::RasterContextProvider> context;
  scoped_refptr<viz::RasterContextProvider> worker_context;
  if (!Platform::Current()->IsGpuCompositingDisabled()) {
    worker_context = Platform::Current()->SharedCompositorWorkerContextProvider(
        &RasterDarkModeFilterImpl::Instance());
    if (!worker_context) {
      DidFailToInitializeLayerTreeFrameSink();
      return;
    }
    context = viz::ContextProviderCommandBuffer::CreateForRaster(
        channel, /*stream_id=*/0, gpu::SchedulingPriority::kNormal,
        GURL("chrome://gpu/DomicilePlaceCompositor"),
        /*automatic_flushes=*/false, /*support_locking=*/false,
        gpu::SharedMemoryLimits::ForMailboxContext(),
        viz::command_buffer_metrics::ContextType::RENDERER_COMPOSITOR);
  }

  cc::mojo_embedder::AsyncLayerTreeFrameSink::InitParams params;
  params.io_thread_id = Platform::Current()->GetIOThreadId();
  params.compositor_task_runner =
      Platform::Current()->CompositorThreadTaskRunner();
  if (!params.compositor_task_runner) {
    params.compositor_task_runner = main_thread_;
  } else {
    params.use_direct_client_receiver = mojo::IsDirectReceiverSupported();
  }

  mojo::PendingRemote<viz::mojom::blink::CompositorFrameSink> sink;
  mojo::PendingRemote<viz::mojom::blink::CompositorFrameSinkClient> client;
  mojo::PendingReceiver<viz::mojom::blink::CompositorFrameSink> sink_receiver =
      sink.InitWithNewPipeAndPassReceiver();
  params.pipes.client_receiver =
      ToCrossVariantMojoType(client.InitWithNewPipeAndPassReceiver());
  params.pipes.compositor_frame_sink_remote =
      ToCrossVariantMojoType(std::move(sink));
  // The shell gives each frame sink a surface of its own: viz refuses one that
  // another sink already drew. Until SetSurface, nothing may be drawn.
  host_->SetVisible(false);
  connect_.Run(std::move(sink_receiver), std::move(client));

  host_->SetLayerTreeFrameSink(
      std::make_unique<cc::mojo_embedder::AsyncLayerTreeFrameSink>(
          std::move(context), std::move(worker_context),
          channel->CreateClientSharedImageInterface(), &params));
}

void DomicilePlaceCompositor::DidFailToInitializeLayerTreeFrameSink() {
  // As LayerTreeView: once the GPU is gone for good, asking again never ends.
  if (!Platform::Current()->IsGpuRemoteDisconnected()) {
    main_thread_->PostTask(
        FROM_HERE,
        base::BindOnce(&DomicilePlaceCompositor::RequestNewLayerTreeFrameSink,
                       weak_factory_.GetWeakPtr()));
  }
}

std::unique_ptr<cc::BeginMainFrameMetrics>
DomicilePlaceCompositor::GetBeginMainFrameMetrics() {
  return nullptr;
}

}  // namespace blink
