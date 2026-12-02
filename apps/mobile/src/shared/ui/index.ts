// Presentational component library (UX-01 "Componentes"). Props in, callbacks out: no imports
// from features/ or core/. Adding a component = new file + export here.
export { announce, focusAccessibility, useAnnounceOnChange } from './a11y';
export { ActionIconButton, type ActionIconButtonProps } from './ActionIconButton';
export {
  ActionSheet,
  SheetErrorNote,
  type ActionSheetProps,
  type SheetErrorNoteProps,
} from './ActionSheet';
export { AllergenScopeBanner, type AllergenScopeBannerProps } from './allergen/AllergenScopeBanner';
export { AllergenSeal, type AllergenSealProps } from './allergen/AllergenSeal';
export { AllergenTag } from './allergen/AllergenTag';
export {
  FAIL_CLOSED_TITLE,
  failClosedReasonText,
  restrictedIngredientText,
  sealAccessibilityLabel,
} from './allergen/copy';
export {
  ALLERGEN_GROUP_ICONS,
  AllergenGroupIcon,
  type AllergenGroupIconProps,
} from './allergen/group-icons';
export { FailClosedAlert, type FailClosedAlertProps } from './allergen/FailClosedAlert';
export { FailClosedNotice } from './allergen/FailClosedNotice';
export {
  ALLERGEN_GROUPS,
  ALLERGEN_LABELS,
  allergenLabel,
  type AllergenGroup,
  type AllergenLabel,
} from './allergen/labels';
export { BadgeIcon, type BadgeIconProps } from './BadgeIcon';
export { BADGE_ICONS, resolveBadgeIcon, type ResolvedBadgeIcon } from './icons/badge-icons';
export { BottomSheet, type BottomSheetProps } from './BottomSheet';
export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from './Button';
export { Checkbox, type CheckboxProps } from './Checkbox';
export { Chip, type ChipProps } from './Chip';
export { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';
export {
  CUISINE_ORIGINS,
  CuisineFlag,
  FLAG_HEIGHT,
  FLAG_WIDTH,
  cuisineOrigin,
  regionLabel,
  type CuisineOrigin,
} from './cuisine-origins';
export { DishThumb, type DishThumbProps } from './DishThumb';
export { FieldLabel, type FieldLabelProps } from './FieldLabel';
export { useAppFonts } from './useAppFonts';
export { IconButton, type IconButtonProps } from './IconButton';
export { Icon, type IconProps } from './icons/Icon';
export { ICONS, type IconName } from './icons/registry';
export { IngredientRow, type IngredientRowProps } from './IngredientRow';
export { LastSync, type LastSyncProps } from './LastSync';
export { LoadingScreen } from './LoadingScreen';
export { ModalSheet, type ModalSheetProps } from './ModalSheet';
export {
  MOTION_AMBIENT_MAX_MS,
  MOTION_DURATION_MS,
  MOTION_FEEDBACK_MS,
  useReducedMotion,
  useReducedMotionSetting,
} from './motion';
export { Notice, type NoticeProps, type NoticeType } from './Notice';
export { OfflineBar, type OfflineBarProps } from './OfflineBar';
export { Pill, type PillProps, type PillType } from './Pill';
export {
  ForgottenPot,
  type ForgottenPotProps,
  POT_COPY,
  POT_MOTION,
  Pot,
  type PotFlow,
  type PotProps,
  type PotSize,
  type PotState,
  type PotStatus,
  potStateFor,
  usePotFlow,
} from './pot';
export { ProgressBar, type ProgressBarProps } from './ProgressBar';
export { RemovableChip, type RemovableChipProps } from './RemovableChip';
export { SelectableRow, type SelectableRowProps } from './SelectableRow';
export { SearchField, type SearchFieldProps } from './SearchField';
export {
  SegmentedControl,
  type SegmentOption,
  type SegmentedControlProps,
} from './SegmentedControl';
export { Star, type StarFill, type StarProps } from './Star';
export { EmptyState, type EmptyStateProps } from './state/EmptyState';
export { PotStateView, type PotStateViewProps } from './state/PotStateView';
export { Skeleton, type SkeletonProps } from './state/Skeleton';
export { StepItem, type StepItemProps, type StepState } from './StepItem';
export { Stepper, type StepperProps } from './Stepper';
export { SwapButton, type SwapButtonProps } from './SwapButton';
export { TabBar, type TabBarItem, type TabBarProps } from './TabBar';
export { TextArea, type TextAreaProps } from './TextArea';
export { TextLink, type TextLinkProps, type TextLinkTone } from './TextLink';
export { Toast, type ToastProps } from './Toast';
export { Topbar, type TopbarProps } from './Topbar';
