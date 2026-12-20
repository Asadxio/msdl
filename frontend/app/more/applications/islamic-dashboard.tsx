import { Redirect } from 'expo-router';

/**
 * Legacy route shim (P1-03): preserves deep links & bookmarks while routing to canonical screen.
 */
export default function MoreIslamicDashboardRedirect() {
  return <Redirect href="/islamic-dashboard" />;
}
