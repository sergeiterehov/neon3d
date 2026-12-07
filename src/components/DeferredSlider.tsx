import { useState } from 'react';
import { Slider, type SliderProps } from '@mantine/core';

interface DeferredSliderProps
  extends Omit<SliderProps, 'value' | 'defaultValue' | 'onChange' | 'onChangeEnd'> {
  value: number;
  /** Called once on release, so dragging never triggers heavy rebuilds. */
  onCommit: (value: number) => void;
  onPreview?: (value: number | null) => void;
}

export function DeferredSlider({ value, onCommit, onPreview, ...props }: DeferredSliderProps) {
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? value;
  return (
    <Slider
      {...props}
      value={shown}
      onChange={(next) => {
        setDrag(next);
        onPreview?.(next);
      }}
      onChangeEnd={(next) => {
        setDrag(null);
        onPreview?.(null);
        onCommit(next);
      }}
    />
  );
}
