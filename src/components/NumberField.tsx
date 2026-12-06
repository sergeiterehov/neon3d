import { NumberInput } from '@mantine/core';

interface NumberFieldProps {
  label: string;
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
  return (
    <NumberInput
      size="xs"
      label={label}
      description={description}
      value={Number.isFinite(value) ? value : ''}
      onChange={(next) => {
        const parsed = typeof next === 'number' ? next : Number.parseFloat(String(next));
        if (!Number.isFinite(parsed)) return;
        onChange(Math.min(max, Math.max(min, parsed)));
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
