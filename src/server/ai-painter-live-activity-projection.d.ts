export type LiveActivityProjectionInput = {
  heartbeatClaimsExecution: boolean;
  heartbeatStale: boolean;
  heartbeatStatus: string | null;
  controllerAlive: boolean | null;
  childAlive: boolean | null;
  processTableClaimsExecution: boolean | null;
  discoveredCommandIdentity: string | null;
  waitingForOwner: boolean;
  recentFailure: boolean;
  recentCompletion: boolean;
};

export type LiveActivityProjection = {
  actor: "local_ai_model" | "local_program" | "owner" | "unknown" | "idle";
  lifecycle:
    | "unknown_or_stale"
    | "idle"
    | "waiting_authorization"
    | "running"
    | "reviewing"
    | "completed"
    | "failed"
    | "stalled";
  localAiProcessActive: boolean | null;
  stalled: boolean;
};

export function selectLiveActivityState(
  input: LiveActivityProjectionInput,
): LiveActivityProjection;
