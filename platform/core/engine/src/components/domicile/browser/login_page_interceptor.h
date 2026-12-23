// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_LOGIN_PAGE_INTERCEPTOR_H_
#define COMPONENTS_DOMICILE_BROWSER_LOGIN_PAGE_INTERCEPTOR_H_

#include <memory>

#include "content/public/browser/frame_tree_node_id.h"

namespace content {
class URLLoaderRequestInterceptor;
}  // namespace content

namespace domicile {

// Serves a <webview>'s LoginPage in place of the network: its address answers
// with the page, and every other navigation of its main frame fails, so no
// site is ever loaded where the user sees a login form of Domicile's. Null for
// a frame that is not such a page's main frame.
//
// ChromeContentBrowserClient::WillCreateURLLoaderRequestInterceptors asks for
// it before Chrome's own.
std::unique_ptr<content::URLLoaderRequestInterceptor> LoginPageInterceptorFor(
    content::FrameTreeNodeId frame);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_LOGIN_PAGE_INTERCEPTOR_H_
