# Security Certification Roadmap

January 2027 release of the roadmap at [PaulJerimy.com](https://pauljerimy.com/security-certification-roadmap/). **This repository is the primary home for roadmap feedback, bug reports, and contributions.** It supersedes the old standalone HTML repository and the earlier interactive proof of concept.

## Run locally

No WordPress, Node packages, database, credentials, or external services are required to run the roadmap. Python is optional but recommended to serve the pages on a common local origin so browser-saved plans work consistently across all three views.

```sh
python -m http.server 8000
```

Open <http://localhost:8000/> (or open `security-certification-roadmap.html` directly). Some browser features and shared local storage may behave differently when opening `file://` URLs. Issuer links and badge images require an internet connection.

| Page | Purpose |
| --- | --- |
| `security-certification-roadmap.html` | Curated certification map, search and filters, domain/mobile display, certification details, currency options, and My Plan |
| `personal-roadmap-builder.html` | Custom roadmap editor with drag-and-drop and export/import |
| `personal-certification-roadmap.html` | Personal certification roadmap builder, milestones, prerequisite links and dates |
| `roadmap-ui.css`, `roadmap-ui.js` | Shared responsive toolbar and light/dark mode controls |
| `roadmap.json` | Canonical certification catalog (582 certifications plus the programming-language learning resource) |
| `certifyingAgencies.json`, `certificationBadges.json` | Agency and public badge metadata; the app uses the catalog's embedded badge data |

The HTML pages contain the rendering logic and an embedded snapshot of the same catalog so they can run without a fetch API or build pipeline. Local plans are stored in your browser; no accounts or server synchronization are included in this release. The standalone copy intentionally omits production advertising, analytics, consent management and WordPress-only code.

## Contribute

- Please use [Issues](https://github.com/PaulJerimy/SecCertRoadmap/issues) for inaccurate or missing certifications, changes in rank or placement, bugs and feature requests.
- Include the certification's full name, provider/link and a source for suggested corrections. For UI bugs, include the affected view, device/browser and reproduction steps; never post private plan data or credentials.
- Edit `roadmap.json` for catalog changes. Keep certification IDs stable (local personal plans depend on them), and run `python sync-catalog.py` to refresh the embedded data in all views.
- For UI changes, edit the relevant HTML and shared UI files. Keep common behaviors consistent across pages.
- Run `python sync-catalog.py --check` before submitting a PR. With Node.js installed, this also checks the syntax of the executable JavaScript in all three views. The original catalog's placement and provider details reflect the January 2027 release, not an independent guarantee of accuracy.

## Credits and license

Roadmap maintained by Paul Jerimy Media, building on the original work by Drackar and prior community contributors (including SamC3's interactive prototype). Previous versions and contributor history remain available in Git history. This repository retains its existing [CC BY-SA 4.0 license](LICENSE.txt); provider names, logos and badges belong to their respective owners and are not relicensed by this repository. See the corresponding issuer for artwork permission and usage terms.

## February 2027 development

This branch contains the February local preview in [february/](february/README.md). Run `python february/server.py --open` (or `february/Start-February.cmd` on Windows) to test the new profile, saved roadmap, certification plan, and rank voting features. Do not deploy the local authentication server to production. The root pages remain the January standalone edition.
