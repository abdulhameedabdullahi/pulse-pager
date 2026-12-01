import { useState } from "react";
import { Switch } from "../components/Switch";
import { getSoundPreference, setSoundPreference } from "../sound";
import { useSnapshot, useStore } from "../useStore";

export const SIMULATION_NOTE =
  "This demo link works between tabs on one device. It is a simulation, not a real network.";

export function Settings() {
  const store = useStore();
  const { state } = useSnapshot();
  const [sound, setSound] = useState(getSoundPreference);
  if (!state) return null;

  const changeSound = (on: boolean) => {
    setSoundPreference(on);
    setSound(on);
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
      <p className="settings__note text-muted">{SIMULATION_NOTE}</p>
    </section>
  );
}
