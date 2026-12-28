import type { AnimationCallbackEvent } from "@angular/core";

export type PaneDirection = "forward" | "backward";

export function paneClass(direction: PaneDirection | null): string {
    return direction ? `zx-pane zx-pane-in-${direction}` : "zx-pane";
}

export function leavePane({ target, animationComplete }: AnimationCallbackEvent, direction: PaneDirection): void {
    const pane = target as HTMLElement;
    pane.inert = true;
    pane.setAttribute("aria-hidden", "true");
    pane.classList.add(`zx-pane-out-${direction}`);
    pane.addEventListener("animationend", animationComplete, { once: true });
}

export function leaveItem({ target, animationComplete }: AnimationCallbackEvent): void {
    const item = target as HTMLElement;
    item.inert = true;
    item.setAttribute("aria-hidden", "true");
    // La entrada gana en la hoja a la de salida y animationend no llegaría.
    item.classList.remove("zx-content-in", "zx-reveal");
    item.classList.add("zx-item-out");
    item.addEventListener("animationend", animationComplete, { once: true });
}
