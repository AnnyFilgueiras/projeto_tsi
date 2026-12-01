import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { illustration as ink } from '../../theme';
import { useReducedMotionSetting } from '../motion';
import { POT_MOTION, ambientIterations, loadingCycleMs, swapDurationMs } from './pot-motion';
import { type PotPose, type PotSize, type PotState, partsFor, restingPose } from './pot-states';

export interface PotProps {
  readonly state: PotState;
  readonly size?: PotSize;
  /**
   * Only when the screen does not already say the state in text (§7): the pot then reads as one
   * image. Without it the illustration is hidden from screen readers.
   */
  readonly accessibilityLabel?: string;
  readonly testID?: string;
}

// Each named part is a `G`; react-native-svg animates its flat transform props
// (translateX/Y, rotation, origin, scale, opacity). SVG props cannot use the native driver.
const AnimatedG = Animated.createAnimatedComponent(G);

type Num = number | Animated.AnimatedInterpolation<number> | Animated.Value;

interface Clocks {
  /** State timeline, 0 → 1 per cycle. */
  readonly main: Animated.Value;
  readonly flicker: Animated.Value;
  /** Smoke puffs timeline, 0 → 1 over all staggered puffs. */
  readonly smoke: Animated.Value;
  readonly burn: Animated.Value;
  readonly flame: Animated.Value;
}

interface Drawing {
  readonly viewBox: string;
  readonly lidCenter: readonly [number, number];
  readonly lidHinge: readonly [number, number];
  readonly steamCount: number;
  readonly smoke: readonly (readonly [number, number, number])[];
}

const HERO: Drawing = {
  viewBox: '0 0 320 300',
  lidCenter: [160, 118],
  lidHinge: [66, 118],
  steamCount: 3,
  smoke: [
    [236, 100, 11],
    [222, 104, 9],
    [246, 98, 10],
    [230, 96, 12],
    [214, 106, 8],
    [242, 102, 10],
  ],
};

const MINI: Drawing = {
  viewBox: '0 0 64 56',
  lidCenter: [32, 22],
  lidHinge: [12, 22],
  steamCount: 2,
  smoke: [
    [48, 17, 4],
    [44, 18, 3.5],
    [51, 16, 3.5],
    [46, 15, 4.5],
  ],
};

/** Where the mitt waits off to the right, out of the drawing. */
const MITT_AWAY = 210;
const LIFT_EASE = Easing.bezier(0.45, 0, 0.25, 1);
const SWAP_EASE = Easing.bezier(0.5, 0, 0.3, 1);
/** Fraction of the swap timeline at which the old pot is gone and the fresh one enters. */
const SWAP_SPLIT: Record<PotSize, number> = { hero: 0.58, mini: 0.48, rider: 0.48 };
const STEP = 0.0001;
// A zero scale gives a singular matrix, which Android ignores and draws the flame full size:
// an unlit stove is hidden by opacity and its scale only shrinks this far.
const FLAME_MIN = 0.01;

interface LidMotion {
  readonly translateX: Num;
  readonly translateY: Num;
  readonly rotation: Num;
  readonly pivot: 'center' | 'left';
}

interface Fade {
  readonly opacity: Num;
  readonly translateX?: Num;
  readonly translateY: Num;
  readonly scale?: Num;
}

interface PotMotion {
  readonly potX: Num;
  readonly lid: LidMotion;
  readonly burn: Num;
  readonly steam: readonly Fade[];
  readonly smokeOpacity: Num;
  readonly smoke: readonly Fade[];
  /** Flame size; never 0 (see FLAME_MIN). */
  readonly flame: Num;
  /** 0 while the stove is off. */
  readonly flameOpacity: Num;
  readonly flickerX: Num;
  readonly flickerY: Num;
  readonly mittX: Num;
  readonly mittY: Num;
}

const HIDDEN: Fade = { opacity: 0, translateY: 0 };

function lerp(
  clock: Animated.Value,
  inputRange: number[],
  outputRange: number[],
  easing?: (t: number) => number,
) {
  return clock.interpolate({ inputRange, outputRange, easing });
}

