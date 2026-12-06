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
