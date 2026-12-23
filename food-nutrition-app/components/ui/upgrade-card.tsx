import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * The card that offers NutritionDictionary Plus where a Plus feature would be (the week
 * planner, recipe photos, the plan's contaminant check). Presentational only: whether to
 * show it, and the buttons' actions, stay with components/billing (PlusGate, PlusActions).
 *
 *   <UpgradeCard title="Plan a whole week" description="..."
 *       features={["Seven days that meet your goals", "A grocery list"]}
 *       action={<PlusActions ... />} />
 *
 * `variant="compact"` is the small version that sits inside another card, in place of the
 * controls it stands for (a dashed soft panel, no eyebrow). Its title is a bold line, not a
 * heading, unless you pass `headingLevel`; `icon` goes before it.
 *
 *   <UpgradeCard variant="compact" icon={<Icon name="sparkle" />} title="Photo reading is part of Plus"
 *       description="..." action={<Button asChild>...</Button>} note="You can still paste the recipe as text, free." />
 */
function UpgradeCard({
  variant = "default",
  eyebrow = "NutritionDictionary Plus",
  icon,
  title,
  description,
  features,
  action,
  note,
  headingLevel,
  className,
  ...props
}: Omit<React.ComponentProps<"section">, "title"> & {
  variant?: "default" | "compact"
  /** Default variant only. */
  eyebrow?: React.ReactNode
  icon?: React.ReactNode
  title?: React.ReactNode
  description?: React.ReactNode
  features?: React.ReactNode[]
  action?: React.ReactNode
  /** Small print under the actions (price, trial, "cancel any time", "paste is free"). */
  note?: React.ReactNode
  /** The title's heading level. Default: h2 for the default variant, no heading for compact. 1 when the card is the whole page (a locked Plus page). */
  headingLevel?: 1 | 2 | 3 | 4
}) {
  const compact = variant === "compact"
  const level = headingLevel ?? (compact ? undefined : 2)
  const Title = (level ? `h${level}` : "p") as "h1" | "h2" | "h3" | "h4" | "p"
  const Root = (compact ? "div" : "section") as "section"
  return (
    <Root
      data-slot="upgrade-card"
      data-variant={variant}
      className={cn(
        compact
          ? "flex w-full flex-col gap-2 rounded-lg border border-dashed border-primary/35 bg-surface-2 p-4"
          : "flex flex-col gap-4 rounded-2xl border border-primary/30 bg-card p-6 shadow-card md:p-7",
        className
      )}
      {...props}
    >
      {!compact && eyebrow && <p className="text-[13px] font-bold tracking-[0.12em] text-eyebrow uppercase">{eyebrow}</p>}
      {title && (
        <Title
          className={cn(
            "flex items-center gap-2 [&>svg]:flex-none [&>svg]:text-primary",
            compact ? "font-sans text-base font-bold text-foreground" : "font-heading text-2xl font-semibold tracking-normal md:text-[1.75rem]"
          )}
        >
          {icon}
          {title}
        </Title>
      )}
      {description && <p className={cn("text-muted-foreground", compact ? "text-[15px]" : "max-w-[36rem]")}>{description}</p>}
      {features && features.length > 0 && (
        <ul className="flex flex-col gap-2">
          {features.map((f, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-1 size-4 flex-none text-primary">
                <path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>{f}</span>
            </li>
          ))}
        </ul>
      )}
      {action && <div className={cn("flex flex-wrap items-center", compact ? "mt-1 gap-2.5" : "mt-1 gap-3")}>{action}</div>}
      {note && <p className={cn(compact ? "text-[13px]" : "text-sm", "text-subtle-foreground")}>{note}</p>}
    </Root>
  )
}

export { UpgradeCard }
