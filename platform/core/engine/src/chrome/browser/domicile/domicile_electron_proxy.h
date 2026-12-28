// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_PROXY_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_PROXY_H_

#include "base/functional/callback_forward.h"
#include "components/domicile/browser/web_view_partition.h"
#include "services/network/public/mojom/network_context.mojom-forward.h"

namespace content {
class BrowserContext;
class StoragePartitionConfig;
}  // namespace content

namespace domicile {

// Has the app's session.setProxy decide the proxy of `config`'s network, and
// its setSSLConfig the TLS, when it is an Electron app's storage. The network is
// about to start in `context` with `params`.
// ChromeContentBrowserClient's DomicileWillStartNetwork (patch 0433).
void FrontElectronProxy(content::BrowserContext& context,
                        const content::StoragePartitionConfig& config,
                        network::mojom::NetworkContextParams& params);

// The proxy an app gave `partition` changed, or went with it: its network uses
// the one it has now. `done` runs once it does.
void UseElectronProxy(const WebViewPartition& partition,
                      base::OnceClosure done);

// The same of the TLS an app left `partition`.
void UseElectronSslConfig(const WebViewPartition& partition);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_PROXY_H_
