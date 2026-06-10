import {
  initialPaths,
  initialRobot,
  initialSafetyGates,
  labZones,
  makeExecutionPackage
} from "./mockGhostRun";
import type { RunSnapshot } from "./types";

type StoredRun = RunSnapshot & {
  createdAt: number;
};

const runs = new Map<string, StoredRun>();

export function createRun(task: string): RunSnapshot {
  const runId = `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const run: StoredRun = {
    runId,
    task,
    robot: initialRobot,
    zones: labZones,
    candidatePaths: initialPaths,
    safetyGates: initialSafetyGates,
    constraints: [],
    executionPackage: null,
    completed: false,
    createdAt: Date.now()
  };

  runs.set(runId, run);
  return snapshot(run);
}

export function getRun(runId: string): RunSnapshot | null {
  const run = runs.get(runId);
  return run ? snapshot(run) : null;
}

export function addIntervention(runId: string, constraint: string): RunSnapshot | null {
  const run = runs.get(runId);
  if (!run) return null;

  if (!run.constraints.includes(constraint)) {
    run.constraints.push(constraint);
  }

  return snapshot(run);
}

export function completeRun(runId: string): RunSnapshot | null {
  const run = runs.get(runId);
  if (!run) return null;

  run.executionPackage = makeExecutionPackage(run.constraints);
  run.completed = true;
  return snapshot(run);
}

function snapshot(run: StoredRun): RunSnapshot {
  return {
    runId: run.runId,
    task: run.task,
    robot: structuredClone(run.robot),
    zones: structuredClone(run.zones),
    candidatePaths: structuredClone(run.candidatePaths),
    safetyGates: structuredClone(run.safetyGates),
    constraints: [...run.constraints],
    executionPackage: run.executionPackage ? structuredClone(run.executionPackage) : null,
    completed: run.completed
  };
}
