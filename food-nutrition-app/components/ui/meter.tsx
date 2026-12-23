import * as React from "react"
import { cn } from "@/lib/utils"

export type MeterTone = "default" | "met" | "low" | "high"

const FILL: Record<MeterTone, string> = {
  default: "bg-meter",
  met: "bg-success",
  low: "bg-warning",
  high: "bg-danger",
}

/**
 * A horizontal bar for a share of something (% Daily Value, progress to a goal). The bar
 * is decoration: the number it shows must also be in the text next to it, so it's hidden
 * from screen readers. `value` is a percentage; anything over 100 shows a full bar.
 */
function Meter({
  value,
  tone = "default",
  className,
  ...props
}: React.ComponentProps<"span"> & { value: number; tone?: MeterTone }) {
  const width = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  return (
    <span
      data-slot="meter"
      aria-hidden="true"
      className={cn("block h-2.5 w-full overflow-hidden rounded-full bg-meter-track", className)}
      {...props}
    >
      <span className={cn("block h-full rounded-full", FILL[tone])} style={{ width: `${width}%` }} />
    </span>
  )
}

/**
 * One row of a nutrient list, as on the food page: name, bar, amount, % DV. On phones the
 * bar moves under the name so the numbers keep their room. Rows go in a
 * `<div className="flex flex-col gap-3.5">` (or a list).
 */
function MeterRow({
  name,
  amount,
  percent,
  value,
  tone,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  name: React.ReactNode
  amount: React.ReactNode
  /** The % DV text ("46%"); leave out when there's no daily value. */
  percent?: React.ReactNode
  /** The bar's percentage. */
  value: number
  tone?: MeterTone
}) {
  return (
    <div
      data-slot="meter-row"
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto_3rem] items-center gap-x-3.5 gap-y-1.5 sm:grid-cols-[minmax(7.5rem,11.25rem)_minmax(0,1fr)_4rem_3rem]",
        className
      )}
      {...props}
    >
      <span className="min-w-0 font-bold">{name}</span>
      <Meter value={value} tone={tone} className="col-span-3 row-start-2 sm:col-span-1 sm:row-start-auto" />
      <span className="text-right tabular-nums">{amount}</span>
      <span className="text-right text-muted-foreground tabular-nums">{percent}</span>
    </div>
  )
}

export { Meter, MeterRow }
