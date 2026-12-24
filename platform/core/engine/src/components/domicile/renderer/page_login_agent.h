// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_RENDERER_PAGE_LOGIN_AGENT_H_
#define COMPONENTS_DOMICILE_RENDERER_PAGE_LOGIN_AGENT_H_

#include <optional>
#include <string>

#include "base/memory/weak_ptr.h"
#include "components/domicile/mojom/page_login.mojom.h"
#include "content/public/renderer/render_frame_observer.h"
#include "mojo/public/cpp/bindings/associated_receiver_set.h"

namespace domicile {

// A frame's login form, in the renderer, as mojom::PageLogin says. The page's
// own script cannot change what it finds, only what the page shows. Every
// frame has one.
class PageLoginAgent final : public content::RenderFrameObserver,
                             public mojom::PageLogin {
 public:
  // Gives `frame` one. The frame owns it.
  static void Attach(content::RenderFrame* frame);

  PageLoginAgent(const PageLoginAgent&) = delete;
  PageLoginAgent& operator=(const PageLoginAgent&) = delete;
  ~PageLoginAgent() override;

  // content::RenderFrameObserver:
  void DidCreateNewDocument() override;
  void OnDestruct() override;

  // mojom::PageLogin:
  void Find(FindCallback callback) override;
  void Fill(const std::optional<std::string>& username,
            const std::optional<std::string>& password,
            FillCallback callback) override;
  void NextLogin(NextLoginCallback callback) override;

 private:
  explicit PageLoginAgent(content::RenderFrame* frame);

  void Bind(mojo::PendingAssociatedReceiver<mojom::PageLogin> receiver);

  mojo::AssociatedReceiverSet<mojom::PageLogin> receivers_;
  base::WeakPtrFactory<PageLoginAgent> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_RENDERER_PAGE_LOGIN_AGENT_H_