/** A wisp or puff that fades in to `peak`, then out while it travels between `start` and `end`. */
function puff(
  clock: Animated.Value,
  start: number,
  end: number,
  peak: number,
  peakAt: number,
  from: readonly [number, number],
  to: readonly [number, number],
  scale?: readonly [number, number],
): Fade {
  const top = start + (end - start) * peakAt;
  const path = [0, start, end, 1];
  return {
    opacity: lerp(clock, [0, start, top, end, 1], [0, 0, peak, 0, 0]),
    translateX: lerp(clock, path, [from[0], from[0], to[0], to[0]]),
    translateY: lerp(clock, path, [from[1], from[1], to[1], to[1]]),
    scale: scale ? lerp(clock, path, [scale[0], scale[0], scale[1], scale[1]]) : undefined,
  };
}

/** Maps the clocks onto every part for one state: the runtime form of the POT_STATES table. */
function animatedMotion(state: PotState, size: PotSize, drawing: Drawing, c: Clocks): PotMotion {
  const parts = partsFor(state, size);
  const hero = size === 'hero';
  const { main } = c;
  const split = SWAP_SPLIT[size];
  const tilt = POT_MOTION.burntTilt[size];
  const burntX = hero ? 8 : 2;
  const burntY = hero ? -2 : 0;
  const steamFrom = POT_MOTION.steamFrom[size];
  const steamTo = POT_MOTION.steamTo[size];

  let lid: LidMotion = { translateX: 0, translateY: 0, rotation: 0, pivot: 'center' };
  let steamWindow: ((i: number) => [number, number, number, number]) | null = null;
  switch (parts.lid) {
    case 'breathe':
      lid = { ...lid, translateY: lerp(main, [0, 0.5, 1], [0, -POT_MOTION.breathe[size], 0]) };
      break;
    case 'lift': {
      const at = [0, 0.34, 0.52, 0.7, 0.82, 1];
      lid = {
        ...lid,
        translateY: lerp(
          main,
          at,
          [0, 0, -POT_MOTION.lidLift, -POT_MOTION.lidLift, 0, 0],
          LIFT_EASE,
        ),
        rotation: lerp(
          main,
          at,
          [0, 0, POT_MOTION.lidLiftTilt, POT_MOTION.lidLiftTilt, 0, 0],
          LIFT_EASE,
        ),
      };
      const d = POT_MOTION.steamStaggerMs / POT_MOTION.loadingCycleMs;
      steamWindow = (i) => [0.42 + i * d, 0.8 + i * d, 0.9, 0.37];
      break;
    }
    case 'peek': {
      const at = [0, 0.2, 0.45, 0.7, 0.9, 1];
      lid = {
        ...lid,
        translateY: lerp(
          main,
          at,
          [0, 0, -POT_MOTION.savingLift, -POT_MOTION.savingLift, 0, 0],
          LIFT_EASE,
        ),
        rotation: lerp(
          main,
          at,
          [0, 0, POT_MOTION.savingTilt, POT_MOTION.savingTilt, 0, 0],
          LIFT_EASE,
        ),
      };
      const d = 120 / POT_MOTION.savingCycleMs;
      steamWindow = (i) => [0.35 + i * d, 0.85 + i * d, 0.8, 0.4];
      break;
    }
    case 'tilt':
      lid = {
        translateX: lerp(main, [0, 1], [0, burntX]),
        translateY: lerp(main, [0, 1], [0, burntY]),
        rotation: lerp(main, [0, 1], [0, tilt]),
        pivot: 'left',
      };
      break;
    case 'restore': {
      const at = [0, split, split + STEP, 1];
      lid = {
        translateX: lerp(main, at, [burntX, burntX, 0, 0]),
        translateY: lerp(main, at, [burntY, burntY, 0, 0]),
        rotation: lerp(main, at, [tilt, tilt, 0, 0]),
        pivot: 'left',
      };
      break;
    }
    case 'still':
      steamWindow = (i) => [i * 0.25, Math.min(1, i * 0.25 + 0.75), 0.7, 0.3];
      break;
    case 'hop': {
      const at = [0, 0.2, 0.4, 0.55, 0.7, 1];
      const hop = POT_MOTION.celebrateHop[size];
      lid = {
        ...lid,
        translateY: lerp(main, at, [0, -hop, 0, -hop * 0.3, 0, 0]),
        rotation: lerp(main, at, [0, -6, 4, -2, 0, 0]),
      };
      steamWindow = (i) => [0.35 + i * 0.08, Math.min(1, 0.85 + i * 0.05), 0.8, 0.3];
      break;
    }
    case 'gulp': {
      const at = [0, 0.35, 0.7, 1];
      lid = {
        ...lid,
        translateY: lerp(main, at, [0, -POT_MOTION.gulpLift[size], 1, 0]),
        rotation: lerp(main, at, [0, POT_MOTION.gulpTilt, 0, 0]),
      };
      break;
    }
  }

  const steam = Array.from({ length: drawing.steamCount }, (_, i): Fade => {
    if (!steamWindow || i >= parts.steam) return HIDDEN;
    const [start, end, peak, peakAt] = steamWindow(i);
    return puff(main, start, end, peak, peakAt, [0, steamFrom], [0, steamTo]);
  });

  const puffs = drawing.smoke.length;
  const smokeTotal = (puffs - 1) * POT_MOTION.smokeStaggerMs + POT_MOTION.smokePuffMs;
  const [dx, dy] = POT_MOTION.smokeDrift[size];
  const smoke = drawing.smoke.map((_, i): Fade => {
    if (!parts.smoke) return HIDDEN;
    const start = (i * POT_MOTION.smokeStaggerMs) / smokeTotal;
    const end = (i * POT_MOTION.smokeStaggerMs + POT_MOTION.smokePuffMs) / smokeTotal;
    return puff(c.smoke, start, end, 0.5, 0.18, [0, 0], [dx, dy], POT_MOTION.smokeScale[size]);
  });

  const swapping = state === 'swap';
  const travel = POT_MOTION.swapTravel[size];
  const potX = swapping
    ? hero
      ? lerp(
          main,
          [0, 0.32, 0.36, split, split + STEP, 0.88, 1],
          [0, 0, -6, travel, -travel, 8, 0],
          SWAP_EASE,
        )
      : lerp(main, [0, 0.1, split, split + STEP, 0.88, 1], [0, 0, travel, -travel, 3, 0], SWAP_EASE)
    : 0;

  let mittX: Num = MITT_AWAY;
  let mittY: Num = 0;
  if (parts.mitt === 'lift') {
    mittX = lerp(main, [0, 0.26, 0.82, 1], [MITT_AWAY, 0, 0, MITT_AWAY], LIFT_EASE);
    mittY = lerp(
      main,
      [0, 0.34, 0.52, 0.7, 0.82, 1],
      [0, 0, -POT_MOTION.lidLift, -POT_MOTION.lidLift, 0, 0],
      LIFT_EASE,
    );
  } else if (parts.mitt === 'drag') {
    // Grabs the right handle and carries the burnt pot out to the right.
    mittX = lerp(main, [0, 0.26, 0.32, split, 1], [MITT_AWAY, 100, 100, 430, 430], SWAP_EASE);
    mittY = lerp(main, [0, 0.26, 1], [0, 72, 72], SWAP_EASE);
  }

  return {
    potX,
    lid,
    burn: swapping ? lerp(main, [0, split, split + STEP, 1], [1, 1, 0, 0]) : c.burn,
    steam,
    smokeOpacity: swapping
      ? lerp(main, hero ? [0, 0.4, 0.56, 1] : [0, 0.3, split, 1], [1, 1, 0, 0])
      : 1,
    smoke,
    flame: lerp(c.flame, [0, FLAME_MIN, 1], [FLAME_MIN, FLAME_MIN, 1]),
    // Clamped: the springy ease dips below 0 when the flame goes out.
    flameOpacity: c.flame.interpolate({
      inputRange: [0, FLAME_MIN],
      outputRange: [0, 1],
      extrapolate: 'clamp',
    }),
    flickerX: lerp(c.flicker, [0, 1], [1, 0.88]),
    flickerY: lerp(c.flicker, [0, 1], [1, 1.12]),
    mittX,
    mittY,
  };
}

