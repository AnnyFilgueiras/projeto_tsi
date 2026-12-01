import { Fragment, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  borderWidth,
  colors,
  elevation,
  fontWeight,
  radius,
  spacing,
  touchTarget,
  typography,
} from '../../../../shared/theme';
import { CuisineFlag, Icon, useReducedMotionSetting } from '../../../../shared/ui';
import type { EvolutionChain, EvolutionNode } from '../../domain/progress-model';
import { type ChainDot, ChainDots } from './ChainDots';
import { COLLECTION_COPY } from './copy';

export interface EvolutionsViewProps {
  readonly chains: readonly EvolutionChain[];
  readonly onOpenRecipe: (dishId: string) => void;
}

const NODE_SIZE = 40;
const LINE_WIDTH = 2;
// Two 2.4 s rings on the level that is ready to cook, then still (WCAG 2.2.2, ≤ 5 s ambient).
const PULSE_MS = 2400;
const PULSE_COUNT = 2;
const PULSE_SCALE = 1.45;

/** Visual stage of a node: a root not cooked yet is "todo", an unlocked evolution is "ready". */
type Stage = 'done' | 'ready' | 'todo' | 'mystery';

function stageOf(node: EvolutionNode): Stage {
  if (node.status === 'completed') return 'done';
  if (node.status === 'locked') return 'mystery';
  return node.level > 1 ? 'ready' : 'todo';
}

const DOT_OF: Readonly<Record<Stage, ChainDot>> = {
  done: 'done',
  ready: 'ready',
  todo: 'todo',
  mystery: 'todo',
};

/**
 * US15 / RN02: one card per chain with the flag of its cuisine; the title collapses the card to
 * its level dots so a long list stays short. Levels run top to bottom on a vertical line.
 */
export function EvolutionsView({ chains, onOpenRecipe }: EvolutionsViewProps) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (rootDishId: string) =>
    setClosed((current) => {
      const next = new Set(current);
      if (!next.delete(rootDishId)) next.add(rootDishId);
      return next;
    });

  return (
    <View style={styles.list}>
      {chains.map((chain) => (
        <ChainCard
          key={chain.rootDishId}
          chain={chain}
          expanded={!closed.has(chain.rootDishId)}
          onToggle={() => toggle(chain.rootDishId)}
          onOpenRecipe={onOpenRecipe}
        />
      ))}
    </View>
  );
}

