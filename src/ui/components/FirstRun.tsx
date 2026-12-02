import { useId, useState } from "react";
import type { FormEvent } from "react";
import { PHRASES } from "../copy";
import { routeToHash } from "../route";
import { useStore } from "../useStore";

function PagerLogo() {
  return (
    <svg
      className="first-run__logo"
      width="120"
      height="80"
      viewBox="0 0 120 80"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* Pager body */}
      <rect x="4" y="8" width="112" height="64" rx="6" stroke="currentColor" strokeWidth="2.5" />
      {/* Screen area */}
      <rect x="10" y="14" width="68" height="40" rx="3" stroke="currentColor" strokeWidth="1.8" />
      {/* Screen inner glow lines */}
      <line x1="15" y1="24" x2="55" y2="24" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
      <line x1="15" y1="30" x2="45" y2="30" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
      <line x1="15" y1="36" x2="50" y2="36" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.5" />
      <line x1="15" y1="42" x2="38" y2="42" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.4" />
      {/* Speaker grille */}
      <line x1="12" y1="58" x2="12" y2="66" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
      <line x1="17" y1="58" x2="17" y2="66" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
      <line x1="22" y1="58" x2="22" y2="66" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
      <line x1="27" y1="58" x2="27" y2="66" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
      {/* Buttons area */}
      <rect x="84" y="16" width="12" height="10" rx="2" fill="currentColor" opacity="0.8" />
      <rect x="100" y="16" width="12" height="10" rx="2" fill="currentColor" opacity="0.8" />
      <rect x="84" y="30" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <rect x="100" y="30" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <rect x="84" y="44" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <rect x="100" y="44" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
      {/* Antenna */}
      <line x1="100" y1="8" x2="100" y2="2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <line x1="100" y1="2" x2="116" y2="2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function FirstRun() {
  const store = useStore();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const inputId = useId();
  const errorId = useId();

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const result = store.finishFirstRun(name);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError("");
    window.location.hash = routeToHash({ name: "inbox" });
  }

  return (
    <main className="app__main first-run">
      <PagerLogo />
      <h1>PULSE</h1>
      <p className="first-run__tagline">The alert that gets through · Pager 2.0</p>

      <p className="first-run__disclaimer" role="note">
        {PHRASES.notReplacement}
      </p>
      <p className="first-run__demo-note">{PHRASES.demoLink}</p>

      <form className="first-run__form" onSubmit={onSubmit} noValidate>
        <label htmlFor={inputId}>Device name</label>
        <input
          id={inputId}
          type="text"
          value={name}
          autoComplete="off"
          placeholder="e.g. Clinic, On-call…"
          aria-describedby={errorId}
          aria-invalid={error !== ""}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        {error !== "" && (
          <p id={errorId} role="alert" className="text-alert" style={{ margin: 0, fontSize: "0.85rem" }}>
            {error}
          </p>
        )}
        {error === "" && <span id={errorId} />}
        <button type="submit" className="first-run__submit">
          Continue
        </button>
      </form>
    </main>
  );
}
