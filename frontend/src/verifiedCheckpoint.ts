// Acknowledgement requires reading the exact serialized value back.
// The caller owns validation, schema, key, and any business-level result.
export function writeVerifiedCheckpoint(
  storage: Pick<Storage,'getItem'|'setItem'> | null,
  key: string, serialize: () => string,
): boolean {
  if (!storage) return false;
  try {
    const raw = serialize();
    storage.setItem(key,raw);
    return storage.getItem(key) === raw;
  } catch { return false; }
}
