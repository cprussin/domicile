// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_SOCKET_PEER_UNITTEST_UTIL_H_
#define COMPONENTS_DOMICILE_BROWSER_SOCKET_PEER_UNITTEST_UTIL_H_

#include <memory>
#include <string>
#include <vector>

#include "components/domicile/browser/line_framer.h"

namespace net {
class StreamSocket;
class UnixDomainServerSocket;
}  // namespace net

namespace domicile {

// The other end of a connection the engine makes, driven by a test.
class SocketPeer {
 public:
  SocketPeer();
  SocketPeer(const SocketPeer&) = delete;
  SocketPeer& operator=(const SocketPeer&) = delete;
  ~SocketPeer();

  // Takes the next connection to `server`, in place of the one it had.
  void Accept(net::UnixDomainServerSocket& server);

  void Write(const std::string& bytes);

  // Some of what the engine wrote. Fails the test, and is empty, when it hung
  // up.
  std::string Read();

  // The next line the engine wrote, without its newline.
  std::string ReadLine();

  void HangUp();

 private:
  std::unique_ptr<net::StreamSocket> connection_;
  LineFramer framer_;
  std::vector<std::string> lines_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SOCKET_PEER_UNITTEST_UTIL_H_
