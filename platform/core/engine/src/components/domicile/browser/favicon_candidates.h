// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_FAVICON_CANDIDATES_H_
#define COMPONENTS_DOMICILE_BROWSER_FAVICON_CANDIDATES_H_

#include <cstddef>
#include <vector>

#include "third_party/blink/public/mojom/favicon/favicon_url.mojom-forward.h"
#include "url/gurl.h"

namespace domicile {

// The addresses of the icons a page links, each once, best for a launcher
// first: SVG, then the largest, then the first linked. At most 32. Matches the
// compositor's ranking in `domicile_host::favicons`.
std::vector<GURL> FaviconsBestFirst(
    const std::vector<blink::mojom::FaviconURLPtr>& linked);

// Whether a page that linked `was` and links `now` still shows the icon at
// `shown` in `was`, or is right to go on reading it: each one no worse is the
// same. A page may change a worse one many times a minute.
bool ShowsSameFavicon(const std::vector<GURL>& was,
                      const std::vector<GURL>& now,
                      size_t shown);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_FAVICON_CANDIDATES_H_
