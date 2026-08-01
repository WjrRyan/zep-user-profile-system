# OTA Dreaming Memory Lab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Build a polished, offline-first OTA travel Agent Dreaming demo that replays evidence, discovers temporal and constraint conflicts, simulates deterministic itinerary branches, proposes memory and plan changes, and supports review, commit, replay, and undo.

**Architecture:** A React/TypeScript presentation layer consumes a pure deterministic domain kernel. The kernel owns time, evidence validation, conflict rules, simulation, ranking, signatures, CAS commit, and undo; adapters may only suggest claim candidates, hypotheses, and bounded narrative. Versioned local fixtures make the default experience fully reproducible, while an optional localhost sidecar contract reserves real-LLM integration without exposing browser credentials.

**Tech Stack:** React 19, TypeScript, Vite 7, Lucide React, Vitest, Testing Library, Playwright, CSS custom properties, Web Crypto SHA-256, versioned JSON/TypeScript fixtures, optional Node localhost sidecar.

---

## File map

All implementation files live under dreaming-memory-lab/ so the existing repository root app remains untouched.

- dreaming-memory-lab/package.json — isolated scripts and dependencies.
- dreaming-memory-lab/vite.config.ts — Vite and Vitest configuration.
- dreaming-memory-lab/playwright.config.ts — local preview and E2E settings.
- dreaming-memory-lab/src/domain/types.ts — domain contracts and branded IDs.
- dreaming-memory-lab/src/domain/canonical.ts — canonical serialization and SHA-256.
- dreaming-memory-lab/src/domain/evidence.ts — EvidenceAnchor validation and policy gates.
- dreaming-memory-lab/src/domain/conflicts.ts — deterministic conflict rules.
- dreaming-memory-lab/src/domain/simulator.ts — scenario patches, metrics, validation, ranking.
- dreaming-memory-lab/src/domain/runDream.ts — eleven-stage DreamRun orchestration.
- dreaming-memory-lab/src/domain/review.ts — CAS accept, memory promotion, undo, signatures.
- dreaming-memory-lab/src/adapters/DreamingAdapter.ts — adapter contract.
- dreaming-memory-lab/src/adapters/DeterministicAdapter.ts — offline candidates and bounded narrative.
- dreaming-memory-lab/src/adapters/SidecarAdapter.ts — disabled-by-default localhost client.
- dreaming-memory-lab/src/data/tokyoFixture.ts — nine episodes, V3, inventory, golden branches.
- dreaming-memory-lab/src/data/research.ts — offline research matrix and citations.
- dreaming-memory-lab/src/state/labStore.ts — application state and commands.
- dreaming-memory-lab/src/app/App.tsx — three-route shell and shared state.
- dreaming-memory-lab/src/features/guided/ — five-step Guided Demo.
- dreaming-memory-lab/src/features/lab/ — run, evidence, versions, evaluation workbench.
- dreaming-memory-lab/src/features/research/ — industry, science, OTA research view.
- dreaming-memory-lab/src/components/ — shared cards, drawers, badges, icons, controls.
- dreaming-memory-lab/src/styles/ — tokens, layout, component states, responsive rules.
- dreaming-memory-lab/tests/ — unit, golden, application, and E2E tests.
- dreaming-memory-lab/docs/ — PRD, research, architecture, data, evaluation, safety, adapter, and demo documentation.
- dreaming-memory-lab/artifacts/ — screenshots and generated test evidence.

## Task 1: Scaffold the isolated application and test harness

**Files:**
- Create: dreaming-memory-lab/package.json
- Create: dreaming-memory-lab/tsconfig.json
- Create: dreaming-memory-lab/vite.config.ts
- Create: dreaming-memory-lab/playwright.config.ts
- Create: dreaming-memory-lab/index.html
- Create: dreaming-memory-lab/src/main.tsx
- Create: dreaming-memory-lab/src/test/setup.ts
- Create: dreaming-memory-lab/src/app/App.smoke.test.tsx

- [ ] **Step 1: Write the failing smoke test**

~~~tsx
import { render, screen } from "@testing-library/react";
import { App } from "./App";

it("renders the Dreaming Memory Lab identity", () => {
  render(<App />);
  expect(screen.getByText("Dreaming Memory Lab")).toBeVisible();
  expect(screen.getByText(/本地确定性模拟器/)).toBeVisible();
});
~~~

- [ ] **Step 2: Add package and tool configuration**

Use scripts:

~~~json
{
  "scripts": {
    "dev": "vite --host 127.0.0.1",
    "build": "tsc -b && vite build",
    "preview": "vite preview --host 127.0.0.1",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test",
    "verify": "npm run test && npm run build && npm run test:e2e"
  }
}
~~~

Configure Vitest with jsdom and src/test/setup.ts; configure Playwright to start npm run preview -- --port 4178.

- [ ] **Step 3: Run the smoke test and verify failure**

Run: cd dreaming-memory-lab && npm install && npm test -- src/app/App.smoke.test.tsx

Expected: FAIL because src/app/App.tsx does not exist.

- [ ] **Step 4: Add the minimal App and entry point**

~~~tsx
export function App() {
  return (
    <main>
      <h1>Dreaming Memory Lab</h1>
      <p>本地确定性模拟器</p>
    </main>
  );
}
~~~

- [ ] **Step 5: Verify and commit**

Run: npm test -- src/app/App.smoke.test.tsx && npm run build

Expected: one passing smoke test and a successful Vite production build.

Commit: git add dreaming-memory-lab && git commit -m "chore: scaffold dreaming memory lab"

## Task 2: Define domain types and the Tokyo golden fixture

**Files:**
- Create: dreaming-memory-lab/src/domain/types.ts
- Create: dreaming-memory-lab/src/data/tokyoFixture.ts
- Create: dreaming-memory-lab/src/data/tokyoFixture.test.ts

- [ ] **Step 1: Write fixture truth tests**

~~~ts
import { tokyoFixture } from "./tokyoFixture";

