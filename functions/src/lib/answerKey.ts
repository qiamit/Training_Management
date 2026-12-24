/** An option or answer without its "B." or "(b)" label, for comparing. */
function plain(text: string): string {
  return text
    .trim()
    .replace(/^\(?[A-Ha-h][.):]\s+/, "")
    .replace(/\s+/g, " ")
    .replace(/[.\s]+$/, "")
    .toLowerCase();
}

/**
 * Position of the correct option, from the answer the AI wrote for a multiple
 * choice question: the option's own text, or only its letter. Undefined when it
 * does not point at exactly one option, because a wrong key would mark every
 * trainee wrongly; such a question is marked by AI instead.
 */
export function correctOptionFrom(
  options: string[] | undefined,
  answer: unknown,
): number | undefined {
  if (!options || options.length < 2 || typeof answer !== "string") return undefined;
  const wanted = plain(answer);
  if (!wanted) return undefined;
  const matches = options.flatMap((option, i) => (plain(option) === wanted ? [i] : []));
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) return undefined;
  const letter = /^\(?([a-h])[.):]?$/i.exec(answer.trim())?.[1];
  const index = letter ? letter.toLowerCase().charCodeAt(0) - 97 : -1;
  return index >= 0 && index < options.length ? index : undefined;
}
