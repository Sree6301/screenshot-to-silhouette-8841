import React from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Button } from './ui/primitives'

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

export class RegionErrorBoundary extends React.Component<
  { regionName: string; children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering issue occurred.',
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' })
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }
    return (
      <div
        role="alert"
        className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-6 text-center"
      >
        <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-lg bg-white text-[#b91c1c] border border-[#fecaca]">
          <AlertTriangle className="size-5" aria-hidden="true" />
        </div>
        <h2 className="text-base font-semibold text-[#0f172a]">
          Could not display {this.props.regionName}
        </h2>
        <p className="mt-1 text-sm text-[#475569]">{this.state.message}</p>
        <Button variant="secondary" size="sm" onClick={this.handleRetry} className="mt-4">
          <RotateCcw className="size-4" aria-hidden="true" />
          Retry
        </Button>
      </div>
    )
  }
}
