export function normalizeName(value: string): string {
  return value
    .normalize('NFC')
    .trim()
    .toLocaleLowerCase('ru-RU')
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ');
}

export function cleanDescription(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ');
}