it("contains the approved golden truth", () => {
  expect(tokyoFixture.episodes).toHaveLength(9);
  expect(tokyoFixture.plan.totalCny).toBe(18250);
  expect(tokyoFixture.plan.days[1].walkingKm).toBe(11.8);
  expect(tokyoFixture.constraints.filter(item => item.hard)).toHaveLength(5);
  expect(tokyoFixture.inventory.every(item => item.synthetic)).toBe(true);
});
~~~

- [ ] **Step 2: Define exact contracts**

Define Episode, SourceRef, EvidenceAnchor, Claim, Constraint, InventorySnapshot, PlanVersion, DreamRun, Conflict, Hypothesis, ScenarioAssumption, SimulationValue, Scenario, Proposal, MemoryProposal, ReviewAction, LabProjection, AdapterMeta, AdapterResult, and WakeReportModel. ClaimKind must only permit declared, observed, and inferred.

~~~ts
export type ClaimKind = "declared" | "observed" | "inferred";
export type TimeStatus = "current" | "stale" | "expired" | "unknown";
export interface EvidenceAnchor {
  id: string;
  sourceRefId: string;
  jsonPointer?: string;
  textSpan?: { start: number; end: number };
  quoteHash: string;
  normalizedValue: string | number | boolean;
  predicate: string;
  parserVersion: string;
}
~~~

- [ ] **Step 3: Build the nine Episode fixture**

Use fixedClock 2026-09-01T21:30:00+08:00, timezone Asia/Shanghai, Plan V3 total CNY 18,250, daily walking threshold 7 km, room capacity 4, no unavoidable stairs, and opening-hours validity. Include the Osaka “arranged too tightly” feedback and eight approved Tokyo inputs.

~~~ts
export const tokyoFixture: DreamFixture = {
  id: "fixture_tokyo_family_v1",
  fixedClock: "2026-09-01T21:30:00+08:00",
  timezone: "Asia/Shanghai",
  seed: "tokyo-family-2026-v1",
  plan: planV3,
  episodes: [eOsakaFeedback, eTripCreated, eParty, eBudget, ePlanSaved, eGrandma, eKnee, eHotel, eOpening],
  constraints: [capacity4, budget20k, walk7k, noRequiredStairs, mustBeOpen],
  inventory: [hotelSnapshot, attractionSnapshot]
};
~~~

- [ ] **Step 4: Verify fixture tests**

Run: npm test -- src/data/tokyoFixture.test.ts

Expected: all truth-table assertions pass.

- [ ] **Step 5: Commit**

Commit: git add dreaming-memory-lab/src/domain dreaming-memory-lab/src/data && git commit -m "feat: add OTA dreaming domain and fixture"

## Task 3: Implement canonical serialization and signatures

**Files:**
- Create: dreaming-memory-lab/src/domain/canonical.ts
- Create: dreaming-memory-lab/src/domain/canonical.test.ts

- [ ] **Step 1: Write failing determinism tests**

~~~ts
import { canonicalize, sha256 } from "./canonical";

it("sorts object keys while preserving array order", () => {
  expect(canonicalize({ b: 2, a: [2, 1] })).toBe('{"a":[2,1],"b":2}');
});

it("normalizes negative zero and rejects unsafe values", () => {
  expect(canonicalize({ value: -0 })).toBe('{"value":0}');
  expect(() => canonicalize({ value: undefined })).toThrow("undefined");
  expect(() => canonicalize({ value: Number.NaN })).toThrow("finite");
});

it("produces stable SHA-256", async () => {
  await expect(sha256({ a: 1, b: 2 })).resolves.toMatch(/^[a-f0-9]{64}$/);
  expect(await sha256({ b: 2, a: 1 })).toBe(await sha256({ a: 1, b: 2 }));
});
~~~

- [ ] **Step 2: Verify the tests fail**

Run: npm test -- src/domain/canonical.test.ts

Expected: FAIL because canonicalize and sha256 are missing.

- [ ] **Step 3: Implement canonicalization**

Recursively accept null, booleans, strings, finite numbers, arrays, and plain objects. Normalize -0 to 0, sort object keys, preserve array order, and reject undefined, functions, symbols, non-finite numbers, and non-plain objects. Use crypto.subtle.digest with TextEncoder for SHA-256.

~~~ts
export function canonicalize(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("number must be finite");
    return JSON.stringify(Object.is(value, -0) ? 0 : value);
  }
  if (Array.isArray(value)) return "[" + value.map(canonicalize).join(",") + "]";
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return "{" + Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => JSON.stringify(key) + ":" + canonicalize(item))
      .join(",") + "}";
  }
  throw new TypeError("unsupported or undefined canonical value");
}
~~~

- [ ] **Step 4: Verify and commit**

Run: npm test -- src/domain/canonical.test.ts

Expected: all canonical tests pass.

Commit: git add dreaming-memory-lab/src/domain/canonical* && git commit -m "feat: add deterministic signatures"

## Task 4: Implement adapter contracts and evidence grounding

**Files:**
- Create: dreaming-memory-lab/src/adapters/DreamingAdapter.ts
- Create: dreaming-memory-lab/src/adapters/DeterministicAdapter.ts
- Create: dreaming-memory-lab/src/adapters/SidecarAdapter.ts
- Create: dreaming-memory-lab/src/domain/evidence.ts
- Create: dreaming-memory-lab/src/domain/evidence.test.ts

- [ ] **Step 1: Write failing grounding tests**

~~~ts
it("rejects an anchor whose normalized value is unrelated to its source", () => {
  const bad = { ...validAnchor, normalizedValue: 99999 };
  expect(() => validateEvidenceAnchor(bad, tokyoFixture.sources)).toThrow("anchor mismatch");
});

it("rejects simulated claims", () => {
  expect(() => validateClaimCandidate({ ...validCandidate, kind: "simulated" as never }))
    .toThrow("claim kind");
});
~~~

- [ ] **Step 2: Define the adapter boundary**

