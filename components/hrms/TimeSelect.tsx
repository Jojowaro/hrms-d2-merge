"use client";

import Select from "@/components/ui/Select";

// BUG-D3-036: hour and minute pickers for the ticket due date. They use the
// design-system dropdown, whose list keeps a fixed height with its own scroll,
// instead of a native <select> whose OS-drawn list fills the screen on Windows.
export default function TimeSelect({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = "--",
  disabled = false,
}: {
  value: string;
  options: readonly string[];
  onChange: (next: string) => void;
  ariaLabel: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select
      size="sm"
      align="center"
      fullWidth={false}
      className="w-[4.75rem] shrink-0"
      ariaLabel={ariaLabel}
      disabled={disabled}
      value={value}
      onChange={onChange}
      options={[{ value: "", label: placeholder }, ...options.map((option) => ({ value: option, label: option }))]}
    />
  );
}
