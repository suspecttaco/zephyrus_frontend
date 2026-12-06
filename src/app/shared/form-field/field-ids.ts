let counter = 0;

export function nextFieldId(): string {
    counter += 1;
    return `zx-field-${String(counter)}`;
}
