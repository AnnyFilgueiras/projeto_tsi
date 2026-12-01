import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import {
  CuisineFlag,
  FLAG_HEIGHT,
  FLAG_WIDTH,
  MOTION_FEEDBACK_MS,
  useReducedMotion,
} from '../../../../shared/ui';

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Flight {
  readonly key: number;
  readonly cuisineId: string;
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
}

export interface FlagFlights {
  /** Absolute layer to hand to `StepFrame`'s `overlay`; it never catches touches. */
  readonly overlay: ReactNode;
  /** Sends the flag at `flag` to the pot; a no-op with reduced motion. */
  readonly launch: (cuisineId: string, flag: View | undefined) => void;
  /** Unmarking mid-flight drops that flag instead of letting it land. */
  readonly cancel: (cuisineId: string) => void;
}

/** The pot's opening (top of the dark rim) is 21 of the mini drawing's 56 units from its top. */
const RIM = 21 / 56;
/** How high above the start or the rim the arc peaks. */
const ARC = 60;
/** The lid starts opening a little before the flag arrives, as in the prototype. */
const GULP_LEAD_MS = 230;
const EASE = Easing.bezier(0.4, 0, 0.6, 1);

function measure(view: View | null | undefined): Promise<Box | null> {
  return new Promise((resolve) => {
    if (!view) return resolve(null);
    view.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

/**
 * Feedback for a cuisine joining the pot (UX-02 prototype 03, ACESSIBILIDADE "voo"): the flag arcs
 * from its row into the footer's mini pot in ≤ 500 ms (MOTION_FEEDBACK_MS) and the pot gulps. It is
 * drawn on a layer with `pointerEvents="none"` and nothing waits for it, so the next tap always
 * works; with reduced motion there is no flight at all (WCAG 2.2.2).
 */
export function useFlagFlights(pot: RefObject<View | null>, onArrive: () => void): FlagFlights {
  const reduced = useReducedMotion();
  const layer = useRef<View>(null);
  const [flights, setFlights] = useState<readonly Flight[]>([]);
  const nextKey = useRef(0);
  // The latest launch per cuisine; a cancel or a newer launch makes a pending measure stale.
  const pending = useRef(new Map<string, number>());
  const arrive = useRef(onArrive);
  arrive.current = onArrive;

  const launch = useCallback(
    (cuisineId: string, flag: View | undefined) => {
      if (reduced) return;
      const key = ++nextKey.current;
      pending.current.set(cuisineId, key);
      void Promise.all([measure(layer.current), measure(flag), measure(pot.current)]).then(
        ([root, from, to]) => {
          if (pending.current.get(cuisineId) !== key || !root || !from || !to) return;
          setFlights((current) => [
            ...current,
            {
              key,
              cuisineId,
              from: { x: from.x - root.x, y: from.y - root.y },
              to: {
                x: to.x - root.x + to.width / 2 - FLAG_WIDTH / 2,
                y: to.y - root.y + to.height * RIM - FLAG_HEIGHT / 2,
              },
            },
          ]);
        },
      );
    },
    [reduced, pot],
  );

  const cancel = useCallback((cuisineId: string) => {
    pending.current.delete(cuisineId);
    setFlights((current) => current.filter((flight) => flight.cuisineId !== cuisineId));
  }, []);

  const land = useCallback((key: number) => {
    setFlights((current) => current.filter((flight) => flight.key !== key));
  }, []);

  const overlay = useMemo(
    () => (
      <View ref={layer} collapsable={false} style={StyleSheet.absoluteFill}>
        {flights.map((flight) => (
          <FlyingFlag
            key={flight.key}
            flight={flight}
            onGulp={() => arrive.current()}
            onDone={() => land(flight.key)}
          />
        ))}
      </View>
    ),
    [flights, land],
  );

  return { overlay, launch, cancel };
}

interface FlyingFlagProps {
  readonly flight: Flight;
  readonly onGulp: () => void;
  readonly onDone: () => void;
}

function FlyingFlag({ flight, onGulp, onDone }: FlyingFlagProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const callbacks = useRef({ onGulp, onDone });
  callbacks.current = { onGulp, onDone };

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: MOTION_FEEDBACK_MS,
      easing: EASE,
      useNativeDriver: true,
    });
    animation.start(({ finished }) => finished && callbacks.current.onDone());
    const gulp = setTimeout(() => callbacks.current.onGulp(), MOTION_FEEDBACK_MS - GULP_LEAD_MS);
    return () => {
      animation.stop();
      clearTimeout(gulp);
    };
  }, [progress]);

  const { from, to } = flight;
  const peak = Math.min(from.y, to.y) - ARC;
  const style = {
    transform: [
      {
        translateX: progress.interpolate({
          inputRange: [0, 0.45, 0.75, 1],
          outputRange: [from.x, (from.x + to.x) / 2, to.x, to.x],
        }),
      },
      {
        translateY: progress.interpolate({
          inputRange: [0, 0.45, 0.75, 1],
          outputRange: [from.y, peak, to.y - FLAG_HEIGHT, to.y],
        }),
      },
      { scale: progress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [1, 0.8, 0.4] }) },
      {
        rotate: progress.interpolate({
          inputRange: [0, 0.45, 0.75, 1],
          outputRange: ['0deg', '-20deg', '0deg', '0deg'],
        }),
      },
    ],
    // It drops into the pot instead of crossing its rim.
    opacity: progress.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
  };

  return (
    <Animated.View style={[styles.flag, style]} testID={`flying-flag-${flight.cuisineId}`}>
      <CuisineFlag cuisineId={flight.cuisineId} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flag: { position: 'absolute', left: 0, top: 0 },
});
