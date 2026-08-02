import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createLabStore,
  type StorageLike,
} from "../state/labStore";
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

it("offers a real reset path when persisted state cannot be trusted", async () => {
  const storage: StorageLike = {
    getItem: () => "{not-json",
    setItem: vi.fn(),
    removeItem: vi.fn(),
  };
  const store = createLabStore({ storage });
  await store.ready;

  render(<App store={store} />);
  expect(screen.getByRole("alert")).toHaveTextContent("本地状态无法可信重放");

  fireEvent.click(screen.getByRole("button", { name: "重置 Demo" }));
  await waitFor(() => expect(store.getSnapshot().readOnly).toBe(false));
  expect(storage.removeItem).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
