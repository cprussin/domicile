// Runs ahead of the preload of a page that has `<webview>`s, or is one's:
// gives the page Electron's <webview>, whose page the host opens (webviews.ts)
// and the engine shows in the frame the element has. See "<webview>" in
// docs/architecture/ELECTRON-APPS.md.

(() => {
  const { ipcRenderer, webFrame } = require("electron");

  /** The channel the host answers itself, as webviews.ts names it. */
  const CHANNEL = "$domicile:webview";

  /**
   * Defines <webview> in the page's own world, where its source runs, so it
   * uses nothing from out here. `hooks` are the preload's; `show` has the
   * engine show the page of window `id` in one of this page's frames.
   */
  const defineElement = (hooks, show) => {
    /** Electron's own words for a call its element isn't ready for. */
    const NOT_READY =
      "The WebView must be attached to the DOM and the dom-ready event emitted before this method can be called.";

    /** What each event carries, by its listener's arguments after the event. */
    const EVENTS = {
      "console-message": ["level", "message", "line", "sourceId"],
      "context-menu": ["params"],
      destroyed: [],
      "did-attach": [],
      "did-change-theme-color": ["themeColor"],
      "did-fail-load": [
        "errorCode",
        "errorDescription",
        "validatedURL",
        "isMainFrame",
      ],
      "did-finish-load": [],
      "did-frame-finish-load": ["isMainFrame"],
      "did-frame-navigate": [
        "url",
        "httpResponseCode",
        "httpStatusText",
        "isMainFrame",
      ],
      "did-navigate": ["url", "httpResponseCode", "httpStatusText"],
      "did-navigate-in-page": ["url", "isMainFrame"],
      "did-redirect-navigation": ["url", "isInPlace", "isMainFrame"],
      "did-start-loading": [],
      "did-start-navigation": ["url", "isInPlace", "isMainFrame"],
      "did-stop-loading": [],
      "dom-ready": [],
      "enter-html-full-screen": [],
      "found-in-page": ["result"],
      "ipc-message": ["channel", "args", "frameId"],
      "leave-html-full-screen": [],
      "load-commit": ["url", "isMainFrame"],
      "media-paused": [],
      "media-started-playing": [],
      "page-favicon-updated": ["favicons"],
      "page-title-updated": ["title", "explicitSet"],
      "render-process-gone": ["details"],
      "update-target-url": ["url"],
      "will-navigate": ["url"],
    };

    /** Answered with a promise. */
    const ASYNC_METHODS = [
      "executeJavaScript",
      "insertCSS",
      "insertText",
      "loadURL",
      "print",
      "printToPDF",
      "removeInsertedCSS",
      "send",
      "sendInputEvent",
      "sendToFrame",
      "setVisualZoomLevelLimits",
    ];
    /** Answered at once, as the page waits. */
    const SYNC_METHODS = [
      "adjustSelection",
      "canGoBack",
      "canGoForward",
      "canGoToOffset",
      "centerSelection",
      "clearHistory",
      "closeDevTools",
      "copy",
      "cut",
      "delete",
      "downloadURL",
      "findInPage",
      "getTitle",
      "getURL",
      "getUserAgent",
      "getZoomFactor",
      "getZoomLevel",
      "goBack",
      "goForward",
      "goToIndex",
      "goToOffset",
      "inspectElement",
      "inspectServiceWorker",
      "inspectSharedWorker",
      "isAudioMuted",
      "isCrashed",
      "isCurrentlyAudible",
      "isDevToolsFocused",
      "isDevToolsOpened",
      "isLoading",
      "isLoadingMainFrame",
      "isWaitingForResponse",
      "openDevTools",
      "paste",
      "pasteAndMatchStyle",
      "redo",
      "reload",
      "reloadIgnoringCache",
      "replace",
      "replaceMisspelling",
      "scrollToBottom",
      "scrollToTop",
      "selectAll",
      "setAudioMuted",
      "setUserAgent",
      "setZoomFactor",
      "setZoomLevel",
      "stop",
      "stopFindInPage",
      "undo",
      "unselect",
    ];

    /** A page's picture, as much of Electron's NativeImage as a page can be. */
    const imageOf = ({ height, png, width }) => ({
      getAspectRatio: () => (height === 0 ? 1 : width / height),
      getSize: () => ({ height, width }),
      isEmpty: () => png.length === 0,
      toDataURL: () => `data:image/png;base64,${png.toBase64()}`,
      toPNG: () => png.slice(),
    });

    /** What each attached element does with its page's events, by page. */
    const heard = new Map();

    /** Where `text` in an element's attribute points; as it is if nowhere. */
    const urlOf = (text) =>
      text && URL.canParse(text, document.baseURI)
        ? new URL(text, document.baseURI).href
        : (text ?? "");

    /** The frame an element shows its page in, which nothing else loads. */
    const makeFrame = () => {
      const frame = document.createElement("iframe");
      frame.style.border = "0";
      frame.style.flex = "1 1 auto";
      frame.style.width = "100%";
      return frame;
    };

    class WebViewElement extends HTMLElement {
      static observedAttributes = ["partition", "src"];

      #frame = makeFrame();
      /** The page's number, once the host made it. */
      #id;
      /** The attach underway or done, which the element's next one replaces. */
      #attaching;
      /** Whether an attribute changes to say what is, which asks for nothing. */
      #settles = false;

      constructor() {
        super();
        // Not a <style>, which the page's content security policy may refuse.
        const layout = new CSSStyleSheet();
        layout.replaceSync(":host { display: flex; }");
        const root = this.attachShadow({ mode: "open" });
        root.adoptedStyleSheets = [layout];
        root.append(this.#frame);
      }

      connectedCallback() {
        this.#follow();
      }

      disconnectedCallback() {
        const id = this.#id;
        this.#reset();
        if (id !== undefined) {
          hooks.detach(id);
        }
      }

      /** Has no page, so the next `src` in the document opens one. */
      #reset() {
        if (this.#id !== undefined) {
          heard.delete(this.#id);
        }
        this.#attaching = undefined;
        this.#id = undefined;
        // A frame that showed a page can't show another.
        const frame = makeFrame();
        this.#frame.replaceWith(frame);
        this.#frame = frame;
      }

      attributeChangedCallback(name, was, now) {
        if (!this.#settles) {
          if (name === "partition") {
            this.#keepPartition(was, now);
          } else if (!now && was) {
            // An element that has a page keeps one.
            this.#settle(() => {
              this.setAttribute("src", was);
            });
          } else {
            // The same address again loads it again.
            this.#follow();
          }
        }
      }

      getWebContentsId() {
        if (this.#id === undefined) {
          throw new Error(NOT_READY);
        }
        return this.#id;
      }

      focus() {
        this.#frame.focus();
      }

      async capturePage(...args) {
        return imageOf(
          await hooks.call(this.getWebContentsId(), "capturePage", args),
        );
      }

      get allowpopups() {
        return this.hasAttribute("allowpopups");
      }
      set allowpopups(value) {
        this.toggleAttribute("allowpopups", Boolean(value));
      }

      get blinkfeatures() {
        return this.getAttribute("blinkfeatures") ?? "";
      }
      set blinkfeatures(value) {
        this.setAttribute("blinkfeatures", String(value ?? ""));
      }

      get disableblinkfeatures() {
        return this.getAttribute("disableblinkfeatures") ?? "";
      }
      set disableblinkfeatures(value) {
        this.setAttribute("disableblinkfeatures", String(value ?? ""));
      }

      get disablewebsecurity() {
        return this.hasAttribute("disablewebsecurity");
      }
      set disablewebsecurity(value) {
        this.toggleAttribute("disablewebsecurity", Boolean(value));
      }

      get enableblinkfeatures() {
        return this.getAttribute("enableblinkfeatures") ?? "";
      }
      set enableblinkfeatures(value) {
        this.setAttribute("enableblinkfeatures", String(value ?? ""));
      }

      get httpreferrer() {
        return this.getAttribute("httpreferrer") ?? "";
      }
      set httpreferrer(value) {
        this.setAttribute("httpreferrer", String(value ?? ""));
      }

      get nodeintegration() {
        return this.hasAttribute("nodeintegration");
      }
      set nodeintegration(value) {
        this.toggleAttribute("nodeintegration", Boolean(value));
      }

      get nodeintegrationinsubframes() {
        return this.hasAttribute("nodeintegrationinsubframes");
      }
      set nodeintegrationinsubframes(value) {
        this.toggleAttribute("nodeintegrationinsubframes", Boolean(value));
      }

      get partition() {
        return this.getAttribute("partition") ?? "";
      }
      set partition(value) {
        this.setAttribute("partition", String(value ?? ""));
      }

      get plugins() {
        return this.hasAttribute("plugins");
      }
      set plugins(value) {
        this.toggleAttribute("plugins", Boolean(value));
      }

      get useragent() {
        return this.getAttribute("useragent") ?? "";
      }
      set useragent(value) {
        this.setAttribute("useragent", String(value ?? ""));
      }

      get webpreferences() {
        return this.getAttribute("webpreferences") ?? "";
      }
      set webpreferences(value) {
        this.setAttribute("webpreferences", String(value ?? ""));
      }

      get preload() {
        return urlOf(this.getAttribute("preload"));
      }
      set preload(value) {
        this.setAttribute("preload", String(value ?? ""));
      }

      get src() {
        return urlOf(this.getAttribute("src"));
      }
      set src(value) {
        this.setAttribute("src", String(value ?? ""));
      }

      get audioMuted() {
        return hooks.callNow(this.getWebContentsId(), "isAudioMuted", []);
      }
      set audioMuted(value) {
        hooks.callNow(this.getWebContentsId(), "setAudioMuted", [value]);
      }

      get userAgent() {
        return hooks.callNow(this.getWebContentsId(), "getUserAgent", []);
      }
      set userAgent(value) {
        hooks.callNow(this.getWebContentsId(), "setUserAgent", [value]);
      }

      get zoomFactor() {
        return hooks.callNow(this.getWebContentsId(), "getZoomFactor", []);
      }
      set zoomFactor(value) {
        hooks.callNow(this.getWebContentsId(), "setZoomFactor", [value]);
      }

      get zoomLevel() {
        return hooks.callNow(this.getWebContentsId(), "getZoomLevel", []);
      }
      set zoomLevel(value) {
        hooks.callNow(this.getWebContentsId(), "setZoomLevel", [value]);
      }

      /** Puts the partition back as it was, once the page is in it. */
      #keepPartition(was, now) {
        if (this.#attaching !== undefined && was !== now) {
          reportError(
            new Error(
              "The object has already navigated, so its partition cannot be changed.",
            ),
          );
          this.#settle(() => {
            if (was === null) {
              this.removeAttribute("partition");
            } else {
              this.setAttribute("partition", was);
            }
          });
        }
      }

      #settle(change) {
        this.#settles = true;
        change();
        this.#settles = false;
      }

      /** Opens the element's page, or loads its `src` in the one it has. */
      #follow() {
        if (this.isConnected && this.src !== "") {
          if (this.#attaching === undefined) {
            this.#attach().catch(reportError);
          } else if (this.#id !== undefined) {
            this.#load(this.#id, this.src).catch(reportError);
          }
        }
      }

      #load(id, src) {
        return hooks.load(id, src, {
          httpReferrer: this.httpreferrer,
          userAgent: this.useragent,
        });
      }

      async #attach() {
        const attaching = Symbol("attaching");
        this.#attaching = attaching;
        const params = {
          allowpopups: this.allowpopups,
          blinkfeatures: this.blinkfeatures,
          disableblinkfeatures: this.disableblinkfeatures,
          disablewebsecurity: this.disablewebsecurity,
          enableblinkfeatures: this.enableblinkfeatures,
          httpreferrer: this.httpreferrer,
          nodeintegration: this.nodeintegration,
          nodeintegrationinsubframes: this.nodeintegrationinsubframes,
          partition: this.partition,
          plugins: this.plugins,
          preload: this.preload,
          src: this.src,
          useragent: this.useragent,
          webpreferences: this.webpreferences,
        };
        const attached = await hooks.attach(params);
        if (attached === null) {
          // The app refused it.
          this.dispatchEvent(new Event("destroyed"));
        } else if (this.#attaching === attaching) {
          const [id, src] = attached;
          // The app may have changed it, unless the page has since.
          await this.#take(id, this.src === params.src ? src : this.src);
        } else {
          // Taken out of the page meanwhile.
          hooks.detach(attached[0]);
        }
      }

      /** Has page `id` as the element's own, and shows it once it loads `src`. */
      async #take(id, src) {
        this.#id = id;
        heard.set(id, (name, args) => this.#hear(name, args));
        this.#emit("did-attach", []);
        await this.#load(id, src);
        if (this.#id === id) {
          show(this.#frame, id);
        }
      }

      #hear(name, args) {
        if (name === "focus") {
          // The app's webContents.focus: no event of the element's.
          this.focus();
        } else {
          this.#said(name, args);
        }
      }

      /** Follows its page's event `name`, and emits it. */
      #said(name, args) {
        if (name === "did-navigate") {
          // Where the page went, which is no new load.
          this.#settle(() => {
            this.setAttribute("src", args[0]);
          });
        } else if (name === "destroyed") {
          // The page closed itself, or the app closed it.
          this.#reset();
        }
        this.#emit(name, args);
        if (name === "did-frame-navigate") {
          const [url, , , isMainFrame] = args;
          this.#emit("load-commit", [url, isMainFrame]);
        }
      }

      #emit(name, args) {
        this.dispatchEvent(
          Object.assign(
            new Event(name),
            Object.fromEntries(EVENTS[name].map((key, at) => [key, args[at]])),
          ),
        );
      }
    }

    for (const [names, ask] of [
      [ASYNC_METHODS, hooks.call],
      [SYNC_METHODS, hooks.callNow],
    ]) {
      for (const name of names) {
        Object.defineProperty(WebViewElement.prototype, name, {
          configurable: true,
          value(...args) {
            return ask(this.getWebContentsId(), name, args);
          },
          writable: true,
        });
      }
    }

    hooks.listen((id, name, args) => heard.get(id)?.(name, args));
    customElements.define("webview", WebViewElement);
  };

  // Only a main frame has <webview>s, and only there may a page have Node,
  // whose process says nothing of frames.
  if (
    process.argv.includes("--domicile-webview-tag") &&
    process.isMainFrame !== false
  ) {
    ipcRenderer.invoke(CHANNEL, "start").catch(reportError);
    webFrame.defineWebview(defineElement, {
      attach: (params) => ipcRenderer.invoke(CHANNEL, "attach", params),
      call: (id, method, args) =>
        ipcRenderer.invoke(CHANNEL, "call", id, method, args),
      callNow: (id, method, args) =>
        ipcRenderer.sendSync(CHANNEL, "call", id, method, args),
      detach: (id) => {
        ipcRenderer.invoke(CHANNEL, "detach", id).catch(reportError);
      },
      listen: (hear) => {
        ipcRenderer.on(CHANNEL, (_event, id, name, args) => {
          hear(id, name, args);
        });
      },
      load: (id, src, options) =>
        ipcRenderer.invoke(CHANNEL, "load", id, src, options),
    });
  }
  if (process.argv.includes("--domicile-webview-guest")) {
    ipcRenderer.sendToHost = (channel, ...args) => {
      ipcRenderer
        .invoke(CHANNEL, "to-host", String(channel), args)
        .catch(reportError);
    };
  }
})();
