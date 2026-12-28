// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_extension_keywords.h"

#include <algorithm>
#include <memory>
#include <string>
#include <utility>
#include <vector>

#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/memory/raw_ref.h"
#include "base/memory/scoped_refptr.h"
#include "base/scoped_observation.h"
#include "base/strings/utf_string_conversions.h"
#include "chrome/browser/extensions/api/omnibox/omnibox_api.h"
#include "chrome/browser/omnibox/omnibox_suggestions_watcher_factory.h"
#include "chrome/browser/profiles/profile.h"
#include "chrome/browser/search_engines/template_url_service_factory.h"
#include "chrome/common/extensions/api/omnibox/omnibox_handler.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/mojom/web_view_guest.mojom.h"
#include "components/omnibox/browser/autocomplete_match.h"
#include "components/omnibox/browser/extension_suggestion.h"
#include "components/omnibox/browser/omnibox_suggestions_watcher.h"
#include "components/search_engines/template_url.h"
#include "components/search_engines/template_url_service.h"
#include "content/public/browser/web_contents.h"
#include "extensions/browser/extension_prefs.h"
#include "extensions/browser/extension_registry.h"
#include "extensions/browser/extension_util.h"
#include "extensions/browser/install_prefs_helper.h"
#include "extensions/browser/permissions/active_tab_permission_granter.h"
#include "extensions/common/extension.h"
#include "extensions/common/extension_id.h"
#include "extensions/common/extension_set.h"
#include "ui/base/mojom/window_open_disposition.mojom.h"

