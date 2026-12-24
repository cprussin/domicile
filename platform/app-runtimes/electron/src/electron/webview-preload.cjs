// Runs ahead of the preload of a page that has `<webview>`s, or is one's:
// gives the page Electron's <webview>, whose page the host opens as a view of
// the window and keeps where the element is (webviews.ts). See "<webview>" in
// docs/architecture/ELECTRON-APPS.md.

(() => {
  const { ipcRenderer, webFrame } = require("electron");

  /** The channel the host answers itself, as webviews.ts names it. */
  const CHANNEL = "$domicile:webview";
  /** A world's call on an element: see `install`. */
  const CALL = "$domicile:webview-call";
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
    "ipc-message": ["channel", "args"],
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

  /** The attributes an app sets as properties too: each one's kind. */
  const ATTRIBUTES = {
    allowpopups: "flag",
    disableblinkfeatures: "text",
    disablewebsecurity: "flag",
    enableblinkfeatures: "text",
    httpreferrer: "text",
    nodeintegration: "flag",
    nodeintegrationinsubframes: "flag",
    partition: "text",
    plugins: "flag",
    preload: "url",
    src: "url",
    useragent: "text",
    webpreferences: "text",
  };

  const METHODS = {
    /** Answered with a promise. */
    async: [
      "executeJavaScript",
      "insertCSS",
      "insertText",
      "loadURL",
      "print",
      "printToPDF",
      "removeInsertedCSS",
      "send",
      "sendInputEvent",
      "setVisualZoomLevelLimits",
    ],
    /** Answered at once, as the page waits. */
    sync: [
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
      "focus",
      "getTitle",
      "getURL",
      "getUserAgent",
      "getWebContentsId",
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
    ],
  };

  /**
   * Gives one of the page's JavaScript worlds the element's members and events.
   * Run in the preload's world and, as its source, in the page's own. A world
   * sees another's elements and events, and copies of what those carry, so
   * each calls the preload's `answer` by an event on the element.
   */
  const install = (events, attributes, methods, CALL, NOT_READY) => {
    let next = 1;
    const waiting = new Map();
    // Before an element's own listeners: what each event carries, on it.
    for (const name of Object.keys(events)) {
      addEventListener(
        name,
        (event) => {
          if (
            event.target.localName === "webview" &&
            event.detail?.domicileWebview !== undefined
          ) {
            // Each named, so none is one of the event's own.
            const carried = event.detail.domicileWebview;
            if ("args" in carried) {
              event.args = carried.args;
            }
            if ("channel" in carried) {
              event.channel = carried.channel;
            }
            if ("details" in carried) {
              event.details = carried.details;
            }
            if ("errorCode" in carried) {
              event.errorCode = carried.errorCode;
            }
            if ("errorDescription" in carried) {
              event.errorDescription = carried.errorDescription;
            }
            if ("explicitSet" in carried) {
              event.explicitSet = carried.explicitSet;
            }
            if ("favicons" in carried) {
              event.favicons = carried.favicons;
            }
            if ("httpResponseCode" in carried) {
              event.httpResponseCode = carried.httpResponseCode;
            }
            if ("httpStatusText" in carried) {
              event.httpStatusText = carried.httpStatusText;
            }
            if ("isInPlace" in carried) {
              event.isInPlace = carried.isInPlace;
            }
            if ("isMainFrame" in carried) {
              event.isMainFrame = carried.isMainFrame;
            }
            if ("level" in carried) {
              event.level = carried.level;
            }
            if ("line" in carried) {
              event.line = carried.line;
            }
            if ("message" in carried) {
              event.message = carried.message;
            }
            if ("params" in carried) {
              event.params = carried.params;
            }
            if ("result" in carried) {
              event.result = carried.result;
            }
            if ("sourceId" in carried) {
              event.sourceId = carried.sourceId;
            }
            if ("themeColor" in carried) {
              event.themeColor = carried.themeColor;
            }
            if ("title" in carried) {
              event.title = carried.title;
            }
            if ("url" in carried) {
              event.url = carried.url;
            }
            if ("validatedURL" in carried) {
              event.validatedURL = carried.validatedURL;
            }
          }
        },
        true,
      );
    }
    /**
     * Calls `method` on the element that `send` dispatches an event on. Out of
     * the document, its events reach nothing that answers.
     */
    const call = (send, isConnected, method, args, waits) => {
      if (!isConnected) {
        if (waits) {
          throw new Error(NOT_READY);
        } else {
          return Promise.reject(new Error(NOT_READY));
        }
      }
      const id = `${CALL}${waits ? "" : "-async"}${Math.random()}-${next++}`;
      let settled;
      const heard = (event) => {
        const { error, result } = event.detail;
        settled = { error, result };
        waiting.get(id)?.();
      };
      addEventListener(id, heard, { capture: true, once: true });
      send(
        new CustomEvent(CALL, {
          detail: { args, id, method, waits },
        }),
      );
      const answer = () => {
        if (settled.error === undefined) {
          return settled.result;
        } else {
          throw new Error(settled.error);
        }
      };
      if (waits) {
        return answer();
      } else if (settled === undefined) {
        return new Promise((resolve) => {
          waiting.set(id, resolve);
        }).then(() => {
          waiting.delete(id);
          return answer();
        });
      } else {
        return new Promise((resolve) => resolve(answer()));
      }
    };
    // A page's <webview> is an unknown element, there as soon as it is parsed
    // or made, so its members are on every unknown element's prototype. On any
    // other they are what the page set them to.
    const define = (name, get, set) => {
      const member = {
        configurable: true,
        get() {
          if (this.localName === "webview") {
            return get(
              (attribute) => this.getAttribute(attribute),
              (event) => this.dispatchEvent(event),
              () => this.isConnected,
            );
          } else {
            return this.$domicileKept?.has(name)
              ? this.$domicileKept.get(name)
              : others[name];
          }
        },
        set(value) {
          if (this.localName !== "webview") {
            this.$domicileKept = new Map([
              ...(this.$domicileKept ?? []),
              [name, value],
            ]);
          } else if (attributes[name] !== undefined) {
            const on = Boolean(value);
            const text = String(value);
            switch (name) {
              case "allowpopups": {
                this.toggleAttribute("allowpopups", on);
                break;
              }
              case "disableblinkfeatures": {
                this.setAttribute("disableblinkfeatures", text);
                break;
              }
              case "disablewebsecurity": {
                this.toggleAttribute("disablewebsecurity", on);
                break;
              }
              case "enableblinkfeatures": {
                this.setAttribute("enableblinkfeatures", text);
                break;
              }
              case "httpreferrer": {
                this.setAttribute("httpreferrer", text);
                break;
              }
              case "nodeintegration": {
                this.toggleAttribute("nodeintegration", on);
                break;
              }
              case "nodeintegrationinsubframes": {
                this.toggleAttribute("nodeintegrationinsubframes", on);
                break;
              }
              case "partition": {
                this.setAttribute("partition", text);
                break;
              }
              case "plugins": {
                this.toggleAttribute("plugins", on);
                break;
              }
              case "preload": {
                this.setAttribute("preload", text);
                break;
              }
              case "src": {
                this.setAttribute("src", text);
                break;
              }
              case "useragent": {
                this.setAttribute("useragent", text);
                break;
              }
              case "webpreferences": {
                this.setAttribute("webpreferences", text);
                break;
              }
              default: {
                throw new Error(`No attribute of a <webview>: ${name}`);
              }
            }
          } else if (set !== undefined) {
            set(
              value,
              (event) => this.dispatchEvent(event),
              () => this.isConnected,
            );
          }
        },
      };
      Object.defineProperty(HTMLUnknownElement.prototype, name, member);
    };
    /** What the members an element has anyway are on the others. */
    const others = { focus: HTMLElement.prototype.focus };
    for (const [name, kind] of Object.entries(attributes)) {
      define(name, (read) => {
        const value = read(name);
        if (kind === "flag") {
          return value !== null;
        } else if (kind === "url" && value) {
          return URL.canParse(value, document.baseURI)
            ? new URL(value, document.baseURI).href
            : value;
        } else {
          return value ?? "";
        }
      });
    }
    for (const [kind, names] of Object.entries(methods)) {
      for (const name of names) {
        define(
          name,
          (_read, send, isConnected) =>
            (...args) =>
              call(send, isConnected(), name, args, kind === "sync"),
        );
      }
    }
    for (const [name, getter, setter] of [
      ["audioMuted", "isAudioMuted", "setAudioMuted"],
      ["userAgent", "getUserAgent", "setUserAgent"],
      ["zoomFactor", "getZoomFactor", "setZoomFactor"],
      ["zoomLevel", "getZoomLevel", "setZoomLevel"],
    ]) {
      define(
        name,
        (_read, send, isConnected) =>
          call(send, isConnected(), getter, [], true),
        (value, send, isConnected) =>
          call(send, isConnected(), setter, [value], true),
      );
    }
  };

  /**
   * Each connected element's page: `id` once the host opened it, `src` as last
   * loaded, and `made`, which tells it from the element's next.
   */
  const guests = new Map();
  /** Where each element's page was last put, as JSON. */
  const placed = new Map();

  const change = (element, changed) => {
    guests.set(element, { ...guests.get(element), ...changed });
  };

  const emit = (element, name, args) => {
    element.dispatchEvent(
      new CustomEvent(name, {
        detail: {
          domicileWebview: Object.fromEntries(
            EVENTS[name].map((key, at) => [key, args[at]]),
          ),
        },
      }),
    );
  };

  /** The element's attributes the host opens its page by. */
  const paramsOf = (element) =>
    Object.fromEntries(
      Object.entries(ATTRIBUTES).map(([name, kind]) => {
        const value = element.getAttribute(name);
        if (kind === "flag") {
          return [name, value !== null];
        } else if (kind === "url" && value) {
          return [name, urlOf(value)];
        } else {
          return [name, value ?? ""];
        }
      }),
    );

  /** Where `text` in an element's attribute points; as it is if nowhere. */
  const urlOf = (text) =>
    URL.canParse(text, document.baseURI)
      ? new URL(text, document.baseURI).href
      : text;

  const attach = (element) => {
    const params = paramsOf(element);
    const made = Symbol("page");
    guests.set(element, { id: undefined, made, src: params.src });
    ipcRenderer.invoke(CHANNEL, "attach", params).then(
      (attached) => {
        if (attached === null) {
          return;
        }
        const [id, src] = attached;
        const guest = guests.get(element);
        if (guest?.made === made) {
          // The app may have changed it, unless the page has since.
          const first = guest.src === params.src ? src : guest.src;
          change(element, { id, src: first });
          emit(element, "did-attach", []);
          follow();
          ipcRenderer.invoke(CHANNEL, "load", id, first);
        } else {
          ipcRenderer.invoke(CHANNEL, "detach", id);
        }
      },
      (error) => {
        queueMicrotask(() => {
          throw error;
        });
      },
    );
  };

  const detach = (element, guest) => {
    guests.delete(element);
    placed.delete(element);
    if (guest.id !== undefined) {
      ipcRenderer.invoke(CHANNEL, "detach", guest.id);
    }
  };

  /** Opens, loads and closes pages as the document's <webview>s stand now. */
  const settle = (records) => {
    // An app that sets the same src again reloads the page.
    const reloaded = new Set(
      records
        .filter(({ attributeName }) => attributeName === "src")
        .map(({ target }) => target),
    );
    for (const [element, guest] of [...guests]) {
      if (!element.isConnected) {
        detach(element, guest);
      }
    }
    for (const element of document.querySelectorAll("webview")) {
      const guest = guests.get(element);
      const src = element.getAttribute("src");
      if (guest === undefined) {
        if (src) {
          attach(element);
        }
      } else if (src) {
        const url = urlOf(src);
        if (url !== guest.src || reloaded.has(element)) {
          change(element, { src: url });
          if (guest.id !== undefined) {
            ipcRenderer.invoke(CHANNEL, "load", guest.id, url);
          }
        }
      }
    }
    follow();
  };

  /** How finely an element is searched for what covers it, along each side. */
  const SAMPLES = 5;
  /** How many of those a cover may take before the page under it hides. */
  const MOST_COVERED = 4;

  /**
   * Whether the app shows something over `element`, such as a dialog or another
   * <webview>: its page goes over the whole window's, so it hides under one. A
   * small cover, such as a toast, stays under the page instead.
   */
  const isCovered = (element, { height, left, top, width }) => {
    let covered = 0;
    for (let row = 0; row < SAMPLES; row++) {
      for (let column = 0; column < SAMPLES; column++) {
        const over = document.elementFromPoint(
          left + (width * (column + 0.5)) / SAMPLES,
          top + (height * (row + 0.5)) / SAMPLES,
        );
        // Null out of the window's bounds.
        if (over !== null && !over.contains(element)) {
          covered++;
        }
      }
    }
    return covered > MOST_COVERED;
  };

  /** Where `element`'s page goes, or null while it doesn't show. */
  const placeOf = (element) => {
    const bounds = element.getBoundingClientRect();
    const shows =
      bounds.width > 0 &&
      bounds.height > 0 &&
      element.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
      }) &&
      !isCovered(element, bounds);
    return shows
      ? {
          height: bounds.height,
          width: bounds.width,
          x: bounds.x,
          y: bounds.y,
        }
      : null;
  };

  /** The frames an element stays put for before its page is where it ends. */
  const STILL_FRAMES = 20;
  let framesLeft = 0;

  const step = () => {
    let moved = false;
    for (const [element, guest] of guests) {
      if (guest.id !== undefined) {
        const place = placeOf(element);
        // The host scales it by the page's zoom.
        const key = JSON.stringify([place, webFrame.getZoomFactor()]);
        if (key !== placed.get(element)) {
          placed.set(element, key);
          moved = true;
          ipcRenderer.invoke(CHANNEL, "place", guest.id, place);
        }
      }
    }
    framesLeft = moved ? STILL_FRAMES : framesLeft - 1;
    if (framesLeft > 0 && guests.size > 0) {
      requestAnimationFrame(step);
    } else {
      framesLeft = 0;
    }
  };

  /** Keeps the pages with their elements until those have been still a while. */
  const follow = () => {
    if (guests.size > 0) {
      if (framesLeft === 0) {
        requestAnimationFrame(step);
      }
      framesLeft = STILL_FRAMES;
    }
  };

  const answer = (event) => {
    const { args, id, method, waits } = event.detail;
    const say = (answered) => {
      // Not on the element, which the page may have taken out by now.
      dispatchEvent(new CustomEvent(id, { detail: answered }));
    };
    const guest = [...guests].find(
      ([element]) => element === event.target,
    )?.[1];
    const failed = (error) => {
      say({ error: error instanceof Error ? error.message : String(error) });
    };
    if (guest?.id === undefined) {
      say({ error: NOT_READY });
    } else if (method === "getWebContentsId") {
      say({ result: guest.id });
    } else if (waits) {
      try {
        say({
          result: ipcRenderer.sendSync(CHANNEL, "call", guest.id, method, args),
        });
      } catch (error) {
        failed(error);
      }
    } else {
      ipcRenderer
        .invoke(CHANNEL, "call", guest.id, method, args)
        .then((result) => say({ result }), failed);
    }
  };

  const start = () => {
    install(EVENTS, ATTRIBUTES, METHODS, CALL, NOT_READY);
    if (process.contextIsolated) {
      const given = [EVENTS, ATTRIBUTES, METHODS, CALL, NOT_READY].map((each) =>
        JSON.stringify(each),
      );
      webFrame.executeJavaScript(`(${install})(${given.join(", ")});null`);
    }
    addEventListener(CALL, answer, true);
    const observer = new MutationObserver(settle);
    observer.observe(document, {
      attributes: true,
      childList: true,
      subtree: true,
    });
    for (const name of [
      "resize",
      "scroll",
      "transitionrun",
      "animationstart",
    ]) {
      addEventListener(name, follow, { capture: true, passive: true });
    }
    ipcRenderer.on(CHANNEL, (_event, id, name, args) => {
      for (const [element, guest] of [...guests]) {
        if (guest.id === id) {
          if (name === "did-navigate") {
            // As Electron's element: where the page went, which is no new load.
            const [src] = args;
            settle(observer.takeRecords());
            change(element, { src });
            element.setAttribute("src", src);
            observer.takeRecords();
          }
          emit(element, name, args);
          if (name === "did-frame-navigate") {
            const [url, , , isMainFrame] = args;
            emit(element, "load-commit", [url, isMainFrame]);
          }
        }
      }
    });
    ipcRenderer.invoke(CHANNEL, "start");
    settle([]);
  };

  if (process.argv.includes("--domicile-webview-tag")) {
    start();
  }
  if (process.argv.includes("--domicile-webview-guest")) {
    ipcRenderer.sendToHost = (channel, ...args) => {
      ipcRenderer.invoke(CHANNEL, "to-host", String(channel), args);
    };
  }
})();
