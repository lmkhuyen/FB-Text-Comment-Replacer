const extApi = typeof browser !== "undefined" ? browser : chrome;

let config = {
  enabled: true,
  profileRules: [], // [{ targetUrl: "...", replacement: "..." }]
  wordRules: []     // [{ find: "...", replace: "..." }]
};

function normalizeConfig(raw) {
  const next = { enabled: true, profileRules: [], wordRules: [] };
  if (!raw || typeof raw !== "object") return next;
  if (typeof raw.enabled === "boolean") next.enabled = raw.enabled;

  if (Array.isArray(raw.profileRules)) {
    const seen = new Set();
    for (const r of raw.profileRules) {
      if (!r || typeof r !== "object") continue;
      const targetUrl = typeof r.targetUrl === "string" ? r.targetUrl.trim() : "";
      const replacement = typeof r.replacement === "string" ? r.replacement : "";
      if (!targetUrl) continue;
      const key = normalizeFbProfileUrl(targetUrl) || targetUrl.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      next.profileRules.push({ targetUrl, replacement });
    }
  }

  if (Array.isArray(raw.wordRules)) {
    const seen = new Set();
    for (const r of raw.wordRules) {
      if (!r || typeof r !== "object") continue;
      const find = typeof r.find === "string" ? r.find.trim() : "";
      const replace = typeof r.replace === "string" ? r.replace : "";
      if (!find) continue;
      const key = find.toLowerCase(); // case-insensitive dictionary
      if (seen.has(key)) continue;
      seen.add(key);
      next.wordRules.push({ find, replace });
    }
  }

  return next;
}

function storageGet(key) {
  return new Promise((resolve) => {
    const done = (val) => resolve(val && typeof val === "object" ? val : {});
    try {
      const api = extApi?.storage?.local;
      if (!api || typeof api.get !== "function") return done({});

      if (typeof browser !== "undefined" && browser?.storage?.local?.get) {
        browser.storage.local.get(key).then(done).catch(() => done({}));
        return;
      }

      let settled = false;
      const finish = (res) => {
        if (settled) return;
        settled = true;
        try { void extApi?.runtime?.lastError; } catch {}
        done(res);
      };
      const maybePromise = api.get(key, finish);
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(finish).catch(() => finish({}));
      }
    } catch {
      done({});
    }
  });
}

function storageSet(obj) {
  return new Promise((resolve) => {
    const done = () => resolve();
    try {
      const api = extApi?.storage?.local;
      if (!api || typeof api.set !== "function") return done();

      if (typeof browser !== "undefined" && browser?.storage?.local?.set) {
        browser.storage.local.set(obj).then(done).catch(() => done());
        return;
      }

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        try { void extApi?.runtime?.lastError; } catch {}
        done();
      };
      const maybePromise = api.set(obj, finish);
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(finish).catch(() => finish());
      }
    } catch {
      done();
    }
  });
}

/**
 * Normalizes any Facebook profile URL into a consistent key:
 * 1. https://www.facebook.com/xxxxx.yyy -> "user:xxxxx.yyy"
 * 2. https://www.facebook.com/profile.php?id=xxxxx -> "id:xxxxx"
 * 3. https://www.facebook.com/groups/yyy/user/xxxxx/ -> "group:yyy:user:xxxxx"
 */
