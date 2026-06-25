"use client";

import React from "react";
import Button from "./Button";

interface TimeRangeSelectorProps {
  activeRange: string;
  onRangeChange: (range: string) => void;
  disabled?: boolean;
}

const TimeRangeSelector = ({
  activeRange,
  onRangeChange,
  disabled = false,
}: TimeRangeSelectorProps) => {
  const handle = (range: string) => () => {
    if (disabled || range === activeRange) return;
    onRangeChange(range);
  };
  return (
    <div
      className={`flex items-center gap-2 ${disabled ? "opacity-60 pointer-events-none" : ""}`}
      aria-busy={disabled}
    >
      <Button active={activeRange === "1d"} onClick={handle("1d")} disabled={disabled}>
        1d
      </Button>
      <Button active={activeRange === "7d"} onClick={handle("7d")} disabled={disabled}>
        7d
      </Button>
      <Button
        active={activeRange === "30d"}
        onClick={handle("30d")}
        disabled={disabled}
      >
        30d
      </Button>
    </div>
  );
};

export default TimeRangeSelector;
