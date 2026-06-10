export type Point = {
  x: number;
  y: number;
};

export type RobotState = {
  id: string;
  battery: number;
  payloadLimitKg: number;
  currentPayloadKg: number;
  position: Point;
};

export type ZoneType = "pickup" | "dropoff" | "human_lane" | "restricted" | "workcell" | "charging";

export type Zone = {
  id: string;
  name: string;
  type: ZoneType;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CandidatePathStatus = "candidate" | "recommended" | "rejected" | "selected";

export type CandidatePath = {
  id: string;
  name: string;
  points: Point[];
  estimatedTimeSec: number;
  riskLevel: "low" | "medium" | "high";
  status: CandidatePathStatus;
  rejectReason?: string;
};

export type SafetyGateStatus = "pending" | "running" | "passed" | "failed" | "warning";

export type SafetyGate = {
  id: string;
  label: string;
  status: SafetyGateStatus;
  detail: string;
};

export type GhostRunEventType =
  | "run_started"
  | "perception_update"
  | "candidate_paths_generated"
  | "path_evaluated"
  | "safety_gate_update"
  | "user_intervention_received"
  | "replanning_started"
  | "final_path_selected"
  | "execution_package_generated"
  | "run_completed";

export type GhostRunStage =
  | "intake"
  | "perception"
  | "planning"
  | "safety"
  | "intervention"
  | "replanning"
  | "package"
  | "completed";

export type ExecutionPackage = {
  robotId: string;
  taskType: "material_transfer";
  pickup: string;
  dropoff: string;
  selectedPathId: string;
  constraints: string[];
  estimatedTimeSec: number;
  riskLevel: "low" | "medium" | "high";
  fallback: string;
  humanApprovalRequired: boolean;
};

export type GhostRunEvent = {
  id: string;
  runId: string;
  type: GhostRunEventType;
  stage: GhostRunStage;
  message: string;
  payload?: Partial<{
    robot: RobotState;
    zones: Zone[];
    candidatePaths: CandidatePath[];
    safetyGates: SafetyGate[];
    executionPackage: ExecutionPackage;
    constraints: string[];
    highlightedZoneId: string;
  }>;
  createdAt: string;
};

export type RunSnapshot = {
  runId: string;
  task: string;
  robot: RobotState;
  zones: Zone[];
  candidatePaths: CandidatePath[];
  safetyGates: SafetyGate[];
  constraints: string[];
  executionPackage: ExecutionPackage | null;
  completed: boolean;
};
