/**
 * Optional pino destination stream. Undefined means stdout. Tests override it with
 * an in-memory stream to assert on redaction.
 */
export const LOG_DESTINATION = Symbol('LOG_DESTINATION');
