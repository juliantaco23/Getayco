export function escapeLike(value) {
  return value.replace(/[\\%_]/gu, '\\$&');
}

export function containsLike(value) {
  return `%${escapeLike(value)}%`;
}
