/**
 * Cancels every new-session switch so pi keeps the active session (no session_start).
 */

interface VetoNewSessionApi {
  on(
    event: "session_before_switch",
    handler: (event: { reason: "new" | "resume" }) => { cancel: boolean } | void,
  ): void
}

export default function vetoNewSessionExtension(pi: VetoNewSessionApi): void {
  pi.on("session_before_switch", (event) => {
    if (event.reason === "new") return { cancel: true }
  })
}
