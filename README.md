# Ghost Run

Ghost Run 是一个 Next.js Web Demo，用 mock 数据展示“AI 思考的 30 秒不再是空白，而是机器人任务脑内预演”。

## Run

需要 Node.js `>=20.9.0` 和 npm `>=10.0.0`。

```bash
npm install
npm run dev
```

打开 `http://localhost:3000`。

## API

- `POST /api/runs`
  - body: `{ "task": "让 2 号机器人把 A 区测试夹具送到 B 区实验台，避开人行通道。" }`
  - response: `{ "runId": "...", "snapshot": ... }`
- `GET /api/runs/:runId/events`
  - Server-Sent Events stream
- `POST /api/runs/:runId/interventions`
  - body: `{ "constraint": "避开 C3 区" }`

## Mock Event Flow

```text
run_started
perception_update
perception_update
candidate_paths_generated
path_evaluated
safety_gate_update
safety_gate_update
safety_gate_update
user_intervention_received
replanning_started
candidate_paths_generated
safety_gate_update
safety_gate_update
safety_gate_update
final_path_selected
execution_package_generated
run_completed
```

如果用户没有点击“避开 C3 区”，mock 后端会在 C3 警告后自动保守回退到 P-3，保证最终地图选中路径与执行包 JSON 一致。

## Demo Surface

- 左侧 SVG 实验室地图：A 区、B 区、H1、C3、R-02、候选路径和最终路径
- 顶部运行状态条：30 秒进度、当前阶段、最新事件、用户追加约束
- 右侧时间线：逐条记录 GhostRunEvent，用于审计 AI 思考过程
- 右侧 Safety Gates：载荷、人行通道、限制区、电量、人工审批逐项点亮
- 地图下方路径审计：展示每条候选路径的风险、状态和淘汰理由
- 底部执行包：最终 JSON 支持复制和导出

## Key Files

- `app/page.tsx`: React 页面、EventSource 接收、地图/时间线/安全闸/执行包状态管理
- `app/api/runs/route.ts`: 创建 run
- `app/api/runs/[runId]/events/route.ts`: SSE mock 事件流
- `app/api/runs/[runId]/interventions/route.ts`: 用户中途追加约束
- `lib/types.ts`: TypeScript 数据结构
- `lib/mockGhostRun.ts`: 实验室地图、机器人、候选路径、安全闸与事件构造
- `lib/runStore.ts`: 内存 run store
