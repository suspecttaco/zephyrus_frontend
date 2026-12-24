import { TestBed } from "@angular/core/testing";
import { ApiError } from "@app/core/api";
import { accountRejectionOf } from "./account-rejection-of";
import { EmailCooldowns } from "./email-cooldown.service";
import { requestEmail } from "./request-email";

const tooMany = (retryAfter: number | null) => new ApiError(429, "too_many_requests", "x", [], null, retryAfter);

function setup() {
    TestBed.configureTestingModule({});
    return TestBed.inject(EmailCooldowns);
}

describe("EmailCooldowns y requestEmail", () => {
    beforeEach(() => {
        sessionStorage.clear();
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("con 202 espera 60 s y vuelve a quedar libre", async () => {
        const cooldown = setup().get("verify", "u1");
        expect(await requestEmail(cooldown, () => Promise.resolve())).toBeNull();
        expect(cooldown.kind()).toBe("sent");
        expect(cooldown.countdown.clock()).toBe("01:00");
        vi.advanceTimersByTime(59_000);
        expect(cooldown.active()).toBe(true);
        vi.advanceTimersByTime(1000);
        expect(cooldown.active()).toBe(false);
    });

    it.each([
        [125, "02:05"],
        [null, "01:00"],
    ])("con 429 usa Retry-After %s y no devuelve error", async (retryAfter, clock) => {
        const cooldown = setup().get("verify", "u1");
        const error = await requestEmail(cooldown, () => Promise.reject(tooMany(retryAfter)));
        expect(error).toBeNull();
        expect(cooldown.kind()).toBe("limited");
        expect(cooldown.countdown.clock()).toBe(clock);
    });

    it("otro error se devuelve y no bloquea", async () => {
        const cooldown = setup().get("verify", "u1");
        const error = await requestEmail(cooldown, () => Promise.reject(new ApiError(0, "network_error", "x")));
        expect(error?.status).toBe(0);
        expect(cooldown.active()).toBe(false);
    });

    it("la espera sobrevive a una recarga, es común por cuenta y no guarda el correo", () => {
        const first = setup().get("verify", "u1");
        first.sentTo = "ana@example.com";
        first.start(90, "limited");
        expect(JSON.stringify(Object.entries(sessionStorage))).not.toContain("ana@example.com");
        vi.advanceTimersByTime(30_000);
        TestBed.resetTestingModule();
        const service = setup();
        const restored = service.get("verify", "u1");
        expect(restored.kind()).toBe("limited");
        expect(restored.countdown.clock()).toBe("01:00");
        expect(service.get("verify", "u1")).toBe(restored);
        expect(service.get("verify", "u2").active()).toBe(false);
        expect(service.get("reset", "u1").active()).toBe(false);
    });

    it("un valor ilegible o vencido se ignora", () => {
        sessionStorage.setItem("zx.email-cooldown.verify.u1", "{mal");
        sessionStorage.setItem("zx.email-cooldown.reset.anon", JSON.stringify({ until: 1, kind: "sent" }));
        const service = setup();
        expect(service.get("verify", "u1").active()).toBe(false);
        expect(service.get("reset", null).kind()).toBeNull();
    });
});

describe("accountRejectionOf", () => {
    const error = (status: number, reason?: "current_password_incorrect" | "split_mismatch") =>
        new ApiError(status, "unprocessable_entity", "x", [{ field: "currentPassword", message: "x", reason }]);

    it("solo reconoce las causas de cuenta de un 422", () => {
        expect(accountRejectionOf(error(422, "current_password_incorrect"))).toBe("current_password_incorrect");
        expect(accountRejectionOf(error(422, "split_mismatch"))).toBeNull();
        expect(accountRejectionOf(error(422))).toBeNull();
        expect(accountRejectionOf(error(400, "current_password_incorrect"))).toBeNull();
    });
});
