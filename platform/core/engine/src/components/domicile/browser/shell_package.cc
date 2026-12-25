// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_package.h"

#include <algorithm>
#include <utility>

#include "base/strings/strcat.h"
#include "components/domicile/browser/app_roots.h"
#include "components/domicile/common/domicile_scheme.h"
#include "url/gurl.h"
#include "url/scheme_host_port.h"
#include "url/url_constants.h"

namespace domicile {
namespace {

// Whether listing `permission` is enough: `Permission::is_everyday` in
// platform/core/protocol/src/permission.rs. The two are held to agree by
// tests/test-the-engine-and-the-compositor-ask-for-the-same-permissions.sh.
bool IsEveryday(wire::Permission permission) {
  switch (permission) {
    case wire::Permission::kBattery:
    case wire::Permission::kBrightness:
    case wire::Permission::kSound:
    case wire::Permission::kBluetooth:
    case wire::Permission::kNetwork:
    case wire::Permission::kApps:
    case wire::Permission::kCasting:
    case wire::Permission::kKeepAwake:
    case wire::Permission::kNotify:
    case wire::Permission::kMenus:
    case wire::Permission::kIconTheme:
    case wire::Permission::kMedia:
    case wire::Permission::kHardware:
    case wire::Permission::kDisplays:
    case wire::Permission::kLinks:
    case wire::Permission::kSearchFiles:
    case wire::Permission::kBrowser:
    case wire::Permission::kExtensions:
    case wire::Permission::kDownloads:
      return true;
    case wire::Permission::kCommands:
    case wire::Permission::kWebPages:
    case wire::Permission::kClipboardHistory:
    case wire::Permission::kNotificationCenter:
    case wire::Permission::kAppRequests:
    case wire::Permission::kAgents:
    case wire::Permission::kAssistant:
    case wire::Permission::kScreen:
    case wire::Permission::kScreenKeyboard:
    case wire::Permission::kDictation:
    case wire::Permission::kFillLogins:
    case wire::Permission::kSignedInPages:
    case wire::Permission::kPlainKeys:
    case wire::Permission::kFiles:
    case wire::Permission::kPrograms:
    case wire::Permission::kDbus:
      return false;
  }
}

// Whether `site` is an https origin as url::Origin writes it, which Holds
// compares. `Site` in platform/core/protocol/src/permission.rs.
bool IsSite(const std::string& site) {
  const GURL url(site);
  return url.SchemeIs(url::kHttpsScheme) &&
         url::Origin::Create(url).Serialize() == site;
}

bool Holds(const std::optional<std::vector<wire::Permission>>& permissions,
           const std::optional<std::vector<wire::ListedSite>>& sites,
           const PermissionUse& use) {
  if (!permissions.has_value() ||
      std::ranges::contains(*permissions, use.permission)) {
    return true;
  }
  // An opaque origin, as a sandboxed page's, is no site a package can name.
  if (use.permission != wire::Permission::kSignedInPages ||
      !use.site.has_value() || use.site->opaque() || !sites.has_value()) {
    return false;
  }
  return std::ranges::contains(*sites, use.site->Serialize(),
                               &wire::ListedSite::site);
}

// extension_misc::kPdfExtensionId, which no component may include.
constexpr char kPdfViewer[] = "mhjfbmdgcfjbbpaeojofohoefgiehjai";

// What a shell needs besides kSignedInPages to read `use`'s page and click in
// it, for one that is no website. A local file is one of the user's files. An
// app's window and an extension's page do what the user can: Settings can start
// any program, and a password manager shows what it keeps. An opaque origin
// counts as where it came from, and as an app's when that is unknown.
std::optional<wire::Permission> AlsoNeeded(
    const std::optional<wire::ShellPackage>& package,
    const PermissionUse& use) {
  if (use.permission != wire::Permission::kSignedInPages ||
      !use.site.has_value()) {
    return std::nullopt;
  }
  const url::SchemeHostPort& from =
      use.site->GetTupleOrPrecursorTupleIfOpaque();
  if (from.scheme() == url::kFileScheme) {
    return wire::Permission::kFiles;
  }
  const bool is_web = !use.has_no_site && (from.scheme() == url::kHttpsScheme ||
                                           from.scheme() == url::kHttpScheme);
  // A website's PDF is shown in a frame of the viewer's.
  const bool is_pdf_viewer =
      from.scheme() == "chrome-extension" && from.host() == kPdfViewer;
  // Domicile's own shells show hints in every window.
  if (is_web || is_pdf_viewer || package->bundled.value_or(false)) {
    return std::nullopt;
  }
  return wire::Permission::kPrograms;
}

// `use` as a refusal names it.
std::string NameOfUse(const PermissionUse& use) {
  const std::string name =
      base::StrCat({"\"", wire::NameOf(use.permission), "\""});
  return use.site.has_value()
             ? base::StrCat({name, " on ", use.site->Serialize()})
             : name;
}

}  // namespace

PermissionUse::PermissionUse(wire::Permission permission)
    : permission(permission) {}
PermissionUse::PermissionUse(wire::Permission permission, url::Origin site)
    : permission(permission), site(std::move(site)) {}
PermissionUse::PermissionUse(const PermissionUse&) = default;
PermissionUse& PermissionUse::operator=(const PermissionUse&) = default;
PermissionUse::~PermissionUse() = default;

PermissionUse ReadingFrame(const GURL& url,
                           const url::Origin& origin,
                           bool is_main_frame) {
  PermissionUse use(wire::Permission::kSignedInPages, origin);
  // These have the origin of the page that made them. A frame that has loaded
  // nothing yet has no address.
  const bool has_its_makers_origin =
      url.is_empty() || url.SchemeIs(url::kAboutScheme) ||
      url.SchemeIs(url::kDataScheme) || url.SchemeIs(url::kBlobScheme);
  // An app's page that a site opened names that site in its opaque origin, and
  // so does a window the page opens. Nothing above a main frame tells the two
  // apart.
  use.has_no_site = !url.IsStandard() && (!has_its_makers_origin ||
                                          (is_main_frame && origin.opaque()));
  return use;
}

base::expected<wire::ShellPackage, std::string> ShellPackageListing(
    wire::ShellPackage package,
    const std::optional<std::vector<std::string>>& permissions,
    const std::vector<std::string>& sites) {
  std::vector<wire::ListedSite> on_sites;
  for (const std::string& site : sites) {
    if (!IsSite(site)) {
      return base::unexpected(base::StrCat(
          {package.spec, " lists \"", site,
           "\", which is not a site such as https://mail.example.com"}));
    }
    on_sites.push_back({.site = site});
  }
  if (!on_sites.empty()) {
    package.sites = std::move(on_sites);
  }
  if (!permissions.has_value()) {
    package.permissions = std::nullopt;
    return package;
  }
  std::vector<wire::Permission> listed;
  for (const std::string& name : *permissions) {
    const std::optional<wire::Permission> permission =
        wire::PermissionNamed(name);
    if (!permission.has_value()) {
      return base::unexpected(base::StrCat(
          {package.spec, " lists \"", name, "\", which is not a permission"}));
    }
    listed.push_back(*permission);
  }
  package.permissions = std::move(listed);
  return package;
}

AllowedPermissions AllowedUnasked(
    const std::optional<wire::ShellPackage>& package) {
  AllowedPermissions allowed;
  if (!package.has_value() || !package->permissions.has_value()) {
    return allowed;
  }
  allowed.allowed = package->permissions;
  // The user is never asked about a shell that came with Domicile.
  if (package->bundled.value_or(false)) {
    allowed.sites = package->sites;
    return allowed;
  }
  // No use of a site is everyday.
  std::erase_if(*allowed.allowed, [](wire::Permission permission) {
    return !IsEveryday(permission);
  });
  return allowed;
}

std::string ShellHostFor(const std::optional<wire::ShellPackage>& package) {
  const bool limited = package.has_value() &&
                       package->permissions.has_value() &&
                       !package->bundled.value_or(false);
  return limited ? base::StrCat({kDomicileShellHostPrefix,
                                 HostIdOf(package->spec)})
                 : std::string(kDomicileShellHost);
}

std::optional<std::string> ShellRefusal(
    const std::optional<wire::ShellPackage>& package,
    const AllowedPermissions& allowed,
    const PermissionUse& use) {
  if (!package.has_value()) {
    return std::nullopt;
  }
  if (!Holds(package->permissions, package->sites, use)) {
    return base::StrCat({package->spec, " needs ", NameOfUse(use),
                         " in its package.json's domicile.",
                         use.site.has_value() ? "sites" : "permissions"});
  }
  if (!Holds(allowed.allowed, allowed.sites, use)) {
    return base::StrCat({package->spec, " has not been allowed ",
                         NameOfUse(use),
                         " by the user; domicile.permissions.ask() asks them"});
  }
  if (const std::optional<wire::Permission> also = AlsoNeeded(package, use)) {
    return ShellRefusal(package, allowed, *also);
  }
  return std::nullopt;
}

}  // namespace domicile
