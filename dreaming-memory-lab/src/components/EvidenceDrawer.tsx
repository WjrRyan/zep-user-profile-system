import { useMemo, useRef, type RefObject } from "react";

import type { ReviewProjection } from "../domain/review";
import type { DreamRunResult } from "../domain/runDream";
import type {
  Claim,
  EvidenceAnchor,
  JsonValue,
  Proposal,
  Scenario,
  SourceRef,
} from "../domain/types";
import type { LabStoreSnapshot } from "../state/labStore";
import { useModalDialog } from "./useModalDialog";

export interface EvidenceDrawerProps {
  open: boolean;
  onClose: () => void;
  proposalId: string | null;
  run: DreamRunResult | null;
  projection: ReviewProjection | null;
  snapshot: LabStoreSnapshot;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

interface EvidenceChain {
  proposal: Proposal;
  scenario: Scenario;
  claim: Claim;
  anchor: EvidenceAnchor;
  source: SourceRef;
  excerpt: JsonValue;
}

function decodePointerPart(part: string): string {
  return part.replace(/~1/gu, "/").replace(/~0/gu, "~");
}

function jsonPointerValue(value: JsonValue, pointer: string): JsonValue {
  let current: JsonValue = value;
  for (const rawPart of pointer.slice(1).split("/")) {
    const part = decodePointerPart(rawPart);
    if (Array.isArray(current)) {
      const index = Number(part);
      if (!Number.isSafeInteger(index) || current[index] === undefined) return null;
      current = current[index];
    } else if (current !== null && typeof current === "object") {
      if (!Object.prototype.hasOwnProperty.call(current, part)) return null;
      current = current[part];
    } else {
      return null;
    }
  }
  return current;
}

function sourceExcerpt(source: SourceRef, anchor: EvidenceAnchor): JsonValue {
  if (anchor.jsonPointer !== undefined) {
    return jsonPointerValue(source.content, anchor.jsonPointer);
  }
  if (typeof source.content === "string") {
    return source.content.slice(anchor.textSpan.start, anchor.textSpan.end);
  }
  return source.content;
}

function resolveEvidenceChain(
  proposalId: string | null,
  run: DreamRunResult | null,
  projection: ReviewProjection | null,
  snapshot: LabStoreSnapshot,
): EvidenceChain | null {
  if (proposalId === null || run === null) return null;
  const proposals = projection?.proposals ?? run.proposals;
  const scenarios = projection?.scenarios ?? run.scenarios;
  const claims = projection?.claims ?? run.claims;
  const anchors = projection?.evidenceAnchors ?? snapshot.fixture.evidenceAnchors;
  const sources = projection?.sources ?? snapshot.fixture.sources;

  const proposal = proposals.find((item) => item.id === proposalId);
  if (proposal === undefined) return null;
  const scenario = scenarios.find((item) => item.id === proposal.scenarioId);
  if (scenario === undefined) return null;

  const linkedAnchors = proposal.evidenceRefs
    .map((id) => anchors.find((item) => item.id === id))
    .filter((item): item is EvidenceAnchor => item !== undefined);
  const anchor =
    linkedAnchors.find((item) => item.predicate === "inventory.room_capacity") ??
    linkedAnchors[0];
  if (anchor === undefined) return null;
  const claim = claims.find((item) => item.evidenceRefs.includes(anchor.id));
  const source = sources.find((item) => item.id === anchor.sourceRefId);
  if (claim === undefined || source === undefined) return null;

  return {
    proposal,
    scenario,
    claim,
    anchor,
    source,
    excerpt: sourceExcerpt(source, anchor),
  };
}

function prettyValue(value: JsonValue): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

export function EvidenceDrawer({
  open,
  onClose,
  proposalId,
  run,
  projection,
  snapshot,
  returnFocusRef,
}: EvidenceDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useModalDialog({
    open,
    onClose,
    initialFocusRef: closeRef,
    returnFocusRef,
  });
  const chain = useMemo(
    () => resolveEvidenceChain(proposalId, run, projection, snapshot),
    [projection, proposalId, run, snapshot],
  );

  if (!open) return null;

  return (
    <div className="drawer-layer" data-drawer="evidence">
      <button
        type="button"
        className="drawer-layer__scrim"
        aria-label="关闭 Evidence Chain"
        onClick={onClose}
      />
      <aside
        ref={dialogRef}
        className="drawer evidence-drawer"
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby="evidence-drawer-title"
        aria-describedby="evidence-drawer-description"
      >
        <header className="drawer__header">
          <div>
            <span className="drawer__index">EVIDENCE CHAIN</span>
            <h2 id="evidence-drawer-title">Evidence Chain</h2>
            <p id="evidence-drawer-description">
              只展示本次签名快照中实际存在的对象与原始摘录。
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose}>
            关闭
          </button>
        </header>

        {chain === null ? (
          <div className="evidence-empty" role="alert">
            该 Proposal 没有闭合的可展示证据链；系统不会补造缺失节点。
          </div>
        ) : (
          <div className="evidence-drawer__body">
            <p className="evidence-path-label">
              Proposal.evidenceRefs → Baseline Risk Claim → EvidenceAnchor → SourceRef
            </p>
            <section className="trace-warning" aria-labelledby="evidence-meaning-title">
              <h3 id="evidence-meaning-title">
                基线风险证据，不是分支库存证明
              </h3>
              <p>
                Proposal.evidenceRefs 回指 Plan V3 的容量风险；原始摘录 3
                代表 Plan V3 的旧房型容量。分支容量 4 来自 Hypothetical
                Simulation，不由这个 anchor 单独证明，也不代表已锁定库存。
              </p>
            </section>
            <ol className="evidence-chain" aria-label="证据对象链">
              <li>
                <span>01 · Proposal · evidenceRefs</span>
                <strong>{chain.proposal.id}</strong>
                <p>{chain.proposal.rationale.join(" ")}</p>
              </li>
              <li>
                <span>02 · Scenario Context · Hypothetical</span>
                <strong>{chain.scenario.id}</strong>
                <p>
                  {chain.scenario.status} · hardViolations {chain.scenario.hardViolations.length}
                  {" · "}room_capacity{" "}
                  {String(
                    chain.scenario.simulationValues.find(
                      (item) => item.name === "room_capacity",
                    )?.value ?? "not-simulated",
                  )}
                </p>
              </li>
              <li>
                <span>03 · Baseline Risk Claim · {chain.claim.kind}</span>
                <strong>{chain.claim.id}</strong>
                <p>{chain.claim.predicate} = {prettyValue(chain.claim.value)}</p>
              </li>
              <li>
                <span>04 · EvidenceAnchor</span>
                <strong>{chain.anchor.id}</strong>
                <p>
                  {chain.anchor.predicate} · {chain.anchor.jsonPointer ?? "textSpan"} ·
                  parser {chain.anchor.parserVersion}
                </p>
              </li>
              <li>
                <span>05 · SourceRef · Synthetic Data</span>
                <strong>{chain.source.id}</strong>
                <p>{chain.source.locator}</p>
              </li>
            </ol>

            <section className="source-excerpt" aria-labelledby="source-excerpt-title">
              <div>
                <h3 id="source-excerpt-title">Raw source excerpt</h3>
                <span>
                  asOf {chain.source.asOf ?? chain.source.capturedAt} · expiresAt{" "}
                  {chain.source.expiresAt ?? "not-set"}
                </span>
              </div>
              <pre aria-label="基线原始摘录" tabIndex={0}>
                <code>{prettyValue(chain.excerpt)}</code>
              </pre>
              <dl>
                <div>
                  <dt>quote hash</dt>
                  <dd><code>{chain.anchor.quoteHash}</code></dd>
                </div>
                <div>
                  <dt>consent</dt>
                  <dd>{chain.source.consentScope} · {chain.source.redactionPolicy}</dd>
                </div>
                <div>
                  <dt>allowed uses</dt>
                  <dd>{chain.source.allowedUses.join(" · ")}</dd>
                </div>
              </dl>
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}
