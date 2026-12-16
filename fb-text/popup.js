const extApi = typeof browser !== "undefined" ? browser : chrome;

let config = {
  enabled: true,
  profileRules: [], // [{ targetUrl: "...", replacement: "..." }]
  wordRules: []     // [{ find: "...", replace: "..." }]
};

const enabledToggle = document.getElementById("enabledToggle");

function storageGet(key) {
  return new Promise((resolve) => {
    try {
      const maybePromise = extApi.storage.local.get(key, (res) => resolve(res || {}));
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then((res) => resolve(res || {})).catch(() => resolve({}));
      }
    } catch {
      resolve({});
    }
  });
}

function storageSet(obj) {
  return new Promise((resolve) => {
    try {
      const maybePromise = extApi.storage.local.set(obj, () => resolve());
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(() => resolve()).catch(() => resolve());
      }
    } catch {
      resolve();
    }
  });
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
    const shortUrl = rule.targetUrl.replace(/^https?:\/\/(www\.|m\.)?facebook\.com\//i, "");
    div.innerHTML = `<span class="rule-text" title="${rule.targetUrl}"><b>${shortUrl}</b> → "${rule.replacement}"</span>`;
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
    div.innerHTML = `<span class="rule-text">"${rule.find}" → "${rule.replace}"</span>`;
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

  config.profileRules.push({ targetUrl, replacement });
  document.getElementById("profileUrl").value = "";
  document.getElementById("profileReplacement").value = "";
  saveAndRender();
});

document.getElementById("addWordBtn").addEventListener("click", () => {
  const find = document.getElementById("wordFind").value.trim();
  const replace = document.getElementById("wordReplace").value;
  if (!find) return;

  config.wordRules.push({ find, replace });
  document.getElementById("wordFind").value = "";
  document.getElementById("wordReplace").value = "";
  saveAndRender();
});

(async () => {
  const result = await storageGet(["fbReplacerConfig"]);
  if (result.fbReplacerConfig) {
    config = { ...config, ...result.fbReplacerConfig };
  }
  render();
})();