"use client";
import {
  AdaptiveStepper,
  AdaptiveStepperDecrement,
  AdaptiveStepperIncrement,
  AdaptiveStepperValue,
} from "./motion/adaptive-stepper";

/** beUI Adaptive Stepper: the value rolls between steps and the controls adapt at min/max without shifting layout. */
export function NumberStepper({ value, min, max, onChange, label }: {
  value: number; min: number; max: number; onChange: (n: number) => void; label: string;
}) {
  return (
    <AdaptiveStepper value={value} onValueChange={onChange} min={min} max={max} aria-label={label}
                     className="mx-1 align-middle normal-case">
      <AdaptiveStepperDecrement aria-label={`fewer ${label}`} />
      <AdaptiveStepperValue className="font-display text-2xl text-accent" />
      <AdaptiveStepperIncrement aria-label={`more ${label}`} />
    </AdaptiveStepper>
  );
}