/** The same parts frozen in the state's resting pose (reduce motion, §7). */
function stillMotion(state: PotState, size: PotSize, drawing: Drawing): PotMotion {
  const pose: PotPose = restingPose(state, size);
  const parts = partsFor(state, size);
  const hero = size === 'hero';
  return {
    potX: 0,
    lid: {
      translateX: pose.lidX,
      translateY: pose.lidY,
      rotation: pose.lidTilt,
      pivot: pose.lidPivot,
    },
    burn: pose.burn,
    steam: Array.from({ length: drawing.steamCount }, (_, i) => ({
      opacity: i < parts.steam ? pose.steam : 0,
      translateY: 0,
    })),
    smokeOpacity: 1,
    // Every other puff drifts up so the still frame still reads as smoke rising.
    smoke: drawing.smoke.map((_, i) =>
      i % 2 === 1
        ? {
            opacity: pose.smoke,
            translateX: hero ? -10 : -2,
            translateY: hero ? -40 : -9,
            scale: 1.4,
          }
        : { opacity: pose.smoke, translateY: 0 },
    ),
    flame: Math.max(pose.flame, FLAME_MIN),
    flameOpacity: pose.flame > 0 ? 1 : 0,
    flickerX: 1,
    flickerY: 1,
    mittX: pose.mitt === 'on-lid' ? 0 : MITT_AWAY,
    mittY: pose.mitt === 'on-lid' ? -POT_MOTION.lidLift : 0,
  };
}

