"use client";
import { afterAuth } from "@/lib/auth/invitation";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import axios from "axios";
import { PageLoader } from "@/components/ui/spinner";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import { env } from "@/lib/env";
import type { AuthUser } from "@/lib/api/auth";

export default function AuthSuccessPage() {
  const router = useRouter();
  const { login } = useAuth();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");

    if (!token) {
      toast.error("OAuth sign-in failed. Please try again.");
      router.replace("/login");
      return;
    }

    axios
      .get<AuthUser>(`${env.NEXT_PUBLIC_BACKEND_URL}/api/users/userinfo`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        login(token, res.data);
        toast.success("Signed in successfully!");
        router.replace(afterAuth());
      })
      .catch(() => {
        toast.error("Could not complete sign-in. Please try again.");
        router.replace("/login");
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="flex min-h-[calc(100dvh-4rem)] items-center justify-center">
      <PageLoader label="Completing sign-in…" />
    </main>
  );
}
