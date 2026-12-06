import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Home from "@/app/page";

describe("Home", () => {
  it("renders the product name as the single h1", () => {
    render(<Home />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("DevPulse");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("does not render a broken-link or error placeholder", () => {
    const { container } = render(<Home />);

    expect(container.textContent).not.toMatch(/error|undefined|null/i);
  });
});
