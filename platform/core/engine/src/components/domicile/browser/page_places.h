// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PAGE_PLACES_H_
#define COMPONENTS_DOMICILE_BROWSER_PAGE_PLACES_H_

#include <memory>
#include <string>
#include <vector>

#include "base/containers/flat_map.h"
#include "base/functional/callback.h"
#include "base/memory/raw_ref.h"
#include "base/unguessable_token.h"
#include "components/domicile/mojom/page_places.mojom.h"
#include "mojo/public/cpp/bindings/associated_remote.h"
#include "mojo/public/cpp/bindings/pending_associated_receiver.h"
#include "ui/gfx/geometry/vector2d_f.h"

namespace domicile {

class PageSinks;

// The <app> app id that shows place `id`. See WebViewGuest.OpenPlace.
std::string PagePlaceAppId(const base::UnguessableToken& id);

// The places a shell draws one <webview>'s page at, beside the element: the
// same page, each scrolled on its own. Each is shown with an <app>, so the
// shell sizes and stacks it as it does a window.
class PagePlaces {
 public:
  // Binds the main frame of the page the <webview> shows now.
  using BindPage = base::RepeatingCallback<void(
      mojo::PendingAssociatedReceiver<mojom::PagePlaces>)>;

  // `sinks` outlives this.
  PagePlaces(BindPage bind_page, PageSinks& sinks);
  PagePlaces(const PagePlaces&) = delete;
  PagePlaces& operator=(const PagePlaces&) = delete;
  // An <app> showing a place still open waits for its next, since the element
  // opens its places again in the page that takes this one's place.
  ~PagePlaces();

  // As WebViewGuest's of the same names. Opening an open place is false, and
  // does nothing; so is any of the others for one that isn't.
  [[nodiscard]] bool Open(const base::UnguessableToken& id);
  [[nodiscard]] bool ScrollBy(const base::UnguessableToken& id,
                              const gfx::Vector2dF& by);
  [[nodiscard]] bool Swap(const base::UnguessableToken& id);
  [[nodiscard]] bool Close(const base::UnguessableToken& id);

  // Every open place's PagePlaceAppId.
  std::vector<std::string> AppIds() const;

  // The <webview> shows another page. Every place shows it too.
  void PageChanged();

 private:
  class Place;

  const BindPage bind_page_;
  const raw_ref<PageSinks> sinks_;
  // The page's own end. Unbound until a place opens.
  mojo::AssociatedRemote<mojom::PagePlaces> page_;
  base::flat_map<base::UnguessableToken, std::unique_ptr<Place>> places_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PAGE_PLACES_H_
