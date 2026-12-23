// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_LINE_SOCKET_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_LINE_SOCKET_H_

#include <cstddef>
#include <memory>
#include <string>

#include "base/functional/callback.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "components/domicile/browser/line_framer.h"
#include "components/domicile/browser/waiting_bytes.h"

namespace net {
class DrainableIOBuffer;
class IOBufferWithSize;
class StreamSocket;
}  // namespace net

namespace domicile {

// The most the engine holds for an app that is not reading. Passing it ends
// the app, as electron-host exits when its connection closes, so it is far
// past what a busy app falls behind by, and holds several of the longest
// lines: a request body of 256 MB, in base64.
inline constexpr size_t kMostWaitingForAnElectronApp = 1024 * 1024 * 1024;

// One Electron app's connection: the lines it says and the lines it hears.
// Lives on the sequence it is made on.
class ElectronLineSocket {
 public:
  using Heard = base::RepeatingCallback<void(std::string line)>;

  // `heard` runs with each line the app says, and must not destroy this.
  // `ended` runs once, when the app closes the connection, the connection
  // fails, or more than `most_waiting` bytes wait for the app. It must destroy
  // this.
  ElectronLineSocket(std::unique_ptr<net::StreamSocket> socket,
                     Heard heard,
                     base::OnceClosure ended,
                     size_t most_waiting = kMostWaitingForAnElectronApp);
  ElectronLineSocket(const ElectronLineSocket&) = delete;
  ElectronLineSocket& operator=(const ElectronLineSocket&) = delete;
  ~ElectronLineSocket();

  // Starts reading. May run `ended` before it returns.
  void Start();

  // Sends `line`, newline included. May run `ended` before it returns.
  void Send(std::string line);

 private:
  // Reads until nothing has arrived. Yields now and then, so an app that
  // never stops talking does not hold the thread.
  void Read();
  void OnRead(int result);
  // Hears what a read gave. False once the connection ended, when this is
  // gone.
  [[nodiscard]] bool TakeRead(int result);

  // Writes until nothing waits or the app must read first. Yields as Read
  // does.
  void Write();
  void OnWrite(int result);
  // Counts what a write sent. False as TakeRead.
  [[nodiscard]] bool TakeWritten(int result);

  std::unique_ptr<net::StreamSocket> socket_;
  const Heard heard_;
  base::OnceClosure ended_;
  const scoped_refptr<net::IOBufferWithSize> read_buffer_;
  LineFramer framer_;
  const size_t most_waiting_;
  WaitingBytes waiting_;
  // What is left of the line being written; null between lines.
  scoped_refptr<net::DrainableIOBuffer> line_;
  // Whether a write is under way, or a task that will go on writing is posted.
  bool writing_ = false;
  base::WeakPtrFactory<ElectronLineSocket> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_LINE_SOCKET_H_
