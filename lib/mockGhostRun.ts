import type {
  CandidatePath,
  ExecutionPackage,
  GhostRunEvent,
  GhostRunStage,
  GhostRunEventType,
  RobotState,
  SafetyGate,
  Zone
} from "./types";

export const labZones: Zone[] = [
  { id: "A", name: "A 区取货点", type: "pickup", x: 80, y: 90, width: 120, height: 90 },
  { id: "B", name: "B 区实验台", type: "dropoff", x: 680, y: 390, width: 130, height: 90 },
  { id: "H1", name: "人行通道 H1", type: "human_lane", x: 300, y: 0, width: 110, height: 560 },
  { id: "C3", name: "限制区 C3", type: "restricted", x: 470, y: 190, width: 130, height: 120 },
  { id: "W1", name: "装配岛", type: "workcell", x: 90, y: 320, width: 170, height: 120 },
  { id: "W2", name: "测试架", type: "workcell", x: 640, y: 105, width: 145, height: 120 },
  { id: "CHG", name: "充电位", type: "charging", x: 42, y: 475, width: 90, height: 55 }
];

export const initialRobot: RobotState = {
  id: "R-02",
  battery: 87,
  payloadLimitKg: 12,
  currentPayloadKg: 3.4,
  position: { x: 145, y: 160 }
};

export const initialSafetyGates: SafetyGate[] = [
  { id: "payload", label: "载荷限制", status: "pending", detail: "等待任务解析" },
  { id: "human-lane", label: "人行通道", status: "pending", detail: "等待路径候选" },
  { id: "restricted", label: "限制区域", status: "pending", detail: "等待地图约束" },
  { id: "battery", label: "电量余量", status: "pending", detail: "等待耗时估计" },
  { id: "approval", label: "人工审批", status: "pending", detail: "等待最终风险评级" }
];

export const initialPaths: CandidatePath[] = [
  {
    id: "P-1",
    name: "直达穿越线",
    points: [
      { x: 145, y: 160 },
      { x: 250, y: 170 },
      { x: 360, y: 240 },
      { x: 535, y: 255 },
      { x: 742, y: 435 }
    ],
    estimatedTimeSec: 104,
    riskLevel: "high",
    status: "candidate"
  },
  {
    id: "P-2",
    name: "北侧绕行线",
    points: [
      { x: 145, y: 160 },
      { x: 235, y: 90 },
      { x: 430, y: 76 },
      { x: 620, y: 82 },
      { x: 742, y: 435 }
    ],
    estimatedTimeSec: 142,
    riskLevel: "medium",
    status: "candidate"
  },
  {
    id: "P-3",
    name: "南侧低风险线",
    points: [
      { x: 145, y: 160 },
      { x: 210, y: 270 },
      { x: 286, y: 500 },
      { x: 560, y: 505 },
      { x: 742, y: 435 }
    ],
    estimatedTimeSec: 158,
    riskLevel: "low",
    status: "candidate"
  }
];

export const replannedPaths: CandidatePath[] = [
  {
    id: "P-1",
    name: "直达穿越线",
    points: initialPaths[0].points,
    estimatedTimeSec: 104,
    riskLevel: "high",
    status: "rejected",
    rejectReason: "穿越 H1 人行通道并贴近 C3"
  },
  {
    id: "P-2",
    name: "北侧绕行线",
    points: initialPaths[1].points,
    estimatedTimeSec: 142,
    riskLevel: "medium",
    status: "rejected",
    rejectReason: "用户新增约束：避开 C3 缓冲区"
  },
  {
    id: "P-3",
    name: "南侧低风险线",
    points: initialPaths[2].points,
    estimatedTimeSec: 158,
    riskLevel: "low",
    status: "selected"
  }
];

export function makeExecutionPackage(constraints: string[] = []): ExecutionPackage {
  return {
    robotId: "R-02",
    taskType: "material_transfer",
    pickup: "A",
    dropoff: "B",
    selectedPathId: "P-3",
    constraints: ["避开人行通道 H1", ...constraints],
    estimatedTimeSec: 158,
    riskLevel: "low",
    fallback: "若 H1 或南侧通道出现动态障碍，R-02 原地等待并请求调度员确认。",
    humanApprovalRequired: false
  };
}

let eventSeq = 0;

export function makeEvent(
  runId: string,
  type: GhostRunEventType,
  stage: GhostRunStage,
  message: string,
  payload?: GhostRunEvent["payload"]
): GhostRunEvent {
  eventSeq += 1;
  return {
    id: `evt-${eventSeq.toString().padStart(4, "0")}`,
    runId,
    type,
    stage,
    message,
    payload,
    createdAt: new Date().toISOString()
  };
}
