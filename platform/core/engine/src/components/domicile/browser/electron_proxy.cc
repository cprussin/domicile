// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_proxy.h"

#include <optional>
#include <utility>

#include "base/check.h"
#include "base/functional/bind.h"
#include "base/memory/weak_ptr.h"
#include "base/notreached.h"
#include "base/values.h"
#include "components/domicile/browser/electron_protocol.h"
#include "components/domicile/common/electron_lines.h"
#include "components/proxy_config/proxy_config_dictionary.h"
#include "components/proxy_config/proxy_prefs_utils.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "net/proxy_resolution/proxy_config_with_annotation.h"
#include "net/traffic_annotation/network_traffic_annotation.h"
#include "services/network/public/mojom/network_context.mojom.h"

namespace domicile {
namespace {

constexpr net::NetworkTrafficAnnotationTag kProxyAnnotation =
    net::DefineNetworkTrafficAnnotation("domicile_electron_proxy", R"(
      semantics {
        sender: "Domicile Electron session"
        description:
          "An Electron app's session.setProxy: the connections its session's "
          "requests make to the proxy it named, and the fetch of its PAC "
          "script."
        trigger: "The Electron app calls session.setProxy."
        data: "The app's own requests."
        destination: PROXY_CONTROLLED
      }
      policy {
        cookies_allowed: NO
        setting: "None: the Electron app asks for it."
        policy_exception_justification: "The app's own proxy."
      })");

// `proxy` as the preference Electron keeps it in.
base::DictValue PreferenceOf(const ElectronSetProxy& proxy) {
  switch (proxy.mode) {
    case electron_wire::ProxyMode::kDirect:
      return ProxyConfigDictionary::CreateDirect();
    case electron_wire::ProxyMode::kAutoDetect:
      return ProxyConfigDictionary::CreateAutoDetect();
    case electron_wire::ProxyMode::kPacScript:
      // As Electron's: a script that can't be had fails the request rather than
      // sending it out directly.
      return ProxyConfigDictionary::CreatePacScript(proxy.pac_script,
                                                    /*pac_mandatory=*/true);
    case electron_wire::ProxyMode::kFixedServers:
      return ProxyConfigDictionary::CreateFixedServers(proxy.proxy_rules,
                                                       proxy.bypass_rules);
    case electron_wire::ProxyMode::kSystem:
      return ProxyConfigDictionary::CreateSystem();
  }
  NOTREACHED();
}

}  // namespace

std::optional<net::ProxyConfigWithAnnotation> ElectronProxyConfigOf(
    const std::optional<ElectronSetProxy>& proxy) {
  if (!proxy.has_value()) {
    return std::nullopt;
  }
  net::ProxyConfigWithAnnotation config =
      net::ProxyConfigWithAnnotation::CreateDirect();
  if (!proxy_config::PrefConfigToNetConfig(
          ProxyConfigDictionary(PreferenceOf(*proxy)), kProxyAnnotation,
          &config)) {
    return std::nullopt;
  }
  return config;
}

// static
base::WeakPtr<ElectronProxy> ElectronProxy::Front(
    network::mojom::NetworkContextParams& params,
    Config app) {
  return (new ElectronProxy(params, std::move(app)))
      ->weak_factory_.GetWeakPtr();
}

ElectronProxy::ElectronProxy(network::mojom::NetworkContextParams& params,
                             Config app)
    : app_(std::move(app)),
      engine_(std::move(params.initial_proxy_config)),
      engine_changes_(this, std::move(params.proxy_config_client_receiver)) {
  params.initial_proxy_config = InUse();
  params.proxy_config_client_receiver = network_.BindNewPipeAndPassReceiver();
  network_.set_disconnect_handler(base::BindOnce(
      [](ElectronProxy* self) { delete self; }, base::Unretained(this)));
}

ElectronProxy::~ElectronProxy() = default;

void ElectronProxy::Use(Config app, base::OnceClosure done) {
  app_ = std::move(app);
  // Until the engine says its own, the network keeps what it has.
  if (const Config& config = InUse()) {
    network_->OnProxyConfigUpdated(*config);
  }
  network_->FlushProxyConfig(
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(done)));
}

void ElectronProxy::OnProxyConfigUpdated(
    const net::ProxyConfigWithAnnotation& config) {
  engine_ = config;
  if (!app_.has_value()) {
    network_->OnProxyConfigUpdated(config);
  }
}

void ElectronProxy::FlushProxyConfig(FlushProxyConfigCallback callback) {
  // The network can go first, and a dropped answer stops a build with checks.
  network_->FlushProxyConfig(
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback)));
}

}  // namespace domicile
