# Portfolio and résumé

> **Outdated copy.** The portfolio now lives in its own repository, [MightyLjay/Portfolio](https://github.com/MightyLjay/Portfolio), where Docket, Project Barangay and FrictionLens are projects 1 to 3. Edit it there; this folder is the original template and is no longer updated.

A one-page personal portfolio and résumé site for a front-end developer. It is styled like a mid-century paperback series: navy bands, white covers, condensed sans-serif titles over serif text, in light and dark themes. Everything is in one self-contained `index.html`; there is no build step.

This folder is a separate project from FrictionLens. It is stored in this repo so it can be reached from any computer, and nothing else in the repo uses it.

> **Status: template.** Every personal detail is still a placeholder (`[Your Name]`, `you@example.com`, `YOUR-HANDLE`, …). [HANDOFF.md](HANDOFF.md) lists what to fill in next.

## What the page does

- Sections: About, Experience, Projects, Skills, Education and certifications, Contact.
- Light and dark themes. It follows the system setting, and the toggle remembers the visitor's choice in their browser.
- **Download résumé** prints the page to PDF from the browser, so no separate PDF file is needed.
- **Present mode** shows each project as a full-screen slide, built from the Projects section.
- **Proof mode** lays a "printer's proof" over the page that measures the grid, type, contrast and load speed live in the browser.
- Metadata for search and link previews: description, Open Graph, Twitter card and schema.org `Person` data.
- Fonts come from Google Fonts (Cabin and Source Serif 4). Nothing else is loaded from outside.

## View it

Open `index.html` in a browser. To serve it instead, run either of these in this folder:

```powershell
npx serve .
```

```powershell
python -m http.server 8000
```

## Edit it

The comment at the top of `index.html` sets these conventions:

- Every placeholder is in [square brackets], including 25 in the schema.org block near the top. Searching for `[` also finds code in the `<style>` block and the main `<script>`, such as `[data-theme="dark"]`; leave those alone.
- Links and addresses use `YOUR-HANDLE`, `you@example.com` and `your-domain.example`.
- "YN" stands for your initials. It appears in the header mark, the cover marks and the favicon.
- Projects are written once, in the Projects section; Present mode reuses them.

Also:

- Change the `<title>`, which still says "Portfolio and résumé preview".
- Put a `portrait.jpg` (320 × 400) next to `index.html` for the About photo.
- Add an `og-image.png` (1200 × 630) at your domain for link previews.
- Replace the phone placeholder `tel:+0000000000`, or remove that link.
- Update `dateModified` in the schema.org block whenever you change the content.

Prettier skips this folder (see `.prettierignore` at the repo root), so `pnpm format` leaves the page as it is.

## Publish it

This folder only stores the page; nothing publishes it. To put it online:

- **GitHub Pages:** copy this folder's files into a repo of their own. In that repo, go to **Settings → Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`. A repo named `<user>.github.io` shows at `https://<user>.github.io/`; any other name shows at `https://<user>.github.io/<repo>/`. Pages on a private repo needs a paid GitHub plan.
- **Any other static host:** upload this folder as it is.

Then set the canonical URL, `og:url` and the schema.org URLs to the real address.
