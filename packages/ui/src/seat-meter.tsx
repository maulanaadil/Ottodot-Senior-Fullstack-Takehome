import { cn } from "./cn";

/** Visualizes "N of M seats taken" as a row of dots. */
export function SeatMeter({
  taken,
  capacity,
}: {
  taken: number;
  capacity: number;
}) {
  const seatsLeft = Math.max(0, capacity - taken);
  return (
    <span
      className="inline-flex items-center gap-1.5"
      role="img"
      aria-label={`${seatsLeft} of ${capacity} seats left`}
    >
      {Array.from({ length: capacity }, (_, i) => (
        <span
          key={i}
          aria-hidden
          className={cn(
            "size-2.5 rounded-full",
            i < taken
              ? "bg-indigo-600 dark:bg-indigo-400"
              : "border-[1.5px] border-zinc-300 dark:border-zinc-600",
          )}
        />
      ))}
      <span className="ml-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
        {seatsLeft === 0
          ? "Full"
          : `${seatsLeft} seat${seatsLeft === 1 ? "" : "s"} left`}
      </span>
    </span>
  );
}
