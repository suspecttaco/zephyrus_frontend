let counter = 0;

export function nextSectionId(): string {
    counter += 1;
    return `zx-profile-section-${String(counter)}`;
}
