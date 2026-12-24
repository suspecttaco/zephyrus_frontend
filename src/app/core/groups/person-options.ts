export interface PersonOption {
    value: string;
    label: string;
}

// Dos personas con el mismo nombre solo se distinguen por su correo.
export function withEmailOnDuplicates<T extends PersonOption>(
    options: readonly T[],
    emailOf: (userId: string) => string | null,
): T[] {
    const counts = new Map<string, number>();
    for (const { label } of options) {
        counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return options.map((option) => {
        const email = (counts.get(option.label) ?? 0) > 1 ? emailOf(option.value) : null;
        return email === null ? option : { ...option, label: `${option.label} (${email})` };
    });
}
