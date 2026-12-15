const USER_DEFS_STORAGE_KEY = "cvl_prototype_user_defs_v1";

export type UserDefinitionsMap = Record<string, string[]>;

export function parseDefinitionInput(raw: string): string[] {
  return raw
    .split(/[;,]/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter((part) => part.length > 0);
}

export function loadUserDefinitions(): UserDefinitionsMap {
  try {
    const raw = localStorage.getItem(USER_DEFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: UserDefinitionsMap = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(val)) {
        const cleaned = val
          .filter((v): v is string => typeof v === "string")
          .map((v) => v.replace(/\s+/g, " ").trim())
          .filter(Boolean);
        if (cleaned.length > 0) out[key] = cleaned;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveUserDefinitions(map: UserDefinitionsMap): void {
  try {
    localStorage.setItem(USER_DEFS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors in prototype mode
  }
}

export function addUserDefinitions(
  map: UserDefinitionsMap,
  key: string,
  rawInput: string
): { nextMap: UserDefinitionsMap; added: string[] } {
  const incoming = parseDefinitionInput(rawInput);
  if (incoming.length === 0) {
    return { nextMap: map, added: [] };
  }

  const existing = map[key] ?? [];
  const seen = new Set(existing.map((d) => d.toLowerCase()));
  const added: string[] = [];

  for (const cand of incoming) {
    const lower = cand.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      added.push(cand);
    }
  }

  if (added.length === 0) {
    return { nextMap: map, added: [] };
  }

  return {
    nextMap: {
      ...map,
      [key]: [...existing, ...added],
    },
    added,
  };
}

export function removeUserDefinition(
  map: UserDefinitionsMap,
  key: string,
  definition: string
): UserDefinitionsMap {
  const existing = map[key];
  if (!existing || existing.length === 0) return map;

  const target = definition.toLowerCase();
  const remaining = existing.filter((d) => d.toLowerCase() !== target);
  if (remaining.length === existing.length) return map;

  const next = { ...map };
  if (remaining.length === 0) {
    delete next[key];
  } else {
    next[key] = remaining;
  }
  return next;
}
