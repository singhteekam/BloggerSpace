import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-[background-color,border-color,color,opacity] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*=size-])]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary/88",
        accent:
          "bg-accent text-accent-foreground hover:bg-accent/88",
        secondary:
          "bg-muted text-foreground hover:bg-muted/80",
        outline:
          "text-foreground btn-gradient-border",
        ghost:
          "text-foreground hover:bg-muted",
        link:
          "text-primary underline-offset-4 hover:underline",
        destructive:
          "bg-destructive text-destructive-foreground hover:opacity-90",
      },
      size: {
        sm: "h-9 px-4 text-[0.8125rem]",
        default: "h-11 px-5",
        lg: "h-12 px-7 text-base",
        icon: "h-10 w-10 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** The action is running: the button is off and says `busyLabel`. */
  busy?: boolean;
  /** Its room is kept from the start, so the button does not change size. Give it together with `busy`. */
  busyLabel?: string;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, busy = false, busyLabel, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }), busy && "disabled:opacity-75")}
        disabled={disabled || busy || undefined}
        aria-busy={busy || undefined}
        {...props}
      >
        {busyLabel === undefined ? children : (
          // Both faces share one cell; the wider one sets the size.
          <span className="grid justify-items-center gap-[inherit]">
            <span className={cn("col-start-1 row-start-1 inline-flex items-center gap-[inherit]", busy && "invisible")}>{children}</span>
            <span aria-hidden={!busy} className={cn("col-start-1 row-start-1 inline-flex items-center gap-2", !busy && "invisible")}>
              {busy ? <Spinner /> : <span className="size-4" />}
              {busyLabel}
            </span>
          </span>
        )}
      </Comp>
    );
  },
);
Button.displayName = "Button";

export { buttonVariants };
