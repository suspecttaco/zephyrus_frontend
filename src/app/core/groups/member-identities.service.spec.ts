import { provideHttpClient } from "@angular/common/http";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService } from "@app/core/auth";
import { ANA_ID, LUIS_ID, REA_ID } from "./group-fixtures";
import { MemberIdentities } from "./member-identities.service";

function setup() {
    const session = signal<{ id: string } | null>({ id: ANA_ID });
    TestBed.configureTestingModule({
        providers: [provideHttpClient(), { provide: AuthService, useValue: { user: session } }],
    });
    return { identities: TestBed.inject(MemberIdentities), session };
}

const luis = { userId: LUIS_ID, name: "Luis", email: "luis@example.com" };

describe("MemberIdentities", () => {
    it("registra nombre y correo, y actualiza si cambian", () => {
        const { identities } = setup();
        identities.record([luis], ANA_ID);
        expect(identities.nameOf(LUIS_ID)).toBe("Luis");
        expect(identities.emailOf(LUIS_ID)).toBe("luis@example.com");
        identities.record([{ ...luis, name: "Luis Pérez" }], ANA_ID);
        expect(identities.nameOf(LUIS_ID)).toBe("Luis Pérez");
        expect(identities.nameOf(REA_ID)).toBeNull();
        expect(identities.emailOf(REA_ID)).toBeNull();
    });

    it("acepta el correo null de una cuenta eliminada y olvida el anterior", () => {
        const { identities } = setup();
        identities.record([luis], ANA_ID);
        identities.record([{ ...luis, name: "Usuario eliminado", email: null }], ANA_ID);
        expect(identities.nameOf(luis.userId)).toBe("Usuario eliminado");
        expect(identities.emailOf(luis.userId)).toBeNull();
    });

    it("al cambiar de persona o cerrar sesión se olvida todo", () => {
        const { identities, session } = setup();
        identities.record([luis], ANA_ID);
        session.set(null);
        expect(identities.nameOf(LUIS_ID)).toBeNull();
        session.set({ id: ANA_ID });
        expect(identities.nameOf(LUIS_ID)).toBeNull();
    });

    it("una respuesta pedida por otra sesión se descarta", () => {
        const { identities, session } = setup();
        session.set({ id: REA_ID });
        identities.record([luis], ANA_ID);
        expect(identities.nameOf(LUIS_ID)).toBeNull();
    });

    it("no escribe nada en localStorage ni en sessionStorage", () => {
        const { identities } = setup();
        identities.record([luis], ANA_ID);
        const stored = [localStorage, sessionStorage].flatMap((storage) =>
            Array.from({ length: storage.length }, (_, index) => storage.getItem(storage.key(index) ?? "")),
        );
        expect(stored.join(" ")).not.toContain("luis@example.com");
    });
});
