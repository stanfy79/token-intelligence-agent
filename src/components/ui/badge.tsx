import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold tracking-tight transition-colors duration-200 tabular-nums whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "border-up/30 bg-up/12 text-up",
        secondary: "border-line bg-panel-2/80 text-muted",
        destructive: "border-down/30 bg-down/12 text-down",
        warning: "border-warn/35 bg-warn/12 text-warn",
        info: "border-info/30 bg-info/12 text-info",
        outline: "border-line-2 bg-panel/60 text-ink",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
