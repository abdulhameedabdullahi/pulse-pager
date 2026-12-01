import { useId, useState } from "react";
import type { FormEvent } from "react";
import { PHRASES } from "../copy";
import { routeToHash } from "../route";
import { useStore } from "../useStore";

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
      <h1>Welcome to Pulse</h1>
      <p>{PHRASES.notReplacement}</p>
      <p>{PHRASES.demoLink}</p>
      <form onSubmit={onSubmit} noValidate>
        <label htmlFor={inputId}>Device name</label>
        <br />
        <input
          id={inputId}
          type="text"
          value={name}
          autoComplete="off"
          aria-describedby={errorId}
          aria-invalid={error !== ""}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <p id={errorId} role="alert" className="text-alert">
          {error}
        </p>
        <button type="submit">Continue</button>
      </form>
    </main>
  );
}
