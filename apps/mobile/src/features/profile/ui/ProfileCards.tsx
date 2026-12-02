import type { AllergenCode } from '@panelada/allergen-rules/rules';
import type { ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  touchTarget,
  typography,
} from '../../../shared/theme';
import {
  ALLERGEN_LABELS,
  AllergenGroupIcon,
  AllergenScopeBanner,
  Button,
  Icon,
  LastSync,
  Pot,
  cuisineOrigin,
} from '../../../shared/ui';
import type { CuisineOption } from '../domain/save-culinary-preferences';
import { PROFILE_COPY } from './copy';

// ---------------------------------------------------------------------------------------------
// Account

export interface AccountCardProps {
  readonly lastSyncAt: Date | null;
}

const AVATAR = 56;
const CAMERA = 24;

/**
 * Anonymous in the MVP: the card keeps the place of the future name, photo, Nome and E-mail, so
 * the screen does not change shape when the account arrives (07-perfil.html, decision 8).
 */
export function AccountCard({ lastSyncAt }: AccountCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.account}>
        <View
          style={styles.avatar}
          accessible
          accessibilityRole="image"
          accessibilityLabel={PROFILE_COPY.avatar}
        >
          <Icon name="tab-profile" size={26} color={colors.primary} />
          <View style={styles.camera}>
            <Icon name="camera" size={12} color={colors.primary} />
          </View>
        </View>
        <View style={styles.accountText}>
          <Text style={styles.namePlaceholder}>{PROFILE_COPY.namePlaceholder}</Text>
          <Text style={styles.accountSub}>{PROFILE_COPY.anonymous}</Text>
          {lastSyncAt ? <LastSync syncedAt={lastSyncAt} /> : null}
        </View>
      </View>
      <View style={styles.soonRows}>
        <SoonRow
          label={PROFILE_COPY.name}
          glyph={<Icon name="person" size={16} color={colors.textSecondary} />}
        />
        <SoonRow
          label={PROFILE_COPY.email}
          glyph={<Icon name="mail" size={16} color={colors.textSecondary} />}
        />
      </View>
    </View>
  );
}

