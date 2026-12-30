"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/contexts/auth-context";
import { SESSION_ENDED } from "@/lib/api/auth-storage";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 3 * 60 * 1000,
        gcTime: 10 * 60 * 1000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);

  // Nothing fetched for the member stays behind when the login runs out.
  useEffect(() => {
    const forget = () => client.removeQueries();
    window.addEventListener(SESSION_ENDED, forget);
    return () => window.removeEventListener(SESSION_ENDED, forget);
  }, [client]);

  // Nor after signing out, or when somebody else signs in on this device.
  const { user } = useAuth();
  const lastMember = useRef(user?._id);
  useEffect(() => {
    if (lastMember.current && lastMember.current !== user?._id) client.removeQueries();
    lastMember.current = user?._id;
  }, [user?._id, client]);

  return (
    <QueryClientProvider client={client}>
      {children}
      {process.env.NODE_ENV === "development" ? (
        <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-left" />
      ) : null}
    </QueryClientProvider>
  );
}
