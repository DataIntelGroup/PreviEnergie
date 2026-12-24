import engine from "tesseract.js/package.json";
import core from "tesseract.js-core/package.json";
import { describe, expect, it } from "vitest";
import vercel from "../vercel.json";

describe("en-têtes de sécurité du site", () => {
  const all = vercel.headers.find((h) => h.source === "/(.*)")!.headers;
  const csp = all.find((h) => h.key === "Content-Security-Policy")!.value;

  it("aucun script libre dans la page", () => {
    const scripts = csp.split("; ").find((d) => d.startsWith("script-src "))!;
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  // La lecture des photos télécharge son moteur : après une mise à jour de
  // tesseract.js, l'adresse autorisée doit suivre, sinon la lecture s'arrête.
  it("le moteur de lecture installé est autorisé", () => {
    for (const { name, version } of [engine, core]) {
      expect(csp).toContain(`https://cdn.jsdelivr.net/npm/${name}@v${version}/`);
    }
  });
});
