"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  CandidatePath,
  ExecutionPackage,
  GhostRunEvent,
  RobotState,
  SafetyGate,
  Zone
} from "@/lib/types";

const sampleTask = "让 2 号机器人把 A 区测试夹具送到 B 区实验台，避开人行通道。";

const defaultRobot: RobotState = {
  id: "R-02",
  battery: 87,
  payloadLimitKg: 12,
  currentPayloadKg: 3.4,
  position: { x: 145, y: 160 }
};

const defaultZones: Zone[] = [
  { id: "A", name: "A 区取货点", type: "pickup", x: 80, y: 90, width: 120, height: 90 },
  { id: "B", name: "B 区实验台", type: "dropoff", x: 680, y: 390, width: 130, height: 90 },
  { id: "H1", name: "人行通道 H1", type: "human_lane", x: 300, y: 0, width: 110, height: 560 },
  { id: "C3", name: "限制区 C3", type: "restricted", x: 470, y: 190, width: 130, height: 120 },
  { id: "W1", name: "装配岛", type: "workcell", x: 90, y: 320, width: 170, height: 120 },
  { id: "W2", name: "测试架", type: "workcell", x: 640, y: 105, width: 145, height: 120 },
  { id: "CHG", name: "充电位", type: "charging", x: 42, y: 475, width: 90, height: 55 }
];

const defaultGates: SafetyGate[] = [
  { id: "payload", label: "载荷限制", status: "pending", detail: "等待任务解析" },
  { id: "human-lane", label: "人行通道", status: "pending", detail: "等待路径候选" },
  { id: "restricted", label: "限制区域", status: "pending", detail: "等待地图约束" },
  { id: "battery", label: "电量余量", status: "pending", detail: "等待耗时估计" },
  { id: "approval", label: "人工审批", status: "pending", detail: "等待最终风险评级" }
];

