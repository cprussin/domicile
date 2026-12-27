// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_PROXY_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_PROXY_H_

#include <optional>

#include "base/functional/callback.h"
#include "base/memory/weak_ptr.h"
#include "components/domicile/browser/electron_protocol.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "net/proxy_resolution/proxy_config_with_annotation.h"
#include "services/network/public/mojom/network_context.mojom-forward.h"
#include "services/network/public/mojom/proxy_config_with_annotation.mojom.h"

namespace domicile {

// What an Electron app's session.setProxy asks for, as Electron reads it, or
// nothing for the engine's own: "system", or an app that set none.
std::optional<net::ProxyConfigWithAnnotation> ElectronProxyConfigOf(
    const std::optional<ElectronSetProxy>& proxy);

// Tells an Electron app session's network its proxy: the app's, or the
// engine's own while the app gives none. Owns itself, and goes with the network
// it is for.
class ElectronProxy final : public network::mojom::ProxyConfigClient {
 public:
  using Config = std::optional<net::ProxyConfigWithAnnotation>;

  // Puts a new one between the engine's proxy settings and `params`, a network
  // about to start's, with `app`, the app's proxy if it gave one.
  static base::WeakPtr<ElectronProxy> Front(
      network::mojom::NetworkContextParams& params,
      Config app);

  ElectronProxy(const ElectronProxy&) = delete;
  ElectronProxy& operator=(const ElectronProxy&) = delete;

  // Uses `app` from now on, or the engine's own. `done` runs once the network
  // has it, or is gone.
  void Use(Config app, base::OnceClosure done);

  // network::mojom::ProxyConfigClient, for the engine's own:
  void OnProxyConfigUpdated(
      const net::ProxyConfigWithAnnotation& config) override;
  void FlushProxyConfig(FlushProxyConfigCallback callback) override;

 private:
  ElectronProxy(network::mojom::NetworkContextParams& params, Config app);
  ~ElectronProxy() override;

  // The app's, else the engine's, which it may not have said yet.
  const Config& InUse() const { return app_.has_value() ? app_ : engine_; }

  Config app_;
  Config engine_;
  mojo::Receiver<network::mojom::ProxyConfigClient> engine_changes_;
  mojo::Remote<network::mojom::ProxyConfigClient> network_;
  base::WeakPtrFactory<ElectronProxy> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_PROXY_H_
