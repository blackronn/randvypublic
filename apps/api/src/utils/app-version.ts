const APP_VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function isValidAppVersion(value: string): boolean {
  return APP_VERSION_PATTERN.test(value);
}

export function compareAppVersions(left: string, right: string): number {
  if (!isValidAppVersion(left) || !isValidAppVersion(right)) {
    throw new Error('Gecersiz uygulama surumu');
  }

  const leftParts = left.split('.').map(Number);
  const rightParts = right.split('.').map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] > rightParts[index]) return 1;
    if (leftParts[index] < rightParts[index]) return -1;
  }
  return 0;
}
