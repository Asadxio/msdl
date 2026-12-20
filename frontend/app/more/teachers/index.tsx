import { Redirect } from 'expo-router';

/**
 * Legacy route shim (P1-03): preserves deep links & bookmarks while routing to canonical tab.
 */
export default function MoreTeachersRedirect() {
  return <Redirect href="/(tabs)/teachers" />;
}
