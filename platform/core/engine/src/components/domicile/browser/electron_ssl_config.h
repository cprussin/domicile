// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_SSL_CONFIG_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_SSL_CONFIG_H_

#include <optional>

#include "base/memory/weak_ptr.h"
#include "components/domicile/common/electron_lines.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "services/network/public/mojom/network_context.mojom-forward.h"
#include "services/network/public/mojom/ssl_config.mojom.h"

namespace domicile {

// Tells an Electron app session's network its TLS: the engine's own, narrowed
// as the app's session.setSSLConfig says. Owns itself, and goes with the
// network it is for.
class ElectronSslConfig final : public network::mojom::SSLConfigClient {
 public:
  using Config = std::optional<electron_wire::RequestSetSslConfig>;

  // Puts a new one between the engine's TLS settings and `params`, a network
  // about to start's, with `app`, what the app said if it did.
  static base::WeakPtr<ElectronSslConfig> Front(
      network::mojom::NetworkContextParams& params,
      Config app);

  ElectronSslConfig(const ElectronSslConfig&) = delete;
  ElectronSslConfig& operator=(const ElectronSslConfig&) = delete;

  // Narrows by `app` from now on, for connections yet to be made, or not at
  // all.
  void Use(Config app);

  // network::mojom::SSLConfigClient, for the engine's own:
  void OnSSLConfigUpdated(network::mojom::SSLConfigPtr config) override;

 private:
  ElectronSslConfig(network::mojom::NetworkContextParams& params, Config app);
  ~ElectronSslConfig() override;

  // The engine's, narrowed by the app's.
  network::mojom::SSLConfigPtr InUse() const;

  Config app_;
  network::mojom::SSLConfigPtr engine_;
  mojo::Receiver<network::mojom::SSLConfigClient> engine_changes_;
  mojo::Remote<network::mojom::SSLConfigClient> network_;
  base::WeakPtrFactory<ElectronSslConfig> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_SSL_CONFIG_H_