function loopFor(animation: Animated.CompositeAnimation, iterations: number) {
  return Animated.loop(animation, { iterations });
}

/** Starts the clocks for one state; loops that are only decorative stop within ~5 s (§8). */
function playState(state: PotState, size: PotSize, drawing: Drawing, c: Clocks) {
  const parts = partsFor(state, size);
  const timing = (
    value: Animated.Value,
    toValue: number,
    duration: number,
    easing = Easing.linear,
  ) => Animated.timing(value, { toValue, duration, easing, useNativeDriver: false });

  c.main.setValue(0);
  c.smoke.setValue(0);
  c.flicker.setValue(0);
  c.burn.setValue(0);
  const animations: Animated.CompositeAnimation[] = [];

  switch (parts.lid) {
    case 'breathe':
      animations.push(
        loopFor(
          timing(c.main, 1, POT_MOTION.breatheMs, Easing.inOut(Easing.sin)),
          ambientIterations(POT_MOTION.breatheMs),
        ),
      );
      break;
    case 'lift':
    case 'peek':
      // Work in progress: the only loop allowed to run for as long as the state lasts.
      animations.push(loopFor(timing(c.main, 1, loadingCycleMs(size)), -1));
      break;
    case 'tilt':
      animations.push(timing(c.main, 1, POT_MOTION.lidSettleMs, Easing.out(Easing.back(3))));
      animations.push(timing(c.burn, 1, POT_MOTION.burnDarkenMs, Easing.out(Easing.quad)));
      break;
    case 'restore':
      animations.push(timing(c.main, 1, swapDurationMs(size)));
      break;
    case 'still':
      animations.push(
        loopFor(
          timing(c.main, 1, POT_MOTION.cookingSteamMs),
          ambientIterations(POT_MOTION.cookingSteamMs),
        ),
      );
      break;
    case 'hop':
      animations.push(timing(c.main, 1, POT_MOTION.celebrateMs));
      break;
    case 'gulp':
      animations.push(timing(c.main, 1, POT_MOTION.gulpMs));
      break;
  }

  if (parts.smoke) {
    const total = (drawing.smoke.length - 1) * POT_MOTION.smokeStaggerMs + POT_MOTION.smokePuffMs;
    animations.push(timing(c.smoke, 1, total, Easing.out(Easing.quad)));
  }

  const flameTarget = parts.flame === 'lit' ? 1 : parts.flame === 'low' ? 0.7 : 0;
  animations.push(timing(c.flame, flameTarget, 500, Easing.out(Easing.back(2))));
  if (parts.flame !== 'off') {
    const cycle = parts.flame === 'lit' ? POT_MOTION.flickerMs : POT_MOTION.burntFlickerMs;
    const flicker = Animated.sequence([
      timing(c.flicker, 1, cycle / 2, Easing.inOut(Easing.sin)),
      timing(c.flicker, 0, cycle / 2, Easing.inOut(Easing.sin)),
    ]);
    animations.push(loopFor(flicker, parts.flame === 'lit' ? -1 : ambientIterations(cycle)));
  }

  return Animated.parallel(animations);
}

