import { Stack } from 'expo-router';

export default function MoreLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="library/index" options={{ headerShown: false }} />
      <Stack.Screen name="attendance/index" options={{ headerShown: false }} />
      <Stack.Screen name="quiz/index" options={{ headerShown: false }} />
      <Stack.Screen name="teachers/index" options={{ headerShown: false }} />
      <Stack.Screen name="applications/index" options={{ title: 'Applications', headerShown: true }} />
      <Stack.Screen name="applications/islamic-dashboard" options={{ headerShown: false }} />
    </Stack>
  );
}
