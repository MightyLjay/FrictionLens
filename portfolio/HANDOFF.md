# Handoff: resume here

Last updated 2026-12-09. This covers the portfolio site in this folder, a separate project from FrictionLens.

## Status

- **Built:** the page is a complete template. It has the layout, light and dark themes, Present mode, Proof mode, the print-to-PDF résumé, and metadata for search and link previews.
- **Not yet personal:** 65 different bracketed placeholders (136 in all), the contact placeholders, the "YN" initials and the page title still need your details.
- **Missing files:** `portrait.jpg` and `og-image.png` don't exist yet.
- **Not published.** The only other copy is the private Claude artifact "Portfolio and résumé preview" in your claude.ai artifacts. The two copies are independent: changing one doesn't change the other.

## Next steps

1. **Replace the placeholders.** Search `index.html` for `[`, `YOUR-HANDLE`, `you@example.com`, `your-domain.example`, `+0000000000` and `YN`, and change the `<title>`. README.md says which `[` hits are code to leave alone.
2. **Add the two images.** `portrait.jpg` is 320 × 400 and goes next to `index.html`. `og-image.png` is 1200 × 630 and goes at your domain.
3. **Update `dateModified`** in the schema.org block.
4. **Check the page.** Look at it in light and dark themes and at phone width, and turn on Proof mode to check contrast and load speed.
5. **Publish it** (README.md shows how). Then set the canonical, `og:url` and schema.org URLs to the real address.

## Prompt to paste next time

> Continue my portfolio site in the `portfolio/` folder of github.com/MightyLjay/FrictionLens. Read portfolio/HANDOFF.md and portfolio/README.md, then help me with "Next steps", starting at step 1. Here are my details: …
