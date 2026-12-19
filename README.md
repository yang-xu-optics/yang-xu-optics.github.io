# yang-xu-optics.github.io

Personal website of Yang Xu, served by GitHub Pages at <https://yang-xu-optics.github.io>.
GitHub builds the site with Jekyll on every push to `master`; there is no build step to run yourself.

## Editing content

Most content lives in small data files, so updates rarely need HTML:

| What | File |
| --- | --- |
| News on the home page | `_data/news.yml` (Markdown links allowed) |
| Home-page introduction | `index.html` (the two `<p class="lead">` paragraphs and the front matter) |
| Biography | `about.md` |
| Education, awards, service | `_data/profile.yml` |
| Research directions | `_data/research.yml` |
| Publications | `_data/publications.yml` |
| Talks | `_data/talks.yml` |
| Teaching and students | `_data/teaching.yml` |
| Tools | `_data/tools.yml` |
| Header menu | `_data/navigation.yml` |
| Name, email, social links, CV path | `_config.yml` → `author` |

Replace `files/Yang_Xu_CV.pdf` to update the CV, and `images/ID.png` to change the portrait.

## Layout

- `_layouts/` — page templates (`home`, `page`, `about`, `default`)
- `_includes/` — header navigation, `<head>` and footer
- `assets/css/site.css` — all styles
- `assets/js/visuals.js` — the animated home-page background and the research/tool card figures
- `kerr-comb-bench/` — the Kerr Comb Bench simulator (a standalone page; `/tools/kerr-comb-bench/` embeds it)
- `cnf-fab-bench/` — the CNF Fab Bench calculator (a standalone page; `/tools/cnf-fab-bench/` embeds it). Its numbers come from `cnf-fab-bench/rates.json`; replace that file to update them

## Private page

`/private/` is a page that only the site's owner can open. Its content is in this repository only in encrypted form, in `private/vault.bin`, and is decrypted in the browser once the passphrase is entered. The page is not linked from the site, is left out of the sitemap, and asks search engines not to index it.

- `private/index.html` — the passphrase form, and the frame the page is shown in
- `private/vault.js` — downloads `vault.bin` and decrypts it in the browser (AES-256-GCM, with a key made from the passphrase by PBKDF2)
- `_private/vault.mjs` — makes `vault.bin` from a working folder, and the folder from `vault.bin` (Node 18 or newer, no packages needed)

The passphrase is not stored anywhere in the repository and cannot be recovered from it. Since the encrypted file is public, the passphrase is the only protection: keep it long and random (`node _private/vault.mjs passphrase` prints a good one). Anyone who has it can open the page, and earlier versions of the file stay in the Git history under the passphrase they were made with.

To change the page or its passphrase:

```bash
node _private/vault.mjs unpack   # private/vault.bin → local/private/ (asks for the passphrase)
# edit: local/private/NOTICE.md says what is in the folder and how to rebuild the page
node _private/vault.mjs pack     # local/private/ → private/vault.bin (same passphrase, or a new one)
```

Then commit `private/vault.bin`. `local/` is git-ignored, and `local/private/` is also left out of local Jekyll builds, so the readable copy stays on your computer. Packing with the same passphrase leaves browsers that ticked “Remember on this device” signed in; a new passphrase makes every browser ask again.

The content of `private/vault.bin` is not covered by this repository's licence.

## Custom domain

Internal links are root-relative, so moving to a custom domain only needs:

1. a file named `CNAME` at the repository root containing the domain (e.g. `yangxu.org`),
2. `url:` in `_config.yml` set to the new address,
3. the domain entered under the repository's Settings → Pages, plus the DNS records GitHub lists there.

## Previewing locally

```bash
bundle install
bundle exec jekyll serve
# open http://localhost:4000
```
