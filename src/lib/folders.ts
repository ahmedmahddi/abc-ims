/** Folder choices shown as full paths ("Application 2025 / 9-Inspection"). */
export function folderChoices(folders: { id: string; name: string; parentId: string | null }[]) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const label = (id: string): string => {
    const f = byId.get(id)!;
    return f.parentId && byId.has(f.parentId) ? `${label(f.parentId)} / ${f.name}` : f.name;
  };
  return folders.map((f) => ({ id: f.id, label: label(f.id) })).sort((a, b) => a.label.localeCompare(b.label, "fr"));
}