~~~ts
export interface DreamingAdapter {
  describe(): AdapterMeta;
  extractClaims(request: ExtractRequest): Promise<AdapterResult<ClaimCandidate[]>>;
  generateHypotheses(request: HypothesisRequest): Promise<AdapterResult<HypothesisCandidate[]>>;
  narrate(request: NarrativeRequest): Promise<AdapterResult<string>>;
}
~~~

NarrativeRequest must contain only an approved WakeReportModel and an allowedTokens array. SidecarAdapter must only call a configurable http://127.0.0.1 endpoint, use AbortController timeout, set a local session header, cap response size, parse JSON, and return explicit errors without fallback mixing.

- [ ] **Step 3: Implement EvidenceAnchor validation**

Resolve SourceRef, verify JSON Pointer or text span, calculate quoteHash, compare normalized value and predicate, then apply consentScope, allowedUses, sensitivity, and redactionPolicy gates.

~~~ts
export function validateEvidenceAnchor(anchor: EvidenceAnchor, sources: SourceRef[], policy: EvidencePolicy) {
  const source = sources.find(item => item.id === anchor.sourceRefId);
  if (!source) throw new EvidenceError("source missing");
  const raw = resolveAnchorValue(source, anchor);
  if (normalize(raw) !== normalize(anchor.normalizedValue)) throw new EvidenceError("anchor mismatch");
  assertQuoteHash(raw, anchor.quoteHash);
  assertPredicateAllowed(anchor.predicate, source.sourceType);
  assertConsentAndUse(source, policy);
  return { anchor, source, raw };
}
~~~

- [ ] **Step 4: Implement the deterministic adapter**

Return the approved 12 candidates, 3 hypotheses, and template narration. Mark adapter metadata as local, deterministic, offline, and synthetic.

~~~ts
export class DeterministicAdapter implements DreamingAdapter {
  describe = () => ({ id: "local-v1", deterministic: true, network: false, synthetic: true });
  async extractClaims() { return ok(goldenClaimCandidates); }
  async generateHypotheses() { return ok(goldenHypotheses); }
  async narrate(request: NarrativeRequest) {
    return ok(renderWakeTemplate(request.model));
  }
}
~~~

- [ ] **Step 5: Verify and commit**

Run: npm test -- src/domain/evidence.test.ts

Expected: invalid anchors and simulated claim kinds fail; golden anchors pass.

Commit: git add dreaming-memory-lab/src/adapters dreaming-memory-lab/src/domain/evidence* && git commit -m "feat: ground dreaming adapter outputs"

## Task 5: Implement conflict detection and scenario simulation

**Files:**
- Create: dreaming-memory-lab/src/domain/conflicts.ts
- Create: dreaming-memory-lab/src/domain/simulator.ts
- Create: dreaming-memory-lab/src/domain/simulator.test.ts

- [ ] **Step 1: Write the golden simulation test**

~~~ts
it("finds three conflicts and two zero-hard-violation branches", () => {
  const conflicts = detectConflicts(tokyoFixture);
  expect(conflicts.map(item => item.category)).toEqual([
    "capacity", "mobility", "opening_hours"
  ]);

  const scenarios = simulateScenarios(tokyoFixture, conflicts);
  expect(scenarios).toHaveLength(2);
  expect(scenarios[0].metrics).toMatchObject({ totalCny: 18870, walkingKmDay2: 6.4 });
  expect(scenarios[1].metrics).toMatchObject({ totalCny: 19330, walkingKmDay2: 4.1 });
  expect(scenarios.every(item => item.hardViolations.length === 0)).toBe(true);
});
~~~

- [ ] **Step 2: Implement predicate-specific conflict rules**

Use explicit preference precedence only for preference/intent predicates. Use valid InventorySnapshot or transaction facts for price, capacity, order, and opening predicates. Return stable conflict IDs and evidence dependency lists.

~~~ts
const rules: ConflictRule[] = [
  capacityRule({ occupants: 4 }),
  mobilityRule({ maxDailyWalkingKm: 7, requiredStairs: false }),
  openingHoursRule(),
  budgetRule({ maxTotalCny: 20000 })
];

export function detectConflicts(context: DreamFixture) {
  return rules.flatMap(rule => rule.evaluate(context)).sort(byStableId);
}
~~~

- [ ] **Step 3: Implement deterministic patches and ranking**

Build minimal-change and comfort-first patches. Validate capacity, total budget, walking threshold, stair access, and opening hours. Drop hard failures, then sort by risk, explicit current preference, change disturbance, cost, and stable ID.

~~~ts
export function simulateScenarios(fixture: DreamFixture, conflicts: Conflict[]): Scenario[] {
  return [minimalPatch, comfortPatch]
    .map(patch => evaluatePatch(fixture, conflicts, patch))
    .filter(item => item.hardViolations.length === 0)
    .sort(compareScenarioRank);
}
~~~

- [ ] **Step 4: Add expiry blocking**

When a required dynamic premise is not current at fixedClock, set scenario status to needs_refresh, proposal timeStatus to expired or stale, and prohibit feasible and zero-hard-violation labels.

~~~ts
if (requiredPremises.some(item => getTimeStatus(item, fixedClock) !== "current")) {
  return { ...scenario, status: "needs_refresh", feasible: false, zeroHardConflict: false };
}
~~~

- [ ] **Step 5: Verify and commit**

Run: npm test -- src/domain/simulator.test.ts

Expected: golden metrics pass and an expired-fixture variant is blocked.

Commit: git add dreaming-memory-lab/src/domain/conflicts* dreaming-memory-lab/src/domain/simulator* && git commit -m "feat: simulate safe itinerary branches"

## Task 6: Orchestrate the eleven-stage Dream Run

**Files:**
- Create: dreaming-memory-lab/src/domain/runDream.ts
- Create: dreaming-memory-lab/src/domain/runDream.test.ts

- [ ] **Step 1: Write the replay determinism test**

~~~ts
it("replays the same manifest to the same output signature", async () => {
  const first = await runDream(tokyoFixture, deterministicAdapter);
  const second = await runDream(tokyoFixture, deterministicAdapter);
  expect(first.outputSignature).toBe(second.outputSignature);
  expect(first.counts).toEqual({
    episodes: 9, claims: 12, conflicts: 3, hypotheses: 3, scenarios: 2, proposals: 2
  });
});
~~~

