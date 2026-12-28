// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_SHELL_SOURCE_H_
#define COMPONENTS_DOMICILE_BROWSER_SHELL_SOURCE_H_

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

#include "base/files/file_path.h"
#include "components/domicile/common/written_lines.h"
#include "url/gurl.h"

namespace base {
class CommandLine;
}  // namespace base

namespace domicile {

// Where a shell's files come from.
enum class ShellFiles {
  // Files under the root, a directory.
  kDirectory,
  // A dev server listening on the root, a unix socket: `domicile dev` serves
  // the shell with hot module replacement. See shell_dev_server.h.
  kDevServer,
};

// The shell this browser serves: its root directory and module.
//
// Seeded from `--domicile-shell-root`, `--domicile-shell-module`,
// `--domicile-shell-dev-server`, `--domicile-shell-origins`,
// `--domicile-shell-package`, `--domicile-shell-permissions` and
// `--domicile-shell-sites`, and mutable so `domicile load-shell` can switch
// shells without restarting the engine, which would close every window. See
// docs/architecture/THE-DOMICILE-BINARY.md#the-engine-command-socket.
//
// Not thread-safe: read and write it only on the UI thread.
class ShellSource {
 public:
  // The process-wide instance, seeded from the command line on first use.
  static ShellSource& Get();

  explicit ShellSource(const base::CommandLine& command_line);

  ShellSource(const ShellSource&) = delete;
  ShellSource& operator=(const ShellSource&) = delete;

  ~ShellSource();

  // The directory the shell's files are read from, or the dev server's
  // socket (see `Files()`). Empty if never set, which makes
  // ShellURLLoaderFactory refuse every request.
  base::FilePath Root() const;

  // Whether `Root()` is a directory or a dev server's socket.
  ShellFiles Files() const;

  // The shell's module, relative to `Root()`. Empty if never set, which makes
  // the shell document fail with an error.
  std::string Module() const;

  // The origins the shell may load from besides its own files and the home,
  // as its package.json names them. See ShellContentSecurityPolicy.
  const std::vector<std::string>& Origins() const;

  // The package the shell is and what it lists, as the launcher read it.
  // nullopt when the browser was told of none, which allows everything.
  const std::optional<wire::ShellPackage>& Package() const;

  // The host the shell is served from. See ShellHostFor.
  std::string Host() const;

  // `address`, one of a shell's, on the host the shell is served from, with no
  // `#`: a page may have added one.
  GURL Served(const GURL& address) const;

  // Replaces the shell. Set all five together: a module only makes sense
  // with its root, and one shell's origins and permissions are not another's.
  // Takes effect on the next navigation or reload of the shell's window.
  void Set(const base::FilePath& root,
           const std::string& module,
           ShellFiles files,
           const std::vector<std::string>& origins,
           const std::optional<wire::ShellPackage>& package);

  // Counts each Set, so a shell document can be told apart from one served
  // before the last Set. The document names it, and its page reports it back
  // to ShellSwap.
  uint64_t Serial() const;

 private:
  base::FilePath root_;
  std::string module_;
  ShellFiles files_;
  std::vector<std::string> origins_;
  std::optional<wire::ShellPackage> package_;
  uint64_t serial_ = 0;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SHELL_SOURCE_H_
