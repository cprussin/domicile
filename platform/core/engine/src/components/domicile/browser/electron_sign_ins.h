// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_SIGN_INS_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_SIGN_INS_H_

#include <map>
#include <optional>
#include <string>
#include <string_view>
#include <variant>
#include <vector>

#include "base/functional/callback.h"
#include "components/domicile/common/electron_events.h"
#include "components/domicile/common/electron_lines.h"
#include "url/gurl.h"

namespace domicile {

// What a page's connection asks an Electron app, as `login`,
// `certificate-error` and `select-client-certificate`, and the app's answers.
// The lines are electron-host's wire/electron.schema.json's. Asks are
// numbered by the engine, per app, from 1.

// A sign-in a site or a proxy asks for.
struct ElectronLoginAsk {
  GURL url;
  bool is_proxy = false;
  // The scheme, lowercase: "basic", "digest", "ntlm", "negotiate".
  std::string scheme;
  std::string host;
  int port = 0;
  std::string realm;
};

using ElectronLoginAction = electron_wire::LoginAction;

struct ElectronLoginAnswer {
  ElectronLoginAction action = ElectronLoginAction::kCancel;
  // With kSignIn.
  std::u16string username;
  std::u16string password;

  friend bool operator==(const ElectronLoginAnswer&,
                         const ElectronLoginAnswer&) = default;
};

// A certificate the engine could not verify.
struct ElectronCertificateErrorAsk {
  GURL url;
  // net's name for the error, "net::ERR_CERT_AUTHORITY_INVALID".
  std::string error;
  // The certificate, then each issuer's net could parse.
  std::vector<electron_wire::Certificate> chain;
  bool is_main_frame = false;
};

// A client certificate a site asks for, from the ones the system has.
struct ElectronClientCertificateAsk {
  // The site's host and port, "a.test:443".
  std::string host_and_port;
  // Each certificate offered as its chain, as `chain` above; never none.
  std::vector<std::vector<electron_wire::Certificate>> chains;
};

struct ElectronLoginReply {
  int ask = 0;
  ElectronLoginAnswer answer;

  friend bool operator==(const ElectronLoginReply&,
                         const ElectronLoginReply&) = default;
};
struct ElectronCertificateReply {
  int ask = 0;
  bool allow = false;

  friend bool operator==(const ElectronCertificateReply&,
                         const ElectronCertificateReply&) = default;
};
struct ElectronClientCertificateReply {
  int ask = 0;
  // An index into the certificates offered; none for none.
  std::optional<int> certificate;

  friend bool operator==(const ElectronClientCertificateReply&,
                         const ElectronClientCertificateReply&) = default;
};
using ElectronSignInReply = std::variant<ElectronLoginReply,
                                         ElectronCertificateReply,
                                         ElectronClientCertificateReply>;

// The lines that ask, for session `session`, by window `window`'s page when
// one asked.
std::string ElectronLoginAsked(int ask,
                               std::optional<int> window,
                               std::string_view session,
                               const ElectronLoginAsk& login);
std::string ElectronCertificateErrorAsked(
    int ask,
    std::optional<int> window,
    std::string_view session,
    const ElectronCertificateErrorAsk& error);
std::string ElectronClientCertificateAsked(
    int ask,
    std::optional<int> window,
    std::string_view session,
    const ElectronClientCertificateAsk& select);

// The line that asks the app's setCertificateVerifyProc about `check`.
std::string ElectronCertificateCheckAsked(
    const electron_wire::EventCertificateCheck& check);

// The questions waiting on an app's answers, by ask. Each is answered once:
// by the app, or as it goes, when its sign-in is canceled, its certificate
// refused and no client certificate chosen. One whose window closes first is
// dropped.
class ElectronSignInAsks {
 public:
  using LoginAnswered = base::OnceCallback<void(ElectronLoginAnswer)>;
  using CertificateAnswered = base::OnceCallback<void(bool allow)>;
  using ClientCertificateAnswered =
      base::OnceCallback<void(std::optional<int> certificate)>;

  ElectronSignInAsks();
  ElectronSignInAsks(const ElectronSignInAsks&) = delete;
  ElectronSignInAsks& operator=(const ElectronSignInAsks&) = delete;
  ~ElectronSignInAsks();

  // Each gives the new ask's number, for a question of `window`'s page, or of
  // none.
  int Add(std::optional<int> window, LoginAnswered answered);
  int Add(std::optional<int> window, CertificateAnswered answered);
  // Of `offered` certificates.
  int Add(std::optional<int> window,
          ClientCertificateAnswered answered,
          int offered);

  // Drops `window`'s questions, unanswered: it closed.
  void Drop(int window);

  // Answers the ask `reply` names, or says why it can't: it was never asked,
  // it waits for another kind of answer, or it names a certificate never
  // offered. A client certificate ask refused for that goes on without one.
  // An answer to one already answered or dropped does nothing.
  std::optional<std::string> Answer(const ElectronSignInReply& reply);

 private:
  struct ClientCertificate {
    ClientCertificateAnswered answered;
    int offered = 0;
  };
  using Answered =
      std::variant<LoginAnswered, CertificateAnswered, ClientCertificate>;
  struct Waiting {
    std::optional<int> window;
    Answered answered;
  };
  std::map<int, Waiting> waiting_;
  int next_ = 1;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_SIGN_INS_H_
