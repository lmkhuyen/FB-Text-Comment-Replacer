const extApi = typeof browser !== "undefined" ? browser : chrome;

let config = {
  enabled: true,
  profileRules: [], // [{ targetUrl: "...", replacement: "..." }]
  wordRules: []     // [{ find: "...", replace: "..." }]
};

const ioStatus = document.getElementById("ioStatus");

function setStatus(msg, isError = false) {
  if (!ioStatus) return;
  ioStatus.textContent = msg;
  ioStatus.style.color = isError ? "#b91c1c" : "#065f46";
}

const enabledToggle = document.getElementById("enabledToggle");

function normalizeProfileKeyForDedupe(rawUrl) {
  const input = (rawUrl || "").trim();
  if (!input) return "";
  try {
    const url = new URL(input, "https://www.facebook.com");
    if (!url.hostname.includes("facebook.com")) return input.toLowerCase();
    const path = url.pathname.replace(/\/+$/, "").toLowerCase();
    if (path === "/profile.php") {
      const id = (url.searchParams.get("id") || "").trim();
      return id ? `id:${id}` : path;
    }
    const groupUserMatch = path.match(/^\/groups\/([^/]+)\/user\/([^/]+)$/);
    if (groupUserMatch) return `group:${groupUserMatch[1]}:user:${groupUserMatch[2]}`;
    const segments = path.split("/").filter(Boolean);
    if (segments.length === 1) return `user:${segments[0]}`;
    return `${url.hostname.toLowerCase()}${path}`;
  } catch {
    return input.toLowerCase();
  }
}

