"use client";
import { Slot } from "radix-ui";
import { cva } from "class-variance-authority";
import { Layers3 } from "lucide-react";
import { twMerge } from "tailwind-merge";
import { clsx } from "clsx";
// Adapted from shadcn/ui Button (MIT)
const variants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50",
  {
    variants: {
      variant: { default: "primary", outline: "outline-btn", ghost: "ghost" },
    },
    defaultVariants: { variant: "default" },
  },
);
export function Button({
  variant,
  asChild = false,
  className,
  ...props
}: React.ComponentProps<"button"> & {
  variant?: "default" | "outline" | "ghost";
  asChild?: boolean;
}) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={twMerge(clsx(variants({ variant }), className))}
      {...props}
    />
  );
}
export function Brand() {
  return (
    <div className="brand">
      <span>
        <Layers3 size={21} />
      </span>
      KaitoCDN
    </div>
  );
}
