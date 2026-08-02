import { act, render, screen } from "@testing-library/react";
import { createLabStore } from "../state/labStore";
import { App } from "./App";

it("renders the Dreaming Memory Lab identity", () => {
  render(<App />);
  expect(screen.getByText("Dreaming Memory Lab")).toBeVisible();
  expect(screen.getByText(/本地确定性模拟器/)).toBeVisible();
});

it("mounts the real Dream Run, Wake, and Review surfaces by default", async () => {
  const store = createLabStore();
  await store.ready;
  await store.commands.startDream({ skipPlayback: true });

  store.commands.setGuidedStep(3);
  render(<App store={store} />);
  expect(
    screen.getByRole("heading", { name: "同一场梦，先看四个阶段" }),
  ).toBeVisible();

  act(() => store.commands.setGuidedStep(4));
  expect(
    screen.getByRole("heading", { name: "东京家庭行程唤醒报告" }),
  ).toBeVisible();
  expect(screen.getByText(/发现 3 个冲突，形成 2 个当前可审核方案/)).toBeVisible();

  act(() => store.commands.setGuidedStep(5));
  expect(screen.getByRole("heading", { name: "审核与版本" })).toBeVisible();
  expect(document.querySelector(".app-shell")).toHaveAttribute(
    "data-phase",
    "wake",
  );
});
