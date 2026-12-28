// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

// ElectronApp and ElectronSession's sign-in and certificate questions, and
// their sessions' service worker watches. See electron_sign_ins.h and
// electron_network_calls.h.

#include <memory>
#include <optional>
#include <string>
#include <utility>

#include "base/functional/bind.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_network_calls.h"
#include "components/domicile/browser/electron_protocol.h"
#include "components/domicile/browser/electron_sign_ins.h"
#include "components/domicile/browser/web_view_partition.h"
#include "components/domicile/common/electron_events.h"
#include "components/domicile/common/electron_lines.h"

namespace domicile {

void ElectronSession::AskToSignIn(const std::optional<std::string>& window,
                                  const ElectronLoginAsk& login,
                                  ElectronSignInAsks::LoginAnswered answered) {
  const std::optional<ElectronWindow> asker =
      window.has_value() ? app_->NumberOf(*window) : std::nullopt;
  const int ask = app_->sign_ins_.Add(asker, std::move(answered));
  app_->send_.Run(ElectronLoginAsked(ask, asker, name_, login));
}

void ElectronSession::AskAboutCertificateError(
    const std::string& window,
    const ElectronCertificateErrorAsk& error,
    ElectronSignInAsks::CertificateAnswered answered) {
  const std::optional<ElectronWindow> asker = app_->NumberOf(window);
  const int ask = app_->sign_ins_.Add(asker, std::move(answered));
  app_->send_.Run(ElectronCertificateErrorAsked(ask, asker, name_, error));
}

void ElectronSession::AskForClientCertificate(
    const std::optional<std::string>& window,
    const ElectronClientCertificateAsk& select,
    ElectronSignInAsks::ClientCertificateAnswered answered) {
  const std::optional<ElectronWindow> asker =
      window.has_value() ? app_->NumberOf(*window) : std::nullopt;
  const int ask = app_->sign_ins_.Add(asker, std::move(answered),
                                      static_cast<int>(select.chains.size()));
  app_->send_.Run(ElectronClientCertificateAsked(ask, asker, name_, select));
}

void ElectronSession::AskToCheckCertificate(
    electron_wire::EventCertificateCheck check,
    base::OnceCallback<void(int result)> answered) {
  check.ask = app_->next_certificate_check_++;
  check.session = name_;
  app_->certificate_checks_.emplace(check.ask, std::move(answered));
  app_->send_.Run(ElectronCertificateCheckAsked(check));
}

void ElectronApp::HandleCertificateChecks(
    const electron_wire::RequestCertificateCheckHandler& handler) {
  // Checked as handle_protocol's session is.
  base::expected<WebViewPartition, std::string> partition =
      ElectronSessionPartition(hello_->partition, handler.session);
  if (!partition.has_value()) {
    send_.Run(ElectronRefused(partition.error()));
    return;
  }
  // A certificate already asked about still waits for its answer.
  SessionNamed(handler.session).checks_certificates_ = handler.handle;
  desk_->CertificateChecksChanged(*partition);
}

void ElectronApp::SetSslConfig(electron_wire::RequestSetSslConfig config) {
  // Checked as handle_protocol's session is.
  base::expected<WebViewPartition, std::string> partition =
      ElectronSessionPartition(hello_->partition, config.session);
  if (!partition.has_value()) {
    send_.Run(ElectronRefused(partition.error()));
    return;
  }
  SessionNamed(config.session).ssl_config_ = std::move(config);
  desk_->SslConfigChanged(*partition);
}

void ElectronApp::AnswerCertificateCheck(
    const electron_wire::RequestCertificateCheckAnswer& answer) {
  auto found = certificate_checks_.find(answer.ask);
  if (found == certificate_checks_.end()) {
    send_.Run(ElectronRefused(
        base::StrCat({"no certificate is waiting for answer ",
                      base::NumberToString(answer.ask)})));
    return;
  }
  base::OnceCallback<void(int result)> answered = std::move(found->second);
  certificate_checks_.erase(found);
  std::move(answered).Run(answer.result);
}

void ElectronApp::AnswerSignIn(const ElectronSignInReply& reply) {
  if (const std::optional<std::string> why = sign_ins_.Answer(reply)) {
    send_.Run(ElectronRefused(*why));
  }
}

void ElectronApp::WatchServiceWorkers(
    const std::string& session,
    const WebViewPartition& partition,
    base::OnceCallback<void(base::expected<base::Value, std::string>)> done) {
  auto watching = service_worker_watches_.find(session);
  if (watching == service_worker_watches_.end()) {
    watching =
        service_worker_watches_
            .emplace(session,
                     desk_->WatchServiceWorkers(
                         partition, base::BindRepeating(
                                        &ElectronApp::ServiceWorkerChanged,
                                        weak_factory_.GetWeakPtr(), session)))
            .first;
  }
  std::move(done).Run(
      ElectronRunningServiceWorkersValue(watching->second->Running()));
}

void ElectronApp::ServiceWorkerChanged(
    const std::string& session,
    const ElectronServiceWorkerChange& change) {
  send_.Run(ElectronServiceWorkerChanged(session, change));
}

}  // namespace domicile