export default function GhostRunPage() {
  const [task, setTask] = useState(sampleTask);
  const [runId, setRunId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [robot, setRobot] = useState<RobotState>(defaultRobot);
  const [zones, setZones] = useState<Zone[]>(defaultZones);
  const [paths, setPaths] = useState<CandidatePath[]>([]);
  const [gates, setGates] = useState<SafetyGate[]>(defaultGates);
  const [events, setEvents] = useState<GhostRunEvent[]>([]);
  const [constraints, setConstraints] = useState<string[]>([]);
  const [highlightedZoneId, setHighlightedZoneId] = useState<string | null>(null);
  const [executionPackage, setExecutionPackage] = useState<ExecutionPackage | null>(null);
  const [copied, setCopied] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const runStartedAtRef = useRef<number | null>(null);

  const jsonPackage = useMemo(
    () => (executionPackage ? JSON.stringify(executionPackage, null, 2) : ""),
    [executionPackage]
  );
  const latestEvent = events.at(-1);
  const progress = isRunning ? Math.min(100, Math.round((elapsedSec / 30) * 100)) : executionPackage ? 100 : 0;

  useEffect(() => {
    return () => {
      eventSourceRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (!isRunning || !runStartedAtRef.current) return;

    const timer = window.setInterval(() => {
      if (!runStartedAtRef.current) return;
      setElapsedSec(Math.round((Date.now() - runStartedAtRef.current) / 1000));
    }, 250);

    return () => window.clearInterval(timer);
  }, [isRunning]);

  async function startRun() {
    eventSourceRef.current?.close();
    runStartedAtRef.current = Date.now();
    setIsRunning(true);
    setRunId(null);
    setRobot(defaultRobot);
    setZones(defaultZones);
    setPaths([]);
    setGates(defaultGates);
    setEvents([]);
    setConstraints([]);
    setExecutionPackage(null);
    setHighlightedZoneId(null);
    setCopied(false);
    setElapsedSec(0);
    setError(null);

    let response: Response;
    try {
      response = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task })
      });
    } catch {
      setIsRunning(false);
      setError("无法创建 Ghost Run，请确认 Next.js 服务正在运行。");
      return;
    }

    if (!response.ok) {
      setIsRunning(false);
      setError("任务创建失败，请检查输入后重试。");
      return;
    }

    const data = (await response.json()) as { runId: string };
    setRunId(data.runId);

    const source = new EventSource(`/api/runs/${data.runId}/events`);
    eventSourceRef.current = source;

    source.onmessage = (message) => {
      handleEvent(JSON.parse(message.data) as GhostRunEvent);
    };

    [
      "run_started",
      "perception_update",
      "candidate_paths_generated",
      "path_evaluated",
      "safety_gate_update",
      "user_intervention_received",
      "replanning_started",
      "final_path_selected",
      "execution_package_generated",
      "run_completed"
    ].forEach((type) => {
      source.addEventListener(type, ((message: MessageEvent<string>) => {
        handleEvent(JSON.parse(message.data) as GhostRunEvent);
      }) as EventListener);
    });

    source.onerror = () => {
      source.close();
      eventSourceRef.current = null;
      setIsRunning(false);
      setError("事件流已断开，可以重新开始一次 Ghost Run。");
    };
  }

  function handleEvent(event: GhostRunEvent) {
    setEvents((current) => [...current, event]);

    if (event.payload?.robot) setRobot(event.payload.robot);
    if (event.payload?.zones) setZones(event.payload.zones);
    if (event.payload?.candidatePaths) setPaths(event.payload.candidatePaths);
    if (event.payload?.safetyGates) setGates(event.payload.safetyGates);
    if (event.payload?.constraints) setConstraints(event.payload.constraints);
    if (event.payload?.highlightedZoneId) setHighlightedZoneId(event.payload.highlightedZoneId);
    if (event.payload?.executionPackage) setExecutionPackage(event.payload.executionPackage);

    if (event.type === "run_completed") {
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
      setIsRunning(false);
      setElapsedSec(30);
    }
  }

  async function avoidC3() {
    if (!runId) return;

    await fetch(`/api/runs/${runId}/interventions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ constraint: "避开 C3 区" })
    });
    setConstraints((current) => (current.includes("避开 C3 区") ? current : [...current, "避开 C3 区"]));
    setHighlightedZoneId("C3");
  }

  async function copyJson() {
    if (!jsonPackage) return;
    await navigator.clipboard.writeText(jsonPackage);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  function exportJson() {
    if (!jsonPackage) return;
    const blob = new Blob([jsonPackage], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ghost-run-${runId ?? "execution-package"}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="shell">
      <section className="topbar">
        <div>
          <p className="eyebrow">Ghost Run</p>
          <h1>把 AI 的 30 秒思考变成机器人任务脑内预演</h1>
        </div>
        <div className="taskForm">
          <textarea
            value={task}
            onChange={(event) => setTask(event.target.value)}
            aria-label="任务输入"
            rows={3}
          />
          <div className="actions">
            <button className="primary" onClick={startRun} disabled={isRunning || !task.trim()}>
              {isRunning ? "预演中" : "开始 Ghost Run"}
            </button>
            <button className="intervene" onClick={avoidC3} disabled={!runId || !isRunning || constraints.includes("避开 C3 区")}>
              避开 C3 区
            </button>
          </div>
        </div>
      </section>

      <RunStatus
        isRunning={isRunning}
        progress={progress}
        elapsedSec={elapsedSec}
        latestEvent={latestEvent}
        constraints={constraints}
        error={error}
      />

      <section className="workspace">
        <LabMap robot={robot} zones={zones} paths={paths} highlightedZoneId={highlightedZoneId} />

        <aside className="rightRail">
          <Timeline events={events} />
          <SafetyGates gates={gates} />
        </aside>
      </section>

      <ExecutionPackagePanel
        jsonPackage={jsonPackage}
        isReady={Boolean(executionPackage)}
        copied={copied}
        onCopy={copyJson}
        onExport={exportJson}
      />
    </main>
  );
}

function RunStatus({
  isRunning,
  progress,
  elapsedSec,
  latestEvent,
  constraints,
  error
}: {
  isRunning: boolean;
  progress: number;
  elapsedSec: number;
  latestEvent?: GhostRunEvent;
  constraints: string[];
  error: string | null;
}) {
  return (
    <section className="runStatus" aria-label="Ghost Run 运行状态">
      <div className="runStatusMain">
        <span className={`statusLamp ${isRunning ? "statusLive" : ""}`} />
        <div>
          <strong>{latestEvent?.stage ?? "ready"}</strong>
          <p>{latestEvent?.message ?? "输入任务后开始 30 秒脑内预演。"}</p>
        </div>
      </div>
      <div className="progressWrap">
        <div className="progressMeta">
          <span>{Math.min(elapsedSec, 30)}s / 30s</span>
          <span>{progress}%</span>
        </div>
        <div className="progressTrack">
          <span style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="constraintStrip">
        {constraints.length === 0 ? <span>约束等待介入</span> : constraints.map((item) => <span key={item}>{item}</span>)}
      </div>
      {error ? <p className="errorText">{error}</p> : null}
    </section>
  );
}

function LabMap({
  robot,
  zones,
  paths,
  highlightedZoneId
}: {
  robot: RobotState;
  zones: Zone[];
  paths: CandidatePath[];
  highlightedZoneId: string | null;
}) {
  return (
    <section className="mapPanel" aria-label="实验室地图">
      <div className="panelHead">
        <div>
          <p className="eyebrow">Lab Map</p>
          <h2>实验室任务空间</h2>
        </div>
        <div className="robotMeta">
          <span>{robot.id}</span>
          <span>{robot.battery}%</span>
          <span>{robot.currentPayloadKg}/{robot.payloadLimitKg}kg</span>
        </div>
      </div>
      <svg className="labSvg" viewBox="0 0 860 560" role="img" aria-label="包含区域、机器人与候选路径的 SVG 地图">
        <defs>
          <pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#d8ddd3" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="860" height="560" fill="#f7f8f3" />
        <rect width="860" height="560" fill="url(#grid)" />
        {zones.map((zone) => (
          <g key={zone.id} className={`zone zone-${zone.type} ${highlightedZoneId === zone.id ? "pulseZone" : ""}`}>
            <rect x={zone.x} y={zone.y} width={zone.width} height={zone.height} rx="8" />
            <text x={zone.x + 14} y={zone.y + 30}>
              {zone.name}
            </text>
          </g>
        ))}
        {paths.map((path) => (
          <g key={`${path.id}-${path.status}`} className={`pathLayer path-${path.status} risk-${path.riskLevel}`}>
            <polyline points={toPolyline(path)} fill="none" />
            <text x={path.points[1]?.x ?? 0} y={(path.points[1]?.y ?? 0) - 14}>
              {path.id} · {path.estimatedTimeSec}s
            </text>
          </g>
        ))}
        <g className="robot" transform={`translate(${robot.position.x} ${robot.position.y})`}>
          <circle r="22" />
          <rect x="-13" y="-11" width="26" height="22" rx="5" />
          <circle cx="-7" cy="-4" r="3" />
          <circle cx="7" cy="-4" r="3" />
          <text x="-24" y="42">
            {robot.id}
          </text>
        </g>
      </svg>
      <div className="legend">
        <span><i className="legendSelected" />推荐/最终路径</span>
        <span><i className="legendRejected" />淘汰路径</span>
        <span><i className="legendWarn" />限制/人行风险</span>
      </div>
      <PathAudit paths={paths} />
    </section>
  );
}

function PathAudit({ paths }: { paths: CandidatePath[] }) {
  return (
    <div className="pathAudit" aria-label="候选路径审计">
      {paths.length === 0 ? (
        <p>候选路径等待生成</p>
      ) : (
        paths.map((path) => (
          <article key={path.id} className={`pathCard pathCard-${path.status}`}>
            <div>
              <strong>{path.id}</strong>
              <span>{path.name}</span>
            </div>
            <em>{path.riskLevel}</em>
            <p>{path.rejectReason ?? `${path.estimatedTimeSec}s · ${path.status}`}</p>
          </article>
        ))
      )}
    </div>
  );
}

function Timeline({ events }: { events: GhostRunEvent[] }) {
  return (
    <section className="panel timelinePanel" aria-label="Ghost Run 时间线">
      <div className="panelHead compact">
        <div>
          <p className="eyebrow">Timeline</p>
          <h2>AI 状态事件</h2>
        </div>
        <span className="eventCount">{events.length}</span>
      </div>
      <div className="timeline">
        {events.length === 0 ? (
          <p className="empty">等待任务启动</p>
        ) : (
          events.map((event) => (
            <article key={event.id} className={`timelineItem stage-${event.stage}`}>
              <span className="dot" />
              <div>
                <time>{new Date(event.createdAt).toLocaleTimeString("zh-CN", { hour12: false })}</time>
                <strong>{event.type}</strong>
                <p>{event.message}</p>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}

function SafetyGates({ gates }: { gates: SafetyGate[] }) {
  return (
    <section className="panel gatesPanel" aria-label="Safety Gates">
      <div className="panelHead compact">
        <div>
          <p className="eyebrow">Safety Gates</p>
          <h2>安全闸</h2>
        </div>
      </div>
      <div className="gates">
        {gates.map((gate) => (
          <article key={gate.id} className={`gate gate-${gate.status}`}>
            <span className="gateLight" />
            <div>
              <strong>{gate.label}</strong>
              <p>{gate.detail}</p>
            </div>
            <em>{gate.status}</em>
          </article>
        ))}
      </div>
    </section>
  );
}

function ExecutionPackagePanel({
  jsonPackage,
  isReady,
  copied,
  onCopy,
  onExport
}: {
  jsonPackage: string;
  isReady: boolean;
  copied: boolean;
  onCopy: () => void;
  onExport: () => void;
}) {
  return (
    <section className="packagePanel" aria-label="执行包 JSON">
      <div className="panelHead">
        <div>
          <p className="eyebrow">Execution Package</p>
          <h2>任务执行包</h2>
        </div>
        <div className="actions">
          <button onClick={onCopy} disabled={!isReady}>{copied ? "已复制" : "复制"}</button>
          <button onClick={onExport} disabled={!isReady}>导出 JSON</button>
        </div>
      </div>
      <pre className={`jsonBlock ${isReady ? "typeIn" : ""}`}>
        <code>
          {isReady
            ? jsonPackage
            : "{\n  \"status\": \"waiting_for_validated_plan\",\n  \"audit\": \"timeline + safety gates + intervention log\"\n}"}
        </code>
      </pre>
    </section>
  );
}

function toPolyline(path: CandidatePath) {
  return path.points.map((point) => `${point.x},${point.y}`).join(" ");
}
