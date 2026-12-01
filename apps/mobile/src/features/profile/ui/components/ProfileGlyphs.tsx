import Svg, { Circle, Path } from 'react-native-svg';

export interface GlyphProps {
  readonly size?: number;
  readonly color: string;
}

// Line glyphs that only the Profile draws (07-perfil.html). They stay here instead of the shared
// registry while #138 edits `shared/ui` in parallel. Always decorative: the text next to them or
// the control's label carries the meaning, so every one is hidden from screen readers.
const HIDDEN = { accessible: false, importantForAccessibility: 'no-hide-descendants' } as const;

/** Camera on the avatar: the photo will live there once the account exists. */
export function CameraGlyph({ size = 12, color }: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" {...HIDDEN}>
      <Path
        d="M2 5h3l1.2-2h3.6L11 5h3v8H2Z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={8} cy={8.7} r={2.2} stroke={color} strokeWidth={1.7} />
    </Svg>
  );
}

/** Pencil of "Editar". */
export function PenGlyph({ size = 14, color }: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 14 14" fill="none" {...HIDDEN}>
      <Path
        d="M9.5 2.5 11.5 4.5 5 11l-2.6.6.6-2.6Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Person of the "Nome" placeholder row. */
export function PersonGlyph({ size = 16, color }: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" {...HIDDEN}>
      <Path
        d="M3 13c1-2.5 3-3.5 5-3.5s4 1 5 3.5M8 7.2a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Envelope of the "E-mail" placeholder row. */
export function MailGlyph({ size = 16, color }: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" {...HIDDEN}>
      <Path
        d="M2 4h12v8H2ZM2 4l6 5 6-5"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
