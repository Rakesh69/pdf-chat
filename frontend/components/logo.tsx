import { FileText, Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"

export function Logo({ className, showText = true }: { className?: string; showText?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="relative flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <FileText className="size-5" />
        <Sparkles className="absolute -top-1 -right-1 size-3.5 fill-amber-300 text-amber-300" />
      </div>
      {showText && <span className="text-lg font-semibold tracking-tight">PDF Chat</span>}
    </div>
  )
}
