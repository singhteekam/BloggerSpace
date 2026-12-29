"use client";

import Link from "@/components/ui/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";

interface AuthCtaButtonProps {
  label: string;
  size?: "sm" | "lg" | "default";
  variant?: "default" | "outline" | "ghost";
  className?: string;
  arrowClassName?: string;
  arrow?: boolean;
}

export function AuthCtaButton({
  label,
  size = "default",
  variant = "default",
  className,
  arrowClassName,
  arrow = true,
}: AuthCtaButtonProps) {
  const { user } = useAuth();
  const href = user ? "/bloggerspace/newblog" : "/signup";

  return (
    <Button asChild size={size} variant={variant} className={className}>
      <Link href={href}>
        {label}
        {arrow && <ArrowRight className={arrowClassName ?? "size-4"} />}
      </Link>
    </Button>
  );
}
