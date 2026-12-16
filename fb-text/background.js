const extApi = typeof browser !== "undefined" ? browser : chrome;

extApi.runtime.onInstalled.addListener(() => {
  extApi.contextMenus.create({
    id: "fb-replacer-add-user",
    title: "FB Replacer: Replace this user's comments/posts...",
    contexts: ["link"],
    documentUrlPatterns: ["*://*.facebook.com/*"]
  });
});

extApi.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "fb-replacer-add-user" && tab?.id) {
    extApi.tabs.sendMessage(tab.id, {
      type: "FB_REPLACER_ADD_LINK",
      linkUrl: info.linkUrl
    });
  }
});