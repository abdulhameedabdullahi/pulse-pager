import { openDB } from "idb";
import { DB_VERSION } from "../storage/db";
import type { PulseDatabase, PulseDB } from "../storage/db";
import { newId } from "./clock";

const TAB_ID_KEY = "pulse.tabId";

// Used only when sessionStorage is missing or blocked.
let memoryTabId: string | null = null;

/** The id of this tab. Made once, kept in sessionStorage so a reload keeps it. */
export function getTabId(): string {
  try {
    const saved = sessionStorage.getItem(TAB_ID_KEY);
    if (saved) return saved;
    const made = newId();
    sessionStorage.setItem(TAB_ID_KEY, made);
    return made;
  } catch {
    if (memoryTabId === null) memoryTabId = newId();
    return memoryTabId;
  }
}

/**
 * Opens the database for one tab, named `pulse-<tabId>`, with the same two
 * stores as `openPulseDb`. Each tab gets its own data, so two tabs act as
 * two devices.
 */
export function openTabDb(tabId: string = getTabId()): Promise<PulseDatabase> {
  return openDB<PulseDB>(`pulse-${tabId}`, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("messages")) {
        db.createObjectStore("messages", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "name" });
      }
    },
  });
}