- [ ] **Step 2: Implement stages**

Freeze, Replay, Extract, Consolidate, Resolve, Incubate, Simulate, Critique, Rank, Wake, and ReviewReady. Each StageResult stores input IDs, output IDs, warnings, deterministic durationUnits, and status; wall-clock UI animation is not part of the signature.

~~~ts
const stages: DreamStageHandler[] = [
  freeze, replay, extract, consolidate, resolve, incubate,
  simulate, critique, rank, wake, reviewReady
];

for (const stage of stages) {
  signal.throwIfAborted();
  state = await stage(state, adapter);
}
~~~

- [ ] **Step 3: Add cancellation and new-event behavior**

Accept AbortSignal. A cancellation returns canceled with no proposal commit. New episodes after watermark do not change the frozen snapshot and set newEventsPending.

~~~ts
return {
  ...state,
  status: signal.aborted ? "canceled" : "completed",
  newEventsPending: repository.latestWatermark() !== state.inputWatermark
};
~~~

- [ ] **Step 4: Verify and commit**

Run: npm test -- src/domain/runDream.test.ts

Expected: identical signature and counts; cancel and new-event tests pass.

Commit: git add dreaming-memory-lab/src/domain/runDream* && git commit -m "feat: orchestrate deterministic dream runs"

## Task 7: Implement plan review, memory promotion, CAS commit, and undo

**Files:**
- Create: dreaming-memory-lab/src/domain/review.ts
- Create: dreaming-memory-lab/src/domain/review.test.ts

- [ ] **Step 1: Write failing review tests**

~~~ts
it("accepts only against the matching plan head and snapshot", async () => {
  const next = await acceptProposal(baseProjection, comfortProposal);
  expect(next.activePlan.id).toBe("plan_v4_draft");
  await expect(acceptProposal(next, comfortProposal)).rejects.toThrow("stale");
});

it("undo restores plan content but advances audit", async () => {
  const accepted = await acceptProposal(baseProjection, comfortProposal);
  const undone = await undoPlanReview(accepted, accepted.lastReview.id);
  expect(undone.planContentSignature).toBe(baseProjection.planContentSignature);
  expect(undone.auditSignature).not.toBe(baseProjection.auditSignature);
});
~~~

- [ ] **Step 2: Implement CAS accept**

Validate basePlanVersionId, inputSnapshotSignature, current required premises, validationSignature, and idempotencyKey before atomically appending PlanVersion and ReviewAction.

~~~ts
if (projection.activePlan.id !== proposal.basePlanVersionId) throw new StaleProposalError();
if (projection.snapshotSignature !== proposal.inputSnapshotSignature) throw new StaleProposalError();
assertCurrentPremises(proposal.requiredPremiseIds, projection);
assertValidationSignature(proposal);
return appendPlanAndReviewAtomically(projection, proposal);
~~~

- [ ] **Step 3: Implement MemoryProposal lifecycle**

Implement confirm, reject, defer, expire, delete, and undo. A pending memory cannot affect scenario validation or ranking. Confirmed memory uses family-trip scope and a separate audit action from plan acceptance.

~~~ts
export function confirmMemory(projection: LabProjection, proposal: MemoryProposal) {
  if (proposal.status !== "needs_confirmation") throw new ReviewStateError();
  const claim = { ...proposal.candidateClaim, status: "confirmed", scope: "family-trip" as const };
  return appendMemoryAndReviewAtomically(projection, proposal, claim);
}
~~~

- [ ] **Step 4: Implement undo branches**

No successor: append reversal and move active head to parent. Existing successor: return requires_resolution with cascade, branch, and cancel options. Duplicate undo returns the existing reversal.

~~~ts
if (findExistingReversal(reviewId)) return existingReversal;
if (hasSuccessor(reviewId)) return { status: "requires_resolution", options: ["cascade", "branch", "cancel"] };
return appendReversalAndMoveHead(projection, reviewId);
~~~
- [ ] **Step 5: Verify and commit**

Run: npm test -- src/domain/review.test.ts

Expected: CAS, concurrency, memory lifecycle, idempotency, successor handling, and three-signature tests pass.

Commit: git add dreaming-memory-lab/src/domain/review* && git commit -m "feat: review and undo dreaming proposals"

## Task 8: Build the application store and persistent demo session

**Files:**
- Create: dreaming-memory-lab/src/state/labStore.ts
- Create: dreaming-memory-lab/src/state/labStore.test.ts

- [ ] **Step 1: Write command-level tests**

Test resetDemo, startDream, cancelDream, selectScenario, acceptPlan, confirmMemory, undoPlan, undoMemory, switchPerspective, and load corruption fallback.

- [ ] **Step 2: Implement a focused external-store API**

~~~ts
export interface LabCommands {
  resetDemo(): Promise<void>;
  startDream(options?: { skipPlayback?: boolean }): Promise<void>;
  cancelDream(): void;
  acceptPlan(proposalId: string): Promise<void>;
  confirmMemory(memoryProposalId: string): Promise<void>;
  undoPlan(reviewId: string): Promise<void>;
  undoMemory(reviewId: string): Promise<void>;
}
~~~

Persist only demoSessionId, guided step, selected scenario, review actions, and current perspective. Derive all domain results from fixture and committed events. Corrupt storage falls back to read-only fixture and surfaces a reset warning.

~~~ts
export function createLabStore(repository: LabRepository) {
  return {
    getSnapshot: () => repository.getProjection(),
    subscribe: repository.subscribe,
    commands: createCommands(repository)
  };
}
~~~

- [ ] **Step 3: Verify and commit**

Run: npm test -- src/state/labStore.test.ts

Expected: command tests pass and storage corruption is recoverable.

Commit: git add dreaming-memory-lab/src/state && git commit -m "feat: add dreaming lab application store"

## Task 9: Build the app shell, Guided Start, and Awake Context

