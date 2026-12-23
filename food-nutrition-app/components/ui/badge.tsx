import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/**
 * Chips (Vine theme): small pills for a food's category, its data source, a status.
 *   default    soft green, bold ("USDA Foundation")
 *   secondary  the neutral chip ("Finfish and shellfish")
 *   outline    a bordered chip
 *   solid      filled green
 *   success / warning / destructive  soft status colours
 * For a chip someone can press (a filter, a recent search), use <Chip> (components/ui/chip.tsx).
 */
const badgeVariants = cva(
  "inline-flex w-fit max-w-full shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2.5 py-0.5 text-[13px] leading-5 whitespace-nowrap text-ellipsis no-underline transition-[color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&>svg]:pointer-events-none [&>svg]:size-3.5",
  {
    variants: {
      variant: {
        default: "bg-primary-soft font-bold text-primary-soft-foreground [a&]:hover:border-primary/40",
        secondary: "bg-chip font-semibold text-chip-foreground [a&]:hover:border-input",
        outline: "border-input font-semibold text-foreground [a&]:hover:bg-primary-soft",
        solid: "bg-primary font-bold text-primary-foreground [a&]:hover:bg-primary-hover",
        success: "bg-success-soft font-bold text-success",
        warning: "bg-warning-soft font-bold text-warning",
        destructive: "bg-danger-soft font-bold text-danger",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
