# FB Text & Comment Replacer

A browser extension for Facebook that lets you replace text on your feed. It works on **Chrome**, **Brave**, and **Firefox** (Manifest V3).

## Features

- **Replace whole posts/comments for specific profiles**
  - Hide a person's post/comment content and show your custom replacement text.
  - Supports common Facebook profile URL formats:
    - `https://www.facebook.com/username`
    - `https://www.facebook.com/profile.php?id=123456789`
    - `https://www.facebook.com/groups/<group_id>/user/<user_id>/`
- **Global word replacements (all users)**
  - Replace matching words/phrases in posts and comments.
  - Matching is **case-insensitive**.
- **Quick add from context menu**
  - Right-click a Facebook profile link and choose **"FB Replacer: Replace this user's comments/posts..."** to add a profile rule.
- **Import / Export dictionary**
  - Export all rules (profile rules + word rules) as a JSON file.
  - Import a previously exported JSON file to restore or copy your dictionary.
- **Enable/disable toggle**
  - Turn the extension on/off from the popup without deleting your rules.

## Installation

### Chrome / Brave (unpacked extension)

1. Download or clone this repository.
2. Open the extensions page:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the extension folder (the folder containing `manifest.json`).

### Firefox (temporary add-on)

1. Download or clone this repository.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on...**.
4. Select the `manifest.json` file in the extension folder.

> Note: Firefox may show the background script as "Stopped" when idle. This is normal; it wakes up when needed (for example, when using the context menu).

## How to Use

### 1. Open the popup

Click the extension icon while on any page (or from the browser toolbar) to open the **FB Text & Comment Replacer** popup.

### 2. Add a profile replacement rule

Use this when you want to replace an entire post/comment from a specific person.

1. Paste a Facebook profile URL into **"Paste Facebook profile URL..."**
2. Enter the replacement text.
3. Click **Add Profile Rule**.

You can also add a rule directly on Facebook:

1. Right-click a profile name/link.
2. Select **"FB Replacer: Replace this user's comments/posts..."**
3. Enter the replacement text in the prompt.

### 3. Add a word replacement rule

Use this when you want to replace words/phrases everywhere (all users, posts and comments).

1. Enter the word/phrase to find.
2. Enter the replacement text.
3. Click **Add Word Rule**.

Notes:
- Word matching is **case-insensitive**.
- If you add the same word again (different case), the existing rule is updated instead of duplicated.

### 4. Import / Export your dictionary

- **Export**: Click **Export** to download a JSON backup of your current rules.
- **Import**: Click **Import** and select a previously exported JSON file.

The import accepts:
- A JSON file exported by this extension, or
- A raw config object with `enabled`, `profileRules`, and `wordRules`.

### 5. Apply changes

- Rule changes are saved automatically.
- If you just installed/reloaded the extension, refresh open Facebook tabs so the content script runs on them.

## Dictionary Format (JSON)

Exported files look like this:

```json
{
  "format": "fb-text-replacer-dictionary",
  "version": 1,
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "config": {
    "enabled": true,
    "profileRules": [
      {
        "targetUrl": "https://www.facebook.com/username",
        "replacement": "[Comment replaced]"
      }
    ],
    "wordRules": [
      {
        "find": "hello",
        "replace": "hi"
      }
    ]
  }
}
```

## Permissions

- `storage`: Save your rules locally in the browser.
- `contextMenus`: Add the right-click menu item on Facebook profile links.
- `*://*.facebook.com/*`: Run on Facebook pages to apply replacements.

## Notes / Limitations

- Replacements are **visual only** (client-side). They do not edit Facebook content for other users.
- Facebook's page structure changes over time, so selectors/behavior may occasionally need updates.
- The extension skips editable fields (like comment composers) to avoid interfering with typing.
- After reloading/updating the extension, refresh existing Facebook tabs.

## Privacy

- All rules are stored locally using the browser's extension storage (`storage.local`).
- No data is sent to any external server by this extension.

## Project Files

- `manifest.json` - Extension manifest
- `popup.html` / `popup.js` - Popup UI and rule management
- `content.js` - Facebook page scanning and text replacement logic
- `background.js` - Context menu setup/handling
