import { render, screen } from "@testing-library/react";
import { App } from "./App";

it("renders the Dreaming Memory Lab identity", () => {
  render(<App />);
  expect(screen.getByText("Dreaming Memory Lab")).toBeVisible();
  expect(screen.getByText(/本地确定性模拟器/)).toBeVisible();
});
