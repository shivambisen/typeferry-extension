import { shortcut } from "./controller.js";

// Clicking the toolbar icon grants activeTab for the current tab and opens the side panel.
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
});

// The keyboard shortcut also grants activeTab, so typing can start without leaving the page.
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "type-text" || !tab || tab.id == null) return;
  try {
    await shortcut(tab.id);
  } catch (e) {
    chrome.runtime.sendMessage({ tf: "error", message: e.message }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ color: "#d93025" });
    chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    chrome.action.setTitle({ tabId: tab.id, title: "Typeferry: " + e.message });
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId: tab.id, text: "" });
      chrome.action.setTitle({ tabId: tab.id, title: "Open Typeferry" });
    }, 6000);
  }
});
