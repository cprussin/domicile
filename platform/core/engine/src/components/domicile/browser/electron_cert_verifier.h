// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_CERT_VERIFIER_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_CERT_VERIFIER_H_

#include <string>
#include <vector>

#include "base/functional/callback.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "components/domicile/common/electron_events.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "net/cert/cert_verifier.h"
#include "services/network/public/mojom/cert_verifier_service.mojom.h"
#include "services/network/public/mojom/network_context.mojom-forward.h"

namespace net {
class X509Certificate;
}  // namespace net

namespace domicile {

class ElectronSession;

// `certificate` as Electron's Certificates: itself, then each intermediate in
// its chain up to the first net could not parse, as Electron leaves those out.
std::vector<electron_wire::Certificate> ElectronCertificateChainOf(
    const net::X509Certificate& certificate);

// The certificate verifier of an Electron app session's network, in front of
// the engine's own: it verifies each certificate, and then the app's
// setCertificateVerifyProc, when the session has one, accepts or refuses it, as
// in Electron. Owns itself, and goes with the network it is for.
class ElectronCertVerifier final
    : public cert_verifier::mojom::CertVerifierService,
      public cert_verifier::mojom::CertVerifierServiceClient {
 public:
  // The session that checks a certificate now, if any does.
  using SessionNow = base::RepeatingCallback<base::WeakPtr<ElectronSession>()>;

  // Puts a new one in front of the engine's verifier in `params`, a network
  // about to start's.
  static base::WeakPtr<ElectronCertVerifier> Front(
      network::mojom::CertVerifierServiceRemoteParams& params,
      SessionNow session);

  ElectronCertVerifier(const ElectronCertVerifier&) = delete;
  ElectronCertVerifier& operator=(const ElectronCertVerifier&) = delete;

  // The app's check changed: the network forgets the results it kept.
  void ForgetResults();

  // cert_verifier::mojom::CertVerifierService:
  void EnableNetworkAccess(
      mojo::PendingRemote<network::mojom::URLLoaderFactory> url_loader_factory,
      mojo::PendingRemote<cert_verifier::mojom::URLLoaderFactoryConnector>
          reconnector) override;
  void Verify(const net::CertVerifier::RequestParams& params,
              const net::NetLogSource& net_log_source,
              mojo::PendingRemote<cert_verifier::mojom::CertVerifierRequest>
                  request) override;
  void Verify2QwacBinding(
      const std::string& binding,
      const std::string& hostname,
      const scoped_refptr<net::X509Certificate>& tls_certificate,
      const net::NetLogSource& net_log_source,
      Verify2QwacBindingCallback callback) override;
  void SetConfig(const net::CertVerifier::Config& config) override;

  // cert_verifier::mojom::CertVerifierServiceClient:
  void OnCertVerifierChanged() override;

 private:
  ElectronCertVerifier(network::mojom::CertVerifierServiceRemoteParams& params,
                       SessionNow session);
  ~ElectronCertVerifier() override;

  const SessionNow session_;
  mojo::Remote<cert_verifier::mojom::CertVerifierService> engine_;
  mojo::Receiver<cert_verifier::mojom::CertVerifierServiceClient>
      engine_changes_;
  mojo::Receiver<cert_verifier::mojom::CertVerifierService> network_{this};
  mojo::Remote<cert_verifier::mojom::CertVerifierServiceClient>
      network_changes_;
  base::WeakPtrFactory<ElectronCertVerifier> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_CERT_VERIFIER_H_
