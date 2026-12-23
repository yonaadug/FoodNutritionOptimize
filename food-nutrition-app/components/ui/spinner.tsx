import { LoaderCircleIcon } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * The spinner, for "Planning…", "Sending…", a row being added. 16px and the current text
 * colour by default (`className="size-6 text-primary"` for a bigger, green one).
 *
 * Usually the words next to it say what's happening, so it's hidden from screen readers.
 * On its own, give it a `label`: it becomes a role="status" with that name.
 */
function Spinner({ className, label }: { className?: string; label?: string }) {
  if (!label) return <LoaderCircleIcon aria-hidden="true" className={cn("size-4 shrink-0 animate-spin", className)} />
  return (
    <span role="status" aria-label={label} className={cn("inline-flex size-4 shrink-0", className)}>
      <LoaderCircleIcon aria-hidden="true" className="size-full animate-spin" />
    </span>
  )
}

export { Spinner }
