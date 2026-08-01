import { tokyoFixture } from "../data/tokyoFixture";
import {
  validateClaimCandidate,
  validateHypothesisCandidate,
} from "../domain/evidence";
import type { AdapterMeta, AdapterResult } from "../domain/types";
import { domainIds } from "../domain/types";
import {
  adapterFailure,
  adapterSuccess,
  type ClaimCandidate,
  type DreamingAdapter,
  type ExtractRequest,
  type HypothesisCandidate,
  type HypothesisRequest,
  type NarrativeRequest,
  renderWakeTemplate,
} from "./DreamingAdapter";

const metadata: AdapterMeta = {
  id: "local-v1",
  version: "local",
  provider: "local",
  model: "deterministic",
  deterministic: true,
  network: false,
  synthetic: true,
};

const goldenClaimCandidates: ClaimCandidate[] = [
  {
    id: domainIds.claim("claim_candidate_osaka_relaxed_pacing"),
    subject: "traveler_adult_primary",
    predicate: "traveler.prefers_relaxed_pacing",
    value: "安排太紧，步行太多，下午需要留白",
    kind: "inferred",
    scope: "global",
    evidenceRefs: [domainIds.evidenceAnchor("anchor_osaka_feedback")],
    premiseIds: [domainIds.sourceRef("source_osaka_feedback_2025")],
  },
  {
    id: domainIds.claim("claim_candidate_budget_ceiling"),
    subject: "trip_tokyo_family_2026",
    predicate: "trip.max_total_cny",
    value: 20_000,
    kind: "declared",
    scope: "trip",
    evidenceRefs: [domainIds.evidenceAnchor("anchor_budget_ceiling")],
    premiseIds: [domainIds.sourceRef("source_tokyo_budget_declared")],
  },
  {
    id: domainIds.claim("claim_candidate_plan_v3_total"),
    subject: "plan_version_tokyo_v3",
    predicate: "plan.total_cny",
    value: 18_250,
    kind: "observed",
    scope: "trip",
    evidenceRefs: [domainIds.evidenceAnchor("anchor_plan_v3_total")],
    premiseIds: [domainIds.planVersion("plan_version_tokyo_v3")],
  },
  {
    id: domainIds.claim("claim_candidate_grandma_joins"),
    subject: "traveler_grandma",
    predicate: "traveler.joins_trip",
    value: true,
    kind: "declared",
    scope: "traveler",
    evidenceRefs: [domainIds.evidenceAnchor("anchor_grandma_joined")],
    premiseIds: [domainIds.sourceRef("source_tokyo_grandma_joined")],
  },
  {
    id: domainIds.claim("claim_candidate_party_size_4"),
    subject: "trip_tokyo_family_2026",
    predicate: "trip.party_size",
    value: 4,
    kind: "declared",
    scope: "trip",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_party_size_after_grandma"),
    ],
    premiseIds: [domainIds.sourceRef("source_tokyo_grandma_joined")],
  },
  {
    id: domainIds.claim("claim_candidate_grandma_knee_discomfort"),
    subject: "traveler_grandma",
    predicate: "traveler.knee_discomfort",
    value: true,
    kind: "declared",
    scope: "traveler",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_grandma_knee_discomfort"),
    ],
    premiseIds: [
      domainIds.sourceRef("source_tokyo_grandma_knee_discomfort"),
    ],
  },
  {
    id: domainIds.claim("claim_candidate_grandma_daily_walking"),
    subject: "traveler_grandma",
    predicate: "traveler.max_daily_walking_km",
    value: 7,
    kind: "declared",
    scope: "traveler",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_grandma_max_daily_walking_km"),
    ],
    premiseIds: [
      domainIds.sourceRef("source_tokyo_grandma_knee_discomfort"),
    ],
  },
  {
    id: domainIds.claim("claim_candidate_grandma_no_stairs"),
    subject: "traveler_grandma",
    predicate: "traveler.allow_unavoidable_stairs",
    value: false,
    kind: "declared",
    scope: "traveler",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_grandma_allow_unavoidable_stairs"),
    ],
    premiseIds: [
      domainIds.sourceRef("source_tokyo_grandma_knee_discomfort"),
    ],
  },
  {
    id: domainIds.claim("claim_candidate_hotel_capacity"),
    subject: "hotel_tokyo_bay_family",
    predicate: "inventory.room_capacity",
    value: 3,
    kind: "observed",
    scope: "trip",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_hotel_room_capacity"),
    ],
    premiseIds: [
      domainIds.inventorySnapshot("inventory_hotel_tokyo_bay_family_v1"),
    ],
  },
  {
    id: domainIds.claim("claim_candidate_attraction_closed_tuesday"),
    subject: "attraction_wangan_digital_art_museum",
    predicate: "inventory.closed_weekday",
    value: "Tuesday",
    kind: "observed",
    scope: "trip",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_attraction_closed_tuesday"),
    ],
    premiseIds: [
      domainIds.inventorySnapshot(
        "inventory_attraction_wangan_digital_art_v1",
      ),
    ],
  },
  {
    id: domainIds.claim("claim_candidate_attraction_closed_at_visit"),
    subject: "attraction_wangan_digital_art_museum",
    predicate: "inventory.open_at_scheduled_time",
    value: false,
    kind: "observed",
    scope: "trip",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_attraction_closed_at_visit"),
    ],
    premiseIds: [
      domainIds.inventorySnapshot(
        "inventory_attraction_wangan_digital_art_v1",
      ),
      domainIds.planVersion("plan_version_tokyo_v3"),
    ],
  },
  {
    id: domainIds.claim("claim_candidate_attractions_must_be_open"),
    subject: "trip_tokyo_family_2026",
    predicate: "trip.attractions_must_be_open",
    value: true,
    kind: "observed",
    scope: "trip",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_attractions_must_be_open"),
    ],
    premiseIds: [
      domainIds.sourceRef("source_trip_constraint_policy_v1"),
    ],
  },
];

