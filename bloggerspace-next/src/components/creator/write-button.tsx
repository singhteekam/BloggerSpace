"use client";

import { ArrowRight } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import Link from "@/components/ui/link";
import { useAuth } from "@/contexts/auth-context";
import { hasStarted } from "./invite-state";

const never = () => () => {};

/** "Start Writing", or "Continue Writing" for a member who has used the editor in this browser. */
export function WriteButton({ from, size = "default", className }: { /** Counted as the campaign of the next page. */ from?: string; size?: "default" | "sm" | "lg"; className?: string }) {
  const { user } = useAuth();
  const started = useSyncExternalStore(never, hasStarted, () => false);
  const going = Boolean(user) && (started || (user?.gems ?? 0) > 0);
  return (
    <Button asChild size={size} className={className}>
      <Link href={going ? "/bloggerspace/myblogs" : `${user ? "/bloggerspace/newblog" : "/signup"}${from ? `?from=${from}` : ""}`}>
        {going ? "Continue Writing" : "Start Writing"}<ArrowRight className="size-4" />
      </Link>
    </Button>
  );
}