function storageGet(key) {
  return new Promise((resolve) => {
    const done = (val) => resolve(val && typeof val === "object" ? val : {});
    try {
      const api = extApi?.storage?.local;
      if (!api || typeof api.get !== "function") return done({});

      // Firefox promise API
      if (typeof browser !== "undefined" && browser?.storage?.local?.get) {
        browser.storage.local.get(key).then(done).catch(() => done({}));
        return;
      }

      // Chrome/Brave callback API (may also return a Promise in MV3)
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

function normalizeConfig(raw) {
  const next = {
    enabled: true,
    profileRules: [],
    wordRules: []
  };
  if (!raw || typeof raw !== "object") return next;
  if (typeof raw.enabled === "boolean") next.enabled = raw.enabled;

  if (Array.isArray(raw.profileRules)) {
    const seen = new Set();
    for (const r of raw.profileRules) {
      if (!r || typeof r !== "object") continue;
      const targetUrl = typeof r.targetUrl === "string" ? r.targetUrl.trim() : "";
      const replacement = typeof r.replacement === "string" ? r.replacement : "";
      if (!targetUrl) continue;
      // dedupe by a loose normalized key to avoid obvious duplicates
      const key = normalizeProfileKeyForDedupe(targetUrl);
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
      // case-insensitive dedupe on find
      const key = find.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      next.wordRules.push({ find, replace });
    }
  }

  return next;
}

async function saveAndRender() {
  await storageSet({ fbReplacerConfig: config });
  render();
}

function render() {
  enabledToggle.checked = config.enabled;

  // Render profile whole-replacement rules
  const profileList = document.getElementById("profileList");
  profileList.innerHTML = "";
  (config.profileRules || []).forEach((rule, idx) => {
    const div = document.createElement("div");
    div.className = "rule-item";

    const shortUrl = (rule.targetUrl || "").replace(/^https?:\/\/(www\.|m\.)?facebook\.com\//i, "");
    const span = document.createElement("span");
    span.className = "rule-text";
    span.title = rule.targetUrl || "";
    const b = document.createElement("b");
    b.textContent = shortUrl;
    span.appendChild(b);
    span.appendChild(document.createTextNode(` → "${rule.replacement ?? ""}"`));
    div.appendChild(span);

    const btn = document.createElement("button");
    btn.className = "btn-del";
    btn.textContent = "X";
    btn.onclick = () => {
      config.profileRules.splice(idx, 1);
      saveAndRender();
    };
    div.appendChild(btn);
    profileList.appendChild(div);
  });

  // Render global word rules
  const wordList = document.getElementById("wordList");
  wordList.innerHTML = "";
  (config.wordRules || []).forEach((rule, idx) => {
    const div = document.createElement("div");
    div.className = "rule-item";

    const span = document.createElement("span");
    span.className = "rule-text";
    span.textContent = `"${rule.find ?? ""}" → "${rule.replace ?? ""}"`;
    div.appendChild(span);

    const btn = document.createElement("button");
    btn.className = "btn-del";
    btn.textContent = "X";
    btn.onclick = () => {
      config.wordRules.splice(idx, 1);
      saveAndRender();
    };
    div.appendChild(btn);
    wordList.appendChild(div);
  });
}

enabledToggle.addEventListener("change", () => {
  config.enabled = enabledToggle.checked;
  saveAndRender();
});

document.getElementById("addProfileBtn").addEventListener("click", () => {
  const targetUrl = document.getElementById("profileUrl").value.trim();
  const replacement = document.getElementById("profileReplacement").value;
  if (!targetUrl) return;

  const newKey = normalizeProfileKeyForDedupe(targetUrl);
  const existingIdx = (config.profileRules || []).findIndex(
    (r) => normalizeProfileKeyForDedupe(r.targetUrl || "") === newKey
  );
  if (existingIdx >= 0) {
    config.profileRules[existingIdx] = { targetUrl, replacement };
    setStatus("Updated existing profile rule.");
  } else {
    config.profileRules.push({ targetUrl, replacement });
    setStatus("Profile rule added.");
  }

  document.getElementById("profileUrl").value = "";
  document.getElementById("profileReplacement").value = "";
  saveAndRender();
});

document.getElementById("addWordBtn").addEventListener("click", () => {
  const find = document.getElementById("wordFind").value.trim();
  const replace = document.getElementById("wordReplace").value;
  if (!find) return;

  const existingIdx = (config.wordRules || []).findIndex(
    (r) => (r.find || "").toLowerCase() === find.toLowerCase()
  );
  if (existingIdx >= 0) {
    config.wordRules[existingIdx] = { find, replace };
    setStatus("Updated existing word rule (case-insensitive match).");
  } else {
    config.wordRules.push({ find, replace });
    setStatus("Word rule added.");
  }

  document.getElementById("wordFind").value = "";
  document.getElementById("wordReplace").value = "";
  saveAndRender();
});

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

document.getElementById("exportBtn").addEventListener("click", () => {
  const payload = {
    format: "fb-text-replacer-dictionary",
    version: 1,
    exportedAt: new Date().toISOString(),
    config: normalizeConfig(config)
  };
  const stamp = new Date().toISOString().slice(0, 10);
  downloadJson(`fb-text-replacer-dictionary-${stamp}.json`, payload);
  setStatus("Dictionary exported.");
});

const importFile = document.getElementById("importFile");
document.getElementById("importBtn").addEventListener("click", () => {
  importFile.value = "";
  importFile.click();
});

importFile.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);

    // Accept either { config: {...} } or a raw config object
    const rawConfig = parsed && typeof parsed === "object" && parsed.config && typeof parsed.config === "object"
      ? parsed.config
      : parsed;

    const imported = normalizeConfig(rawConfig);
    config = imported;
    await saveAndRender();
    setStatus(`Imported ${config.profileRules.length} profile rule(s) and ${config.wordRules.length} word rule(s).`);
  } catch (err) {
    console.error("Import failed", err);
    setStatus("Import failed: invalid JSON file.", true);
  }
});

(async () => {
  try {
    const result = await storageGet(["fbReplacerConfig"]);
    if (result && result.fbReplacerConfig) {
      config = normalizeConfig(result.fbReplacerConfig);
    } else {
      config = normalizeConfig(config);
    }
    render();
  } catch (err) {
    console.error("FB Replacer popup init failed", err);
    setStatus("Popup init failed. Please reload the extension.", true);
    try { render(); } catch {}
  }
})();