**Files:**
- Create: dreaming-memory-lab/src/app/App.tsx
- Create: dreaming-memory-lab/src/components/AppShell.tsx
- Create: dreaming-memory-lab/src/components/StatusBadge.tsx
- Create: dreaming-memory-lab/src/features/guided/GuidedDemo.tsx
- Create: dreaming-memory-lab/src/features/guided/GuidedStart.tsx
- Create: dreaming-memory-lab/src/features/guided/AwakeContext.tsx
- Create: dreaming-memory-lab/src/features/guided/guided.test.tsx

- [ ] **Step 1: Write the Guided Start interaction test**

~~~tsx
it("starts the five-step story and preserves context across perspective changes", async () => {
  render(<App />);
  await user.click(screen.getByRole("button", { name: "开始 5 分钟演示" }));
  expect(screen.getByText("2 / 5")).toBeVisible();
  expect(screen.getByText("Plan V3")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "工程视角" }));
  expect(screen.getByText("Plan V3")).toBeVisible();
});
~~~

- [ ] **Step 2: Build the three-route shell**

Top navigation is Guided Demo, Lab, Research. Add the “同一场梦，两种视角” Product/Engineer control, Local Deterministic badge, synthetic-data notice, keyboard focus, and skip-to-content.

~~~tsx
<AppShell
  routes={["guided", "lab", "research"]}
  perspective={perspective}
  onPerspectiveChange={setPerspective}
>
  {route === "guided" && <GuidedDemo />}
  {route === "lab" && <LabPage />}
  {route === "research" && <ResearchPage />}
</AppShell>
~~~

- [ ] **Step 3: Build Guided Start**

Render the 15-second comparison:

- Summary: repeats “grandmother joined, knee discomfort”.
- Dreaming: updates trip constraints, finds three old-plan conflicts, simulates two safe branches, submits reviewable drafts.

Add result metrics: three risks, two branches, zero external operations.

~~~tsx
<ComparisonStrip
  summary="复述：奶奶加入、膝盖不适"
  dreaming="更新约束 → 检查旧计划 → 模拟 2 个分支 → 提交审核"
/>
<MetricRow values={[["风险", "3"], ["安全分支", "2"], ["外部操作", "0"]]} />
~~~

- [ ] **Step 4: Build Awake Context**

Show V3 itinerary timeline, new-event rail, hard/soft constraint cards, Trigger Card, fixed clock, inventory validity, and Start Dream action.

~~~tsx
<TriggerCard
  reasons={["9 个新事件", "Plan 发生变化", "当前为手动演示"]}
  watermark="episode_009"
  cooldown="ready"
/>
~~~

- [ ] **Step 5: Verify and commit**

Run: npm test -- src/features/guided/guided.test.tsx

Expected: guided navigation and perspective preservation pass.

Commit: git add dreaming-memory-lab/src/app dreaming-memory-lab/src/components dreaming-memory-lab/src/features/guided && git commit -m "feat: add guided dreaming story"

## Task 10: Build Dream Run, Wake Report, comparison, and evidence drawers

**Files:**
- Create: dreaming-memory-lab/src/features/guided/DreamRunView.tsx
- Create: dreaming-memory-lab/src/features/guided/WakeReport.tsx
- Create: dreaming-memory-lab/src/features/guided/ScenarioCompare.tsx
- Create: dreaming-memory-lab/src/components/EvidenceDrawer.tsx
- Create: dreaming-memory-lab/src/components/EngineerDrawer.tsx
- Create: dreaming-memory-lab/src/features/guided/wake.test.tsx

- [ ] **Step 1: Write the visible-results test**

~~~tsx
it("shows macro stages, two branches, and a traceable evidence chain", async () => {
  render(<App />);
  await runGuidedDream(user);
  expect(screen.getByText("回忆 Recall")).toBeVisible();
  expect(screen.getByText("舒适优先")).toBeVisible();
  expect(screen.getByText("¥19,330")).toBeVisible();
  await user.click(screen.getByRole("button", { name: /查看房型证据/ }));
  expect(screen.getByText(/Proposal → Scenario → Claim → SourceRef/)).toBeVisible();
});
~~~

- [ ] **Step 2: Build four macro stages and eleven-stage trace**

Product View uses Recall, Reconcile, Imagine, Wake. EngineerDrawer renders the eleven immutable StageResults, manifest fields, counts, true kernel duration, signatures, and warnings.

~~~tsx
const macroStages = [
  ["recall", "回忆 Recall"],
  ["reconcile", "校对 Reconcile"],
  ["imagine", "推演 Imagine"],
  ["wake", "醒来 Wake"]
] as const;
<DreamStageTrack stages={macroStages} active={playbackStage} skippable />
~~~

- [ ] **Step 3: Build Wake Report and Candidate Memory**

Separate “记忆变化” from “行程变化”. Candidate Memory displays support evidence, counter-evidence, family-trip scope, and needs-confirmation state; it never appears as an applied preference.

~~~tsx
<WakeSection title="记忆变化">
  <MemoryProposalCard proposal={memoryProposal} applied={false} />
</WakeSection>
<WakeSection title="行程变化">
  <ScenarioCompare scenarios={scenarios} />
</WakeSection>
~~~

- [ ] **Step 4: Build comparison and evidence**

Compare exact total price, walking, capacity, stairs, opening conflicts, disturbance, and time status. Every card repeats Synthetic Data, asOf, expiresAt, Hypothetical, and 未预订. EvidenceDrawer provides a readable chain and raw source excerpt.

~~~tsx
<ScenarioCard
  title="舒适优先"
  metrics={{ totalCny: 19330, walkingKmDay2: 4.1, hardViolations: 0 }}
  labels={["Synthetic Data", "Hypothetical", "未预订"]}
  onEvidence={() => openEvidence(proposal.id)}
/>
~~~

- [ ] **Step 5: Verify and commit**

Run: npm test -- src/features/guided/wake.test.tsx

Expected: stages, metrics, candidate separation, and evidence drawer pass.

Commit: git add dreaming-memory-lab/src/features/guided dreaming-memory-lab/src/components && git commit -m "feat: visualize dream run and wake report"

