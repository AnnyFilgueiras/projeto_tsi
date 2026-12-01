// Registers RNTL's built-in matchers (toBeDisabled, toBeSelected, toHaveAccessibilityValue…).
import '@testing-library/react-native/extend-expect';

// jest-expo's native font module cannot load files, so screens render as if Nunito were ready
// (UX-02T2). `test/shared/app-fonts.test.ts` mocks loading and failure on its own.
jest.mock('expo-font', () => ({
  ...jest.requireActual<object>('expo-font'),
  useFonts: jest.fn(() => [true, null]),
}));
