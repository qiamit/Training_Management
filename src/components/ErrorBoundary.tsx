import { HomeLink, StatusScreen } from "@/components/status-screen";
import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  fallbackTitle?: string;
};

type State = {
  hasError: boolean;
  errorMessage: string;
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: "",
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || "An unexpected error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("UI ErrorBoundary caught an error:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <StatusScreen
          title={this.props.fallbackTitle ?? "Something Went Wrong"}
          message={this.state.errorMessage}
        >
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-full bg-fill px-5 py-2 text-sm font-semibold text-accent-ink"
          >
            Reload Page
          </button>
          <HomeLink />
        </StatusScreen>
      );
    }

    return this.props.children;
  }
}
