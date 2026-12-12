"use client";

import React from "react";
import { Check } from "lucide-react";
import {
  COURSE_COLOR_KEYS,
  COURSE_COLORS,
  CourseColorKey,
} from "@/lib/courseColors";

interface ColorSwatchPickerProps {
  value: CourseColorKey;
  onChange: (color: CourseColorKey) => void;
  label?: string;
}

/**
 * Tactile flat 8-hue subject color picker (excludes Amber & Red, reserved for Urgency/Danger).
 */
export function ColorSwatchPicker({
  value,
  onChange,
  label,
}: ColorSwatchPickerProps) {
  return (
    <div className="space-y-2">
      {label && (
        <p className="font-mono text-[10px] font-bold tracking-widest text-ink-secondary uppercase">
          {label}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {COURSE_COLOR_KEYS.map((key) => {
          const token = COURSE_COLORS[key];
          const selected = value === key;
          return (
            <button
              key={key}
              type="button"
              title={token.label}
              aria-label={`Set subject color to ${token.label}`}
              aria-pressed={selected}
              onClick={() => onChange(key)}
              style={{ backgroundColor: token.dot }}
              className={`pressable inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-on-brand ${
                selected ? "ring-2 ring-ink ring-offset-2" : "opacity-85 hover:opacity-100"
              }`}
            >
              {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
