// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_electron_certificates.h"

#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/check.h"
#include "base/functional/bind.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "chrome/browser/domicile/domicile_browser_windows.h"
#include "chrome/browser/domicile/domicile_electron_page.h"
#include "chrome/browser/domicile/domicile_electron_socket.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_cert_verifier.h"
#include "components/domicile/browser/electron_protocol.h"
#include "components/domicile/browser/electron_sign_ins.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/browser/web_view_partition.h"
#include "content/public/browser/browser_context.h"
#include "content/public/browser/client_certificate_delegate.h"
#include "content/public/browser/storage_partition_config.h"
#include "content/public/browser/web_contents.h"
#include "net/base/net_errors.h"
#include "net/cert/x509_certificate.h"
#include "net/ssl/ssl_cert_request_info.h"
#include "net/ssl/ssl_info.h"
#include "net/ssl/ssl_private_key.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "url/gurl.h"

namespace domicile {
namespace {

// The page's app's session and its window, when `contents` is an Electron
// app's page.
struct AskingPage {
  base::WeakPtr<ElectronSession> session;
  std::string window;
};

std::optional<AskingPage> PageOf(content::WebContents* contents) {
  if (contents == nullptr) {
    return std::nullopt;
  }
  base::WeakPtr<ElectronSession> session = ElectronPage::SessionOf(*contents);
  const WebViewGuest* guest = WebViewGuest::FromWebContents(contents);
  if (!session || guest == nullptr) {
    return std::nullopt;
  }
  return AskingPage{.session = std::move(session),
                    .window = guest->window_id()};
}

}  // namespace

bool AskElectronAboutCertificateError(
    content::WebContents* contents,
    int cert_error,
    const net::SSLInfo& ssl_info,
    const GURL& request_url,
    bool is_primary_main_frame_request,
    base::OnceCallback<void(content::CertificateRequestResultType)>& callback) {
  std::optional<AskingPage> page = PageOf(contents);
  if (!page.has_value()) {
    return false;
  }
  // net reports a certificate error only with the certificate it refused.
  CHECK(ssl_info.cert);
  const ElectronCertificateErrorAsk ask{
      .url = request_url,
      .error = net::ErrorToString(cert_error),
      .chain = ElectronCertificateChainOf(*ssl_info.cert),
      .is_main_frame = is_primary_main_frame_request};
  page->session->AskAboutCertificateError(
      page->window, ask,
      base::BindOnce(
          [](base::OnceCallback<void(content::CertificateRequestResultType)>
                 callback,
             bool allow) {
            // Chrome's own callers may pass none.
            if (callback.is_null()) {
              return;
            }
            std::move(callback).Run(
                allow ? content::CERTIFICATE_REQUEST_RESULT_TYPE_CONTINUE
                      : content::CERTIFICATE_REQUEST_RESULT_TYPE_DENY);
          },
          std::move(callback)));
  return true;
}

bool IsAskedAboutEachCertificateError(content::WebContents* contents) {
  return PageOf(contents).has_value();
}

bool AskElectronForClientCertificate(
    content::WebContents* contents,
    const net::SSLCertRequestInfo& request,
    net::ClientCertIdentityList& certificates,
    std::unique_ptr<content::ClientCertificateDelegate>& delegate) {
  std::optional<AskingPage> page = PageOf(contents);
  if (!page.has_value()) {
    return false;
  }
  if (certificates.empty()) {
    delegate->ContinueWithCertificate(nullptr, nullptr);
    delegate.reset();
    return true;
  }
  ElectronClientCertificateAsk ask{.host_and_port =
                                       request.host_and_port.ToString()};
  for (const std::unique_ptr<net::ClientCertIdentity>& identity :
       certificates) {
    ask.chains.push_back(ElectronCertificateChainOf(*identity->certificate()));
  }
  page->session->AskForClientCertificate(
      page->window, ask,
      base::BindOnce(
          [](net::ClientCertIdentityList certificates,
             std::unique_ptr<content::ClientCertificateDelegate> delegate,
             std::optional<int> chosen) {
            if (!chosen.has_value()) {
              delegate->ContinueWithCertificate(nullptr, nullptr);
              return;
            }
            // ElectronSignInAsks refuses an index never offered.
            std::unique_ptr<net::ClientCertIdentity> identity =
                std::move(certificates.at(static_cast<size_t>(*chosen)));
            scoped_refptr<net::X509Certificate> certificate =
                identity->certificate();
            net::ClientCertIdentity::SelfOwningAcquirePrivateKey(
                std::move(identity),
                base::BindOnce(
                    [](std::unique_ptr<content::ClientCertificateDelegate>
                           delegate,
                       scoped_refptr<net::X509Certificate> certificate,
                       scoped_refptr<net::SSLPrivateKey> key) {
                      // A certificate whose key can't be had goes on with
                      // none, as Chrome's own chooser does.
                      delegate->ContinueWithCertificate(
                          key ? std::move(certificate) : nullptr,
                          std::move(key));
                    },
                    std::move(delegate), std::move(certificate)));
          },
          std::move(certificates), std::move(delegate)));
  return true;
}

namespace {

// The verifiers in front of Electron apps' networks. More than one of a
// partition only while one that crashed goes.
struct Fronted {
  WebViewPartition partition;
  base::WeakPtr<ElectronCertVerifier> verifier;
};
std::vector<Fronted>& AllFronted() {
  static base::NoDestructor<std::vector<Fronted>> fronted;
  return *fronted;
}

// The session that checks `partition`'s certificates now, for a network of
// `context`.
base::WeakPtr<ElectronSession> CheckerOf(
    const base::WeakPtr<content::BrowserContext>& context,
    const WebViewPartition& partition) {
  // Apps' storage is the shell's profile's: another may have a partition of the
  // same name. Asked now, as a network may start again while no shell is up.
  const content::BrowserContext* shell = DeskShellContext();
  if (shell != nullptr && shell != context.get()) {
    return nullptr;
  }
  return ElectronSessionIn(partition, &ElectronSession::ChecksCertificates);
}

}  // namespace

void FrontElectronCertificates(
    content::BrowserContext& context,
    const content::StoragePartitionConfig& config,
    network::mojom::CertVerifierServiceRemoteParams& params) {
  const WebViewPartition partition{.name = config.partition_name(),
                                   .persist = !config.in_memory()};
  if (config.partition_domain() != kWebViewPartitionDomain ||
      !IsElectronPartition(partition)) {
    return;
  }
  std::vector<Fronted>& all = AllFronted();
  std::erase_if(all, [](const Fronted& each) { return !each.verifier; });
  all.push_back(
      {.partition = partition,
       .verifier = ElectronCertVerifier::Front(
           params,
           base::BindRepeating(&CheckerOf, context.GetWeakPtr(), partition))});
}

void ForgetElectronCertificateResults(const WebViewPartition& partition) {
  for (const Fronted& each : AllFronted()) {
    if (each.verifier && each.partition == partition) {
      each.verifier->ForgetResults();
    }
  }
}

}  // namespace domicile