/**
 * The orange pot (PANELA.md): one illustration for every screen, which only says which state it
 * is in. Never blocks touches; holds a still pose when the system asks to reduce motion.
 */
export function Pot({ state, size = 'hero', accessibilityLabel, testID }: PotProps) {
  const reduced = useReducedMotionSetting();
  const hero = size === 'hero';
  const drawing = hero ? HERO : MINI;
  // Flame transitions smoothly across states (off ↔ lit ↔ low); the other clocks start fresh per
  // state so frame 1 never reads the previous state's progress before `playState` runs in useEffect.
  const flame = useRef(new Animated.Value(0)).current;
  const clocks = useMemo<Clocks>(
    () => ({
      main: new Animated.Value(0),
      flicker: new Animated.Value(0),
      smoke: new Animated.Value(0),
      burn: new Animated.Value(0),
      flame,
    }),
    [state, size, flame],
  );
  // Until the setting is known (null) the pot stays still, so it never starts and then stops.
  const animate = reduced === false;

  useEffect(() => {
    if (!animate) return;
    const animation = playState(state, size, drawing, clocks);
    animation.start();
    return () => animation.stop();
  }, [animate, state, size, drawing, clocks]);

  const motion = useMemo(
    () =>
      animate ? animatedMotion(state, size, drawing, clocks) : stillMotion(state, size, drawing),
    [animate, state, size, drawing, clocks],
  );

  const a11y = accessibilityLabel
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel }
    : {
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants' as const,
      };

  const [heroWidth, setHeroWidth] = useState(280);
  const showSmoke = partsFor(state, size).smoke;

  return (
    <View
      pointerEvents="none"
      style={styles[size]}
      onLayout={hero ? (e) => setHeroWidth(e.nativeEvent.layout.width) : undefined}
      testID={testID}
      {...a11y}
    >
      {hero ? (
        <HeroPot motion={motion} showSmoke={showSmoke} unit={heroWidth / 320} />
      ) : (
        <Svg width="100%" height="100%" viewBox={drawing.viewBox}>
          <MiniPot motion={motion} showSmoke={showSmoke} />
        </Svg>
      )}
    </View>
  );
}

/**
 * Positions the lid's pivot at (0, 0) using static outer/inner groups so the animated group never
 * relies on `originX`/`originY` — `react-native-svg`'s `G.setNativeProps` only receives animated
 * props from RN `Animated`, which dropped static origins and caused the lid to snap/glitch.
 */
function LidGroup({
  lid,
  drawing,
  children,
}: {
  lid: LidMotion;
  drawing: Drawing;
  children: ReactNode;
}) {
  const [ox, oy] = lid.pivot === 'left' ? drawing.lidHinge : drawing.lidCenter;
  return (
    <G translateX={ox} translateY={oy}>
      <AnimatedG translateX={lid.translateX} translateY={lid.translateY} rotation={lid.rotation}>
        <G translateX={-ox} translateY={-oy}>
          {children}
        </G>
      </AnimatedG>
    </G>
  );
}

function Smoke({
  motion,
  drawing,
  visible,
}: {
  motion: PotMotion;
  drawing: Drawing;
  visible: boolean;
}) {
  if (!visible) return null;
  return (
    <AnimatedG opacity={motion.smokeOpacity} fill={ink.smoke}>
      {drawing.smoke.map(([cx, cy, r], i) => {
        const puffMotion = motion.smoke[i] ?? HIDDEN;
        // Place the circle at (0, 0) inside a translated group so `scale` always grows around the
        // puff's center instead of relying on `originX`/`originY` on an animated G (Fabric).
        return (
          <G key={i} translateX={cx} translateY={cy}>
            <AnimatedG
              opacity={puffMotion.opacity}
              translateX={puffMotion.translateX ?? 0}
              translateY={puffMotion.translateY}
              scale={puffMotion.scale ?? 1}
            >
              <Circle cx={0} cy={0} r={r} />
            </AnimatedG>
          </G>
        );
      })}
    </AnimatedG>
  );
}

