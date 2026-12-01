import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import { illustration as ink } from '../../theme';
import { MOTION_AMBIENT_MAX_MS, useReducedMotionSetting } from '../motion';
import { Pot } from './Pot';

// The cobweb is drawn in the mini pot's 64×56 units (05-cozinha.html) and mapped onto the hero
// drawing (320×300) so its hub sits where the right handle meets the pot's side (252, 151).
const WEB_SCALE = 4.4;
const WEB_HUB: readonly [number, number] = [53.8, 30.2];
const HERO_CORNER: readonly [number, number] = [252, 151];
const WEB_TRANSFORM = `translate(${HERO_CORNER[0] - WEB_HUB[0] * WEB_SCALE} ${
  HERO_CORNER[1] - WEB_HUB[1] * WEB_SCALE
}) scale(${WEB_SCALE})`;

const WEB_ENDS: readonly (readonly [number, number])[] = [
  [61, 30.2],
  [60.2, 34],
  [58.2, 37.2],
  [55.6, 39.2],
  [52.9, 39.8],
];

function towardHub(point: readonly [number, number], t: number): [number, number] {
  return [WEB_HUB[0] + (point[0] - WEB_HUB[0]) * t, WEB_HUB[1] + (point[1] - WEB_HUB[1]) * t];
}

const SPOKES = WEB_ENDS.map(([x, y]) => `M${WEB_HUB[0]} ${WEB_HUB[1]}L${x} ${y}`);
// Each ring thread sags a little toward the hub between two spokes, as real silk does.
const RINGS = [0.35, 0.62, 0.88].map((t) => {
  const points = WEB_ENDS.map((end) => towardHub(end, t));
  const curves = points.slice(1).map((next, i) => {
    const previous = points[i]!;
    const mid = towardHub([(previous[0] + next[0]) / 2, (previous[1] + next[1]) / 2], 0.93);
    return `Q${mid.join(' ')} ${next.join(' ')}`;
  });
  return `M${points[0]!.join(' ')}${curves.join('')}`;
});

/** The spider hangs from the handle's underside; swing and silk both pivot on this point. */
const SPIDER_ANCHOR: readonly [number, number] = [59.6, 30.2];
const SPIDER_BODY: readonly [number, number] = [59.6, 42];
const SPIDER_LEGS =
  'M-1 -.6l-2 -1.4M-1 .2l-2.3 -.2M-1 .8l-2 1.4M1 -.6l2 -1.4M1 .2l2.3 -.2M1 .8l2 1.4';
const SPIDER_SWING_DEG = 7;
const SPIDER_BOB = 2.5;
// The silk stretches by exactly the bob, so the spider never comes loose from its thread.
const SILK_STRETCH = (SPIDER_BODY[1] - SPIDER_ANCHOR[1] + SPIDER_BOB) / (41 - SPIDER_ANCHOR[1]);

const DUST: readonly (readonly [number, number, number])[] = [
  [20, 20, 0.55],
  [27, 16, 0.45],
  [52, 24, 0.5],
  [15, 27, 0.4],
];
const DUST_DRIFT: readonly [number, number] = [3, -10];
const DUST_STAGGER = 0.2;
const DUST_LIFE = 0.4;

// The prototype runs the dust for ~8 s; here every part shares one ambient clock so the whole
// scene stops within the 5 s ceiling (WCAG 2.2.2) and then holds still.
const SCENE_MS = MOTION_AMBIENT_MAX_MS - 200;

const easeSine = Easing.inOut(Easing.sin);

/** Evenly spaced keyframes over the scene, sine-eased between them (the prototype's waves). */
function wave(values: readonly number[], t: number): number {
  const span = values.length - 1;
  const index = Math.min(Math.floor(t * span), span - 1);
  const from = values[index]!;
  const to = values[index + 1]!;
  return from + (to - from) * easeSine(t * span - index);
}

/** Linear keyframes at explicit points of the scene (dust motes, which start one after another). */
function track(stops: readonly number[], values: readonly number[], t: number): number {
  const index = stops.findIndex((stop, i) => i > 0 && t <= stop);
  if (index <= 0) return values[values.length - 1]!;
  const from = stops[index - 1]!;
  const ratio = stops[index] === from ? 1 : (t - from) / (stops[index]! - from);
  return values[index - 1]! + (values[index]! - values[index - 1]!) * ratio;
}

export interface ForgottenScene {
  readonly swing: number;
  readonly bob: number;
  readonly silk: number;
  readonly dust: readonly { readonly opacity: number; readonly dx: number; readonly dy: number }[];
}

