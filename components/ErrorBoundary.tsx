import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('TripGen ErrorBoundary caught an error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-parchment-200 flex items-center justify-center p-6">
          <div className="bg-white rounded-3xl shadow-xl border border-slate-200 p-8 max-w-md w-full text-center">
            <h1 className="text-2xl font-serif font-bold text-navy-900 mb-3">
              Something went wrong
            </h1>
            <p className="text-sm text-slate-600 mb-6 leading-relaxed">
              TripGen hit an unexpected display error. Reload the page to pick up where you left off.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="bg-navy-900 text-gold-500 px-6 py-3 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-navy-800 transition-colors min-h-[44px]"
            >
              Reload TripGen
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
