import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * What a list says when there's nothing in it ("No foods match", "No plans yet"). Says what
 * happened and what to do next; the action is optional.
 *
 *   <EmptyState icon={<SearchIcon />} title="No foods match “quinoaa”"
 *       description="Check the spelling, or try a shorter name."
 *       action={<Button variant="outline" onClick={clear}>Clear the search</Button>} />
 *
 * `headingLevel` keeps the page's heading outline right (default h2).
 */
function EmptyState({
  icon,
  title,
  description,
  action,
  headingLevel = 2,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> & {
  icon?: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  headingLevel?: 2 | 3 | 4
}) {
  const Heading = `h${headingLevel}` as "h2" | "h3" | "h4"
  return (
    <div
      data-slot="empty-state"
      className={cn("flex flex-col items-center gap-2 px-4 py-10 text-center", className)}
      {...props}
    >
      {icon && (
        <span aria-hidden="true" className="mb-2 grid size-12 place-items-center rounded-full bg-primary-soft text-primary-soft-foreground [&_svg]:size-5">
          {icon}
        </span>
      )}
      <Heading className="font-heading text-xl font-semibold">{title}</Heading>
      {description && <p className="max-w-[28rem] text-[15px] text-muted-foreground">{description}</p>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

export { EmptyState }