## Task 11: Build review, versions, replay, and failure states

**Files:**
- Create: dreaming-memory-lab/src/features/guided/ReviewVersions.tsx
- Create: dreaming-memory-lab/src/components/VersionRail.tsx
- Create: dreaming-memory-lab/src/components/FailurePanel.tsx
- Create: dreaming-memory-lab/src/features/guided/review.test.tsx

- [ ] **Step 1: Write the complete review test**

Test plan accept creates V4 Draft and no booking, memory confirm is separate, plan undo restores V3 content signature, memory undo removes the confirmed projection, and audit signature continues.

- [ ] **Step 2: Build review actions**

Support accept, edit, reject, defer, confirm memory, and clear disabled states. Show CAS prerequisites and disable accept for stale or expired proposals.

~~~tsx
<button
  disabled={proposal.timeStatus !== "current" || proposal.reviewStatus !== "ready"}
  onClick={() => commands.acceptPlan(proposal.id)}
>
  接受为 V4 草案
</button>
~~~

- [ ] **Step 3: Build versions and replay**

Show V3 → V4 Draft → reversal, three signatures, immutable review actions, replay button, and the fixed completion message. Add safe resolution UI for successor-version undo.

~~~tsx
<VersionRail versions={versions} reviews={reviews} />
<SignatureGrid
  plan={projection.planContentSignature}
  dream={run.outputSignature}
  audit={projection.auditSignature}
/>
~~~

- [ ] **Step 4: Build failure variants**

Add preview toggles for adapter timeout, stale snapshot, expired inventory, no feasible branch, invalid evidence, and corrupted storage. Every failure names the cause and safe recovery action.

~~~tsx
<FailurePanel
  code="expired_inventory"
  title="必要库存快照已过期"
  recovery="刷新前提或回到本地黄金场景"
  blocksCommit
/>
~~~

- [ ] **Step 5: Verify and commit**

Run: npm test -- src/features/guided/review.test.tsx

Expected: review/undo/failure flows pass.

Commit: git add dreaming-memory-lab/src/features/guided dreaming-memory-lab/src/components && git commit -m "feat: review versions and safe failures"

## Task 12: Build Lab, Research, and Evaluations

**Files:**
- Create: dreaming-memory-lab/src/features/lab/LabPage.tsx
- Create: dreaming-memory-lab/src/features/lab/EvaluationPanel.tsx
- Create: dreaming-memory-lab/src/features/research/ResearchPage.tsx
- Create: dreaming-memory-lab/src/data/research.ts
- Create: dreaming-memory-lab/src/features/research/research.test.tsx

- [ ] **Step 1: Write the offline research test**

Assert that OpenAI, Anthropic, Letta, Honcho, OpenClaw, Zep, LangMem, Mem0, Booking.com, Expedia, and academic boundaries render from local data without a fetch call.

- [ ] **Step 2: Build Lab**

Provide Run, Evidence, Versions, and Evaluations sub-tabs. Reuse the same store and domain output as Guided Demo; do not duplicate rules.

~~~tsx
<LabTabs
  tabs={["run", "evidence", "versions", "evaluations"]}
  projection={useLabProjection()}
/>
~~~

- [ ] **Step 3: Build Research**

Render industry comparison, “Dreaming is not one protocol”, OTA trust implications, biological analogy boundaries, sources with accessed dates, and fact/inference badges.

~~~ts
export const researchEntries: ResearchEntry[] = [
  { id: "openai", label: "OpenAI", mechanism: "background synthesis", evidence: "official", naming: "Dreaming" },
  { id: "anthropic", label: "Claude Dreams", mechanism: "clone and review", evidence: "official", naming: "Dreams" },
  { id: "zep", label: "Zep / Graphiti", mechanism: "temporal provenance", evidence: "official", naming: "Observations" }
];
~~~

- [ ] **Step 4: Build Evaluations**

Show golden truth, deterministic replay, provenance coverage, stale blocking, no external operations, and test-status cards. Label bundled results as demo fixtures until tests run.

~~~tsx
<EvaluationCard label="确定性重放" value="PASS" evidence={run.outputSignature.slice(0, 12)} />
<EvaluationCard label="来源覆盖" value="100%" evidence="所有 Proposal 均有 EvidenceAnchor" />
<EvaluationCard label="外部操作" value="0" evidence="Dream Sandbox 只读" />
~~~

- [ ] **Step 5: Verify and commit**

Run: npm test -- src/features/research/research.test.tsx

Expected: local research content passes with global fetch mocked to throw.

Commit: git add dreaming-memory-lab/src/features/lab dreaming-memory-lab/src/features/research dreaming-memory-lab/src/data/research.ts && git commit -m "feat: add lab research and evaluations"

## Task 13: Apply the visual system and accessibility behavior

**Files:**
- Create: dreaming-memory-lab/src/styles/tokens.css
- Create: dreaming-memory-lab/src/styles/base.css
- Create: dreaming-memory-lab/src/styles/layout.css
- Create: dreaming-memory-lab/src/styles/components.css
- Modify: dreaming-memory-lab/src/main.tsx
- Test: dreaming-memory-lab/tests/e2e/accessibility.spec.ts

- [ ] **Step 1: Add tokens**

Use paper #F6F1E8, ink #11161D, night #18212B, coral risk, teal verified, gold confirmation, and purple hypothetical. Define radius, shadow, spacing, readable font fallbacks, and status outlines.

~~~css
:root {
  --paper: #f6f1e8;
  --ink: #11161d;
  --night: #18212b;
  --risk: #df7456;
  --verified: #3a9c83;
  --confirm: #d1a43b;
  --hypothetical: #8f78c8;
  --radius-lg: 20px;
}
~~~

- [ ] **Step 2: Implement day/night state transitions**

Awake uses paper; Dreaming uses night; Wake returns to a bright report; Accepted uses teal but says 未预订; Undone returns to V3 while audit remains visible. Use solid facts, dashed inference, gold dashed memory candidates, purple simulated cards, and gray stale states.

