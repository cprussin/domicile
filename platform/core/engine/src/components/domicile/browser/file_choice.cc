// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/file_choice.h"

#include <algorithm>
#include <utility>

#include "base/check.h"
#include "base/containers/span.h"
#include "base/notreached.h"
#include "base/strings/strcat.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "components/domicile/mojom/web_view_guest.mojom.h"
#include "net/base/mime_util.h"

namespace domicile {

std::optional<base::FilePath> ResolvedPath(const base::FilePath& home,
                                           std::string_view path) {
  const base::FilePath named =
      base::FilePath::FromUTF8Unsafe(path).StripTrailingSeparators();
  if (named.ReferencesParent()) {
    return std::nullopt;
  }
  if (named.IsAbsolute()) {
    return named;
  }
  return named.empty() ? home : home.Append(named);
}

std::string StartFolder(const base::FilePath& suggested) {
  if (!suggested.IsAbsolute()) {
    return std::string();
  }
  return (suggested.EndsWithSeparator() ? suggested.StripTrailingSeparators()
                                        : suggested.DirName())
      .AsUTF8Unsafe();
}

std::string SuggestedName(const base::FilePath& suggested) {
  return suggested.EndsWithSeparator() ? std::string()
                                       : suggested.BaseName().AsUTF8Unsafe();
}

bool IsAnswerFor(mojom::WebViewFileChooserMode mode, size_t count) {
  switch (mode) {
    case mojom::WebViewFileChooserMode::kOpen:
    case mojom::WebViewFileChooserMode::kOpenFolder:
    case mojom::WebViewFileChooserMode::kUploadFolder:
    case mojom::WebViewFileChooserMode::kSave:
      return count == 1;
    case mojom::WebViewFileChooserMode::kOpenMultiple:
      return count >= 1;
  }
}

base::FilePath PickedFolder(mojom::WebViewFileChooserMode mode,
                            const std::vector<base::FilePath>& chosen) {
  CHECK(!chosen.empty());
  return mode == mojom::WebViewFileChooserMode::kOpenFolder ||
                 mode == mojom::WebViewFileChooserMode::kUploadFolder
             ? chosen.front()
             : chosen.front().DirName();
}

std::vector<std::string> AcceptedExtensions(
    const std::vector<std::u16string>& accept_types) {
  std::vector<std::string> extensions;
  for (const std::u16string& type : accept_types) {
    const std::string lowered = base::ToLowerASCII(base::UTF16ToUTF8(type));
    if (lowered.starts_with('.')) {
      extensions.push_back(lowered.substr(1));
    } else {
      std::vector<base::FilePath::StringType> named;
      net::GetExtensionsForMimeType(lowered, &named);
      extensions.insert(extensions.end(), named.begin(), named.end());
    }
  }
  return extensions;
}

mojom::WebViewFileChooserMode ModeForDialog(ui::SelectFileDialog::Type type) {
  switch (type) {
    case ui::SelectFileDialog::SELECT_OPEN_FILE:
      return mojom::WebViewFileChooserMode::kOpen;
    case ui::SelectFileDialog::SELECT_OPEN_MULTI_FILE:
      return mojom::WebViewFileChooserMode::kOpenMultiple;
    case ui::SelectFileDialog::SELECT_FOLDER:
    case ui::SelectFileDialog::SELECT_EXISTING_FOLDER:
      return mojom::WebViewFileChooserMode::kOpenFolder;
    case ui::SelectFileDialog::SELECT_UPLOAD_FOLDER:
      return mojom::WebViewFileChooserMode::kUploadFolder;
    case ui::SelectFileDialog::SELECT_SAVEAS_FILE:
      return mojom::WebViewFileChooserMode::kSave;
    case ui::SelectFileDialog::SELECT_NONE:
      NOTREACHED() << "a file dialog was asked to select nothing";
  }
}

std::vector<std::string> DialogExtensions(
    const ui::SelectFileDialog::FileTypeInfo* types) {
  if (types == nullptr || types->include_all_files) {
    return {};
  }
  std::vector<std::string> extensions;
  for (const std::vector<base::FilePath::StringType>& equivalent :
       types->extensions) {
    for (const base::FilePath::StringType& extension : equivalent) {
      extensions.push_back(base::ToLowerASCII(extension));
    }
  }
  return extensions;
}

namespace {

// Such as ".png, .jpg". `image/*` has dozens, so only the first few.
std::string NameOf(base::span<const std::string> extensions) {
  constexpr size_t kNamed = 3;
  const std::string named = base::JoinString(
      extensions.first(std::min(kNamed, extensions.size())), ", .");
  return base::StrCat({".", named, extensions.size() > kNamed ? ", …" : ""});
}

}  // namespace

std::vector<mojom::WebViewFileTypePtr> DialogTypes(
    const ui::SelectFileDialog::FileTypeInfo* types) {
  std::vector<mojom::WebViewFileTypePtr> offered;
  if (types == nullptr) {
    return offered;
  }
  for (size_t i = 0; i < types->extensions.size(); ++i) {
    std::vector<std::string> extensions;
    for (const base::FilePath::StringType& extension : types->extensions[i]) {
      extensions.push_back(base::ToLowerASCII(extension));
    }
    // With no extensions it would be taken for "All files".
    if (extensions.empty()) {
      continue;
    }
    // Empty, or one for each kind.
    std::string name =
        i < types->extension_description_overrides.size()
            ? base::UTF16ToUTF8(types->extension_description_overrides[i])
            : std::string();
    if (name.empty()) {
      name = NameOf(extensions);
    }
    offered.push_back(
        mojom::WebViewFileType::New(std::move(name), std::move(extensions)));
  }
  if (!offered.empty() && types->include_all_files) {
    offered.push_back(
        mojom::WebViewFileType::New("All files", std::vector<std::string>()));
  }
  return offered;
}

}  // namespace domicile
