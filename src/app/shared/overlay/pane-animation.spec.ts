import type { AnimationCallbackEvent } from "@angular/core";
import { leaveItem, leavePane, paneClass } from "./pane-animation";

function leaving() {
    const target = document.createElement("div");
    const animationComplete = vi.fn();
    return { target, animationComplete, event: { target, animationComplete } as unknown as AnimationCallbackEvent };
}

describe("paneClass", () => {
    it.each([
        [null, "zx-pane"],
        ["forward", "zx-pane zx-pane-in-forward"],
        ["backward", "zx-pane zx-pane-in-backward"],
    ] as const)("%s → %s", (direction, expected) => {
        expect(paneClass(direction)).toBe(expected);
    });
});

describe("leavePane", () => {
    it.each(["forward", "backward"] as const)("%s marca el panel y espera animationend", (direction) => {
        const { target, animationComplete, event } = leaving();
        leavePane(event, direction);
        expect(target.inert).toBe(true);
        expect(target.getAttribute("aria-hidden")).toBe("true");
        expect(target.classList.contains(`zx-pane-out-${direction}`)).toBe(true);
        expect(animationComplete).not.toHaveBeenCalled();
    });

    it("llama animationComplete una sola vez, aunque animationend se emita dos veces", () => {
        const { target, animationComplete, event } = leaving();
        leavePane(event, "forward");
        target.dispatchEvent(new Event("animationend"));
        expect(animationComplete).toHaveBeenCalledTimes(1);
        target.dispatchEvent(new Event("animationend"));
        expect(animationComplete).toHaveBeenCalledTimes(1);
    });

    it("solo toca el elemento recibido", () => {
        const { event } = leaving();
        const other = document.createElement("div");
        leavePane(event, "backward");
        expect(other.inert).toBeFalsy();
        expect(other.className).toBe("");
        expect(other.hasAttribute("aria-hidden")).toBe(false);
    });
});

describe("leaveItem", () => {
    it("retira la apertura en alto para que gane la animación de salida", () => {
        const target = document.createElement("div");
        target.classList.add("zx-reveal");
        leaveItem({ target, animationComplete: vi.fn() });
        expect(target.classList.contains("zx-reveal")).toBe(false);
        expect(target.classList.contains("zx-item-out")).toBe(true);
    });

    it("quita la clase de entrada para que mande la de salida", () => {
        const { target, event } = leaving();
        target.classList.add("zx-content-in");
        leaveItem(event);
        expect(target.classList.contains("zx-content-in")).toBe(false);
        expect(target.classList.contains("zx-item-out")).toBe(true);
    });

    it("marca el elemento con zx-item-out y espera animationend", () => {
        const { target, animationComplete, event } = leaving();
        leaveItem(event);
        expect(target.inert).toBe(true);
        expect(target.getAttribute("aria-hidden")).toBe("true");
        expect(target.classList.contains("zx-item-out")).toBe(true);
        expect(animationComplete).not.toHaveBeenCalled();
    });

    it("llama animationComplete una sola vez", () => {
        const { target, animationComplete, event } = leaving();
        leaveItem(event);
        target.dispatchEvent(new Event("animationend"));
        target.dispatchEvent(new Event("animationend"));
        expect(animationComplete).toHaveBeenCalledTimes(1);
    });

    it("solo toca el elemento recibido", () => {
        const { event } = leaving();
        const other = document.createElement("div");
        leaveItem(event);
        expect(other.inert).toBeFalsy();
        expect(other.className).toBe("");
    });
});
