import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "../src/lib/markdown.tsx";

const render = (text: string) => renderToStaticMarkup(React.createElement(Markdown, { text }));

describe("Markdown (rendu sûr des réponses de l'agent)", () => {
  it("rend les titres, paragraphes, listes et liens", () => {
    const html = render(
      [
        "### Field Boost",
        "Un buff qui augmente le pollen de **+100 %** par stack.",
        "- point un `code`",
        "- point deux [wiki](https://beeswarmsimulatorwiki.com/wiki/field-boost/)",
        "> citation",
        "",
        "1. premier",
        "2. second",
      ].join("\n"),
    );
    expect(html).toContain("<h4>Field Boost</h4>");
    expect(html).toContain("<strong>+100 %</strong>");
    expect(html).toContain("<code>code</code>");
    expect(html).toContain('href="https://beeswarmsimulatorwiki.com/wiki/field-boost/"');
    expect(html).toContain("<blockquote>");
    expect(html).toContain("<ol>");
  });

  it("ne boucle pas sur les mises en gras imbriquées ou répétées (régression OOM)", () => {
    const html = render("**Audrey fait `x` et **puis** autre chose** fin `https://a.test`");
    expect(html.length).toBeLessThan(5000);
    expect(html).toContain("Audrey");
  });

  it("gère plusieurs jetons en ligne dans un paragraphe", () => {
    const html = render("**a `x` b** and **c** and `d` [lien](https://example.com) https://foo.bar/x.");
    expect(html).toContain("<strong>a <code>x</code> b</strong>");
    expect(html).toContain("<strong>c</strong>");
    expect(html).toContain("<code>d</code>");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('href="https://foo.bar/x"');
  });

  it("n'interprète pas le HTML comme du balisage", () => {
    const html = render("<img src=x onerror=alert(1)> **ok**");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html).toContain("<strong>ok</strong>");
  });

  it("rend l'italique simple utilisé pour la ligne de statut", () => {
    const html = render("*statut : confirmé · confiance : élevée · vérifié le 2026-12-29*");
    expect(html).toContain("<em>statut : confirmé · confiance : élevée · vérifié le 2026-12-29</em>");
    const mixed = render("**gras** et *italique* et `code`");
    expect(mixed).toContain("<strong>gras</strong>");
    expect(mixed).toContain("<em>italique</em>");
    expect(mixed).toContain("<code>code</code>");
  });

  it("gère un bloc de code non fermé sans plantage", () => {
    const html = render("Intro\n```\nligne 1\nligne 2");
    expect(html).toContain("<pre>");
    expect(html).toContain("ligne 1");
  });
});