function ChainCard({
  chain,
  expanded,
  onToggle,
  onOpenRecipe,
}: {
  chain: EvolutionChain;
  expanded: boolean;
  onToggle: () => void;
  onOpenRecipe: (dishId: string) => void;
}) {
  // A root is never a mystery (#86): nothing has to be cooked before it.
  const rootName = chain.nodes[0]?.name ?? COLLECTION_COPY.mysteryDish;
  const stages = chain.nodes.map(stageOf);
  const done = stages.filter((stage) => stage === 'done').length;

  return (
    <View style={styles.card} testID={`chain-${chain.rootDishId}`}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={COLLECTION_COPY.evolutionTitleA11y(rootName, done, stages.length)}
        accessibilityState={{ expanded }}
        style={styles.header}
      >
        <CuisineFlag cuisineId={chain.cuisineId} />
        <Text style={styles.title}>{rootName}</Text>
        <ChainDots dots={stages.map((stage) => DOT_OF[stage])} />
        <View style={expanded ? styles.chevronUp : styles.chevronDown}>
          <Icon name="back" size={16} color={colors.textSecondary} />
        </View>
      </Pressable>

      {expanded ? (
        <View style={styles.nodes}>
          {chain.nodes.map((node, index) => (
            <Fragment key={node.dishId}>
              {index > 0 ? (
                <View style={[styles.line, stages[index - 1] === 'done' && styles.lineDone]} />
              ) : null}
              <NodeRow node={node} stage={stages[index] ?? 'todo'} onOpenRecipe={onOpenRecipe} />
            </Fragment>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function NodeRow({
  node,
  stage,
  onOpenRecipe,
}: {
  node: EvolutionNode;
  stage: Stage;
  onOpenRecipe: (dishId: string) => void;
}) {
  const content = (
    <>
      <NodeDot stage={stage} />
      <View style={styles.nodeText}>
        <Text style={styles.level}>{COLLECTION_COPY.level(node.level)}</Text>
        <Text style={[styles.nodeName, stage === 'mystery' && styles.mystery]}>
          {node.name ?? COLLECTION_COPY.mysteryDish}
        </Text>
        {/* No hint under a mystery: the trail already shows the level above reveals it. */}
        {stage === 'done' ? <Text style={styles.status}>{COLLECTION_COPY.completed}</Text> : null}
        {stage === 'ready' ? (
          <Text style={[styles.status, styles.go]}>{COLLECTION_COPY.readyToCook}</Text>
        ) : null}
        {stage === 'todo' ? <Text style={styles.status}>{COLLECTION_COPY.notCooked}</Text> : null}
      </View>
    </>
  );

  // RN02: a ready level opens its recipe; a mystery opens the dish that reveals it. A mystery
  // under another mystery has nothing to open yet: the level above is the next step.
  const target =
    stage === 'ready'
      ? node.dishId
      : stage === 'mystery' && node.baseDish?.name
        ? node.baseDish.dishId
        : null;
  const label =
    stage === 'mystery'
      ? node.baseDish?.name
        ? COLLECTION_COPY.lockedA11y(node.level, node.baseDish.name)
        : COLLECTION_COPY.lockedDeepA11y(node.level)
      : COLLECTION_COPY.nodeA11y(
          node.level,
          node.name ?? COLLECTION_COPY.mysteryDish,
          stage === 'done'
            ? COLLECTION_COPY.completed
            : stage === 'ready'
              ? COLLECTION_COPY.readyToCook
              : COLLECTION_COPY.notCooked,
        );

  if (!target) {
    return (
      <View
        style={styles.node}
        accessible
        accessibilityLabel={label}
        testID={`node-${node.dishId}`}
      >
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={() => onOpenRecipe(target)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.node}
      testID={`node-${node.dishId}`}
    >
      {content}
      {/* `back` is the only chevron glyph; turned around it reads as "open". */}
      <View style={styles.open}>
        <Icon name="back" size={16} color={colors.textSecondary} />
      </View>
    </Pressable>
  );
}

function NodeDot({ stage }: { stage: Stage }) {
  return (
    <View style={styles.dotSlot} importantForAccessibility="no-hide-descendants">
      {stage === 'ready' ? <PulseRing /> : null}
      <View style={[styles.dot, DOT_LOOK[stage]]}>
        {stage === 'done' ? <Icon name="check" size={18} color={colors.onPrimary} /> : null}
        {stage === 'ready' ? <Icon name="unlock" size={18} color={colors.onAccent} /> : null}
        {stage === 'todo' ? <Icon name="lock" size={18} color={colors.textSecondary} /> : null}
        {stage === 'mystery' ? <Text style={styles.mark}>?</Text> : null}
      </View>
    </View>
  );
}

function PulseRing() {
  const reduced = useReducedMotionSetting();
  const ring = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Wait for the setting so a reduced-motion user never sees the first frames of the ring.
    if (reduced !== false) return;
    const animation = Animated.loop(
      Animated.timing(ring, { toValue: 1, duration: PULSE_MS, useNativeDriver: true }),
      { iterations: PULSE_COUNT },
    );
    animation.start(() => ring.setValue(0));
    return () => animation.stop();
  }, [reduced, ring]);

  return (
    <Animated.View
      pointerEvents="none"
      testID="ready-pulse"
      style={[
        styles.ring,
        {
          opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
          transform: [
            { scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, PULSE_SCALE] }) },
          ],
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  card: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...elevation.card,
  },
  header: {
    minHeight: touchTarget.min,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  title: { ...typography.subtitle, color: colors.textPrimary, flexGrow: 1, flexShrink: 1 },
  chevronDown: { transform: [{ rotate: '-90deg' }] },
  chevronUp: { transform: [{ rotate: '90deg' }] },
  nodes: { paddingTop: spacing.xs },
  node: {
    minHeight: touchTarget.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  dotSlot: { width: NODE_SIZE, height: NODE_SIZE },
  dot: {
    width: NODE_SIZE,
    height: NODE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  ring: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular * 2,
    borderColor: colors.accent,
  },
  mark: { ...typography.subtitle, ...fontWeight.bold, color: colors.textSecondary },
  line: {
    width: LINE_WIDTH,
    height: spacing.md,
    marginLeft: (NODE_SIZE - LINE_WIDTH) / 2,
    backgroundColor: colors.surfaceAlt,
  },
  lineDone: { backgroundColor: colors.primary },
  nodeText: { flex: 1 },
  level: { ...typography.overline, color: colors.textSecondary, letterSpacing: 1 },
  nodeName: { ...typography.body, ...fontWeight.semibold, color: colors.textPrimary },
  mystery: { color: colors.textSecondary },
  status: { ...typography.caption, color: colors.textSecondary },
  go: { color: colors.primary, ...fontWeight.semibold },
  open: { transform: [{ rotate: '180deg' }] },
});

const DOT_LOOK = StyleSheet.create({
  done: { backgroundColor: colors.primary },
  ready: { backgroundColor: colors.accent },
  todo: { backgroundColor: colors.primarySoft },
  mystery: { backgroundColor: colors.surfaceAlt },
});
