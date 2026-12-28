// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_window_drag.h"

#include <stdint.h>

#include <memory>
#include <optional>
#include <utility>

#include "base/files/file_path.h"
#include "base/functional/bind.h"
#include "base/logging.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "base/strings/strcat.h"
#include "base/task/bind_post_task.h"
#include "chrome/browser/domicile/domicile_browser_windows.h"
#include "components/domicile/browser/control_channel.h"
#include "components/domicile/browser/window_drag.h"
#include "content/public/browser/browser_task_traits.h"
#include "content/public/browser/browser_thread.h"
#include "content/public/browser/render_view_host.h"
#include "content/public/browser/render_widget_host.h"
#include "content/public/browser/render_widget_host_view.h"
#include "content/public/browser/web_contents.h"
#include "third_party/blink/public/common/input/web_input_event.h"
#include "third_party/blink/public/common/input/web_mouse_event.h"
#include "third_party/blink/public/common/input/web_pointer_properties.h"
#include "ui/aura/client/drag_drop_client.h"
#include "ui/aura/env.h"
#include "ui/aura/window.h"
#include "ui/base/dragdrop/drag_drop_types.h"
#include "ui/base/dragdrop/mojom/drag_drop_types.mojom.h"
#include "ui/base/dragdrop/os_exchange_data.h"
#include "ui/display/screen.h"
#include "ui/events/base_event_utils.h"
#include "ui/gfx/geometry/point.h"
#include "ui/gfx/geometry/point_f.h"
#include "ui/gfx/geometry/rect.h"
#include "url/gurl.h"

namespace domicile {
namespace {

std::unique_ptr<ui::OSExchangeData> DataOf(WindowDragContents contents) {
  auto data = std::make_unique<ui::OSExchangeData>();
  // First: the address is the text too, where the window gave none.
  if (contents.link.is_valid()) {
    data->SetURL(contents.link, contents.title);
  }
  if (contents.text) {
    data->SetString(*contents.text);
  }
  if (contents.html) {
    data->SetHtml(*contents.html, GURL());
  }
  if (!contents.files.empty()) {
    data->SetFilenames(contents.files);
  }
  if (!contents.image.empty()) {
    data->SetFileContents(
        base::FilePath::FromUTF8Unsafe(
            base::StrCat({"image.", contents.image_extension})),
        contents.image);
  }
  return data;
}

// The drag took the button's release, and the window's `<app>` still waits for
// it: it says the release to the compositor, which drops the window's drag or
// ends it, and lets the pointer go.
void ReleaseTheButton(content::WebContents& shell) {
  content::RenderWidgetHost* widget = shell.GetRenderViewHost()->GetWidget();
  content::RenderWidgetHostView* view = widget->GetView();
  if (view == nullptr) {
    return;
  }
  const gfx::PointF at(display::Screen::Get()->GetCursorScreenPoint());
  blink::WebMouseEvent up(blink::WebInputEvent::Type::kMouseUp,
                          blink::WebInputEvent::kNoModifiers,
                          ui::EventTimeForNow());
  up.button = blink::WebPointerProperties::Button::kLeft;
  up.pointer_type = blink::WebPointerProperties::PointerType::kMouse;
  up.click_count = 1;
  up.SetPositionInWidget(at - view->GetViewBounds().OffsetFromOrigin());
  up.SetPositionInScreen(at);
  widget->ForwardMouseEvent(up);
}

void Drag(uint64_t serial, WindowDragContents contents) {
  DCHECK_CURRENTLY_ON(content::BrowserThread::UI);
  // Every page's channel hears each drag; the first counts.
  static std::optional<uint64_t> last;
  if (last && serial <= *last) {
    return;
  }
  last = serial;

  content::WebContents* shell = DeskShellContents();
  // The button came up while the window wrote what it drags.
  if (shell == nullptr || !aura::Env::GetInstance()->IsMouseButtonDown()) {
    return;
  }
  aura::Window* window = shell->GetContentNativeView();
  aura::Window* root = window ? window->GetRootWindow() : nullptr;
  aura::client::DragDropClient* client =
      root ? aura::client::GetDragDropClient(root) : nullptr;
  if (client == nullptr || client->IsDragDropInProgress()) {
    LOG(WARNING) << "domicile: a window's drag stays among native windows, as "
                    "the desk can't run one of its own.";
    return;
  }
  const base::WeakPtr<content::WebContents> alive = shell->GetWeakPtr();
  // Runs until the drag ends.
  client->StartDragAndDrop(
      DataOf(std::move(contents)), root, window,
      display::Screen::Get()->GetCursorScreenPoint(),
      ui::DragDropTypes::DRAG_COPY | ui::DragDropTypes::DRAG_MOVE |
          ui::DragDropTypes::DRAG_LINK,
      ui::mojom::DragEventSource::kMouse);
  if (alive) {
    ReleaseTheButton(*alive);
  }
}

}  // namespace

void StartWindowDrags() {
  DCHECK_CURRENTLY_ON(content::BrowserThread::UI);
  SetWindowDragSink(base::BindPostTask(content::GetUIThreadTaskRunner({}),
                                       base::BindRepeating(&Drag)));
}

}  // namespace domicile
