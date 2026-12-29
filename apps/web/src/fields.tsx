import type { Palette } from '@bms/shared';
import { useId } from 'react';

/** "aimed-shot" becomes "Aimed shot". */
export const readable = (id: string) =>
  (id.charAt(0).toUpperCase() + id.slice(1)).replaceAll('-', ' ');

interface TextFieldProps {
  label: string;
  value: string;
  max: number;
  onChange: (value: string) => void;
}

export function TextField({ label, value, max, onChange }: TextFieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        required
        maxLength={max}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

interface SelectFieldProps<T extends string> {
  label: string;
  value: T;
  options: readonly T[];
  labels?: Readonly<Record<T, string>>;
  onChange: (value: T) => void;
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  labels,
  onChange,
}: SelectFieldProps<T>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels?.[option] ?? readable(option)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ColorFields(props: { palette: Palette; onChange: (palette: Palette) => void }) {
  const { palette, onChange } = props;
  return (
    <fieldset>
      <legend>Colors</legend>
      {(['primary', 'secondary', 'accent'] as const).map((name) => (
        <label key={name} className="color">
          <input
            type="color"
            value={palette[name]}
            onChange={(event) => onChange({ ...palette, [name]: event.target.value })}
          />
          {readable(name)}
        </label>
      ))}
    </fieldset>
  );
}
