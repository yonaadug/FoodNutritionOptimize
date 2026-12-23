import * as React from "react"
import { cn } from "@/lib/utils"

export type MeterTone = "default" | "met" | "low" | "high" | "uncertain" | "neutral"

const FILL: Record<MeterTone, string> = {
  default: "bg-meter",
  met: "bg-success",
  low: "bg-warning",
  high: "bg-danger",
  /** Might be over or under: warning stripes, since it isn't known. */
  uncertain:
    "bg-[repeating-linear-gradient(-45deg,var(--warning)_0_6px,color-mix(in_srgb,var(--warning)_55%,transparent)_6px_12px)]",
  /** A quieter bar (fixed amounts, things the person chose rather than the planner). */
  neutral: "bg-subtle-foreground",
}

const clamp = (n: number) => Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0))

/**
 * A horizontal bar for a share of something (% Daily Value, progress to a goal). `value`
 * is the bar's percentage; anything over 100 shows a full bar.
 *
 * By default the bar is decoration (hidden from screen readers), so the number it shows
 * must also be in the text next to it. Give it a `label` and it becomes a real
 * `role="meter"` instead, read out with `label` and `now`/`min`/`max` (default: `value`
 * out of 0-100) or `valueText`.
 *
 * `marker` draws a thin tick at that percentage (a goal's minimum on a min-max range).
 *
 *   <Meter value={pct} />
 *   <Meter value={pct} tone="uncertain" marker={minPct} label="Fiber" now={12} max={30} valueText="12 g, goal 25-30 g" />
 */
function Meter({
  value,
  tone = "default",
  marker,
  label,
  now,
  min = 0,
  max = 100,
  valueText,
  className,
  ...props
}: Omit<React.ComponentProps<"span">, "role"> & {
  value: number
  tone?: MeterTone
  marker?: number
  /** Makes the bar a role="meter" with this accessible name. */
  label?: string
  now?: number
  min?: number
  max?: number
  valueText?: string
}) {
  const a11y = label
    ? {
        role: "meter" as const,
        "aria-label": label,
        "aria-valuenow": now ?? clamp(value),
        "aria-valuemin": min,
        "aria-valuemax": max,
        "aria-valuetext": valueText,
      }
    : { "aria-hidden": true as const }
  return (
    <span
      data-slot="meter"
      data-tone={tone}
      className={cn("relative block h-2.5 w-full", className)}
      {...a11y}
      {...props}
    >
      <span className="block h-full w-full overflow-hidden rounded-full bg-meter-track">
        <span className={cn("block h-full rounded-full", FILL[tone])} style={{ width: `${clamp(value)}%` }} />
      </span>
      {marker !== undefined && (
        <span
          aria-hidden="true"
          className="absolute -top-0.5 -bottom-0.5 w-0.5 -translate-x-1/2 rounded-full bg-muted-foreground/80"
          style={{ left: `${clamp(marker)}%` }}
        />
      )}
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
