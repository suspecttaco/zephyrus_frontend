import { TestBed } from "@angular/core/testing";
import { STORAGE } from "../auth/session-store";
import { INVITATION_STORAGE_KEY, PendingCode } from "./pending-code";

function setup(storage: Partial<Storage> | null = sessionStorage) {
    TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: storage }] });
    return TestBed.inject(PendingCode);
}

describe("PendingCode", () => {
    beforeEach(() => {
        sessionStorage.clear();
        localStorage.clear();
        vi.useFakeTimers({ toFake: ["Date"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("guarda el código solo en sessionStorage y lo devuelve", () => {
        const pending = setup();
        pending.save("ABCD-EFGH-JKMN");
        expect(pending.read()).toBe("ABCD-EFGH-JKMN");
        expect(sessionStorage.getItem(INVITATION_STORAGE_KEY)).toContain("ABCD-EFGH-JKMN");
        expect(localStorage.length).toBe(0);
        expect(document.cookie).not.toContain("ABCD");
    });

    it("caduca a la hora y se borra", () => {
        const pending = setup();
        pending.save("ABCD");
        vi.advanceTimersByTime(3_599_999);
        expect(pending.read()).toBe("ABCD");
        vi.advanceTimersByTime(1);
        expect(pending.read()).toBeNull();
        expect(sessionStorage.getItem(INVITATION_STORAGE_KEY)).toBeNull();
    });

    it("clear lo olvida", () => {
        const pending = setup();
        pending.save("ABCD");
        pending.clear();
        expect(pending.read()).toBeNull();
    });

    it("lo borrado por fuera del servicio no reaparece", () => {
        const pending = setup();
        pending.save("ABCD");
        sessionStorage.removeItem(INVITATION_STORAGE_KEY);
        expect(pending.read()).toBeNull();
    });

    it.each(["no-json", "null", "{}", '{"code":1,"savedAt":2}'])("un valor ajeno %j no es un código", (raw) => {
        sessionStorage.setItem(INVITATION_STORAGE_KEY, raw);
        expect(setup().read()).toBeNull();
    });

    it.each([
        ["sin almacenamiento", null],
        [
            "con un almacenamiento que falla",
            {
                getItem: () => null,
                setItem: () => {
                    throw new Error("quota");
                },
                removeItem: () => undefined,
            },
        ],
    ])("%s lo conserva en memoria", (_, storage) => {
        const pending = setup(storage);
        pending.save("ABCD");
        expect(pending.read()).toBe("ABCD");
        pending.clear();
        expect(pending.read()).toBeNull();
    });
});
