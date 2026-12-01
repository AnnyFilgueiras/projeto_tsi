import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Whether TalkBack/VoiceOver is on, kept in sync while the screen is open. With a reader, the
 * Discover notices stay until the next action instead of a timer (WCAG 2.2.1): the reader may
 * still be speaking the card when a 3 s pill would already be gone with its "Ver"/"Desfazer".
 */
export function useScreenReaderEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((value) => active && setEnabled(value))
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setEnabled);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return enabled;
}
