export function cmsText(value: unknown) {
  if (Array.isArray(value)) return cmsText(value[0]);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return String(
      record.name ?? record.value ?? record.text ?? record.url ?? "",
    );
  }
  return typeof value === "string" ? value : "";
}