function Steam({
  motion,
  paths,
  width,
  opacity,
}: {
  motion: PotMotion;
  paths: string[];
  width: number;
  opacity: number;
}) {
  return (
    <G fill="none" stroke={ink.steam} strokeWidth={width} strokeLinecap="round" opacity={opacity}>
      {paths.map((d, i) => {
        const wisp = motion.steam[i] ?? HIDDEN;
        return (
          <AnimatedG key={d} opacity={wisp.opacity} translateY={wisp.translateY}>
            <Path d={d} />
          </AnimatedG>
        );
      })}
    </G>
  );
}

const HERO_BODY = 'M66,126 L254,126 L246,228 Q244,248 224,248 L96,248 Q76,248 74,228 Z';
const HERO_STEAM = [
  'M130,96 c-9,-10 9,-18 0,-28 c-9,-10 9,-18 0,-28',
  'M160,92 c-9,-10 9,-18 0,-28 c-9,-10 9,-18 0,-28',
  'M190,96 c-9,-10 9,-18 0,-28 c-9,-10 9,-18 0,-28',
];
const FLAMES = [
  {
    x: 122,
    outer: 'M0,0 C-10,0 -12,-11 -7,-19 C-3,-25 0,-30 0,-36 C5,-29 12,-21 10,-9 C9,-3 5,0 0,0Z',
    inner: 'M0,0 C-5,0 -6,-6 -3,-10 C-1,-13 0,-16 0,-19 C3,-15 6,-11 5,-5 C4,-2 3,0 0,0Z',
  },
  {
    x: 160,
    outer: 'M0,0 C-11,0 -13,-12 -8,-21 C-4,-28 0,-33 0,-40 C6,-32 13,-23 11,-10 C10,-3 6,0 0,0Z',
    inner: 'M0,0 C-5,0 -6,-7 -3,-11 C-1,-15 0,-18 0,-21 C3,-17 7,-12 6,-6 C5,-2 3,0 0,0Z',
  },
  {
    x: 198,
    outer: 'M0,0 C-10,0 -12,-11 -7,-19 C-3,-25 0,-30 0,-36 C5,-29 12,-21 10,-9 C9,-3 5,0 0,0Z',
    inner: 'M0,0 C-5,0 -6,-6 -3,-10 C-1,-13 0,-16 0,-19 C3,-15 6,-11 5,-5 C4,-2 3,0 0,0Z',
  },
];

function px(value: Num, unit: number): number | Animated.AnimatedMultiplication<number> {
  return typeof value === 'number' ? value * unit : Animated.multiply(value, unit);
}

function deg(value: Num): string | Animated.AnimatedInterpolation<string> {
  return typeof value === 'number'
    ? `${value}deg`
    : value.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] });
}

/**
 * Hero drawing, from docs/fase3/prototipo-ux02-refatoracao/01-tela-inicial.html. Moving layers
 * (pot swap, lid, mitt) use `Animated.View` over static `<Svg>`s so Android Fabric never drops
 * frames via `RNSVGGroup.setNativeProps`.
 */
