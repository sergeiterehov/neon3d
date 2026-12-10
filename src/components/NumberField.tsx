import { useState, type ReactNode } from 'react';
import { NumberInput } from '@mantine/core';

interface NumberFieldProps {
  label: ReactNode;
  /** Absent renders an empty field, e.g. when the value is inherited. */
  value?: number;
  onChange: (value: number) => void;
  /** Called when an optional field is cleared. */
  onClear?: () => void;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  suffix?: string;
  disabled?: boolean;
  description?: string;
}

const format = (value?: number) =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) : '';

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
  onClear,
  placeholder,
}: NumberFieldProps) {
  const [draft, setDraft] = useState(() => format(value));
  const [lastValue, setLastValue] = useState(value);
  const [focused, setFocused] = useState(false);
  if (!focused && value !== lastValue) {
    setLastValue(value);
    setDraft(format(value));
  }

  const commit = () => {
    const raw = String(draft).trim();
    if (raw === '') {
      if (value !== undefined) onClear?.();
      setDraft(format(value === undefined ? undefined : value));
      return;
    }
    const parsed = Number.parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(parsed)) {
      setDraft(format(value));
      return;
    }
    const next = Math.min(max, Math.max(min, parsed));
    setDraft(format(next));
    if (value === undefined || Math.abs(next - value) > 1e-9) onChange(next);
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
      placeholder={placeholder}
      disabled={disabled}
      clampBehavior="blur"
    />
  );
}
