export function resolveReturnTo(
  candidate: string | null | undefined,
  appOrigin: string,
): string {
  if (!candidate || typeof candidate !== "string") {
    return "/";
  }
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/";
  }

  try {
    const base = new URL(appOrigin);
    if (base.protocol !== "http:" && base.protocol !== "https:") {
      return "/";
    }
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== base.origin) {
      return "/";
    }
    if (parsed.username || parsed.password) {
      return "/";
    }
    const reconstructed = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (!reconstructed.startsWith("/") || reconstructed.startsWith("//")) {
      return "/";
    }
    return reconstructed;
  } catch {
    return "/";
  }
}