function HeroPot({
  motion,
  showSmoke,
  unit,
}: {
  motion: PotMotion;
  showSmoke: boolean;
  unit: number;
}) {
  const [ox, oy] = motion.lid.pivot === 'left' ? HERO.lidHinge : HERO.lidCenter;

  // Memoize derived Animated nodes so parent re-renders never detach/reattach listeners mid-frame.
  const potTransform = useMemo(
    () => ({ transform: [{ translateX: px(motion.potX, unit) }] }),
    [motion.potX, unit],
  );
  const lidTransform = useMemo(
    () => ({
      transformOrigin: [ox * unit, oy * unit, 0] as [number, number, number],
      transform: [
        { translateX: px(motion.lid.translateX, unit) },
        { translateY: px(motion.lid.translateY, unit) },
        { rotate: deg(motion.lid.rotation) },
      ],
    }),
    [motion.lid.translateX, motion.lid.translateY, motion.lid.rotation, ox, oy, unit],
  );
  const mittTransform = useMemo(
    () => ({
      transform: [{ translateX: px(motion.mittX, unit) }, { translateY: px(motion.mittY, unit) }],
    }),
    [motion.mittX, motion.mittY, unit],
  );

  return (
    <>
      <Svg width="100%" height="100%" viewBox={HERO.viewBox} style={StyleSheet.absoluteFill}>
        <Ellipse cx={160} cy={282} rx={118} ry={9} fill={ink.stove} opacity={0.12} />

        {/* flame: stove fire, hero only */}
        <G translateY={262}>
          {FLAMES.map((flame) => (
            <G key={flame.x} translateX={flame.x}>
              <AnimatedG scale={motion.flame} opacity={motion.flameOpacity}>
                <Path d={flame.outer} fill={ink.flameOuter} />
                <AnimatedG scaleX={motion.flickerX} scaleY={motion.flickerY}>
                  <Path d={flame.inner} fill={ink.flameInner} />
                </AnimatedG>
              </AnimatedG>
            </G>
          ))}
        </G>
        <Rect x={92} y={262} width={136} height={10} rx={5} fill={ink.stove} />
        <Rect x={104} y={254} width={8} height={10} rx={2} fill={ink.stove} />
        <Rect x={208} y={254} width={8} height={10} rx={2} fill={ink.stove} />
      </Svg>

      <Animated.View collapsable={false} style={[StyleSheet.absoluteFill, potTransform]}>
        <Svg width="100%" height="100%" viewBox={HERO.viewBox} style={StyleSheet.absoluteFill}>
          {/* handles, body, band, rim */}
          <Rect x={28} y={136} width={38} height={15} rx={7.5} fill={ink.potRim} />
          <Rect x={254} y={136} width={38} height={15} rx={7.5} fill={ink.potRim} />
          <Path d={HERO_BODY} fill={ink.potBody} />
          <Rect x={69} y={152} width={182} height={14} fill={ink.potBand} />
          <Path
            d="M93,178 L96,226"
            fill="none"
            stroke={ink.shine}
            strokeOpacity={0.4}
            strokeWidth={7}
            strokeLinecap="round"
          />
          <Rect x={58} y={118} width={204} height={14} rx={7} fill={ink.potRim} />
        </Svg>

        {/* burn overlay */}
        <Animated.View
          collapsable={false}
          style={[StyleSheet.absoluteFill, { opacity: motion.burn }]}
        >
          <Svg width="100%" height="100%" viewBox={HERO.viewBox}>
            <Defs>
              <LinearGradient
                id="pot-burn-hero"
                x1="0"
                y1="150"
                x2="0"
                y2="248"
                gradientUnits="userSpaceOnUse"
              >
                <Stop offset="0" stopColor={ink.burnt} stopOpacity={0} />
                <Stop offset="0.55" stopColor={ink.burnt} stopOpacity={0.3} />
                <Stop offset="1" stopColor={ink.burnt} stopOpacity={0.75} />
              </LinearGradient>
            </Defs>
            <Path d={HERO_BODY} fill="url(#pot-burn-hero)" />
          </Svg>
        </Animated.View>

        <Svg width="100%" height="100%" viewBox={HERO.viewBox} style={StyleSheet.absoluteFill}>
          <Smoke motion={motion} drawing={HERO} visible={showSmoke} />
        </Svg>

        {/* lid */}
        <Animated.View collapsable={false} style={[StyleSheet.absoluteFill, lidTransform]}>
          <Svg width="100%" height="100%" viewBox={HERO.viewBox}>
            <Path d="M72,118 Q74,84 160,82 Q246,84 248,118 Z" fill={ink.potBody} />
            <Path
              d="M100,108 Q112,94 134,90"
              fill="none"
              stroke={ink.shine}
              strokeOpacity={0.4}
              strokeWidth={6}
              strokeLinecap="round"
            />
            <Rect x={64} y={113} width={192} height={9} rx={4.5} fill={ink.potRim} />
            <Rect x={154} y={74} width={12} height={10} rx={2} fill={ink.potRim} />
            <Rect x={144} y={64} width={32} height={15} rx={7.5} fill={ink.potRim} />
          </Svg>
        </Animated.View>
      </Animated.View>

      {/* mitt + arm: fingertips land on the knob at (172, 71) */}
      <Animated.View collapsable={false} style={[StyleSheet.absoluteFill, mittTransform]}>
        <Svg width="100%" height="100%" viewBox={HERO.viewBox}>
          <G translateX={170} translateY={71}>
            <Rect x={60} y={-13} width={200} height={26} rx={4} fill={ink.arm} />
            <Ellipse
              cx={24}
              cy={-15}
              rx={11}
              ry={7}
              fill={ink.mitt}
              rotation={-28}
              originX={24}
              originY={-15}
            />
            <Rect x={-4} y={-15} width={56} height={30} rx={15} fill={ink.mitt} />
            <Path
              d="M8,1 H40"
              stroke={ink.shine}
              strokeWidth={2}
              strokeDasharray="3 4"
              strokeLinecap="round"
              opacity={0.7}
            />
            <Rect x={48} y={-18} width={16} height={36} rx={5} fill={ink.mittCuff} />
          </G>
        </Svg>
      </Animated.View>

      {/* steam is drawn after the mitt so the rising wisps stay in front of the hand */}
      <Svg width="100%" height="100%" viewBox={HERO.viewBox} style={StyleSheet.absoluteFill}>
        <Steam motion={motion} paths={HERO_STEAM} width={5} opacity={0.35} />
      </Svg>
    </>
  );
}