~~~css
[data-phase="dreaming"] { background: var(--night); color: #edf1ef; }
[data-kind="inferred"] { border-style: dashed; }
[data-kind="memory-proposal"] { border: 2px dashed var(--confirm); }
[data-kind="scenario"] { border-color: var(--hypothetical); }
[data-time-status="expired"] { filter: grayscale(0.75); opacity: 0.7; }
~~~

- [ ] **Step 3: Add responsive and reduced-motion behavior**

Desktop is three-column at 1440×900; mobile becomes stacked at 390×844 with sticky review actions. Disable playback animation under prefers-reduced-motion and preserve true compute duration.

~~~css
@media (max-width: 760px) {
  .workbench { grid-template-columns: 1fr; }
  .review-actions { position: sticky; bottom: 0; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
}
~~~
- [ ] **Step 4: Add accessibility E2E assertions**

Check keyboard navigation, labeled drawers, focus return, non-color status text, skip link, reduced motion, and list alternative for graph content.

- [ ] **Step 5: Verify and commit**

Run: npm run build && npm run test:e2e -- tests/e2e/accessibility.spec.ts

Expected: responsive build and accessibility test pass.

Commit: git add dreaming-memory-lab/src/styles dreaming-memory-lab/src/main.tsx dreaming-memory-lab/tests/e2e && git commit -m "feat: polish dreaming lab experience"

## Task 14: Write the complete project documentation

**Files:**
- Create: dreaming-memory-lab/README.md
- Create: dreaming-memory-lab/docs/PRD.md
- Create: dreaming-memory-lab/docs/RESEARCH.md
- Create: dreaming-memory-lab/docs/ARCHITECTURE.md
- Create: dreaming-memory-lab/docs/DATA_MODEL.md
- Create: dreaming-memory-lab/docs/DESIGN_RATIONALE.md
- Create: dreaming-memory-lab/docs/EVALUATION.md
- Create: dreaming-memory-lab/docs/SECURITY_AND_PRIVACY.md
- Create: dreaming-memory-lab/docs/DEMO_SCRIPT.md
- Create: dreaming-memory-lab/docs/LLM_ADAPTER.md

- [ ] **Step 1: Write README**

Include outcome, screenshots, Node requirement, npm ci, npm run dev, npm run verify, offline guarantee, synthetic-data warning, and optional sidecar boundary.

~~~markdown
# Dreaming Memory Lab

An offline-first OTA travel Agent memory consolidation and controlled simulation demo.

## Run

1. npm ci
2. npm run dev
3. Open the printed localhost URL and choose “开始 5 分钟演示”.

All travel inventory is synthetic. Accepting a proposal creates a draft only.
~~~

- [ ] **Step 2: Split the approved design into focused documents**

Each document must state status, audience, scope, acceptance criteria, explicit non-goals, and links back to the approved design spec. RESEARCH must distinguish official fact, product inference, academic analogy, and unverified frontier work.

~~~markdown
> Status: Implemented demo baseline
> Audience: AI PM and engineering
> Source of truth: ../../docs/superpowers/specs/2026-08-01-ota-dreaming-memory-lab-design.md

## Scope
## Decisions
## Acceptance criteria
## Non-goals
## Evidence
~~~

- [ ] **Step 3: Write the timed Demo Script**

Use the five approved beats, speaker notes, exact click path, expected screen, fallback if animation or sidecar fails, and a 30-second abbreviated version.

~~~markdown
| Time | Click | Screen | Speaker line |
|---|---|---|---|
| 0:00 | 开始 5 分钟演示 | Result hook | “摘要复述新信息，Dreaming 检查旧计划。” |
| 0:30 | 下一步 | Awake Context | “九个事件触发了一次只读 Dream。” |
| 1:05 | 开始 Dream | Dream Run | “真实计算与回放动画分离。” |
| 1:45 | 查看醒来报告 | Compare | “三个冲突，两条零硬约束分支。” |
| 3:30 | 接受草案 / Undo | Versions | “Plan 恢复，Audit 保留。” |
~~~

- [ ] **Step 4: Scan for incomplete markers and broken local links**

Run: rg -n "TO[D]O|TB[D]|fill[ -]in|place[ -]holder|待[补定]" dreaming-memory-lab/README.md dreaming-memory-lab/docs

Expected: no matches.

- [ ] **Step 5: Commit**

Commit: git add dreaming-memory-lab/README.md dreaming-memory-lab/docs && git commit -m "docs: complete dreaming lab product package"

## Task 15: Add full offline E2E, screenshot, and performance verification

**Files:**
- Create: dreaming-memory-lab/tests/e2e/guided-demo.spec.ts
- Create: dreaming-memory-lab/tests/e2e/offline.spec.ts
- Create: dreaming-memory-lab/tests/e2e/failures.spec.ts
- Create: dreaming-memory-lab/tests/e2e/visual.spec.ts
- Create: dreaming-memory-lab/tests/performance/kernel.perf.test.ts

- [ ] **Step 1: Test the five-step story**

Automate start, awake context, Dream Run, evidence chain, branch comparison, plan accept, memory confirm, separate undos, replay, and final metrics.

~~~ts
test("completes the guided story", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "开始 5 分钟演示" }).click();
  await page.getByRole("button", { name: "开始 Dream" }).click();
  await page.getByRole("button", { name: "跳过动画" }).click();
  await expect(page.getByText("舒适优先")).toBeVisible();
  await page.getByRole("button", { name: "接受为 V4 草案" }).click();
  await expect(page.getByText("未发生预订或外部写入")).toBeVisible();
});
~~~

- [ ] **Step 2: Enforce runtime offline behavior**

Abort any browser request whose URL is not localhost, record attempted URLs, and assert the array stays empty throughout the complete guided story and Research page.

~~~ts
const external: string[] = [];
await page.route("**/*", route => {
  const url = new URL(route.request().url());
  if (!["127.0.0.1", "localhost"].includes(url.hostname)) {
    external.push(url.href);
    return route.abort();
  }
  return route.continue();
});
expect(external).toEqual([]);
~~~

