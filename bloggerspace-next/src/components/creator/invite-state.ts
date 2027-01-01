// What this browser remembers about the invitation to write. Nothing here is sent anywhere.
const KEY = "bs.invite";
const SESSION = "bs.invite.shown";
const DAY = 86_400_000;
type State = { until?: number; started?: boolean };

function read(): State {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch { return {}; }
}
function write(next: State) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...next })); } catch { /* private mode */ }
}
export const waitDays = (days: number) => write({ until: Date.now() + days * DAY });
/** This person writes already: no more invitations. */
export const startedWriting = () => write({ started: true });
export const hasStarted = () => read().started === true;

/** At most one invitation in a visit, none during a waiting time and none for writers. */
export function mayInvite() {
  const { until = 0, started } = read();
  if (started || until > Date.now()) return false;
  try { return !sessionStorage.getItem(SESSION); } catch { return false; } // cannot remember a "no": do not ask
}
export function markShown() {
  try { sessionStorage.setItem(SESSION, "1"); } catch { /* see above */ }
}
