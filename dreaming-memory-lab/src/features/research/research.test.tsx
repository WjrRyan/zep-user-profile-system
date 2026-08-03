import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";

import { DeterministicAdapter } from "../../adapters/DeterministicAdapter";
import { tokyoFixture } from "../../data/tokyoFixture";
import { createLabProjection, type ReviewProjection } from "../../domain/review";
import { runDream, type DreamRunResult } from "../../domain/runDream";
import { EvaluationPanel } from "../lab/EvaluationPanel";
import { LabPage } from "../lab/LabPage";
import { ResearchPage } from "./ResearchPage";

describe("offline Research page", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the complete local industry set without attempting a fetch", () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("Research must stay offline");
    });
    vi.stubGlobal("fetch", fetchSpy);

    render(<ResearchPage />);

    expect(screen.getByRole("heading", { name: "Research" })).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Dreaming 不是一个协议" }),
    ).toBeVisible();
    for (const name of [
      "OpenAI",
      "Anthropic",
      "Letta",
      "Honcho",
      "OpenClaw",
      "Zep",
      "LangMem",
      "Mem0",
      "Booking.com",
      "Expedia",
      "Generative Agents",
      "Sleep memory consolidation analogy",
      "LongMemEval / LongMemEval-V2",
    ]) {
      expect(screen.getAllByText(new RegExp(name, "iu")).length).toBeGreaterThan(0);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("composes inside the AppShell landmark without nesting another main", () => {
    const { container } = render(
      <main id="main-content">
        <ResearchPage />
      </main>,
    );

    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(container.querySelector(".research-page")?.tagName).toBe("SECTION");
  });

  it("separates evidence kinds and exposes dated source links", () => {
    render(<ResearchPage />);

    const legend = screen.getByRole("list", { name: "研究陈述类型" });
    for (const label of ["官方事实", "产品推断", "学术类比", "未验证营销"]) {
      expect(within(legend).getByText(label)).toBeVisible();
    }
    expect(
      screen.getByRole("table", { name: "Dreaming 行业能力矩阵" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "OTA 信任启示" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "生物类比边界" }),
    ).toBeVisible();

    const sources = screen.getByRole("list", { name: "调研来源" });
    const links = within(sources).getAllByRole("link");
    expect(links.length).toBeGreaterThan(20);
    expect(links[0]).toHaveAttribute("target", "_blank");
    expect(within(sources).getAllByText(/访问于 2026-08-02/u).length).toBe(
      links.length,
    );
  });
});

describe("Lab workbench", () => {
  let run: DreamRunResult;
  let projection: ReviewProjection;

  beforeAll(async () => {
    run = await runDream(tokyoFixture, new DeterministicAdapter());
    projection = await createLabProjection(tokyoFixture, run);
  });

  it("composes inside the AppShell landmark without nesting another main", () => {
    const { container } = render(
      <main id="main-content">
        <LabPage projection={null} run={null} />
      </main>,
    );

    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(container.querySelector(".lab-page")?.tagName).toBe("SECTION");
  });

  it("uses injected domain output across four keyboard-addressable tabs", () => {
    render(
      <LabPage
        projection={projection}
        run={run}
        externalOperations={0}
      />,
    );

    expect(screen.getByRole("heading", { name: "Lab" })).toBeVisible();
    const tablist = screen.getByRole("tablist", { name: "Lab 数据透镜" });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Run",
      "Evidence",
      "Versions",
      "Evaluations",
    ]);
    expect(screen.getByText("11 / 11 阶段完成")).toBeVisible();

    fireEvent.click(screen.getByRole("tab", { name: "Evidence" }));
    expect(screen.getByText("EvidenceAnchor 来源闭环")).toBeVisible();
    expect(screen.getAllByTestId("evidence-anchor-row")).toHaveLength(
      projection.evidenceAnchors.length,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Versions" }));
    expect(screen.getByText("不可变版本与审核轨迹")).toBeVisible();
    expect(screen.getByText(projection.activePlan.label)).toBeVisible();

    fireEvent.click(screen.getByRole("tab", { name: "Evaluations" }));
    expect(screen.getByText("黄金样本真值")).toBeVisible();
    expect(screen.getByText("9 → 12 → 3 → 3 → 2 → 2")).toBeVisible();
  });

  it("labels bundled checks as demo fixtures until runtime verification is injected", () => {
    render(
      <EvaluationPanel
        projection={projection}
        run={run}
        externalOperations={0}
      />,
    );

    expect(screen.getAllByText("DEMO FIXTURE").length).toBeGreaterThan(0);
    expect(screen.getByText("外部操作")).toBeVisible();
    expect(screen.getByText("0")).toBeVisible();
    expect(screen.getByText("未执行生产评测")).toBeVisible();
  });

  it("keeps every Lab tab useful before a Dream run exists", () => {
    render(<LabPage projection={null} run={null} />);

    expect(screen.getByText("尚未产生 DreamRun")).toBeVisible();
    fireEvent.click(screen.getByRole("tab", { name: "Evidence" }));
    expect(screen.getByText("等待证据投影")).toBeVisible();
    fireEvent.click(screen.getByRole("tab", { name: "Versions" }));
    expect(screen.getByText("等待版本投影")).toBeVisible();
    fireEvent.click(screen.getByRole("tab", { name: "Evaluations" }));
    expect(screen.getByText("等待可评估的运行结果")).toBeVisible();
  });
});