function SoonRow({ label, glyph }: { readonly label: string; readonly glyph: ReactNode }) {
  return (
    <View
      style={styles.soonRow}
      accessible
      accessibilityLabel={PROFILE_COPY.unavailable(label)}
      accessibilityState={{ disabled: true }}
    >
      {glyph}
      <Text style={styles.soonLabel}>{label}</Text>
      <View style={styles.soonBar} />
      <Text style={styles.soonPill}>{PROFILE_COPY.soon}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Restrictions

export interface RestrictionsCardProps {
  readonly restrictions: readonly string[];
  readonly consentAt: Date | null;
  readonly titleRef: Ref<Text>;
  readonly addRef: Ref<View>;
  /** Registers each chip's X, so the focus can come back to it when its sheet is cancelled. */
  readonly removeRef: (code: string, node: View | null) => void;
  readonly onAdd: () => void;
  readonly onRemove: (code: string) => void;
  /** The consent bubble; the screen closes it on the next tap anywhere else (WCAG 1.4.13). */
  readonly tipOpen: boolean;
  readonly onToggleTip: () => void;
  /** Fires before the screen's own touch handler, so a tap on the badge is not "elsewhere". */
  readonly onBadgeTouch: () => void;
}

export function RestrictionsCard(props: RestrictionsCardProps) {
  const { restrictions, consentAt } = props;
  const has = restrictions.length > 0;
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text ref={props.titleRef} style={styles.cardTitle} accessibilityRole="header">
          {PROFILE_COPY.restrictions}
        </Text>
        {has ? (
          <CardAction
            actionRef={props.addRef}
            label={PROFILE_COPY.add}
            icon={<Icon name="plus" size={14} color={colors.primary} />}
            onPress={props.onAdd}
          />
        ) : null}
      </View>

      {has ? (
        <View style={styles.chips}>
          {restrictions.map((code) => (
            <RestrictionChip
              key={code}
              code={code}
              buttonRef={(node) => props.removeRef(code, node)}
              onRemove={() => props.onRemove(code)}
            />
          ))}
        </View>
      ) : (
        <>
          <View style={styles.empty}>
            <Pot state="idle" size="mini" />
            <Text style={styles.emptyText}>{PROFILE_COPY.emptyRestrictions}</Text>
          </View>
          <Button label={PROFILE_COPY.addRestriction} icon="plus" size="lg" onPress={props.onAdd} />
        </>
      )}

      {/* RN16: the coverage notice only makes sense once something is being filtered. */}
      {has ? (
        <View style={styles.scope}>
          <AllergenScopeBanner size="compact" />
          {consentAt ? (
            <ProtectedBadge
              consentAt={consentAt}
              open={props.tipOpen}
              onToggle={props.onToggleTip}
              onTouchStart={props.onBadgeTouch}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const X_SIZE = 32;
// 32 dp drawn + 8 dp on each side = the project's 48 dp target (WCAG 2.5.8, P3).
const X_SLOP = (touchTarget.min - X_SIZE) / 2;

interface RestrictionChipProps {
  readonly code: string;
  readonly buttonRef: (node: View | null) => void;
  readonly onRemove: () => void;
}

/** Same look as the onboarding chips (#137): group icon, name, kind below, and its own X. */
function RestrictionChip({ code, buttonRef, onRemove }: RestrictionChipProps) {
  const known = ALLERGEN_LABELS[code as AllergenCode];
  // A newer catalog could send a code this build does not know: show it raw rather than crash.
  const name = known?.name ?? code;
  return (
    <View style={styles.chip} testID={`restriction-${code}`}>
      <View
        style={styles.chipBody}
        accessible
        accessibilityLabel={known?.kind ? `${name}, ${known.kind}` : name}
      >
        {known ? <AllergenGroupIcon group={known.group} size={22} /> : null}
        <View style={styles.chipText}>
          <Text style={styles.chipName}>{name}</Text>
          {known?.kind ? <Text style={styles.chipKind}>{known.kind}</Text> : null}
        </View>
      </View>
      <Pressable
        ref={buttonRef}
        onPress={onRemove}
        hitSlop={X_SLOP}
        accessibilityRole="button"
        accessibilityLabel={PROFILE_COPY.removeChip(name)}
        style={({ pressed }) => [styles.x, pressed && styles.xPressed]}
        testID={`remove-${code}`}
      >
        <Icon name="close" size={16} color={colors.primary} />
      </Pressable>
    </View>
  );
}

/**
 * "Protegidas": the lock got a word so nobody has to remember what it means (H6). The date opens
 * in a bubble that stays until the next tap (WCAG 1.4.13); readers get the full sentence at once.
 */
interface ProtectedBadgeProps {
  readonly consentAt: Date;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly onTouchStart: () => void;
}

function ProtectedBadge({ consentAt, open, onToggle, onTouchStart }: ProtectedBadgeProps) {
  return (
    <View style={styles.badgeWrap}>
      <Pressable
        onTouchStart={onTouchStart}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={PROFILE_COPY.consentLabel(consentAt)}
        accessibilityState={{ expanded: open }}
        hitSlop={(touchTarget.min - BADGE_HEIGHT) / 2}
        style={styles.badge}
        testID="protected-badge"
      >
        <Icon name="lock" size={14} color={colors.primary} />
        <Text style={styles.badgeText}>{PROFILE_COPY.protectedBadge}</Text>
      </Pressable>
      {open ? (
        // Already in the badge's label: hidden so readers do not hear the date twice.
        <View
          style={styles.tip}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text style={styles.tipText}>{PROFILE_COPY.consentTip(consentAt)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const BADGE_HEIGHT = 32;

// ---------------------------------------------------------------------------------------------
// Cuisines

export interface CuisinesCardProps {
  readonly cuisines: readonly CuisineOption[];
  readonly preferences: readonly string[];
  readonly editRef: Ref<View>;
  readonly onEdit: () => void;
}

const MINI_FLAG = { width: 24, height: 17 } as const;

/** Read-only: the chosen cuisines as flag pills; editing happens in `CuisinesSheet`. */
export function CuisinesCard({ cuisines, preferences, editRef, onEdit }: CuisinesCardProps) {
  // Catalog order, and only what this device knows by name.
  const chosen = cuisines.filter((cuisine) => preferences.includes(cuisine.id));
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle} accessibilityRole="header">
          {PROFILE_COPY.cuisines}
        </Text>
        {cuisines.length > 0 ? (
          <CardAction
            actionRef={editRef}
            label={PROFILE_COPY.edit}
            accessibilityLabel={PROFILE_COPY.editLabel}
            icon={<Icon name="pencil" size={14} color={colors.primary} />}
            onPress={onEdit}
            testID="edit-cuisines"
          />
        ) : null}
      </View>
      {chosen.length > 0 ? (
        <View style={styles.chips}>
          {chosen.map((cuisine) => (
            <CuisinePill key={cuisine.id} cuisine={cuisine} />
          ))}
        </View>
      ) : preferences.length === 0 ? (
        <Text style={styles.muted}>{PROFILE_COPY.noCuisines}</Text>
      ) : null}
    </View>
  );
}

function CuisinePill({ cuisine }: { readonly cuisine: CuisineOption }) {
  const Flag = cuisineOrigin(cuisine.id).flag;
  return (
    <View style={styles.pill} testID={`preferred-${cuisine.id}`}>
      <View
        style={styles.miniFlag}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Flag {...MINI_FLAG} preserveAspectRatio="none" />
      </View>
      <Text style={styles.pillText}>{cuisine.name}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Reminders

export interface RemindersCardProps {
  /** "No dia, 09:00", "Desligados"; null while it loads. Formatted by the reminders feature (A1). */
  readonly summary: string | null;
  readonly onOpen: () => void;
}

const BELL = 40;

/** Entry to the Reminders screen (ux-onda1b §2.1): bell, name, summary and arrow, 56 dp. */
export function RemindersCard({ summary, onOpen }: RemindersCardProps) {
  return (
    <View style={styles.card}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={
          summary ? `${PROFILE_COPY.reminders}, ${summary}` : PROFILE_COPY.reminders
        }
        style={({ pressed }) => [styles.navRow, pressed && styles.navRowPressed]}
        testID="open-reminders"
      >
        <View style={styles.bell}>
          <Icon name="bell" size={22} color={colors.primary} />
        </View>
        <View style={styles.navText}>
          <Text style={styles.navName}>{PROFILE_COPY.reminders}</Text>
          {summary ? <Text style={styles.navSummary}>{summary}</Text> : null}
        </View>
        <Icon name="chevron-right" size={20} color={colors.primary} />
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Shared bits

interface CardActionProps {
  /** Not `ref`: React 18 strips it from function component props. */
  readonly actionRef?: Ref<View>;
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly icon: ReactNode;
  readonly onPress: () => void;
  readonly testID?: string;
}

const CARD_ACTION_HEIGHT = 36;

/** Small outlined action in a card head ("Adicionar", "Editar"); 48 dp touch area via hitSlop. */
function CardAction({
  actionRef,
  label,
  accessibilityLabel,
  icon,
  onPress,
  testID,
}: CardActionProps) {
  return (
    <Pressable
      ref={actionRef}
      onPress={onPress}
      hitSlop={(touchTarget.min - CARD_ACTION_HEIGHT) / 2}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [styles.cardAction, pressed && styles.cardActionPressed]}
      testID={testID}
    >
      {icon}
      <Text style={styles.cardActionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  cardTitle: { ...typography.subtitle, ...fontWeight.bold, color: colors.textPrimary },
  cardAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: CARD_ACTION_HEIGHT,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.regular,
    borderColor: colors.primaryOutline,
  },
  cardActionPressed: { backgroundColor: colors.background },
  cardActionText: { ...typography.caption, ...fontWeight.bold, color: colors.primary },

  account: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderStyle: 'dashed',
    borderColor: colors.primaryOutline,
    backgroundColor: colors.primarySoft,
  },
  camera: {
    position: 'absolute',
    right: -spacing.xs,
    bottom: -spacing.xs,
    width: CAMERA,
    height: CAMERA,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderColor: colors.primaryOutline,
    backgroundColor: colors.surface,
  },
  accountText: { flex: 1, gap: spacing.xxs },
  namePlaceholder: { ...typography.subtitle, ...fontWeight.bold, color: colors.textSecondary },
  accountSub: { ...typography.caption, ...fontWeight.bold, color: colors.textPrimary },
  soonRows: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: borderWidth.divider,
    borderTopColor: colors.border,
  },
  soonRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  soonLabel: { ...typography.caption, ...fontWeight.bold, color: colors.textSecondary },
  soonBar: {
    flex: 1,
    minWidth: spacing.lg,
    borderBottomWidth: borderWidth.regular,
    borderStyle: 'dashed',
    borderColor: colors.surfaceAlt,
  },
  soonPill: {
    ...typography.overline,
    color: colors.primary,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    overflow: 'hidden',
  },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    maxWidth: '100%',
    paddingVertical: spacing.xs,
    paddingLeft: spacing.sm,
    paddingRight: spacing.xs,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.primaryOutline,
    backgroundColor: colors.primarySoft,
  },
  chipBody: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1 },
  chipText: { flexShrink: 1 },
  chipName: { ...typography.caption, ...fontWeight.bold, color: colors.primary },
  chipKind: { ...typography.overline, ...fontWeight.semibold, color: colors.primary },
  x: {
    width: X_SIZE,
    height: X_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  xPressed: { backgroundColor: colors.surfaceAlt },

  empty: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  emptyText: { ...typography.caption, flex: 1, color: colors.textSecondary },

  scope: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: borderWidth.divider,
    borderTopColor: colors.border,
  },
  badgeWrap: { alignItems: 'flex-end', gap: spacing.xs },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: BADGE_HEIGHT,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderColor: colors.primaryOutline,
    backgroundColor: colors.primarySoft,
  },
  badgeText: { ...typography.caption, ...fontWeight.bold, color: colors.primary },
  tip: {
    maxWidth: '100%',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
  },
  tipText: { ...typography.caption, ...fontWeight.bold, color: colors.onPrimary },

  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingLeft: spacing.xs,
    paddingRight: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  miniFlag: {
    width: MINI_FLAG.width,
    height: MINI_FLAG.height,
    borderRadius: spacing.xxs,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  pillText: { ...typography.caption, ...fontWeight.bold, color: colors.textPrimary },
  muted: { ...typography.caption, color: colors.textSecondary },

  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md - spacing.xs,
    minHeight: touchTarget.comfortable,
    borderRadius: radius.sm,
  },
  navRowPressed: { opacity: 0.85 },
  bell: {
    width: BELL,
    height: BELL,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  navText: { flex: 1, gap: spacing.xxs },
  navName: { ...typography.subtitle, ...fontWeight.bold, color: colors.textPrimary },
  navSummary: { ...typography.caption, ...fontWeight.bold, color: colors.textSecondary },
});
