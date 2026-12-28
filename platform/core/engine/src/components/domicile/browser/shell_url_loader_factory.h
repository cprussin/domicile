// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_SHELL_URL_LOADER_FACTORY_H_
#define COMPONENTS_DOMICILE_BROWSER_SHELL_URL_LOADER_FACTORY_H_

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "base/files/file_path.h"
#include "base/functional/callback.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/self_deleting.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "net/http/http_response_headers.h"
#include "services/network/public/cpp/self_deleting_url_loader_factory.h"
#include "services/network/public/mojom/fetch_api.mojom-shared.h"
#include "services/network/public/mojom/url_response_head.mojom.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {

// Serves `domicile://shell/...` out of a directory on disk, and
// `domicile://home/...` out of the user's home for the shell's previews.
//
// The content client registers the scheme. Lifetime follows
// content::AboutURLLoaderFactory; file reading reuses
// content::CreateFileURLLoaderBypassingSecurityChecks.
//
// A request is served only if it names a known host, resolves inside that
// host's root and comes from an origin that may read it. The scheme is not
// web-safe, so web content cannot navigate to it.
class ShellURLLoaderFactory : public network::SelfDeletingURLLoaderFactory {
 public:
  // Whether the shell's package lets it read the user's files. Asked at each
  // request for one, on the UI thread. Null for no.
  using MayReadFilesCallback = base::RepeatingCallback<bool()>;

  // A self-owned factory serving `shell_root`. Deletes itself once every
  // receiver disconnects. An empty `shell_root` refuses every request.
  static mojo::PendingRemote<network::mojom::URLLoaderFactory> Create(
      const base::FilePath& shell_root,
      MayReadFilesCallback shell_may_read_files);

  // The same for the subresources of a document or worker at `page`, whose
  // renderer holds the factory. `page` is who asks, whatever a request says: a
  // compromised renderer writes any initiator and mode it likes.
  static mojo::PendingRemote<network::mojom::URLLoaderFactory> CreateForPage(
      const base::FilePath& shell_root,
      const url::Origin& page,
      MayReadFilesCallback shell_may_read_files);

  ShellURLLoaderFactory(
      mojo::PendingReceiver<network::mojom::URLLoaderFactory> factory_receiver,
      const base::FilePath& shell_root,
      const std::vector<std::string>& shell_origins,
      const base::FilePath& home,
      const std::optional<url::Origin>& page,
      MayReadFilesCallback shell_may_read_files,
      base::SelfDeletingPassKey key);

  ShellURLLoaderFactory(const ShellURLLoaderFactory&) = delete;
  ShellURLLoaderFactory& operator=(const ShellURLLoaderFactory&) = delete;

  // The HTML document that loads the shell's `module`, served for ShellSource
  // serial `serial`. Exposed for testing.
  static std::string ShellDocument(const std::string& module, uint64_t serial);

  // The response head ShellDocument is served with, for a shell that may load
  // from `origins`. Exposed for testing.
  static network::mojom::URLResponseHeadPtr ShellDocumentHead(
      const std::vector<std::string>& origins);

  // The headers every file under the shell root is served with, for a shell
  // that may load from `origins`. New for each request because the file loader
  // adds to them. Exposed for testing.
  static scoped_refptr<net::HttpResponseHeaders> ShellFileHeaders(
      const std::vector<std::string>& origins);

  // The headers every file under an app's root is served with, new for each
  // request as ShellFileHeaders is. Exposed for testing.
  static scoped_refptr<net::HttpResponseHeaders> AppFileHeaders();

  // Resolves a domicile:// URL to a file under `shell_root`, or fails. Exposed
  // for testing.
  static bool ResolveShellPath(const base::FilePath& shell_root,
                               const GURL& url,
                               base::FilePath* out_path);

  // The HTML document that loads an app's `module`. Exposed for testing.
  static std::string AppDocument(const std::string& module);

  // The response head AppDocument is served with. Exposed for testing.
  static network::mojom::URLResponseHeadPtr AppDocumentHead();

  // Resolves a URL at app `host` to a file under `app_root`, or fails.
  // Exposed for testing.
  static bool ResolveAppPath(const base::FilePath& app_root,
                             std::string_view host,
                             const GURL& url,
                             base::FilePath* out_path);

  // Resolves a domicile://home/ URL to a file under `home`, or fails. Also
  // refuses any path containing a dotfile, matching the compositor's file
  // index, so ~/.ssh and ~/.config stay unreachable.
  static bool ResolveHomePath(const base::FilePath& home,
                              const GURL& url,
                              base::FilePath* out_path);

  // Whether a request from `initiator` may read the home: only the shell
  // origin, and never while the desk is locked. An app could otherwise probe
  // which files exist from load errors. The shell's package must also list
  // `files`: see MayReadFilesCallback.
  static bool MayReadHome(const std::optional<url::Origin>& initiator,
                          bool desk_locked);

  // Whether a request may read the shell's or an app's files: a navigation,
  // which the navigation's own checks gate, or a request from that same
  // origin. The scheme supports the Fetch API, so without this an app could
  // read the shell's files.
  static bool MayReadFiles(network::mojom::RequestMode mode,
                           const std::optional<url::Origin>& initiator,
                           const GURL& url);

 private:
  ~ShellURLLoaderFactory() override;

  // Responds with the generated shell document.
  void ServeShellDocument(
      mojo::PendingRemote<network::mojom::URLLoaderClient> client);

  // Responds for the app at `host`: its document at the `bare` root, else a
  // file under its root. See docs/architecture/APP-MODULES.md.
  void ServeApp(std::string_view host,
                bool bare,
                const network::ResourceRequest& request,
                mojo::PendingReceiver<network::mojom::URLLoader> loader,
                mojo::PendingRemote<network::mojom::URLLoaderClient> client);

  // Responds with `document`, under `response`.
  static void SendDocument(
      mojo::PendingRemote<network::mojom::URLLoaderClient> client,
      const std::string& document,
      network::mojom::URLResponseHeadPtr response);

  // Responds with the file at `path`, which the caller has confined to a
  // root, under `headers`.
  static void ServeFile(
      const network::ResourceRequest& request,
      const base::FilePath& path,
      mojo::PendingReceiver<network::mojom::URLLoader> loader,
      mojo::PendingRemote<network::mojom::URLLoaderClient> client,
      scoped_refptr<net::HttpResponseHeaders> headers);

  // network::mojom::URLLoaderFactory:
  void CreateLoaderAndStart(
      mojo::PendingReceiver<network::mojom::URLLoader> loader,
      int32_t request_id,
      uint32_t options,
      const network::ResourceRequest& request,
      mojo::PendingRemote<network::mojom::URLLoaderClient> client,
      const net::MutableNetworkTrafficAnnotationTag& traffic_annotation)
      override;

  const base::FilePath shell_root_;
  // The origins of the shell at `shell_root_`, kept with it so that a swap
  // changes neither for the page being replaced.
  const std::vector<std::string> shell_origins_;
  const base::FilePath home_;
  // The page this serves, or nullopt for the browser's own loads.
  const std::optional<url::Origin> page_;
  const MayReadFilesCallback shell_may_read_files_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SHELL_URL_LOADER_FACTORY_H_
