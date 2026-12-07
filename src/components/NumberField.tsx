import { useState, type ReactNode } from 'react';
import { NumberInput } from '@mantine/core';

interface NumberFieldProps {
  label: ReactNode;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  suffix?: string;
  disabled?: boolean;
  description?: string;
}

const format = (value: number) => (Number.isFinite(value) ? String(value) : '');

/**
 * Numeric field that only pushes the value on Enter or blur, so a half-typed
 * number never triggers a rebuild.
 */
export function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max = 100000,
  step = 1,
  precision = 2,
  suffix,
  disabled,
  description,
}: NumberFieldProps) {
  const [draft, setDraft] = useState(() => format(value));
  const [lastValue, setLastValue] = useState(value);
  const [focused, setFocused] = useState(false);
  if (!focused && value !== lastValue) {
    setLastValue(value);
    setDraft(format(value));
  }

  const commit = () => {
    const parsed = Number.parseFloat(String(draft).replace(',', '.'));
    if (!Number.isFinite(parsed)) {
      setDraft(format(value));
      return;
    }
    const next = Math.min(max, Math.max(min, parsed));
    setDraft(format(next));
    if (Math.abs(next - value) > 1e-9) onChange(next);
  };

  return (
    <NumberInput
      size="xs"
      label={label}
      description={description}
      value={draft}
      onChange={(next) => setDraft(next === '' ? '' : String(next))}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          setDraft(format(value));
          event.currentTarget.blur();
        }
      }}
      min={min}
      max={max}
      step={step}
      decimalScale={precision}
      allowDecimal={precision > 0}
      suffix={suffix}
      disabled={disabled}
      clampBehavior="blur"
    />
  );
}
