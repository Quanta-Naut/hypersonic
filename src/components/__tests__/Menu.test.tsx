import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Menu } from "@/components/Menu";

describe("Menu", () => {
  it("renders the trigger with a label", () => {
    render(
      <Menu label="Actions" entries={[]}>
        ⋮
      </Menu>,
    );
    expect(screen.getByRole("button", { name: "Actions" })).toBeInTheDocument();
  });

  it("opens on click and runs the selected entry", () => {
    const onClick = vi.fn();
    render(
      <Menu
        label="Actions"
        entries={[
          { label: "Play", onClick },
          { separator: true },
          { label: "Delete", danger: true },
        ]}
      >
        ⋮
      </Menu>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Actions" }));
    expect(screen.getByText("Play")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Play"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("marks disabled entries as inert", () => {
    const onClick = vi.fn();
    render(
      <Menu
        label="Actions"
        entries={[{ label: "Play next", disabled: true, onClick }]}
      >
        ⋮
      </Menu>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Actions" }));
    fireEvent.click(screen.getByText("Play next"));
    expect(onClick).not.toHaveBeenCalled();
  });
});