// URL fragments stay out of HTTP requests. The server always checks eligibility on acceptance.
const key = "bs:invite";
export const validInvite = (s: string) => /^(?:[a-f0-9]{24}|[a-z0-9]{1,18}-[a-z0-9]{6})$/.test(s);
export function pendingInvite() {
  try {
    const code = sessionStorage.getItem(key) || "";
    return validInvite(code) ? code : "";
  } catch {
    return "";
  }
}
export function rememberInvite(code: string) {
  try {
    if (validInvite(code)) sessionStorage.setItem(key, code);
    else sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
export function afterAuth(fallback = "/") {
  return pendingInvite() ? "/gems#refer" : fallback;
}
