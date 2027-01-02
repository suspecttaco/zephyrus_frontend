import { analyticsUrl, reportsVisits } from "./web-analytics";

const ID = "c1000000-0000-4000-8000-00000000000A";

describe("analítica de visitas", () => {
    it("quita la query y el fragmento", () => {
        expect(analyticsUrl("https://app.test/invitacion#codigo=SECRETO")).toBe("https://app.test/invitacion");
        expect(analyticsUrl("https://app.test/restablecer?token=abc&x=1")).toBe("https://app.test/restablecer");
    });

    it("oculta los identificadores, también dentro de un modal", () => {
        expect(analyticsUrl(`https://app.test/contactos/${ID}(modal:cobrar/${ID};cuenta=${ID})?buscar=cena`)).toBe(
            "https://app.test/contactos/[id](modal:cobrar/[id])",
        );
    });

    it("no informa en desarrollo ni en una máquina local", () => {
        expect(reportsVisits("app.test", false)).toBe(true);
        expect(reportsVisits("app.test", true)).toBe(false);
        expect(reportsVisits("localhost", false)).toBe(false);
        expect(reportsVisits("127.0.0.1", false)).toBe(false);
    });
});