namespace domicile {
namespace {

using extensions::Extension;
using extensions::ExtensionId;
using extensions::ExtensionOmniboxEventRouter;
using extensions::OmniboxInfo;

// The most suggestions an extension's answer holds. An address bar shows fewer.
constexpr size_t kMostSuggestions = 20;

// One page's typing after a keyword.
class PageKeywords : public GuestExtensionKeywords,
                     public OmniboxSuggestionsWatcher::Observer {
 public:
  explicit PageKeywords(content::WebContents& page) : page_(page) {
    // Extensions answer to the profile a private one is made from.
    watching_.Observe(OmniboxSuggestionsWatcherFactory::GetForBrowserContext(
        profile().GetOriginalProfile()));
  }

  PageKeywords(const PageKeywords&) = delete;
  PageKeywords& operator=(const PageKeywords&) = delete;

  ~PageKeywords() override {
    // The page may be half gone: say nothing of it.
    if (!suggested_.is_null()) {
      std::move(suggested_).Run(mojom::WebViewExtensionSuggestions::New());
    }
  }

  // GuestExtensionKeywords:
  std::vector<mojom::WebViewExtensionKeywordPtr> List() override {
    std::vector<const Extension*> found;
    for (const scoped_refptr<const Extension>& extension :
         extensions::ExtensionRegistry::Get(&profile())
             ->enabled_extensions()) {
      if (Works(*extension)) {
        found.push_back(extension.get());
      }
    }
    // Chrome gives a keyword two extensions want to the newest.
    const extensions::ExtensionPrefs& prefs =
        *extensions::ExtensionPrefs::Get(&profile());
    std::ranges::sort(found, std::ranges::greater(),
                      [&prefs](const Extension* extension) {
                        return extensions::GetLastUpdateTime(&prefs,
                                                             extension->id());
                      });
    std::vector<mojom::WebViewExtensionKeywordPtr> keywords;
    for (const Extension* extension : found) {
      keywords.push_back(mojom::WebViewExtensionKeyword::New(
          extension->id(), extension->short_name(),
          OmniboxInfo::GetKeyword(extension),
          DefaultDescriptionOf(extension->id())));
    }
    return keywords;
  }

  void Suggest(const std::string& id,
               const std::string& text,
               ExtensionSuggested suggested) override {
    // The answer to what was typed before.
    Answer({});
    if (Find(id) == nullptr) {
      std::move(suggested).Run(mojom::WebViewExtensionSuggestions::New());
      return;
    }
    if (typing_to_ != id) {
      Stop();
      typing_to_ = id;
      ExtensionOmniboxEventRouter::OnInputStarted(&profile(), id);
    }
    // Across pages, as an answer names only this.
    static int last_request = 0;
    request_ = ++last_request;
    suggested_ = std::move(suggested);
    if (!ExtensionOmniboxEventRouter::OnInputChanged(&profile(), id, text,
                                                     request_)) {
      // It listens only for Enter.
      Answer({});
    }
  }

  void Enter(const std::string& id, const std::string& text) override {
    Answer({});
    if (Find(id) == nullptr) {
      Stop();
      return;
    }
    // Chrome sends no onInputCancelled after it.
    typing_to_.clear();
    ExtensionOmniboxEventRouter::OnInputEntered(
        &*page_, id, text, ui::mojom::WindowOpenDisposition::kCurrentTab);
  }

  void Stop() override {
    Answer({});
    if (!typing_to_.empty()) {
      ExtensionOmniboxEventRouter::OnInputCancelled(
          &profile(), std::exchange(typing_to_, ExtensionId()));
    }
  }

  // OmniboxSuggestionsWatcher::Observer:
  void OnOmniboxSuggestionsReady(
      const std::vector<ExtensionSuggestion>& suggestions,
      const int request_id,
      const std::string& extension_id) override {
    // Any extension may name any request.
    if (request_id == request_ && extension_id == typing_to_) {
      Answer(suggestions);
    }
  }

 private:
  Profile& profile() {
    return *Profile::FromBrowserContext(page_->GetBrowserContext());
  }

  // Whether `extension` has a keyword and may see this page's profile.
  bool Works(const Extension& extension) {
    // Only a tab has a granter: Enter grants activeTab on it.
    return !OmniboxInfo::GetKeyword(&extension).empty() &&
           extensions::ActiveTabPermissionGranter::FromWebContents(&*page_) !=
               nullptr &&
           (!profile().IsOffTheRecord() ||
            extensions::util::IsIncognitoEnabled(extension.id(), &profile()));
  }

  const Extension* Find(const ExtensionId& id) {
    const Extension* extension =
        extensions::ExtensionRegistry::Get(&profile())
            ->enabled_extensions()
            .GetByID(id);
    return extension != nullptr && Works(*extension) ? extension : nullptr;
  }

  // What the extension says it does with the text
  // (omnibox.setDefaultSuggestion), with its `%s` for the text, or empty when it
  // says nothing.
  std::string DefaultDescriptionOf(const ExtensionId& id) {
    TemplateURLService* urls =
        TemplateURLServiceFactory::GetForProfile(&profile());
    const TemplateURL* keyword =
        urls == nullptr
            ? nullptr
            : urls->FindTemplateURLForExtension(
                  id, TemplateURL::OMNIBOX_API_EXTENSION);
    AutocompleteMatch match;
    if (keyword != nullptr) {
      extensions::ApplyDefaultSuggestionForExtensionKeyword(
          &profile(), keyword, u"%s", &match);
    }
    return base::UTF16ToUTF8(match.contents);
  }

  // Answers the text typed last, if it still waits.
  void Answer(const std::vector<ExtensionSuggestion>& suggestions) {
    if (suggested_.is_null()) {
      return;
    }
    auto answer = mojom::WebViewExtensionSuggestions::New();
    answer->description = DefaultDescriptionOf(typing_to_);
    for (const ExtensionSuggestion& suggestion : suggestions) {
      if (answer->suggestions.size() == kMostSuggestions) {
        break;
      }
      answer->suggestions.push_back(mojom::WebViewExtensionSuggestion::New(
          suggestion.content, suggestion.description));
    }
    std::move(suggested_).Run(std::move(answer));
  }

  // The guest's, which owns this.
  const raw_ref<content::WebContents> page_;
  // The extension that heard onInputStarted, or empty for none.
  ExtensionId typing_to_;
  // What waits for the answer to `request_`, or null for nothing.
  ExtensionSuggested suggested_;
  int request_ = 0;
  base::ScopedObservation<OmniboxSuggestionsWatcher,
                          OmniboxSuggestionsWatcher::Observer>
      watching_{this};
};

}  // namespace

void UseChromeForGuestExtensionKeywords() {
  WebViewGuest::SetExtensionKeywords(base::BindRepeating(
      [](content::WebContents& page)
          -> std::unique_ptr<GuestExtensionKeywords> {
        return std::make_unique<PageKeywords>(page);
      }));
}

}  // namespace domicile
