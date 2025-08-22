import React, { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import "./index.css";

/** Simple global error boundary to avoid a blank screen in production */
class RootErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    // Optional: send to monitoring here (Sentry, LogRocket, etc.)
    console.error('[Zimba] Uncaught error at root:', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen grid place-items-center p-6">
          <div className="card max-w-lg text-center">
            <h1 className="text-xl font-semibold text-brand-navy mb-2">Something went wrong</h1>
            <p className="text-sm text-gray-600 mb-4">
              Please refresh the page. If the problem persists, contact support.
            </p>
            <pre className="text-xs text-left bg-gray-50 p-3 rounded-lg overflow-auto max-h-40">
              {String(this.state.error?.message || this.state.error || 'Unknown error')}
            </pre>
            <button
              onClick={() => window.location.reload()}
              className="btn mt-4 w-full sm:w-auto"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/** Optional: scroll to top on route change if you later move Router here
 *  (App.jsx already owns the Router, so this is just a placeholder.)
 */
// function ScrollToTop() {
//   const { pathname } = useLocation();
//   useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
//   return null;
// }

const root = createRoot(document.getElementById('root'));

root.render(
  <StrictMode>
    <RootErrorBoundary>
      <Suspense
        fallback={
          <div className="min-h-screen grid place-items-center">
            <div className="flex items-center gap-3 text-gray-600">
              <span className="h-5 w-5 border-2 border-gray-300 border-t-transparent rounded-full animate-spin" />
              Loading…
            </div>
          </div>
        }
      >
        {/* App owns BrowserRouter, AuthProvider, and all routes */}
        <App />
      </Suspense>
    </RootErrorBoundary>
  </StrictMode>
);
