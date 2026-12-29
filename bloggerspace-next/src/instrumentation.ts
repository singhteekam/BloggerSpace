// Runs once when the server starts, before it answers any request.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { keepOneLocation } = await import("@/lib/server/single-location");
    keepOneLocation();
  }
}
