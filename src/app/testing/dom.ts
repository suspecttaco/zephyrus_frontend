function find(root: ParentNode, selector: string): Element {
    const found = root.querySelector(selector);
    if (!found) {
        throw new Error(`No se encontró ${selector}`);
    }
    return found;
}

export function query(root: ParentNode, selector: string): HTMLElement {
    return find(root, selector) as HTMLElement;
}

export function queryInput(root: ParentNode, selector: string): HTMLInputElement {
    return find(root, selector) as HTMLInputElement;
}

export function queryButton(root: ParentNode, selector: string): HTMLButtonElement {
    return find(root, selector) as HTMLButtonElement;
}

export function queryLabel(root: ParentNode, selector: string): HTMLLabelElement {
    return find(root, selector) as HTMLLabelElement;
}

// Une los textos visibles con un espacio (las plantillas no dejan espacios entre elementos) y omite iconos y avatares.
export function spacedText(root: ParentNode): string {
    const parts: string[] = [];
    const walk = (node: Node): void => {
        if (node.nodeType === Node.TEXT_NODE) {
            const text = (node.textContent ?? "").trim();
            if (text !== "") {
                parts.push(text);
            }
            return;
        }
        if (
            node instanceof Element &&
            (node.classList.contains("material-symbols-outlined") || node.tagName === "ZX-AVATAR")
        ) {
            return;
        }
        node.childNodes.forEach(walk);
    };
    root.childNodes.forEach(walk);
    return parts.join(" ").replace(/\s+/g, " ");
}

export function required<T>(value: T | null | undefined, what = "valor"): T {
    if (value === null || value === undefined) {
        throw new Error(`Falta ${what}`);
    }
    return value;
}
