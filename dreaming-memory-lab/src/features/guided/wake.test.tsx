import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { DeterministicAdapter } from "../../adapters/DeterministicAdapter";
import { EngineerDrawer } from "../../components/EngineerDrawer";
import { tokyoFixture } from "../../data/tokyoFixture";
import { createLabProjection } from "../../domain/review";
import { runDream, type DreamRunResult } from "../../domain/runDream";
import type { LabStoreSnapshot } from "../../state/labStore";
import { createLabStore } from "../../state/labStore";
import { DreamRunView } from "./DreamRunView";
import { WakeReport } from "./WakeReport";

let result: DreamRunResult;
let snapshot: LabStoreSnapshot;
let commands: ReturnType<typeof createLabStore>["commands"];

beforeAll(async () => {
  result = await runDream(tokyoFixture, new DeterministicAdapter());
  const projection = await createLabProjection(tokyoFixture, result);
  const store = createLabStore();
  commands = store.commands;
  snapshot = {
    ...store.getSnapshot(),
    result,
    projection,
    wakeReport: result.wakeReport,
    phase: "wake",
    playback: {
      status: "completed",
      macro: "wake",
      engineStage: "review_ready",
    },
    selectedScenarioId: result.scenarios[0]?.id ?? null,
    guidedStep: 4,
  };
});

afterEach(() => {
  document.body.focus();
});

describe("Dream Run product and engineering views", () => {
  it("shows four product stages backed by all eleven immutable kernel stages", () => {
    render(
      <DreamRunView
        run={result}
        projection={snapshot.projection}
        snapshot={{ ...snapshot, guidedStep: 3 }}
        commands={commands}
      />,
    );

    const productTrack = screen.getByRole("list", {
      name: "Dream Run 四个产品阶段",
    });
    for (const label of [
      "回忆 Recall",
      "校对 Reconcile",
      "推演 Imagine",
      "醒来 Wake",
    ]) {
      expect(within(productTrack).getByText(label)).toBeVisible();
    }

    fireEvent.click(screen.getByRole("button", { name: "打开工程轨迹" }));

    const drawer = screen.getByRole("dialog", { name: "Engineering Trace" });
    const stageList = within(drawer).getByRole("list", {
      name: "11 个不可变内核阶段",
    });
    expect(within(stageList).getAllByRole("listitem")).toHaveLength(11);
    expect(within(stageList).getByText("Freeze")).toBeVisible();
    expect(within(stageList).getByText("Review Ready")).toBeVisible();
    expect(within(drawer).getAllByText(/duration unit/u).length).toBeGreaterThan(0);
    expect(within(drawer).queryByText(/毫秒|\bms\b/u)).not.toBeInTheDocument();
    expect(within(drawer).getByText("Input Snapshot Signature")).toBeVisible();
    expect(within(drawer).getByText("Dream Output Signature")).toBeVisible();
    expect(within(drawer).getByText("Plan Content Signature")).toBeVisible();
    expect(within(drawer).getByText("fixture_tokyo_family_v1")).toBeVisible();
    expect(within(drawer).getByText("9 → 12 → 3 → 3 → 2 → 2")).toBeVisible();
  });

  it("warns when the latest watermark advanced after the frozen input", () => {
    render(
      <EngineerDrawer
        open
        onClose={() => undefined}
        run={{
          ...result,
          latestWatermark: "episode_010",
          newEventsPending: true,
          run: {
            ...result.run,
            latestWatermark: "episode_010",
            newEventsPending: true,
          },
        }}
        projection={snapshot.projection}
      />,
    );

    const drawer = screen.getByRole("dialog", { name: "Engineering Trace" });
    expect(within(drawer).getByRole("alert")).toHaveTextContent(
      "新事件未进入本次冻结快照",
    );
    expect(within(drawer).getByText("episode_010")).toBeVisible();
  });
});

