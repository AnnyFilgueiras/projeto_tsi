import type { ZodIssueCode } from 'zod';

const DEFAULT_VALIDATION_MESSAGE = 'Valor inválido.';
const SAFE_FIELD_SEGMENT_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const INVALID_KEY_PLACEHOLDER = '[invalid_key]';

/**
 * Exhaustive static Portuguese messages for Zod v3 issue codes (A13, A05).
 *
 * Raw Zod messages can echo client-supplied values (e.g. `received '...'` in
 * `invalid_enum_value` or key names in `unrecognized_keys`). Using a Record over
 * `ZodIssueCode` forces a compile-time error if a Zod upgrade alters issue codes,
 * while keeping `custom` fail-closed against accidental interpolation in `.refine()`.
 */
const ZOD_ISSUE_MESSAGES: Readonly<Record<ZodIssueCode, string>> = {
  invalid_enum_value: 'Valor não permitido para este campo.',
  invalid_literal: 'Valor não permitido para este campo.',
  invalid_union: 'Valor não permitido para este campo.',
  invalid_union_discriminator: 'Valor não permitido para este campo.',
  invalid_type: 'Tipo de dado inválido para este campo.',
  invalid_string: 'Formato inválido para este campo.',
  invalid_date: 'Formato inválido para este campo.',
  too_small: 'Valor abaixo do limite mínimo permitido.',
  too_big: 'Valor acima do limite máximo permitido.',
  unrecognized_keys: 'Campo não reconhecido na requisição.',
  invalid_arguments: DEFAULT_VALIDATION_MESSAGE,
  invalid_return_type: DEFAULT_VALIDATION_MESSAGE,
  invalid_intersection_types: DEFAULT_VALIDATION_MESSAGE,
  not_multiple_of: DEFAULT_VALIDATION_MESSAGE,
  not_finite: DEFAULT_VALIDATION_MESSAGE,
  custom: DEFAULT_VALIDATION_MESSAGE,
};

export function mapZodIssueCodeToMessage(code: ZodIssueCode): string {
  return ZOD_ISSUE_MESSAGES[code] ?? DEFAULT_VALIDATION_MESSAGE;
}

export function sanitizeValidationFieldPath(
  segments: readonly (string | number)[],
  fallbackContext = 'body',
): string {
  if (segments.length === 0) {
    return SAFE_FIELD_SEGMENT_PATTERN.test(fallbackContext) ? fallbackContext : 'body';
  }

  return segments
    .map((segment) => {
      const text = String(segment);
      return SAFE_FIELD_SEGMENT_PATTERN.test(text) ? text : INVALID_KEY_PLACEHOLDER;
    })
    .join('.');
}

export function sanitizeInstancePath(instancePath: string, fallbackContext = 'body'): string {
  const segments = instancePath.split('/').filter((segment) => segment.length > 0);
  return sanitizeValidationFieldPath(segments, fallbackContext);
}
