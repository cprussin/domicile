// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_cert_verifier.h"

#include <cstdint>
#include <string>
#include <utility>
#include <vector>

#include "base/check.h"
#include "base/functional/bind.h"
#include "base/logging.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "base/strings/string_number_conversions.h"
#include "components/domicile/browser/electron_app.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "net/base/hash_value.h"
#include "net/base/net_errors.h"
#include "net/cert/cert_status_flags.h"
#include "net/cert/cert_verify_result.h"
#include "net/cert/x509_cert_types.h"
#include "net/cert/x509_certificate.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "third_party/boringssl/src/include/openssl/pool.h"

namespace domicile {
namespace {

electron_wire::CertificatePrincipal PrincipalOf(
    const net::CertPrincipal& principal) {
  return {.commonName = principal.common_name,
          .country = principal.country_name,
          .locality = principal.locality_name,
          .organizations = principal.organization_names,
          .organizationUnits = principal.organization_unit_names,
          .state = principal.state_or_province_name};
}

electron_wire::Certificate CertificateOf(
    const net::X509Certificate& certificate) {
  std::string pem;
  // A certificate net parsed has DER to encode: a failure is a bug.
  CHECK(net::X509Certificate::GetPEMEncoded(certificate.cert_buffer(), &pem));
  return {.data = std::move(pem),
          .fingerprint =
              net::HashValue(net::HASH_VALUE_SHA256,
                             net::X509Certificate::CalculateFingerprint256(
                                 certificate.cert_buffer()))
                  .ToString(),
          .issuer = PrincipalOf(certificate.issuer()),
          .issuerName = certificate.issuer().common_name,
          .serialNumber = base::HexEncode(certificate.serial_number()),
          .subject = PrincipalOf(certificate.subject()),
          .subjectName = certificate.subject().common_name,
          .validExpiry = certificate.valid_expiry().InSecondsFSinceUnixEpoch(),
          .validStart = certificate.valid_start().InSecondsFSinceUnixEpoch()};
}

// Whether `error` names what is wrong with a certificate. By name, not
// net::IsCertificateError's range: Chrome's page for a refused certificate
// stops the browser on a number in it that is no error.
bool NamesACertificateError(int error) {
  switch (error) {
    case net::ERR_SSL_PINNED_KEY_NOT_IN_CERT_CHAIN:
    case net::ERR_CERT_COMMON_NAME_INVALID:
    case net::ERR_CERT_DATE_INVALID:
    case net::ERR_CERT_AUTHORITY_INVALID:
    case net::ERR_CERT_CONTAINS_ERRORS:
    case net::ERR_CERT_NO_REVOCATION_MECHANISM:
    case net::ERR_CERT_UNABLE_TO_CHECK_REVOCATION:
    case net::ERR_CERT_REVOKED:
    case net::ERR_CERT_INVALID:
    case net::ERR_CERT_WEAK_SIGNATURE_ALGORITHM:
    case net::ERR_CERT_NON_UNIQUE_NAME:
    case net::ERR_CERT_WEAK_KEY:
    case net::ERR_CERT_NAME_CONSTRAINT_VIOLATION:
    case net::ERR_CERT_VALIDITY_TOO_LONG:
    case net::ERR_CERTIFICATE_TRANSPARENCY_REQUIRED:
    case net::ERR_CERT_KNOWN_INTERCEPTION_BLOCKED:
    case net::ERR_CERT_SELF_SIGNED_LOCAL_NETWORK:
      return true;
    default:
      return false;
  }
}

// Electron's result for the engine's own.
constexpr int kEnginesResult = net::ERR_ABORTED;

// One certificate: verified by the engine, then checked by the app, then told
// to the network. Owns itself: goes once the network has its result or wants
// none.
class ElectronCertCheck final
    : public cert_verifier::mojom::CertVerifierRequest {
 public:
  ElectronCertCheck(
      const net::CertVerifier::RequestParams& params,
      ElectronCertVerifier::SessionNow session,
      mojo::PendingRemote<cert_verifier::mojom::CertVerifierRequest> network)
      : params_(params),
        session_(std::move(session)),
        network_(std::move(network)) {
    network_.set_disconnect_handler(
        base::BindOnce(&ElectronCertCheck::Drop, base::Unretained(this)));
  }

  ElectronCertCheck(const ElectronCertCheck&) = delete;
  ElectronCertCheck& operator=(const ElectronCertCheck&) = delete;

  // The engine's end.
  mojo::PendingRemote<cert_verifier::mojom::CertVerifierRequest> Start() {
    mojo::PendingRemote<cert_verifier::mojom::CertVerifierRequest> engine =
        engine_.BindNewPipeAndPassRemote();
    // It went without a result: the network, let go of, fails the connection.
    engine_.set_disconnect_handler(
        base::BindOnce(&ElectronCertCheck::Drop, base::Unretained(this)));
    return engine;
  }

  // cert_verifier::mojom::CertVerifierRequest:
  void Complete(const net::CertVerifyResult& result,
                int32_t net_error) override {
    // The engine lets go of its end with this.
    engine_.reset();
    base::WeakPtr<ElectronSession> session = session_.Run();
    if (!session || !session->ChecksCertificates()) {
      Finish(result, net_error);
      return;
    }
    const net::X509Certificate& validated =
        result.verified_cert ? *result.verified_cert : *params_.certificate();
    session->AskToCheckCertificate(
        {.chain = ElectronCertificateChainOf(*params_.certificate()),
         .error = net::ErrorToString(net_error),
         .error_code = net_error,
         .hostname = params_.hostname(),
         .known_root = result.is_issued_by_known_root,
         .validated_chain = ElectronCertificateChainOf(validated)},
        base::BindOnce(&ElectronCertCheck::Answered, weak_factory_.GetWeakPtr(),
                       result, net_error));
  }

 private:
  ~ElectronCertCheck() override = default;

  void Answered(const net::CertVerifyResult& engines,
                int engines_error,
                int answer) {
    if (answer == kEnginesResult ||
        (answer == engines_error && answer != net::OK)) {
      Finish(engines, engines_error);
      return;
    }
    if (answer != net::OK && !NamesACertificateError(answer)) {
      // Whatever number the app gave: the network, which every app and browser
      // profile shares, retries or stops on some that no verifier gives.
      answer = net::ERR_FAILED;
    }
    // The app's word alone, as in Electron: nothing of what the engine found.
    net::CertVerifyResult result;
    result.verified_cert =
        engines.verified_cert ? engines.verified_cert : params_.certificate();
    if (NamesACertificateError(answer)) {
      result.cert_status = net::CERT_STATUS_INVALID;
    }
    Finish(result, answer);
  }

  void Finish(const net::CertVerifyResult& result, int net_error) {
    network_->Complete(result, net_error);
    delete this;
  }

  void Drop() { delete this; }

  const net::CertVerifier::RequestParams params_;
  const ElectronCertVerifier::SessionNow session_;
  mojo::Receiver<cert_verifier::mojom::CertVerifierRequest> engine_{this};
  mojo::Remote<cert_verifier::mojom::CertVerifierRequest> network_;
  base::WeakPtrFactory<ElectronCertCheck> weak_factory_{this};
};

}  // namespace

std::vector<electron_wire::Certificate> ElectronCertificateChainOf(
    const net::X509Certificate& certificate) {
  std::vector<electron_wire::Certificate> chain = {CertificateOf(certificate)};
  for (const bssl::UniquePtr<CRYPTO_BUFFER>& intermediate :
       certificate.intermediate_buffers()) {
    scoped_refptr<net::X509Certificate> issuer =
        net::X509Certificate::CreateFromBuffer(bssl::UpRef(intermediate.get()),
                                               {});
    if (!issuer) {
      break;
    }
    chain.push_back(CertificateOf(*issuer));
  }
  return chain;
}

// static
base::WeakPtr<ElectronCertVerifier> ElectronCertVerifier::Front(
    network::mojom::CertVerifierServiceRemoteParams& params,
    SessionNow session) {
  // Deletes itself.
  return (new ElectronCertVerifier(params, std::move(session)))
      ->weak_factory_.GetWeakPtr();
}

ElectronCertVerifier::ElectronCertVerifier(
    network::mojom::CertVerifierServiceRemoteParams& params,
    SessionNow session)
    : session_(std::move(session)),
      engine_(std::move(params.cert_verifier_service)),
      engine_changes_(this,
                      std::move(params.cert_verifier_service_client_receiver)) {
  params.cert_verifier_service = network_.BindNewPipeAndPassRemote();
  params.cert_verifier_service_client_receiver =
      network_changes_.BindNewPipeAndPassReceiver();
  network_.set_disconnect_handler(
      base::BindOnce([](ElectronCertVerifier* verifier) { delete verifier; },
                     base::Unretained(this)));
}

ElectronCertVerifier::~ElectronCertVerifier() = default;

void ElectronCertVerifier::ForgetResults() {
  network_changes_->OnCertVerifierChanged();
}

void ElectronCertVerifier::EnableNetworkAccess(
    mojo::PendingRemote<network::mojom::URLLoaderFactory> url_loader_factory,
    mojo::PendingRemote<cert_verifier::mojom::URLLoaderFactoryConnector>
        reconnector) {
  engine_->EnableNetworkAccess(std::move(url_loader_factory),
                               std::move(reconnector));
}

void ElectronCertVerifier::Verify(
    const net::CertVerifier::RequestParams& params,
    const net::NetLogSource& net_log_source,
    mojo::PendingRemote<cert_verifier::mojom::CertVerifierRequest> request) {
  // Deletes itself.
  auto* check = new ElectronCertCheck(params, session_, std::move(request));
  engine_->Verify(params, net_log_source, check->Start());
}

void ElectronCertVerifier::Verify2QwacBinding(
    const std::string& binding,
    const std::string& hostname,
    const scoped_refptr<net::X509Certificate>& tls_certificate,
    const net::NetLogSource& net_log_source,
    Verify2QwacBindingCallback callback) {
  // The engine's can go first, and a dropped answer stops a build with checks.
  // None is a binding that didn't verify.
  engine_->Verify2QwacBinding(
      binding, hostname, tls_certificate, net_log_source,
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(
          std::move(callback), scoped_refptr<net::X509Certificate>()));
}

void ElectronCertVerifier::SetConfig(const net::CertVerifier::Config& config) {
  engine_->SetConfig(config);
}

void ElectronCertVerifier::OnCertVerifierChanged() {
  ForgetResults();
}

}  // namespace domicile
