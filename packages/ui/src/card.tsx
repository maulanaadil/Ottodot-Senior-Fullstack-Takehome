import type { ComponentProps } from "react";

import { cn } from "./cn";

export type CardProps = ComponentProps<"div"> & {
  /** Renders a highlighted border, e.g. for the selected item in a list. */
  selected?: boolean;
};

export function Card({ selected = false, className, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-xl border bg-white p-5 dark:bg-zinc-900",
        selected
          ? "border-indigo-500 ring-1 ring-indigo-500 dark:border-indigo-400 dark:ring-indigo-400"
          : "border-zinc-200 dark:border-zinc-800",
        className,
      )}
      {...props}
    />
  );
}