const goldenHypotheses: HypothesisCandidate[] = [
  {
    id: domainIds.hypothesis("hypothesis_capacity_mismatch"),
    premiseIds: [
      domainIds.claim("claim_candidate_party_size_4"),
      domainIds.inventorySnapshot("inventory_hotel_tokyo_bay_family_v1"),
    ],
    question: "四位同行者是否需要容量至少为四人的住宿替代方案？",
    expectedImpact: "消除当前三人房的容量硬冲突。",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_party_size_after_grandma"),
      domainIds.evidenceAnchor("anchor_hotel_room_capacity"),
    ],
  },
  {
    id: domainIds.hypothesis("hypothesis_mobility_pacing"),
    premiseIds: [
      domainIds.claim("claim_candidate_grandma_daily_walking"),
      domainIds.claim("claim_candidate_grandma_no_stairs"),
      domainIds.claim("claim_candidate_osaka_relaxed_pacing"),
      domainIds.planVersion("plan_version_tokyo_v3"),
    ],
    question: "降低每日步行并保留下午留白能否满足全家节奏？",
    expectedImpact: "减少移动性风险并回应既有大阪节奏反馈。",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_grandma_max_daily_walking_km"),
      domainIds.evidenceAnchor("anchor_grandma_allow_unavoidable_stairs"),
      domainIds.evidenceAnchor("anchor_osaka_feedback"),
      domainIds.evidenceAnchor("anchor_plan_v3_total"),
    ],
  },
  {
    id: domainIds.hypothesis("hypothesis_opening_replacement"),
    premiseIds: [
      domainIds.claim("claim_candidate_attractions_must_be_open"),
      domainIds.inventorySnapshot(
        "inventory_attraction_wangan_digital_art_v1",
      ),
      domainIds.planVersion("plan_version_tokyo_v3"),
    ],
    question: "是否应把周二闭馆景点替换到开放时段或改选其他景点？",
    expectedImpact: "消除营业时间硬冲突并保留同日行程可行性。",
    evidenceRefs: [
      domainIds.evidenceAnchor("anchor_attraction_closed_tuesday"),
      domainIds.evidenceAnchor("anchor_attraction_closed_at_visit"),
      domainIds.evidenceAnchor("anchor_attractions_must_be_open"),
      domainIds.evidenceAnchor("anchor_plan_v3_total"),
    ],
  },
];

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class DeterministicAdapter implements DreamingAdapter {
  describe(): AdapterMeta {
    return { ...metadata };
  }

  async extractClaims(
    request: ExtractRequest,
  ): Promise<AdapterResult<ClaimCandidate[]>> {
    if (!request.snapshotRefs.includes(tokyoFixture.id)) {
      return adapterFailure(metadata, {
        code: "deterministic_fixture_required",
        message: "approved deterministic fixture is required",
        retryable: false,
      });
    }

    try {
      await Promise.all(
        goldenClaimCandidates.map((candidate) =>
          validateClaimCandidate(
            candidate,
            request.evidenceAnchors,
            request.sources,
            request.policy,
          ),
        ),
      );
    } catch {
      return adapterFailure(metadata, {
        code: "deterministic_grounding_error",
        message: "deterministic candidates failed grounding",
        retryable: false,
      });
    }

    return adapterSuccess(clone(goldenClaimCandidates), metadata);
  }

  async generateHypotheses(
    request: HypothesisRequest,
  ): Promise<AdapterResult<HypothesisCandidate[]>> {
    if (!request.snapshotRefs.includes(tokyoFixture.id)) {
      return adapterFailure(metadata, {
        code: "deterministic_fixture_required",
        message: "approved deterministic fixture is required",
        retryable: false,
      });
    }

    try {
      await Promise.all(
        goldenHypotheses.map((candidate) =>
          validateHypothesisCandidate(candidate, request),
        ),
      );
    } catch {
      return adapterFailure(metadata, {
        code: "deterministic_grounding_error",
        message: "deterministic hypotheses failed grounding",
        retryable: false,
      });
    }

    return adapterSuccess(clone(goldenHypotheses), metadata);
  }

  async narrate(request: NarrativeRequest): Promise<AdapterResult<string>> {
    try {
      return adapterSuccess(renderWakeTemplate(request), metadata);
    } catch {
      return adapterFailure(metadata, {
        code: "deterministic_narrative_error",
        message: "approved wake narration could not be rendered",
        retryable: false,
      });
    }
  }
}

export const deterministicAdapter = new DeterministicAdapter();
