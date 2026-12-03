import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { DEMO_ESCALATION_MS, ESCALATION_MS, isOverdue } from "../domain/escalation";
import type { PulseDatabase } from "../storage/db";
import { loadFastEscalation, saveFastEscalation } from "../storage/escalationSettings";
import { now as clockNow } from "./clock";
import { evaluateReAlerts } from "./reAlerts";
import type { Alerter } from "./store";
import { useSnapshot } from "./useStore";

/** How often the time is read while the page is visible. */
export const CLOCK_TICK_MS = 5000;

export interface ReAlert {
  id: string;
  from: string;
  count: number;
}

export interface EscalationValue {
  /** Last evaluated time, from clock.now(). */
  now: number;
  timeoutMs: number;
  fast: boolean;
  setFast(on: boolean): void;
  reAlert: ReAlert | null;
  dismissReAlert(): void;
}

const noop = (): void => { };

const DEFAULT_VALUE: EscalationValue = {
  now: 0,
  timeoutMs: ESCALATION_MS,
  fast: false,
  setFast: noop,
  reAlert: null,
  dismissReAlert: noop,
};

const EscalationContext = createContext<EscalationValue>(DEFAULT_VALUE);

export interface EscalationProviderProps {
  db: PulseDatabase;
  alerter: Alerter;
  children?: ReactNode;
}

export function EscalationProvider({ db, alerter, children }: EscalationProviderProps) {
  const [now, setNow] = useState<number>(() => clockNow());
  const [fast, setFastState] = useState(false);
  // Lets a user choice made before the load finishes win over the loaded value.
  const userChangeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    let changedByUser = false;
    void loadFastEscalation(db).then((on) => {
      if (!cancelled && !changedByUser) setFastState(on);
    });
    const onChange = () => {
      changedByUser = true;
    };
    userChangeRef.current = onChange;
    return () => {
      cancelled = true;
      userChangeRef.current = null;
    };
  }, [db]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;

    const stop = () => {
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    };
    const start = () => {
      if (timer === undefined) timer = setInterval(() => setNow(clockNow()), CLOCK_TICK_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setNow(clockNow());
        start();
      } else {
        stop();
      }
    };

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, []);

  const { state } = useSnapshot();
  const inbox = state?.inbox;
  const timeoutMs = fast ? DEMO_ESCALATION_MS : ESCALATION_MS;
  const [reAlert, setReAlert] = useState<ReAlert | null>(null);
  // Re-alerts shown per message id. Memory only, never saved.
  const shownRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (!inbox) return;
    const due = evaluateReAlerts(inbox, now, timeoutMs, shownRef.current);
    if (due.length === 0) return;
    for (const message of due) {
      try {
        alerter.notify(message);
      } catch {
        // A failing alerter must not stop the app.
      }
    }
    const last = due[due.length - 1];
    if (!last) return;
    setReAlert((prev) => ({
      id: last.id,
      from: last.from,
      count: prev && prev.id === last.id ? prev.count + 1 : 1,
    }));
  }, [now, timeoutMs, inbox, alerter]);

  useEffect(() => {
    if (!reAlert) return;
    const message = inbox?.find((m) => m.id === reAlert.id);
    if (!message || !isOverdue(message, now, timeoutMs)) setReAlert(null);
  }, [reAlert, inbox, now, timeoutMs]);

  const dismissReAlert = useCallback(() => setReAlert(null), []);

  const setFast = useCallback(
    (on: boolean) => {
      userChangeRef.current?.();
      setFastState(on);
      setNow(clockNow());
      void saveFastEscalation(db, on).catch(() => {
        // Keep the choice for this session if saving fails.
      });
    },
    [db],
  );

  const value = useMemo<EscalationValue>(
    () => ({
      now,
      timeoutMs,
      fast,
      setFast,
      reAlert,
      dismissReAlert,
    }),
    [now, timeoutMs, fast, setFast, reAlert, dismissReAlert],
  );

  return <EscalationContext.Provider value={value}>{children}</EscalationContext.Provider>;
}

export function useEscalation(): EscalationValue {
  return useContext(EscalationContext);
}