- [ ] **Step 3: Test failures**

Cover stale CAS, concurrent accept, duplicate undo, successor undo, expired Proposal, irrelevant EvidenceAnchor, prompt injection content, malicious HTML, sidecar timeout, cancellation, and new Episode during a run.

~~~ts
for (const failure of ["stale", "expired", "invalid-evidence", "adapter-timeout"]) {
  await page.goto("/?failure=" + failure);
  await expect(page.getByRole("alert")).toContainText(/无法提交|需刷新|证据|超时/);
  await expect(page.getByRole("button", { name: /接受/ })).toBeDisabled();
}
~~~

- [ ] **Step 4: Capture visual acceptance artifacts**

Capture 1440×900 Awake, Running, Wake, Accepted, Undone, Failed and 390×844 mobile Guided Demo into artifacts/screenshots. Inspect every image for clipping, overflow, contrast, and legibility.

- [ ] **Step 5: Run the full verification gate**

Run: npm run test && npm run build && npm run test:e2e

Expected: all tests pass, build succeeds, offline attempted-request count is zero, and screenshots exist.

Commit: git add dreaming-memory-lab/tests dreaming-memory-lab/artifacts && git commit -m "test: verify complete offline dreaming demo"

## Task 16: Create and verify the Feishu design document and whiteboards

**Files:**
- Create: dreaming-memory-lab/feishu/design-document.xml
- Create: dreaming-memory-lab/feishu/boards/dreaming-flow/diagram.json
- Create: dreaming-memory-lab/feishu/boards/memory-provenance/diagram.json
- Create: dreaming-memory-lab/feishu/boards/offline-architecture/diagram.json
- Create: dreaming-memory-lab/feishu/manifest.json

- [ ] **Step 1: Build the rich Feishu XML document**

Use a title, executive callout, decision table, product/engineering grids, acceptance checklist, source bookmarks, and three blank whiteboard blocks. Keep long prose concise and link to the local package docs.

~~~xml
<title>Dreaming Memory Lab｜OTA 旅行 Agent 产品与技术设计</title>
<callout emoji="🌙" background-color="light-blue" border-color="blue">
  <h2>离线记忆整理与受控行程模拟</h2>
  <p>证据、时间、约束和人的决定负责让 Agent 安全地醒来。</p>
</callout>
<h1>关键逻辑画板</h1>
<whiteboard type="blank"></whiteboard>
<whiteboard type="blank"></whiteboard>
<whiteboard type="blank"></whiteboard>
~~~

- [ ] **Step 2: Build three editable board DSL files**

Follow whiteboard-cli schema, layout, typography, connectors, style, and the architecture/flowchart/swimlane scene guides. The boards are:

1. end-to-end Dreaming swimlane;
2. memory layers and Proposal → Scenario → Claim → SourceRef provenance;
3. offline architecture, optional sidecar, and forbidden write boundary.

~~~json
{
  "nodes": [
    {
      "type": "frame",
      "id": "dreaming-flow",
      "layout": "horizontal",
      "gap": 40,
      "padding": 36,
      "children": [
        { "type": "rect", "id": "capture", "text": "Awake Capture", "height": "fit-content" },
        { "type": "rect", "id": "dream", "text": "Dream Sandbox", "height": "fit-content" },
        { "type": "rect", "id": "review", "text": "Human Review", "height": "fit-content" }
      ]
    }
  ]
}
~~~

- [ ] **Step 3: Render and inspect PNG previews**

Render each DSL locally. Inspect text clipping, line crossings, grouping, color meaning, and completeness. Iterate no more than two rounds before using Mermaid fallback.

~~~bash
npx --no-install @larksuite/whiteboard-cli -i dreaming-memory-lab/feishu/boards/dreaming-flow/diagram.json -o dreaming-memory-lab/feishu/boards/dreaming-flow/diagram.png
~~~

- [ ] **Step 4: Create the Feishu document and fill every board**

Create with bot identity if user identity is unavailable, capture document URL and block tokens, perform the required dry-run on every existing token, upload each board with a stable idempotent token, then query each board as an image to confirm it is non-empty.

~~~bash
lark-cli docs +create --api-version v2 --as bot --content "<title>Dreaming Memory Lab｜OTA 旅行 Agent 产品与技术设计</title>"
lark-cli whiteboard +update --whiteboard-token TOKEN --source @board-openapi.json --input_format raw --idempotent-token ota-dream-board-01 --as bot
lark-cli whiteboard +query --whiteboard-token TOKEN --output_as image --output board-preview.png --as bot
~~~
- [ ] **Step 5: Verify the final document and commit the manifest**

Fetch the document outline and keyword sections, record URL, document ID, board tokens, preview paths, revision, identity, and verification timestamps in manifest.json. Do not store access tokens.

Commit: git add dreaming-memory-lab/feishu && git commit -m "docs: add Feishu design delivery"

## Task 17: Final cross-check and integration

**Files:**
- Modify: docs/superpowers/plans/2026-08-01-ota-dreaming-memory-lab.md
- Modify: dreaming-memory-lab/README.md

- [ ] **Step 1: Map every spec requirement to an artifact**

Check FR-01 through FR-10, data models, pipeline stages, safety gates, tests, screenshots, docs, and Feishu boards. Mark completed plan checkboxes only after evidence exists.

- [ ] **Step 2: Re-run verification from a clean install**

Run: cd dreaming-memory-lab && npm ci && npm run verify

Expected: zero failures.

- [ ] **Step 3: Inspect repository scope**

Run: git status --short and git diff --name-only BASE_COMMIT..HEAD

Expected: only docs/superpowers/plans and dreaming-memory-lab paths changed on the feature branch.

- [ ] **Step 4: Integrate the feature branch**

Use the finishing-a-development-branch skill. Fast-forward the original branch only if unrelated dirty root files remain untouched and Git reports no overlap.

- [ ] **Step 5: Deliver**

Provide the absolute project path, dev command, test results, screenshot links, local design/spec links, Feishu document link, board summary, known boundaries, and branch/commit evidence.
