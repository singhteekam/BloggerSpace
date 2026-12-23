// Starts one of the owner's own Claude cloud tasks. This endpoint belongs to the Claude
// subscription: a start uses the plan's limits and is refused when they are used up.
// Nothing in this project calls the separately billed Messages API, and the address is
// built here from a checked id so that no setting can point it anywhere else.
const ROUTINE = /^trig_[A-Za-z0-9]{10,60}$/;

function parseTrigger({ url, token }) {
  const m = String(url ?? "").trim().match(/^(?:https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/)?(trig_[A-Za-z0-9]+)(?:\/fire)?\/?$/);
  if (!m || !ROUTINE.test(m[1])) return { error: "Paste the Fire URL of the cloud task. It starts with https://api.anthropic.com/v1/claude_code/routines/trig_" };
  const t = String(token ?? "").trim();
  // sk-ant-api… keys belong to the separately billed API and are refused.
  if (!/^sk-ant-oat[\w-]{10,300}$/.test(t)) return { error: "This is not a cloud task token. It starts with sk-ant-oat. API keys are not accepted, because they are billed separately." };
  return { routineId: m[1], token: t };
}

async function fireTask({ routineId, token, text }) {
  if (!ROUTINE.test(routineId)) return { ok: false, message: "The cloud task id is not valid." };
  let res;
  try {
    res = await fetch(`https://api.anthropic.com/v1/claude_code/routines/${routineId}/fire`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "anthropic-version": "2023-06-01", "anthropic-beta": "experimental-cc-routine-2026-04-01", "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    // The start may still have gone through. The run stays open and is closed later if
    // no worker ever reports, so an article is never handed out twice.
    return { ok: false, unsure: true, message: "Claude did not answer in time." };
  }
  const body = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, sessionUrl: String(body.claude_code_session_url ?? "") };
  const why = {
    400: "The cloud task is switched off or was changed. Open it on claude.ai and switch it on.",
    401: "The token is not valid any more. Generate a new one and connect the preset again.",
    403: "Your Claude account has no access to cloud tasks right now.",
    404: "The cloud task no longer exists.",
    429: "The Claude limit is reached.",
  }[res.status] ?? "Claude is temporarily unavailable.";
  return { ok: false, status: res.status, retryAfter: Number(res.headers.get("retry-after")) || 0, message: why };
}

module.exports = { parseTrigger, fireTask };
