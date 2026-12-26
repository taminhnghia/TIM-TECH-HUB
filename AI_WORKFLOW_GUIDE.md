# AI_WORKFLOW_GUIDE.md — TIM TECH HUB V2.2.0

## One Command Pipeline

`CREATED → ANALYZING → AWAITING_APPROVAL (GATE 01) → GENERATING_PROMPT → EXECUTING → REVIEWING → TESTING → FIXING → DEPLOYING_PREVIEW → AWAITING_ACCEPTANCE (GATE 03) → CONFIGURING_SERVICES → READY_FOR_RELEASE (GATE 04) → COMPLETED`

Terminal/control states: `FAILED`, `PAUSED`, `CANCELLED`.

## Governance Rules

- `ai_agent` role is strictly blocked from approving `GATE_01`, `GATE_02`, `GATE_03`, or `GATE_04`.
- Multi-AI providers return `NOT_CONFIGURED` when server-side keys are absent; no fake AI responses are synthesized.
- Google AI Studio remains transparent **Manual Handoff** (copy versioned SMP prompts directly).
- Bounded iteration loops enforce hard round and budget caps before halting cleanly.
