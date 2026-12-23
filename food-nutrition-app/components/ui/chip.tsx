import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/**
 * A chip someone can press: a filter, a suggestion, a recent search, a link to a category.
 * (For a label that does nothing, use <Badge>.) 40px tall, with an invisible hit area that
 * reaches 48px, so a row of them with `gap-2` meets the 44px touch-target rule.
 * Toggle chips set aria-pressed; the pressed look follows it.
 *
 *   <Chip aria-pressed={on} onClick={toggle}>Vegetables</Chip>
 *   <Chip asChild><IntentLink href="/food/category/...">Vegetables</IntentLink></Chip>
 */
const chipVariants = cva(
  "relative inline-flex h-10 max-w-full shrink-0 items-center justify-center gap-1.5 rounded-full border-[1.5px] px-4 text-[15px] font-semibold whitespace-nowrap no-underline transition-[color,background-color,border-color] outline-none after:absolute after:inset-x-0 after:-inset-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-55 aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:font-bold aria-pressed:text-primary-soft-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        /** Bordered, on the card colour. */
        outline: "border-border bg-card text-foreground hover:border-primary hover:text-primary-soft-foreground",
        /** The neutral chip fill. */
        neutral: "border-transparent bg-chip text-chip-foreground hover:border-input",
        /** Soft green. */
        soft: "border-transparent bg-primary-soft text-primary-soft-foreground hover:border-primary/40",
      },
      size: {
        default: "",
        sm: "h-8 px-3 text-sm after:-inset-y-2",
      },
    },
    defaultVariants: { variant: "outline", size: "default" },
  }
)

function Chip({
  className,
  variant,
  size,
  asChild = false,
  type,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof chipVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button"
  return (
    <Comp
      data-slot="chip"
      type={asChild ? undefined : (type ?? "button")}
      className={cn(chipVariants({ variant, size }), className)}
      {...props}
    />
  )
}

export { Chip, chipVariants }
