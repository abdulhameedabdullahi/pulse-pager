import { useEffect, useRef, useState } from "react";
import { PHRASES } from "../copy";
import { registerUpdate } from "../pwa";
import type { UpdateFn } from "../pwa";

export function UpdatePrompt() {
  const [ready, setReady] = useState(false);
  const updateRef = useRef<UpdateFn | null>(null);

  useEffect(() => {
    try {
      updateRef.current = registerUpdate(() => setReady(true));
    } catch {
      // No service worker here. The app still works without update prompts.
    }
  }, []);

  if (!ready) return null;

  return (
    <div className="update-prompt" role="status">
      <span className="update-prompt__text">{PHRASES.updateReady}</span>
      <button
        type="button"
        className="update-prompt__reload"
        onClick={() => void updateRef.current?.(true)}
      >
        Reload
      </button>
    </div>
  );
}
