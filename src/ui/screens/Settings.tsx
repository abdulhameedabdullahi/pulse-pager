import { useState } from "react";
import { newRoomCode } from "../clock";
import { DEMO_ESCALATION_MS } from "../../domain/escalation";
import { PHRASES, PLAIN_WARNING } from "../copy";
import { useEscalation } from "../escalation";
import { useRelay } from "../relayConfig";
import { Switch } from "../components/Switch";
import { getSoundPreference, setSoundPreference } from "../sound";
import { useSnapshot, useStore } from "../useStore";

export const SIMULATION_NOTE =
  "This demo link works between tabs on one device. It is a simulation, not a real network.";

export { PLAIN_WARNING };
export const RELAY_NOTE = "Alerts go through the relay when you have a connection.";

export function Settings() {
  const relay = useRelay();
  const [code, setCode] = useState(() => relay?.getRoom() ?? "");
  const [saved, setSaved] = useState(() => relay?.getRoom() ?? "");
  const [message, setMessage] = useState("");
  const store = useStore();
  const { state } = useSnapshot();
  const [sound, setSound] = useState(getSoundPreference);
  const { fast, setFast } = useEscalation();
  if (!state) return null;

  const changeSound = (on: boolean) => {
    setSoundPreference(on);
    setSound(on);
  };

  const save = async () => {
    if (!relay) return;
    const result = await relay.saveRoom(code);
    setMessage(result.message);
    setSaved(relay.getRoom());
  };

  return (
    <section className="settings">
      <h1 className="visually-hidden">Settings</h1>
      <p className="settings__device">
        <span className="text-muted">Device name: </span>
        <strong>{state.device}</strong>
      </p>
      <Switch
        label="Airplane mode"
        checked={!state.online}
        onChange={(on) => store.setAirplane(on)}
      />
      <Switch label="Sound" checked={sound} onChange={changeSound} />
      <Switch label={PHRASES.fastLabel} checked={fast} onChange={setFast} />
      {fast && (
        <p className="settings__note text-muted">
          {`Demo mode: alerts escalate after ${DEMO_ESCALATION_MS / 1000} seconds.`}
        </p>
      )}
      {relay && (
        <div className="settings__room">
          <label htmlFor="room-code">Room code</label>
          <input
            id="room-code"
            type="text"
            value={code}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value)}
          />
          <div className="settings__room-buttons">
            <button type="button" onClick={() => setCode(newRoomCode())}>
              Generate
            </button>
            <button type="button" onClick={() => void save()}>
              Save
            </button>
          </div>
          <p role="status">{message}</p>
        </div>
      )}
      <p className="settings__note text-muted">{PLAIN_WARNING}</p>
      <p className="settings__note text-muted">{saved === "" ? SIMULATION_NOTE : RELAY_NOTE}</p>
    </section>
  );
}
