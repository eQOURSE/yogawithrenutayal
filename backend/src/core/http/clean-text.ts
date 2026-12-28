/** Strip control characters before input validation or display. */
export function cleanText(value: string, multiline: boolean): string {
  return value
    .replace(/\p{Cc}/gu, (character) =>
      multiline && (character === '\n' || character === '\t') ? character : '',
    )
    .trim();
}
