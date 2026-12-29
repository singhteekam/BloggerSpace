import axios, { AxiosError, type AxiosInstance } from "axios";
import { env } from "@/lib/env";
import { authStorage } from "@/lib/api/auth-storage";
import { sessionDecision } from "@/lib/auth/session-policy";
import { promptSignIn } from "@/lib/auth/sign-in-prompt";

declare module "axios" {
  interface AxiosRequestConfig {
    /** The page sends this on its own (not because somebody pressed something). */
    background?: boolean;
    /** The login this request was sent with. */
    sentToken?: string;
  }
}

function createApiClient(): AxiosInstance {
  const instance = axios.create({
    baseURL: env.NEXT_PUBLIC_BACKEND_URL,
    timeout: 30_000,
    withCredentials: false,
  });

  // NEW- Attach Bearer JWT token from localStorage on every request.
  // Server middlewares now verify this token and set req.query.userId from the payload.
  instance.interceptors.request.use((config) => {
    const token = authStorage.getToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
      config.sentToken = token;
    }
    return config;
  });

  instance.interceptors.response.use(
    (response) => response,
    (error: AxiosError<{ code?: string; message?: string }>) => {
      if (typeof window === "undefined") return Promise.reject(error);

      const status = error.response?.status;
      const reverify = status === 403 && error.response?.data?.code === "REVERIFICATION_REQUIRED";
      if (status !== 401 && !reverify) return Promise.reject(error);

      const what = sessionDecision({
        sentToken: error.config?.sentToken,
        currentToken: authStorage.getToken(),
        page: window.location.pathname,
        method: error.config?.method,
        background: error.config?.background,
      });
      if (what === "ignore") return Promise.reject(error);

      const msg = error.response?.data?.message ?? "";
      const isDeactivated = msg === "Account deactivated. Please contact support.";
      const email = reverify ? (authStorage.getUserCache<{ email?: string }>()?.email ?? "") : "";
      const reverifyPage = `/reverify${email ? `?email=${encodeURIComponent(email)}` : ""}`;

      if (what === "sign-in-page") {
        // 401 — rejected (expired or revoked). 403 — periodic re-verification is due.
        authStorage.clear();
        const loginBase = window.location.pathname.startsWith("/admin") ? "/admin/login" : "/login";
        window.location.href = reverify ? reverifyPage : isDeactivated ? `${loginBase}?reason=deactivated` : loginBase;
      } else if (reverify) {
        // The login is still good for reading. Member pages will ask for the check.
        if (what === "ask") promptSignIn("Please verify your account first.", reverifyPage);
      } else {
        // A public page stays where it is, as a guest.
        authStorage.endSession();
        if (what === "ask") promptSignIn(isDeactivated ? msg : "Your login has ended. Sign in, then try again.");
      }

      return Promise.reject(error);
    },
  );

  return instance;
}

export const api = createApiClient();
