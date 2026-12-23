// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_COMMAND_SERVER_H_
#define COMPONENTS_DOMICILE_BROWSER_COMMAND_SERVER_H_

#include <cstddef>
#include <memory>
#include <string>

#include "base/containers/flat_set.h"
#include "base/containers/unique_ptr_adapters.h"
#include "base/functional/callback.h"
#include "base/memory/raw_ref.h"
#include "base/time/time.h"
#include "base/timer/timer.h"
#include "net/socket/server_socket.h"
#include "net/socket/stream_socket.h"

namespace domicile {

// Keeps the connection of a command that goes on after its reply.
using TakeOver =
    base::OnceCallback<void(std::unique_ptr<net::StreamSocket> connection)>;

// Gives a command's reply line. With a `take_over`, the connection goes to it
// once the client has the reply; without one, it is closed.
using ServerReply =
    base::OnceCallback<void(std::string line, TakeOver take_over)>;

// Answers one request line. The reply may run later, on any thread;
// `take_over` runs on the server's own sequence.
using AnswerRequest =
    base::RepeatingCallback<void(const std::string& line, ServerReply reply)>;

// Serves the command socket: each connection carries one request line and gets
// one reply, then closes unless the command takes it over. Connections are
// served side by side, and each stage of one has a time limit, so no client
// keeps another waiting.
//
// Lives on one sequence with an IO message pump.
class CommandServer {
 public:
  // How long a client has to send its whole request.
  static constexpr base::TimeDelta kRequestWithin = base::Seconds(10);
  // How long a command has to answer, unless it `AwaitsTheUser`. Longer than
  // any caller waits: the longest is a minute, for clearing browsing data.
  static constexpr base::TimeDelta kAnswerWithin = base::Seconds(120);
  // How long a client has to read its whole reply.
  static constexpr base::TimeDelta kReadReplyWithin = base::Seconds(10);
  // How long to wait after a failed accept, such as one out of file
  // descriptors.
  static constexpr base::TimeDelta kAcceptAgainAfter = base::Seconds(1);

  // Further clients wait in the listener's backlog for one of these to close.
  static constexpr size_t kMaxConnections = 32;

  // Caps a request line so a peer that never sends a newline cannot grow the
  // heap.
  static constexpr size_t kMaxRequestSize = 64 * 1024;

  // `listener` is already listening, and outlives this.
  CommandServer(net::ServerSocket& listener, AnswerRequest answer);

  CommandServer(const CommandServer&) = delete;
  CommandServer& operator=(const CommandServer&) = delete;

  ~CommandServer();

  void Start();

 private:
  class Connection;

  void Accept();
  void OnAccept(int result);
  // Takes in one accept's result. Returns whether to accept again now.
  bool Accepted(int result);
  void Close(Connection* connection);

  const raw_ref<net::ServerSocket> listener_;
  const AnswerRequest answer_;

  // Where the listener puts the connection it accepts.
  std::unique_ptr<net::StreamSocket> accepted_;
  base::flat_set<std::unique_ptr<Connection>, base::UniquePtrComparator>
      connections_;

  // Whether the last accept failed, so a run of failures is logged once.
  bool accept_failed_ = false;
  base::OneShotTimer accept_again_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_COMMAND_SERVER_H_
