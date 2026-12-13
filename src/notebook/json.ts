/**
 * Copy a JSON value, without the `__proto__` keys.
 *
 * `JSON.parse` keeps such a key as data, but a copy by assignment makes it
 * the prototype of the object, which then inherits values.
 */
export function copyJSON<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(copyJSON) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const copy: { [key: string]: unknown } = {};
    for (const key of Object.keys(value)) {
      if (key !== '__proto__') {
        copy[key] = copyJSON((value as { [key: string]: unknown })[key]);
      }
    }
    return copy as T;
  }
  return value;
}