/**
 * The scene at clock `t` (0–1); `null` is the still frame shown under "reduce motion". Plain
 * numbers on purpose: react-native-svg's animated `rotation`/`scaleY`/`origin` props on a `G`
 * are not composed correctly on Android, which left the silk floating off the handle and through
 * the spider, so each frame is drawn with static SVG transforms instead.
 */
export function forgottenSceneAt(t: number | null): ForgottenScene {
  if (t === null) {
    return { swing: 0, bob: 0, silk: 1, dust: DUST.map(() => ({ opacity: 0.5, dx: 0, dy: 0 })) };
  }
  return {
    swing: wave([0, -SPIDER_SWING_DEG, SPIDER_SWING_DEG, 0], t),
    bob: wave([0, SPIDER_BOB, 0, SPIDER_BOB, 0], t),
    silk: wave([1, SILK_STRETCH, 1, SILK_STRETCH, 1], t),
    dust: DUST.map((_, i) => {
      const start = i * DUST_STAGGER;
      const end = start + DUST_LIFE;
      const path = [0, start, end, 1];
      return {
        opacity: track([0, start, start + DUST_LIFE * 0.3, end, 1], [0, 0, 0.7, 0, 0], t),
        dx: track(path, [0, 0, DUST_DRIFT[0], 0], t),
        dy: track(path, [0, 0, DUST_DRIFT[1], 0], t),
      };
    }),
  };
}

export interface ForgottenPotProps {
  readonly testID?: string;
}

/**
 * Empty-state hero for lists with nothing yet (Cozinha, Coleção): the idle pot, faded, with a
 * cobweb under its right handle, a spider swinging and dust drifting for a few seconds. Purely
 * decorative: hidden from screen readers, the screen says "empty" in text. Still under "reduce
 * motion".
 */
export function ForgottenPot({ testID }: ForgottenPotProps) {
  const reduced = useReducedMotionSetting();
  const animate = reduced === false;
  const [clock, setClock] = useState(0);

  useEffect(() => {
    if (!animate) return;
    const value = new Animated.Value(0);
    const listener = value.addListener(({ value: t }) => setClock(t));
    const animation = Animated.timing(value, {
      toValue: 1,
      duration: SCENE_MS,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    setClock(0);
    animation.start();
    return () => {
      animation.stop();
      value.removeListener(listener);
    };
  }, [animate]);

  const scene = forgottenSceneAt(animate ? clock : null);
  const [ax, ay] = SPIDER_ANCHOR;

  return (
    <View
      style={styles.frame}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
    >
      {/* Faded: nobody has cooked here yet. */}
      <View style={styles.faded}>
        <Pot state="idle" />
      </View>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 320 300">
        <G transform={WEB_TRANSFORM}>
          <G
            fill="none"
            stroke={ink.cobweb}
            strokeWidth={0.35}
            strokeLinecap="round"
            opacity={0.75}
          >
            {[...SPOKES, ...RINGS].map((d) => (
              <Path key={d} d={d} />
            ))}
          </G>
          <G transform={`rotate(${scene.swing} ${ax} ${ay})`} testID="forgotten-spider">
            {/* The silk stretches from the anchor down, so its top never leaves the handle. */}
            <G transform={`translate(${ax} ${ay}) scale(1 ${scene.silk}) translate(${-ax} ${-ay})`}>
              <Path
                d={`M${ax} ${ay}V41`}
                stroke={ink.cobweb}
                strokeWidth={0.35}
                strokeLinecap="round"
                opacity={0.75}
              />
            </G>
            <G
              transform={`translate(${SPIDER_BODY[0]} ${SPIDER_BODY[1] + scene.bob})`}
              fill={ink.spider}
              stroke={ink.spider}
              strokeWidth={0.35}
              strokeLinecap="round"
            >
              <Path d={SPIDER_LEGS} fill="none" />
              <Ellipse cx={0} cy={0.4} rx={1.3} ry={1.6} />
              <Circle cx={0} cy={-1.4} r={0.8} />
            </G>
          </G>
          <G fill={ink.dust}>
            {DUST.map(([cx, cy, r], i) => {
              const mote = scene.dust[i]!;
              return (
                <G
                  key={`${cx}-${cy}`}
                  opacity={mote.opacity}
                  transform={`translate(${mote.dx} ${mote.dy})`}
                >
                  <Circle cx={cx} cy={cy} r={r} />
                </G>
              );
            })}
          </G>
        </G>
      </Svg>
    </View>
  );
}

// Same box as the hero pot, so the overlay's viewBox lines up with the drawing underneath.
const styles = StyleSheet.create({
  frame: { width: '100%', maxWidth: 280, aspectRatio: 320 / 300, alignSelf: 'center' },
  faded: { opacity: 0.6 },
});
