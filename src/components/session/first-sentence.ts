/* The first sentence of the tutor's answer, for the board line: cut at the first sentence end (`.` `!` `?` `؟` `؛`) followed by whitespace or the end of the text, or at the first
   newline. "3.5" is not cut because the period is followed by a digit, not whitespace. With no end, the whole text comes back trimmed. */
const END = /^[\s\S]*?(?:[.!?؟؛](?=\s|$)|(?=\n))/;

export function firstSentence(text: string): string {
  const trimmed = text.trim();
  return (END.exec(trimmed)?.[0] ?? trimmed).trim();
}
