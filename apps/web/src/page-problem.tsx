// When one page breaks while drawing, only that page shows a short note: the menu and the rest of
// the app stay, so the person can go elsewhere or load the page again. Without it the whole
// window went blank (found 5 Dec: one report drawn with another report's figures).

import { Component, type ReactNode } from "react";

export class PageProblem extends Component<{ at: string; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  // Another page: try drawing again.
  componentDidUpdate(before: { at: string }) {
    if (before.at !== this.props.at && this.state.broken) this.setState({ broken: false });
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center">
        <h2 className="text-[16px] font-semibold">This page could not open</h2>
        <p className="mt-2 text-slate-500">Nothing was lost. Load it again, or pick another page from the menu.</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-4 h-9 rounded bg-brand px-4 font-medium text-white">
          Load again
        </button>
      </div>
    );
  }
}
