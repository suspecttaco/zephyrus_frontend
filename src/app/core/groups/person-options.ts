import { suffixId } from "./group-model";

// Nombre que el servidor pone a toda cuenta eliminada; llega sin correo.
export const DELETED_MEMBER_NAME = "Usuario eliminado";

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
        if ((counts.get(option.label) ?? 0) < 2) {
            return option;
        }
        const email = emailOf(option.value);
        if (email !== null) {
            return { ...option, label: `${option.label} (${email})` };
        }
        return option.label === DELETED_MEMBER_NAME
            ? { ...option, label: `${option.label} ·${suffixId(option.value)}` }
            : option;
    });
}
