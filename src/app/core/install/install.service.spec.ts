import { TestBed } from "@angular/core/testing";
import { BROWSER_WINDOW } from "./browser-window";
import { InstallService } from "./install.service";

interface FakeWindowOptions {
    userAgent?: string;
    maxTouchPoints?: number;
    standaloneMedia?: boolean;
    standaloneLegacy?: boolean;
}

function fakeWindow(options: FakeWindowOptions = {}): Window {
    return Object.assign(new EventTarget(), {
        navigator: {
            userAgent: options.userAgent ?? "Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0",
            maxTouchPoints: options.maxTouchPoints ?? 0,
            standalone: options.standaloneLegacy,
        },
        matchMedia: (query: string) => ({
            matches: query === "(display-mode: standalone)" && options.standaloneMedia === true,
        }),
    }) as unknown as Window;
}

function installPromptEvent(prompt: () => Promise<unknown> = () => Promise.resolve()) {
    return Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: vi.fn(prompt) });
}

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1";
const IPAD_DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1";

function setup(options: FakeWindowOptions = {}) {
    const view = fakeWindow(options);
    TestBed.configureTestingModule({ providers: [{ provide: BROWSER_WINDOW, useValue: view }] });
    return { view, service: TestBed.inject(InstallService) };
}

describe("InstallService", () => {
    it("sin evento y fuera de iOS no ofrece nada (R6)", () => {
        expect(setup().service.mode()).toBe("none");
    });

    it("retiene beforeinstallprompt sin la barra del navegador y ofrece la instalación nativa (R3)", () => {
        const { view, service } = setup();
        const event = installPromptEvent();
        view.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(event.prompt).not.toHaveBeenCalled();
        expect(service.mode()).toBe("native");
    });

    it.each([
        ["aceptado", () => Promise.resolve({ outcome: "accepted" })],
        ["rechazado", () => Promise.resolve({ outcome: "dismissed" })],
        ["fallido", () => Promise.reject(new Error("used"))],
    ])("abre el diálogo una vez y, %s, retira la entrada hasta un evento nuevo (R4)", async (_case, outcome) => {
        const { view, service } = setup();
        const event = installPromptEvent(outcome);
        view.dispatchEvent(event);
        await service.install();
        await service.install();
        expect(event.prompt).toHaveBeenCalledTimes(1);
        expect(service.mode()).toBe("none");
        view.dispatchEvent(installPromptEvent());
        expect(service.mode()).toBe("native");
    });

    it("appinstalled retira la entrada (R4)", () => {
        const { view, service } = setup();
        view.dispatchEvent(installPromptEvent());
        view.dispatchEvent(new Event("appinstalled"));
        expect(service.mode()).toBe("none");
    });

    it.each([
        ["iPhone", { userAgent: IPHONE }, "ios"],
        ["iPad con aspecto de Mac", { userAgent: IPAD_DESKTOP, maxTouchPoints: 5 }, "ios"],
        ["Mac sin pantalla táctil", { userAgent: IPAD_DESKTOP, maxTouchPoints: 0 }, "none"],
    ] as const)("%s (R5, R6)", (_case, options, mode) => {
        expect(setup(options).service.mode()).toBe(mode);
    });

    it.each([
        ["display-mode standalone", { standaloneMedia: true }],
        ["navigator.standalone en iOS", { userAgent: IPHONE, standaloneLegacy: true }],
    ])("instalada (%s) no ofrece nada, ni con el evento (R6)", (_case, options) => {
        const { view, service } = setup(options);
        view.dispatchEvent(installPromptEvent());
        expect(service.mode()).toBe("none");
    });
});
