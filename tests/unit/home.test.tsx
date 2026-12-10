import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Home from "@/app/page";

describe("Home", () => {
  it("renders the product name as the single h1", () => {
    render(<Home />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("DevPulse");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("renders the shadcn card and button primitives", () => {
    const { container } = render(<Home />);

    expect(container.querySelectorAll('[data-slot="card"]')).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Feed", exact: true })).toHaveAttribute(
      "href",
      "/feed",
    );
    expect(screen.getByRole("link", { name: /ir al feed/i })).toHaveAttribute("href", "/feed");
    expect(screen.getByRole("link", { name: /ver repositorio/i })).toHaveAttribute(
      "href",
      "https://github.com/NachoLedesma33/devpulse",
    );
  });
});
