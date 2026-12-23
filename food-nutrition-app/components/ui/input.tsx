import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * Text inputs (Vine theme): 12px corners, 44px tall, a 1.5px border, 16px text (so iOS
 * doesn't zoom). The big search box is the same input with
 * `className="h-14 rounded-full px-5 text-lg"`. Always pair it with a <Label> (or an
 * aria-label when the label is visually obvious, like a search box with a Search button).
 */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-md border-[1.5px] border-input bg-card px-3.5 py-2 text-base text-foreground transition-[color,border-color,box-shadow] outline-none selection:bg-primary-soft selection:text-primary-soft-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-semibold file:text-foreground placeholder:text-subtle-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-55",
        "hover:border-subtle-foreground/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/25",
        "[&::-webkit-search-cancel-button]:appearance-none",
        className
      )}
      {...props}
    />
  )
}

export { Input }
