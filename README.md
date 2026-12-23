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
- `enz-time-gate/` — the ENZ Time-Gate Bench, a 3D model of two papers (a standalone page; `/tools/enz-time-gate/` embeds it). It is build output: edit `_enz-time-gate/` instead and run `npm install && node build.mjs` there; `_enz-time-gate/README.md` has the details and the licences of the paper figures
- `cnf-fab-bench/` — the CNF Fab Bench calculator (a standalone page; `/tools/cnf-fab-bench/` embeds it). Its numbers come from `cnf-fab-bench/rates.json`; replace that file to update them

## Unlisted page

`/private/` shows an interactive 3D model of programmable on-chip nonlinear photonics, in English and Simplified Chinese (`?lang=zh`). It opens for anyone who has the address, but it is not linked from the site, is left out of the sitemap, and asks search engines not to index it.

- `private/index.html`, `private/page.js` — the page and the frame the model is shown in; options in the address go on to the model (`/private/?lang=zh&mode=colors`)
- `private/app/` — the model itself, as built; do not edit by hand
- `_private/` — its source: an untouched copy of Ryotatsu Yanagimoto's original page, the Chinese text (`zh.js`) and the build script. `_private/NOTICE.md` says where it comes from, what was changed and how to rebuild it

The model's code and text are not covered by this repository's licence; see `_private/NOTICE.md`.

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
