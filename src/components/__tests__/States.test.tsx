import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EmptyState, ErrorView, LoadingView } from "@/components/States";

describe("EmptyState", () => {
  it("renders title, subtitle and action", () => {
    render(
      <EmptyState
        title="No favorites yet"
        subtitle="Songs you favorite will appear here."
        action={<button type="button">Explore</button>}
      />,
    );
    expect(screen.getByText("No favorites yet")).toBeInTheDocument();
    expect(screen.getByText(/Songs you favorite/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Explore" })).toBeInTheDocument();
  });
});

describe("ErrorView", () => {
  it("shows a friendly message and retry", () => {
    const retry = vi.fn();
    render(<ErrorView message="Couldn't load your library" onRetry={retry} />);
    expect(screen.getByText("Couldn't load your library")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("falls back to a generic message", () => {
    render(<ErrorView message={undefined} />);
    expect(screen.getByText("Something went wrong.")).toBeInTheDocument();
  });
});

describe("LoadingView", () => {
  it("shows a loading label", () => {
    render(<LoadingView />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });
});