import { groupFieldErrors, splitFieldPath, translateValidationMessage, type ValidationMessageSet } from "@app/core/api";
import { isFieldTree, type FieldTree, type ValidationError } from "@angular/forms/signals";

export interface BoundServerErrors {
    errors: ValidationError.WithFieldTree[];
    unbound: { field: string; message: string }[];
}

function resolveField(root: FieldTree<unknown>, segments: readonly string[]): FieldTree<unknown> | null {
    let node: unknown = root;
    for (const segment of segments) {
        const next: unknown = (node as Record<string, unknown>)[segment];
        if (!isFieldTree(next)) {
            return null;
        }
        node = next;
    }
    return node as FieldTree<unknown>;
}

export function bindServerErrors(
    error: unknown,
    root: FieldTree<unknown>,
    set?: ValidationMessageSet,
): BoundServerErrors {
    const result: BoundServerErrors = { errors: [], unbound: [] };
    for (const [field, messages] of groupFieldErrors(error)) {
        const segments = splitFieldPath(field);
        const target = segments ? resolveField(root, segments) : null;
        const texts = [...new Set(messages.map((message) => translateValidationMessage(field, message, set)))];
        for (const message of texts) {
            if (target) {
                result.errors.push({ kind: "server", fieldTree: target, message });
            } else {
                result.unbound.push({ field, message });
            }
        }
    }
    return result;
}