describe("Wake Report", () => {
  it("keeps candidate memory separate, scoped, and unapplied", () => {
    render(
      <WakeReport
        run={result}
        projection={snapshot.projection}
        snapshot={snapshot}
        commands={commands}
      />,
    );

    const memory = screen.getByRole("region", { name: "记忆变化" });
    expect(within(memory).getByText("needs_confirmation")).toBeVisible();
    expect(within(memory).getByText("尚未应用")).toBeVisible();
    expect(within(memory).getByText("family-trip")).toBeVisible();
    expect(within(memory).getByText("personalization")).toBeVisible();
    expect(within(memory).getByText("narration")).toBeVisible();
    expect(within(memory).getByText("2 条支持证据")).toBeVisible();
    expect(within(memory).getByText("counterEvidenceAnchors []")).toBeVisible();
    expect(within(memory).queryByText(/business.?solo/iu)).not.toBeInTheDocument();
  });

  it("keeps the immutable wake candidate unapplied when current review state later changes", () => {
    const confirmedProjection = {
      ...snapshot.projection!,
      memoryProposals: snapshot.projection!.memoryProposals.map((proposal) => ({
        ...proposal,
        status: "confirmed" as const,
        candidateClaim: {
          ...proposal.candidateClaim,
          status: "confirmed" as const,
        },
      })),
    };

    render(
      <WakeReport
        run={result}
        projection={confirmedProjection}
        snapshot={{ ...snapshot, projection: confirmedProjection }}
        commands={commands}
      />,
    );

    const memory = screen.getByRole("region", { name: "记忆变化" });
    expect(within(memory).getByText("needs_confirmation")).toBeVisible();
    expect(within(memory).getByText("尚未应用")).toBeVisible();
    expect(within(memory).queryByText("confirmed")).not.toBeInTheDocument();
  });

  it("compares V3 and both hypothetical branches with their exact metrics", () => {
    render(
      <WakeReport
        run={result}
        projection={snapshot.projection}
        snapshot={snapshot}
        commands={commands}
      />,
    );

    const itinerary = screen.getByRole("region", { name: "行程变化" });
    const v3 = within(itinerary).getByRole("article", { name: "Plan V3" });
    expect(within(v3).getByText("¥18,250")).toBeVisible();
    expect(within(v3).getByText("11.8 km")).toBeVisible();
    expect(within(v3).getByText("3 人")).toBeVisible();
    expect(within(v3).getByText("3 个硬冲突")).toBeVisible();

    const minimal = within(itinerary).getByRole("article", {
      name: "极简变更",
    });
    expect(within(minimal).getByText("¥18,870")).toBeVisible();
    expect(within(minimal).getByText("6.4 km")).toBeVisible();
    expect(within(minimal).getByText("4 人")).toBeVisible();
    expect(within(minimal).getByText("无不可避免楼梯")).toBeVisible();
    expect(within(minimal).getByText("营业冲突 0")).toBeVisible();
    expect(within(minimal).getByText("硬冲突 0")).toBeVisible();
    expect(within(minimal).getByText("扰动分 1")).toBeVisible();

    const comfort = within(itinerary).getByRole("article", {
      name: "舒适优先",
    });
    expect(within(comfort).getByText("¥19,330")).toBeVisible();
    expect(within(comfort).getByText("4.1 km")).toBeVisible();
    expect(within(comfort).getByText("4 人")).toBeVisible();
    expect(within(comfort).getByText("扰动分 2")).toBeVisible();

    for (const card of [minimal, comfort]) {
      expect(within(card).getByText("Synthetic Data")).toBeVisible();
      expect(within(card).getByText("Hypothetical")).toBeVisible();
      expect(within(card).getByText("未预订")).toBeVisible();
      expect(within(card).getByText(/asOf/u)).toBeVisible();
      expect(within(card).getByText(/expiresAt/u)).toBeVisible();
      expect(within(card).getByText("current")).toBeVisible();
    }
  });

  it("opens a real Proposal-to-source chain, closes on Escape, and returns focus", async () => {
    render(
      <WakeReport
        run={result}
        projection={snapshot.projection}
        snapshot={snapshot}
        commands={commands}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: "查看房型证据 · 舒适优先",
    });
    trigger.focus();
    fireEvent.click(trigger);

    const drawer = screen.getByRole("dialog", { name: "Evidence Chain" });
    expect(within(drawer).getByText(
      "Proposal → Scenario → Claim → EvidenceAnchor → SourceRef",
    )).toBeVisible();
    expect(within(drawer).getByText("proposal_comfort_first")).toBeVisible();
    expect(within(drawer).getByText("scenario_comfort_first")).toBeVisible();
    expect(
      within(drawer).getByText("claim_candidate_hotel_capacity"),
    ).toBeVisible();
    expect(within(drawer).getByText("anchor_hotel_room_capacity")).toBeVisible();
    expect(
      within(drawer).getByText("source_hotel_tokyo_bay_family_v1"),
    ).toBeVisible();
    expect(within(drawer).getByText("3", { selector: "code" })).toBeVisible();
    expect(within(drawer).getByText(/local:\/\/fixture\/tokyo-family/)).toBeVisible();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Evidence Chain" })).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
