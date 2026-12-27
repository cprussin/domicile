// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_electron_proxy.h"

#include <optional>
#include <utility>
#include <vector>

#include "base/barrier_closure.h"
#include "base/functional/callback.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "chrome/browser/domicile/domicile_browser_windows.h"
#include "chrome/browser/domicile/domicile_electron_socket.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_protocol.h"
#include "components/domicile/browser/electron_proxy.h"
#include "components/domicile/browser/web_view_partition.h"
#include "content/public/browser/browser_context.h"
#include "content/public/browser/storage_partition_config.h"
#include "services/network/public/mojom/network_context.mojom.h"

namespace domicile {
namespace {

// What tells each Electron app's networks their proxy. More than one of a
// partition only while one that crashed goes.
struct Fronted {
  base::WeakPtr<content::BrowserContext> context;
  WebViewPartition partition;
  base::WeakPtr<ElectronProxy> proxy;
};
std::vector<Fronted>& AllFronted() {
  static base::NoDestructor<std::vector<Fronted>> fronted;
  return *fronted;
}

// The proxy the app gave `partition` now, for a network of `context`.
ElectronProxy::Config ProxyOf(const content::BrowserContext* context,
                              const WebViewPartition& partition) {
  // Apps' storage is the shell's profile's: another may have a partition of the
  // same name. A network may start again while no shell is up.
  const content::BrowserContext* shell = DeskShellContext();
  if (shell != nullptr && shell != context) {
    return std::nullopt;
  }
  base::WeakPtr<ElectronSession> session =
      ElectronSessionIn(partition, &ElectronSession::HasProxy);
  // With no session that has one, any other of the partition.
  return session ? ElectronProxyConfigOf(session->proxy()) : std::nullopt;
}

}  // namespace

void FrontElectronProxy(content::BrowserContext& context,
                        const content::StoragePartitionConfig& config,
                        network::mojom::NetworkContextParams& params) {
  const WebViewPartition partition{.name = config.partition_name(),
                                   .persist = !config.in_memory()};
  if (config.partition_domain() != kWebViewPartitionDomain ||
      !IsElectronPartition(partition)) {
    return;
  }
  std::vector<Fronted>& all = AllFronted();
  std::erase_if(all, [](const Fronted& each) { return !each.proxy; });
  all.push_back(
      {.context = context.GetWeakPtr(),
       .partition = partition,
       .proxy = ElectronProxy::Front(params, ProxyOf(&context, partition))});
}

void UseElectronProxy(const WebViewPartition& partition,
                      base::OnceClosure done) {
  std::vector<const Fronted*> found;
  for (const Fronted& each : AllFronted()) {
    if (each.proxy && each.partition == partition) {
      found.push_back(&each);
    }
  }
  // Runs at once with none: a network that starts later asks for itself.
  const base::RepeatingClosure used =
      base::BarrierClosure(found.size(), std::move(done));
  for (const Fronted* each : found) {
    each->proxy->Use(ProxyOf(each->context.get(), partition), used);
  }
}

}  // namespace domicile
