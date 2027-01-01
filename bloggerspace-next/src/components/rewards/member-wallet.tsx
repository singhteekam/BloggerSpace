"use client";

import { useAuth } from "@/contexts/auth-context";
import { RewardWallet } from "./reward-wallet";

/** The wallet on the public rewards page; visitors and admins have none. */
export function MemberWallet({ className }: { className?: string }) {
  const { user } = useAuth();
  return user && user.role !== "Admin" ? <RewardWallet className={className} /> : null;
}
