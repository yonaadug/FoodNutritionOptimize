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
 */
function UpgradeCard({
  eyebrow = "NutritionDictionary Plus",
  title,
  description,
  features,
  action,
  note,
  headingLevel = 2,
  className,
  ...props
}: Omit<React.ComponentProps<"section">, "title"> & {
  eyebrow?: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  features?: React.ReactNode[]
  action?: React.ReactNode
  /** Small print under the actions (price, trial, "cancel any time"). */
  note?: React.ReactNode
  headingLevel?: 2 | 3
}) {
  const Heading = `h${headingLevel}` as "h2" | "h3"
  return (
    <section
      data-slot="upgrade-card"
      className={cn("flex flex-col gap-4 rounded-2xl border border-primary/30 bg-card p-6 shadow-card md:p-7", className)}
      {...props}
    >
      <p className="text-[13px] font-bold tracking-[0.12em] text-eyebrow uppercase">{eyebrow}</p>
      <Heading className="font-heading text-2xl font-semibold md:text-[1.75rem]">{title}</Heading>
      {description && <p className="max-w-[36rem] text-muted-foreground">{description}</p>}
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
      {action && <div className="mt-1 flex flex-wrap items-center gap-3">{action}</div>}
      {note && <p className="text-sm text-subtle-foreground">{note}</p>}
    </section>
  )
}

export { UpgradeCard }