function normalizeFbProfileUrl(rawUrl) {
  if (!rawUrl || rawUrl === "#" || rawUrl.endsWith("/#")) return null;
  try {
    const url = new URL(rawUrl, location.origin);
    if (!url.hostname.includes("facebook.com")) return null;

    const path = url.pathname.replace(/\/+$/, "").toLowerCase();

    // Format 2: /profile.php?id=...
    if (path === "/profile.php") {
      const id = url.searchParams.get("id");
      return id ? `id:${id}` : null;
    }

    // Format 3: /groups/{groupId}/user/{userId}
    const groupUserMatch = path.match(/^\/groups\/(\d+)\/user\/(\d+)$/);
    if (groupUserMatch) {
      return `group:${groupUserMatch[1]}:user:${groupUserMatch[2]}`;
    }

    // Format 1: /username (exclude non-profile routes)
    const ignoredPrefixes = [
      "/groups", "/watch", "/marketplace", "/events", "/gaming",
      "/photo", "/photos", "/video", "/videos", "/reel", "/reels",
      "/stories", "/hashtag", "/search", "/notifications", "/messages",
      "/share", "/sharer", "/login", "/help", "/policies", "/settings",
      "/ajax", "/plugins", "/l.php", "/privacy", "/friends", "/pages"
    ];
    if (ignoredPrefixes.some((p) => path === p || path.startsWith(p + "/"))) {
      return null;
    }

    const segments = path.split("/").filter(Boolean);
    if (segments.length === 1) {
      return `user:${segments[0]}`;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts a normalized profile key from an <a> element, nudging lazy href hydration if needed.
 */
function extractKeyFromLink(link) {
  if (!link) return null;
  let href = link.getAttribute("href");
  if (!href || href === "#") {
    link.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    href = link.getAttribute("href");
  }
  return normalizeFbProfileUrl(link.href || href);
}

/**
 * Finds the author's normalized profile key for a text block.
 */
function findAuthorKeyForBlock(block) {
  // 1. Check nearest [role="article"] (works for comments, replies, and standard feed posts)
  const article = block.closest('[role="article"]');
  if (article) {
    const links = article.querySelectorAll("a[href]");
    for (const link of links) {
      // Skip links belonging to a deeper nested comment/reply
      if (link.closest('[role="article"]') !== article) continue;
      // Skip links inside the text body itself (e.g., tagged @mentions)
      if (block.contains(link)) continue;

      const key = extractKeyFromLink(link);
      if (key) return key;
    }
  }

  // 2. Fallback for post modals/views without [role="article"]: walk up up to 8 ancestors
  let current = block.parentElement;
  for (let depth = 0; depth < 8 && current && current !== document.body; depth++) {
    const headerLink = current.querySelector("h1 a[href], h2 a[href], h3 a[href], h4 a[href], strong a[href]");
    if (headerLink && !block.contains(headerLink)) {
      const key = extractKeyFromLink(headerLink);
      if (key) return key;
    }
    current = current.parentElement;
  }

  return null;
}

function replaceWordsInElement(element, wordRules) {
  if (!wordRules || wordRules.length === 0) return;

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null);
  const nodes = [];
  let current;
  while ((current = walker.nextNode())) {
    if (current.parentElement?.closest("[data-fb-replacer-view]")) continue;
    if (current.parentElement?.closest('[contenteditable="true"]')) continue;
    nodes.push(current);
  }

  for (const node of nodes) {
    let text = node.nodeValue;
    if (!text || !text.trim()) continue;

    let modified = false;
    for (const rule of wordRules) {
      if (!rule.find) continue;
      const escaped = rule.find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "gi");
      const next = text.replace(regex, rule.replace ?? "");
      if (next !== text) {
        text = next;
        modified = true;
      }
    }

    if (modified && node.nodeValue !== text) {
      node.nodeValue = text;
    }
  }
}

function applyWholeReplacement(block, replacementText) {
  if (block.innerText.trim().length === 0) return;

  block.style.display = "none";
  block.dataset.fbWholeReplaced = "true";

  let view = block.nextElementSibling;
  if (!view || view.dataset.fbReplacerView !== "true") {
    view = document.createElement("span");
    view.dataset.fbReplacerView = "true";
    block.parentNode?.insertBefore(view, block.nextSibling);
  }
  view.textContent = replacementText;
}

function clearWholeReplacement(block) {
  if (block.dataset.fbWholeReplaced === "true") {
    block.style.display = "";
    delete block.dataset.fbWholeReplaced;
    if (block.nextElementSibling?.dataset?.fbReplacerView === "true") {
      block.nextElementSibling.remove();
    }
  }
}

function scanPage() {
  if (!config.enabled) return;

  const profileMap = new Map();
  for (const rule of config.profileRules || []) {
    const key = normalizeFbProfileUrl(rule.targetUrl);
    if (key) {
      profileMap.set(key, rule.replacement ?? "");
    }
  }

  const blocks = document.querySelectorAll('div[dir="auto"]');

  for (const block of blocks) {
    if (block.dataset.fbReplacerView === "true") continue;

    // Skip top nav bar and active comment/post input boxes
    if (block.closest('nav, [role="banner"], [role="navigation"], [contenteditable="true"]')) {
      continue;
    }

    // 1. Check if this block belongs to a targeted profile
    let matchedReplacement = null;
    if (profileMap.size > 0) {
      const authorKey = findAuthorKeyForBlock(block);
      if (authorKey && profileMap.has(authorKey)) {
        matchedReplacement = profileMap.get(authorKey);
      }
    }

    if (matchedReplacement !== null) {
      applyWholeReplacement(block, matchedReplacement);
      continue;
    }

    clearWholeReplacement(block);

    // 2. Apply global word replacements to all users/posts/comments
    if ((config.wordRules || []).length > 0) {
      replaceWordsInElement(block, config.wordRules);
    }
  }
}

function restoreAllBlocks() {
  document.querySelectorAll('[data-fb-whole-replaced="true"]').forEach(clearWholeReplacement);
}

// Track the last right-clicked element in case Facebook swaps href="#" dynamically
let lastRightClickedUrl = null;
document.addEventListener("contextmenu", (e) => {
  const link = e.target.closest("a[href]");
  if (link) {
    link.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    lastRightClickedUrl = link.href || link.getAttribute("href");
  } else {
    lastRightClickedUrl = null;
  }
}, true);

// Listen for right-click context menu trigger from background.js
extApi.runtime.onMessage.addListener(async (msg) => {
  if (msg?.type === "FB_REPLACER_ADD_LINK") {
    const rawUrl = (msg.linkUrl && !msg.linkUrl.endsWith("#")) ? msg.linkUrl : lastRightClickedUrl;
    const normalized = normalizeFbProfileUrl(rawUrl);

    if (!normalized) {
      alert("FB Replacer: Could not detect a valid Facebook profile URL on that link.");
      return;
    }

    // Strip tracking query params for clean storage (keep ?id= for profile.php)
    const parsed = new URL(rawUrl, location.origin);
    const cleanUrl = parsed.pathname.toLowerCase().endsWith("/profile.php")
      ? `${parsed.origin}/profile.php?id=${parsed.searchParams.get("id")}`
      : `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;

    const replacement = prompt(
      `Replace all posts/comments from:\n${cleanUrl}\n\nEnter replacement text:`,
      "[Comment replaced]"
    );

    if (replacement === null) return; // User clicked Cancel

    // Update or add rule
    const existingIdx = (config.profileRules || []).findIndex(
      (r) => normalizeFbProfileUrl(r.targetUrl) === normalized
    );
    if (existingIdx >= 0) {
      config.profileRules[existingIdx].replacement = replacement;
    } else {
      config.profileRules.push({ targetUrl: cleanUrl, replacement });
    }

    await storageSet({ fbReplacerConfig: config });
    restoreAllBlocks();
    scanPage();
  }
});

let scanTimer = null;
const observer = new MutationObserver(() => {
  if (scanTimer) clearTimeout(scanTimer);
  scanTimer = setTimeout(scanPage, 250);
});

async function init() {
  const result = await storageGet(["fbReplacerConfig"]);
  if (result.fbReplacerConfig) {
    config = normalizeConfig({ ...config, ...result.fbReplacerConfig });
  }
  if (config.enabled) {
    scanPage();
  }
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }
}

if (extApi.storage?.onChanged) {
  extApi.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.fbReplacerConfig) {
      config = normalizeConfig({ ...config, ...changes.fbReplacerConfig.newValue });
      restoreAllBlocks();
      if (config.enabled) {
        scanPage();
      }
    }
  });
}

init();