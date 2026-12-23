import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/**
 * Pill buttons (Vine theme). For a link that looks like a button, wrap IntentLink:
 *   <Button asChild variant="outline"><IntentLink href="/plan">Plan a day</IntentLink></Button>
 * (never next/link: lib/link-intent.test.ts). Every size is a 44px touch target: `sm` and
 * `icon-sm` look 36px and reach 44px with an invisible hit area, so leave 4px around them.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full border-[1.5px] border-transparent font-bold whitespace-nowrap no-underline transition-[color,background-color,border-color,box-shadow,transform] duration-150 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px disabled:pointer-events-none disabled:opacity-55 aria-disabled:pointer-events-none aria-disabled:opacity-55 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        /** The main action: solid green. */
        default: "bg-primary text-primary-foreground hover:bg-primary-hover",
        /** Outlined in green on the card colour ("Sign in", "9 types"). */
        outline:
          "border-primary bg-card text-primary-soft-foreground hover:bg-primary-soft",
        /** Soft green fill, no border. */
        soft: "bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft/70 hover:border-primary/30",
        /** Neutral chip fill. */
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/70 hover:border-input",
        /** No fill until hovered. */
        ghost:
          "font-semibold text-foreground hover:bg-primary-soft hover:text-primary-soft-foreground",
        /** Red, for removing or cancelling something that matters. */
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:ring-destructive",
        /** Looks like a text link; keeps the button's size so it's still easy to hit. */
        link: "rounded-md px-1 font-semibold text-primary underline-offset-4 hover:text-primary-hover hover:underline",
      },
      size: {
        default: "h-11 px-5 text-[15px] has-[>svg]:px-4",
        sm: "h-9 gap-1.5 px-3.5 text-sm has-[>svg]:px-3 relative after:absolute after:inset-x-0 after:-inset-y-1",
        lg: "h-14 px-7 text-[17px] has-[>svg]:px-6",
        icon: "size-11",
        "icon-sm": "size-9 relative after:absolute after:-inset-1",
        "icon-lg": "size-14",
      },
    },
    compoundVariants: [
      { variant: "link", size: ["default", "sm", "lg"], className: "px-1 has-[>svg]:px-1" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
