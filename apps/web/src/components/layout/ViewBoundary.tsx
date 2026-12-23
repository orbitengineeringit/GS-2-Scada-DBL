import { Component, Suspense, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

// An open tab can reference a chunk retired during a deployment. Keep navigation
// available and let the operator reload the current URL without a refresh loop.
class LoadBoundary extends Component<
  { children: ReactNode; locationKey: string },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidUpdate(prev: Readonly<typeof this.props>) {
    if (this.state.failed && prev.locationKey !== this.props.locationKey)
      this.setState({ failed: false });
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-md p-6 text-center">
        <p>Unable to open this view. Check your connection and reload.</p>
        <button
          className="mt-3 rounded-lg bg-blue-700 px-4 py-3 font-semibold text-white"
          onClick={() => window.location.reload()}
        >
          Reload view
        </button>
      </div>
    );
  }
}

export function ViewBoundary({ children }: { children: ReactNode }) {
  return (
    <LoadBoundary locationKey={useLocation().key}>
      <Suspense
        fallback={
          <div
            role="status"
            className="flex min-h-[50dvh] items-center justify-center gap-3 p-6"
          >
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-500 motion-reduce:animate-none" />
            Loading SCADA view…
          </div>
        }
      >
        {children}
      </Suspense>
    </LoadBoundary>
  );
}
