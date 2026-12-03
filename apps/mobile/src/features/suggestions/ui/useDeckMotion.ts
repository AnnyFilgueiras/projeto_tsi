import { useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  type GestureResponderHandlers,
  PanResponder,
  useWindowDimensions,
} from 'react-native';
import { MOTION_FEEDBACK_MS } from '../../../shared/ui';
import { type SwipeDecision, shouldCaptureSwipe, swipeDecision, tiltDegrees } from './swipe';

// 04-descobrir.html: discard leaves in 0.36 s, approve shrinks to the Cozinha tab in 0.5 s (the
// §1.6 feedback ceiling), a failed decision shakes 8 dp each way, the next card rises in 0.3 s.
const DISCARD_MS = 360;
const APPROVE_MS = MOTION_FEEDBACK_MS;
const SHAKE_DP = 8;
const SHAKE_STEP_MS = 80;
const ENTER_MS = 300;
const ENTER_RISE_DP = 16;
const DRAG_SINK = 0.08;
// UX-07: one-shot swipe nudge (~0.9 s total, well below MOTION_AMBIENT_MAX_MS, never loops).
export const PEEK_DX = 48;
const PEEK_OUT_MS = 380;
const PEEK_HOLD_MS = 180;
const PEEK_BACK_MS = 340;
// The Cozinha tab is the second of four: its center sits 1/8 of the width left of the middle.
const KITCHEN_TAB_OFFSET = -1 / 8;

export interface DeckMotion {
  /** Drag distance alone, for the stamps. */
  readonly dragX: Animated.Value;
  /** Drag plus the error shake, for the card transform. */
  readonly translateX: Animated.AnimatedAddition<number>;
  readonly y: Animated.Value;
  readonly scale: Animated.Value;
  readonly opacity: Animated.Value;
  readonly rotate: Animated.AnimatedInterpolation<string>;
  readonly panHandlers: GestureResponderHandlers;
  /** Plays the card leaving; resolves at once with reduced motion. */
  flyOut(decision: SwipeDecision): Promise<void>;
  springBack(): void;
  shake(): void;
  /** Puts the next card in place, rising in unless motion is reduced. */
  enter(): void;
  /** Gently nudges the first card sideways and back to hint swipe; no-op with reduced motion. */
  peek(): void;
  /** Stops an active peek; `spring` settles back to center on a plain tap, `none` yields to drag. */
  cancelPeek(options?: { readonly settle?: 'spring' | 'none' }): void;
}

/**
 * Drag and decision motion of the front card. The drag only captures clearly sideways moves (see
 * `shouldCaptureSwipe`), and every animation collapses to a still pose with reduced motion.
 */
export function useDeckMotion(options: {
  readonly reduced: boolean;
  readonly enabled: boolean;
  readonly onSwipe: (decision: SwipeDecision) => void;
}): DeckMotion {
  const { width, height } = useWindowDimensions();
  // PanResponder is created once; refs keep its handlers on the latest props.
  const latest = useRef(options);
  latest.current = options;
  const size = useRef({ width, height });
  size.current = { width, height };

  return useMemo(() => {
    const x = new Animated.Value(0);
    const y = new Animated.Value(0);
    const scale = new Animated.Value(1);
    const opacity = new Animated.Value(1);
    const shakeX = new Animated.Value(0);
    const far = 1000;
    const rotate = x.interpolate({
      inputRange: [-far, far],
      outputRange: [`${tiltDegrees(-far)}deg`, `${tiltDegrees(far)}deg`],
    });

    let activePeek: Animated.CompositeAnimation | null = null;

    const springBack = () => {
      Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      Animated.spring(y, { toValue: 0, useNativeDriver: true }).start();
    };

    const cancelPeek = (options?: { readonly settle?: 'spring' | 'none' }) => {
      if (!activePeek) return;
      const running = activePeek;
      activePeek = null;
      running.stop();
      if (options?.settle === 'spring') springBack();
    };

    const peek = () => {
      if (latest.current.reduced || !latest.current.enabled) return;
      cancelPeek({ settle: 'none' });
      const animation = Animated.sequence([
        Animated.timing(x, {
          toValue: PEEK_DX,
          duration: PEEK_OUT_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(PEEK_HOLD_MS),
        Animated.timing(x, {
          toValue: 0,
          duration: PEEK_BACK_MS,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);
      activePeek = animation;
      animation.start(({ finished }) => {
        if (finished && activePeek === animation) activePeek = null;
      });
    };

    const run = (animation: Animated.CompositeAnimation) =>
      new Promise<void>((resolve) => animation.start(() => resolve()));

    const flyOut = (decision: SwipeDecision): Promise<void> => {
      cancelPeek({ settle: 'none' });
      if (latest.current.reduced) return Promise.resolve();
      const { width: w, height: h } = size.current;
      const timing = (value: Animated.Value, toValue: number, duration: number) =>
        Animated.timing(value, {
          toValue,
          duration,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        });
      if (decision === 'discard') {
        return run(
          Animated.parallel([
            timing(x, -w, DISCARD_MS),
            timing(y, ENTER_RISE_DP * 2, DISCARD_MS),
            timing(opacity, 0.6, DISCARD_MS),
          ]),
        );
      }
      return run(
        Animated.parallel([
          timing(x, w * KITCHEN_TAB_OFFSET, APPROVE_MS),
          timing(y, h / 2, APPROVE_MS),
          timing(scale, 0.08, APPROVE_MS),
          timing(opacity, 0.2, APPROVE_MS),
        ]),
      );
    };

    const shake = () => {
      cancelPeek({ settle: 'none' });
      springBack();
      if (latest.current.reduced) return;
      const step = (toValue: number) =>
        Animated.timing(shakeX, { toValue, duration: SHAKE_STEP_MS, useNativeDriver: true });
      Animated.sequence([
        step(-SHAKE_DP),
        step(SHAKE_DP),
        step(-SHAKE_DP),
        step(SHAKE_DP),
        step(0),
      ]).start();
    };

    const enter = () => {
      cancelPeek({ settle: 'none' });
      x.setValue(0);
      scale.setValue(1);
      if (latest.current.reduced) {
        y.setValue(0);
        opacity.setValue(1);
        return;
      }
      y.setValue(ENTER_RISE_DP);
      opacity.setValue(0);
      Animated.parallel([
        Animated.timing(y, { toValue: 0, duration: ENTER_MS, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: ENTER_MS, useNativeDriver: true }),
      ]).start();
    };

    const responder = PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) =>
        latest.current.enabled && shouldCaptureSwipe(gesture.dx, gesture.dy),
      onPanResponderGrant: () => {
        cancelPeek({ settle: 'none' });
      },
      onPanResponderMove: (_, gesture) => {
        cancelPeek({ settle: 'none' });
        x.setValue(gesture.dx);
        y.setValue(Math.abs(gesture.dx) * DRAG_SINK);
      },
      onPanResponderRelease: (_, gesture) => {
        const decision = swipeDecision(gesture.dx);
        if (decision && latest.current.enabled) latest.current.onSwipe(decision);
        else springBack();
      },
      onPanResponderTerminate: springBack,
      // Once the card is held, a parent scroll must not steal the swipe halfway.
      onPanResponderTerminationRequest: () => false,
    });

    return {
      dragX: x,
      translateX: Animated.add(x, shakeX),
      y,
      scale,
      opacity,
      rotate,
      panHandlers: responder.panHandlers,
      flyOut,
      springBack,
      shake,
      enter,
      peek,
      cancelPeek,
    };
  }, []);
}