const MINI_BODY = 'M10 24h44l-2 22q-.5 4-4.5 4h-31q-4 0-4.5-4Z';

/** Mini drawing (mini and rider), from MINI_POT in 02-restricoes.html. */
function MiniPot({ motion, showSmoke }: { motion: PotMotion; showSmoke: boolean }) {
  return (
    <>
      <Defs>
        <LinearGradient
          id="pot-burn-mini"
          x1="0"
          y1="28"
          x2="0"
          y2="50"
          gradientUnits="userSpaceOnUse"
        >
          <Stop offset="0" stopColor={ink.burnt} stopOpacity={0} />
          <Stop offset="1" stopColor={ink.burnt} stopOpacity={0.75} />
        </LinearGradient>
      </Defs>
      <Rect x={18} y={51} width={28} height={3} rx={1.5} fill={ink.stove} />
      <AnimatedG translateX={motion.potX}>
        <Rect x={3} y={26} width={9} height={4} rx={2} fill={ink.potRim} />
        <Rect x={52} y={26} width={9} height={4} rx={2} fill={ink.potRim} />
        <Path d={MINI_BODY} fill={ink.potBody} />
        <Rect x={11} y={30} width={42} height={4} fill={ink.potBand} />
        <Path
          d="M16 37v8"
          stroke={ink.shine}
          strokeOpacity={0.45}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
        <AnimatedG opacity={motion.burn}>
          <Path d={MINI_BODY} fill="url(#pot-burn-mini)" />
        </AnimatedG>
        <Rect x={8} y={21} width={48} height={4} rx={2} fill={ink.potRim} />
        <LidGroup lid={motion.lid} drawing={MINI}>
          <Path d="M12 22q1-10 20-11 19 1 20 11Z" fill={ink.potBody} />
          <Rect x={28} y={7} width={8} height={5} rx={2.5} fill={ink.potRim} />
        </LidGroup>
        <Steam
          motion={motion}
          paths={['M26 14c-3-3 3-5 0-8', 'M38 14c-3-3 3-5 0-8']}
          width={2}
          opacity={0.45}
        />
        <Smoke motion={motion} drawing={MINI} visible={showSmoke} />
      </AnimatedG>
    </>
  );
}

// Hero shrinks with its container (e.g. at 200% font size the text gets the room).
const styles = StyleSheet.create({
  hero: {
    width: '100%',
    maxWidth: 280,
    aspectRatio: 320 / 300,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  mini: { width: 56, aspectRatio: 64 / 56, overflow: 'hidden' },
  rider: { width: 28, aspectRatio: 64 / 56 },
});
