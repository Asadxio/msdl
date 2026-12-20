import { Redirect } from 'expo-router';

/**
 * Legacy route shim (P1-03): preserves deep links & bookmarks while routing to canonical tab.
 */
export default function MoreAttendanceRedirect() {
  return <Redirect href="/(tabs)/attendance" />;
}
