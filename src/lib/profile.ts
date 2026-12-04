export function displayName(metadata: Record<string, unknown>): string {
  const name = metadata["display_name"] ?? metadata["full_name"] ?? metadata["name"];
  return typeof name === "string" ? name.trim() : "";
}
export function firstName(metadata: Record<string, unknown>): string {
  return displayName(metadata).split(/\s+/)[0] || "there";
}
