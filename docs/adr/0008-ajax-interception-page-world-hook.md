---
status: accepted
---

# Hook XHR and fetch from a MAIN-world content script

**接口拦截** must rewrite outgoing requests and replace responses (including status codes and bodies) before page code sees them. In MV3, `chrome.webRequest` cannot read or modify response bodies and `declarativeNetRequest` can only rewrite request URLs and headers, so interception has to run inside the page. We register a content script in the page's MAIN world at `document_start` that wraps `XMLHttpRequest` and `fetch`, and register it dynamically with `chrome.scripting.registerContentScripts` only while the master switch is on and only for sites the user explicitly enabled; an isolated-world content script bridges rules from `chrome.storage.local` into the page over `postMessage`. A MAIN-world content script is not subject to the page's CSP, unlike `<script>` tag injection.

## Considered Options

- `declarativeNetRequest`: cannot modify response bodies or synthesize responses, which removes the core capability.
- `webRequest` blocking: unavailable to MV3 extensions outside enterprise policy, and cannot touch response bodies.
- Injecting a `<script>` tag: works only when the page's `script-src` allows the extension resource, and exposes the script URL to the page.
- A static `<all_urls>` content script: always-on injection on every page, contradicting the opt-in default and doing needless work.

## Consequences

- Requests issued from page service workers or dedicated workers are not intercepted; only page-context XHR/fetch is.
- The hook must install synchronously at `document_start` while rules load asynchronously; candidate requests are queued for at most 500 ms before passing through unmocked.
- The `postMessage` bridge is visible to and spoofable by page scripts. This is accepted because any MAIN-world hook is tamperable by the page by definition; the channel only carries rule configuration and hit logs. Because rules can contain credentials in header overrides, injection is strictly per-site: the user must enable each site, and the UI warns that scripts on enabled sites can read the rules.
- MAIN-world dynamic registration requires Chrome 111+; the extension must not promise support below that.
