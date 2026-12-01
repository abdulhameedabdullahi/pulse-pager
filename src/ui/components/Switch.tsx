export interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

/** A button that works as an on/off switch, with a visible text label. */
export function Switch({ label, checked, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="switch"
      onClick={() => onChange(!checked)}
    >
      <span className="switch__label">{label}</span>
      <span className="switch__state">{checked ? "On" : "Off"}</span>
    </button>
  );
}
