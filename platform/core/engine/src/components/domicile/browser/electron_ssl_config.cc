// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_ssl_config.h"

#include <utility>

#include "base/functional/bind.h"
#include "base/numerics/safe_conversions.h"
#include "services/network/public/mojom/network_context.mojom.h"

namespace domicile {
namespace {

network::mojom::SSLVersion VersionOf(electron_wire::TlsVersion version) {
  switch (version) {
    case electron_wire::TlsVersion::kTls12:
      return network::mojom::SSLVersion::kTLS12;
    case electron_wire::TlsVersion::kTls13:
      return network::mojom::SSLVersion::kTLS13;
  }
}

}  // namespace

// static
base::WeakPtr<ElectronSslConfig> ElectronSslConfig::Front(
    network::mojom::NetworkContextParams& params,
    Config app) {
  return (new ElectronSslConfig(params, std::move(app)))
      ->weak_factory_.GetWeakPtr();
}

ElectronSslConfig::ElectronSslConfig(
    network::mojom::NetworkContextParams& params,
    Config app)
    : app_(std::move(app)),
      engine_(params.initial_ssl_config
                  ? std::move(params.initial_ssl_config)
                  : network::mojom::SSLConfig::New()),
      engine_changes_(this, std::move(params.ssl_config_client_receiver)) {
  params.initial_ssl_config = InUse();
  params.ssl_config_client_receiver = network_.BindNewPipeAndPassReceiver();
  network_.set_disconnect_handler(base::BindOnce(
      [](ElectronSslConfig* self) { delete self; }, base::Unretained(this)));
}

ElectronSslConfig::~ElectronSslConfig() = default;

void ElectronSslConfig::Use(Config app) {
  // A network that hears of a change makes its connections afresh.
  if (app == app_) {
    return;
  }
  app_ = std::move(app);
  network_->OnSSLConfigUpdated(InUse());
}

void ElectronSslConfig::OnSSLConfigUpdated(
    network::mojom::SSLConfigPtr config) {
  engine_ = std::move(config);
  network_->OnSSLConfigUpdated(InUse());
}

network::mojom::SSLConfigPtr ElectronSslConfig::InUse() const {
  network::mojom::SSLConfigPtr config = engine_.Clone();
  if (!app_.has_value()) {
    return config;
  }
  if (app_->min_version.has_value()) {
    config->version_min = VersionOf(*app_->min_version);
  }
  if (app_->max_version.has_value()) {
    config->version_max = VersionOf(*app_->max_version);
  }
  for (const int32_t suite : app_->disabled_cipher_suites) {
    // As ParseElectronRequest checked.
    config->disabled_cipher_suites.push_back(
        base::checked_cast<uint16_t>(suite));
  }
  return config;
}

}  // namespace domicile
