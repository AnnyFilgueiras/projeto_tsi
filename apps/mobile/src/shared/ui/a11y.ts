import type { RefObject } from 'react';
import { AccessibilityInfo } from 'react-native';

// A focus move right after a mount or a modal opening is dropped by TalkBack while the view is
// still being attached; one short delay is enough on the devices we test (UX-02 ACESSIBILIDADE).
const FOCUS_DELAY_MS = 100;

/**
 * Moves the screen reader focus to the element behind `ref` (a title after a screen or sheet
 * opens, the opener after a sheet closes), so people never have to hunt for where they are.
 * Returns a cancel function for effects that unmount first.
 */
export function focusAccessibility(ref: RefObject<unknown>, delayMs = FOCUS_DELAY_MS): () => void {
  const timer = setTimeout(() => {
    // Takes the host instance itself (works on the new architecture, unlike a findNodeHandle
    // tag); the ref type stays loose so Text, View and Pressable refs can all be passed.
    const node = ref.current as Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0];
    if (node) AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
  }, delayMs);
  return () => clearTimeout(timer);
}

/** Speaks a short status the screen does not otherwise put in focus ("Baixando Onigiri…"). */
export function announce(message: string): void {
  AccessibilityInfo.announceForAccessibility(message);
}
