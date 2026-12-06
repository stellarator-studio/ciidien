/** Small helpers for maps of groups, shared by the scripts and the site. */

/** The value under `key`, made by `make` and stored first when there is none. */
export function getOr<K, V>(m: Map<K, V>, key: K, make: () => V): V {
  let v = m.get(key);
  if (v === undefined) m.set(key, (v = make()));
  return v;
}

/** Adds `value` to the list under `key`, starting the list when there is none. */
export function pushTo<K, V>(m: Map<K, V[]>, key: K, value: V): void {
  getOr(m, key, () => []).push(value);
}
