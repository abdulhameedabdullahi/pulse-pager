import { createContext, useContext, useSyncExternalStore } from "react";
import type { Snapshot, Store } from "./store";

export const StoreContext = createContext<Store | null>(null);

/** The Store from the nearest provider. */
export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreContext has no Store.");
  return store;
}

/** The latest Store snapshot. Re-renders when it changes. */
export function useSnapshot(): Snapshot {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
