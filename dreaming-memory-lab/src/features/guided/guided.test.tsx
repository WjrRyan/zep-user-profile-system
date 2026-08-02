import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../../app/App";

function enterAwakeContext() {
  fireEvent.click(
    screen.getByRole("button", { name: "开始 5 分钟演示" }),
  );
}

describe("Guided Demo story", () => {
  it("starts the five-step story and preserves its context across perspective changes", () => {
    render(<App />);

    expect(
      screen.getByRole("link", { name: "跳到主要内容" }),
    ).toHaveAttribute("href", "#main-content");
    expect(
      screen.getByRole("navigation", { name: "主导航" }),
    ).toBeVisible();
    expect(
      screen.getByRole("img", { name: "东京旅行记忆与行程证据图谱" }),
    ).toHaveAttribute("src", "/assets/tokyo-memory-atlas.png");
    expect(screen.getByText("3", { selector: "strong" })).toBeVisible();
    expect(screen.getByText("2", { selector: "strong" })).toBeVisible();
    expect(screen.getByText("0", { selector: "strong" })).toBeVisible();

    enterAwakeContext();

    expect(screen.getByText("2 / 5")).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Plan V3" }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "工程视角" }));

    expect(
      screen.getByRole("button", { name: "工程视角" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("2 / 5")).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Plan V3" }),
    ).toBeVisible();
  });

  it("shows the complete awake snapshot and starts a deterministic dream", async () => {
    render(<App />);
    enterAwakeContext();

    expect(
      screen.getByRole("heading", { name: "9 条 Episode" }),
    ).toBeVisible();
    expect(screen.getByText("2026-09-01 21:30")).toBeVisible();
    expect(screen.getByText("2026-09-02 20:00")).toBeVisible();

    const hardConstraints = screen.getByRole("list", { name: "5 条硬约束" });
    expect(within(hardConstraints).getAllByRole("listitem")).toHaveLength(5);

    const trigger = screen.getByRole("region", { name: "Dream Trigger" });
    for (const reason of [
      "9 个新事件",
      "Plan 发生变化",
      "当前为手动演示",
    ]) {
      expect(within(trigger).getByText(reason)).toBeVisible();
    }
    expect(within(trigger).getByText("episode_009")).toBeVisible();
    expect(within(trigger).getByText("Ready · 未锁定")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Start Dream" }));

    expect(await screen.findByText("3 / 5")).toBeVisible();
    expect(screen.getByText(/Recall/u)).toBeVisible();
  });

  it("keeps the selected perspective while navigating between all three surfaces", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "工程视角" }));
    fireEvent.click(screen.getByRole("button", { name: "Lab" }));
    expect(screen.getByRole("heading", { name: "Lab" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "工程视角" }),
    ).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Research" }));
    expect(screen.getByRole("heading", { name: "Research" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Guided Demo" }));
    expect(
      screen.getByRole("button", { name: "工程视角" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "开始 5 分钟演示" }),
    ).toBeVisible();
  });
});
