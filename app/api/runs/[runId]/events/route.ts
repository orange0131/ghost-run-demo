import { completeRun, getRun } from "@/lib/runStore";
import {
  initialPaths,
  initialSafetyGates,
  labZones,
  makeEvent,
  makeExecutionPackage,
  replannedPaths
} from "@/lib/mockGhostRun";
import type { CandidatePath, GhostRunEvent, SafetyGate } from "@/lib/types";

type Params = {
  params: Promise<{ runId: string }>;
};

export const dynamic = "force-dynamic";

const encoder = new TextEncoder();

export async function GET(request: Request, { params }: Params) {
  const { runId } = await params;
  const run = getRun(runId);

  if (!run) {
    return new Response("run not found", { status: 404 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: GhostRunEvent) => {
        controller.enqueue(encoder.encode(`event: ${event.type}\n`));
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const isClosed = () => request.signal.aborted;

      const gates = structuredClone(initialSafetyGates);
      const updateGate = (id: string, patch: Partial<SafetyGate>) => {
        const index = gates.findIndex((gate) => gate.id === id);
        if (index >= 0) gates[index] = { ...gates[index], ...patch };
        return structuredClone(gates);
      };

      const sendIfOpen = (event: GhostRunEvent) => {
        if (!isClosed()) send(event);
      };

      try {
        sendIfOpen(
          makeEvent(runId, "run_started", "intake", "任务已接收，启动 30 秒 Ghost Run。", {
            robot: run.robot,
            zones: labZones,
            safetyGates: gates,
            constraints: run.constraints
          })
        );

        await sleep(900);
        sendIfOpen(
          makeEvent(runId, "perception_update", "perception", "解析取货点 A、送达点 B、机器人 R-02 与静态限制区域。", {
            robot: run.robot,
            zones: labZones,
            highlightedZoneId: "A"
          })
        );

        await sleep(1100);
        sendIfOpen(
          makeEvent(runId, "perception_update", "perception", "检测到 H1 人行通道与 C3 限制区，需要在路径评估中显式审计。", {
            zones: labZones,
            highlightedZoneId: "H1"
          })
        );

        await sleep(1200);
        sendIfOpen(
          makeEvent(runId, "candidate_paths_generated", "planning", "生成 3 条候选路径：直达、北侧绕行、南侧低风险。", {
            candidatePaths: initialPaths
          })
        );

        await sleep(1100);
        const evaluatedPaths: CandidatePath[] = initialPaths.map((path) =>
          path.id === "P-1"
            ? { ...path, status: "rejected", rejectReason: "穿越 H1 人行通道，风险过高" }
            : path.id === "P-2"
              ? { ...path, status: "recommended" }
              : { ...path, status: "candidate" }
        );
        sendIfOpen(
          makeEvent(runId, "path_evaluated", "planning", "P-1 被淘汰；P-2 暂列推荐，P-3 保留为低风险备选。", {
            candidatePaths: evaluatedPaths
          })
        );

        await sleep(900);
        sendIfOpen(
          makeEvent(runId, "safety_gate_update", "safety", "载荷检查通过：3.4kg 小于 R-02 载荷上限 12kg。", {
            safetyGates: updateGate("payload", { status: "passed", detail: "3.4kg / 12kg" })
          })
        );

        await sleep(900);
        sendIfOpen(
          makeEvent(runId, "safety_gate_update", "safety", "人行通道检查通过：推荐路径不进入 H1 核心区域。", {
            safetyGates: updateGate("human-lane", { status: "passed", detail: "H1 保持 0.8m 安全距离" })
          })
        );

        await sleep(1000);
        sendIfOpen(
          makeEvent(runId, "safety_gate_update", "safety", "限制区域检查给出警告：P-2 接近 C3 缓冲区。", {
            safetyGates: updateGate("restricted", { status: "warning", detail: "P-2 距 C3 缓冲区较近" }),
            highlightedZoneId: "C3"
          })
        );

        const interventionDeadline = Date.now() + 7000;
        let interventionSeen = false;
        while (Date.now() < interventionDeadline && !isClosed()) {
          const latest = getRun(runId);
          if (latest?.constraints.some((constraint) => constraint.includes("C3"))) {
            interventionSeen = true;
            break;
          }
          await sleep(350);
        }

        const latestRun = getRun(runId);
        const constraints = latestRun?.constraints ?? [];
        let finalPaths = evaluatedPaths;

        if (interventionSeen) {
          sendIfOpen(
            makeEvent(runId, "user_intervention_received", "intervention", "收到用户介入约束：避开 C3 区。", {
              constraints,
              highlightedZoneId: "C3"
            })
          );

          await sleep(900);
          sendIfOpen(
            makeEvent(runId, "replanning_started", "replanning", "重新规划：把 C3 与缓冲区升级为硬约束。", {
              constraints,
              safetyGates: updateGate("restricted", { status: "running", detail: "正在验证 C3 硬约束" }),
              highlightedZoneId: "C3"
            })
          );

          await sleep(1400);
          finalPaths = replannedPaths;
          sendIfOpen(
            makeEvent(runId, "candidate_paths_generated", "replanning", "重规划完成：P-3 成为唯一满足约束的低风险路径。", {
              candidatePaths: finalPaths
            })
          );

          await sleep(800);
          sendIfOpen(
            makeEvent(runId, "safety_gate_update", "safety", "限制区域检查通过：最终路径避开 C3 与缓冲区。", {
              safetyGates: updateGate("restricted", { status: "passed", detail: "C3 硬约束已满足" })
            })
          );
        } else {
          finalPaths = evaluatedPaths.map((path) =>
            path.id === "P-2"
              ? { ...path, status: "rejected", rejectReason: "C3 缓冲区警告触发保守回退" }
              : path.id === "P-1"
                ? path
                : { ...path, status: "selected" }
          );
          sendIfOpen(
            makeEvent(runId, "safety_gate_update", "safety", "限制区域检查通过：系统保守回退到 P-3。", {
              safetyGates: updateGate("restricted", { status: "passed", detail: "P-3 避开 C3 缓冲区" })
            })
          );
        }

        await sleep(700);
        sendIfOpen(
          makeEvent(runId, "safety_gate_update", "safety", "电量余量检查通过：预计任务完成后剩余电量大于 70%。", {
            safetyGates: updateGate("battery", { status: "passed", detail: "预计剩余 79%" })
          })
        );

        await sleep(700);
        sendIfOpen(
          makeEvent(runId, "safety_gate_update", "safety", "人工审批检查通过：最终风险等级为低，无需人工审批。", {
            safetyGates: updateGate("approval", { status: "passed", detail: "low risk" })
          })
        );

        await sleep(900);
        sendIfOpen(
          makeEvent(runId, "final_path_selected", "planning", "最终选择 P-3 南侧低风险线。", {
            candidatePaths: finalPaths
          })
        );

        await sleep(900);
        const executionPackage = makeExecutionPackage(constraints);
        completeRun(runId);
        sendIfOpen(
          makeEvent(runId, "execution_package_generated", "package", "任务执行包已生成，可复制或导出审计。", {
            executionPackage,
            constraints
          })
        );

        await sleep(500);
        sendIfOpen(makeEvent(runId, "run_completed", "completed", "Ghost Run 完成，等待已转化为可视化、可介入、可审计的任务预演。"));
      } catch (error) {
        if (!isClosed()) {
          controller.error(error);
        }
      } finally {
        if (!isClosed()) {
          controller.close();
        }
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    }
  });
}
