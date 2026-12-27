# Security Policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report it privately through GitHub instead: go to the **Security** tab of this repository and click
**Report a vulnerability** ([direct link](https://github.com/jozeta/ThreatFeed/security/advisories/new)).
Include what you found, how to reproduce it, and the impact you expect.

This is a personal project maintained in spare time. You can expect an acknowledgement within a
week. Fixes are released as soon as practical, and you'll be credited in the advisory unless you
prefer otherwise.

## Scope

Of particular interest: script execution through feed content (all feed HTML is treated as untrusted), and malicious backup or OPML imports.

## Supported versions

Only the latest version on the `main` branch receives security fixes.

## Threat model

### Assets

- The user's local data in IndexedDB: feeds, bookmarks, notes, watched CVEs, triage status and saved devices.
- The GitHub token used for Gist sync (stored only in this browser) and the synced Gist content.
- The integrity of the published data files (`snapshot.json`, `vulns.json`, `kev-removed.json`, `threat.json` and
  the rest), which every visitor trusts for KEV, exploit and threat-level facts.
- The repository's Actions secrets (NVD, GitHub and VulnCheck API keys), used only by the scheduled data job.

### Untrusted input

- Feed content (RSS/Atom/JSON, including HTML), fetched directly, through public CORS proxies or RSS2JSON.
- Public data APIs read by the data job (CISA KEV, NVD, EPSS, OSV, MSRC, SOFA, ransomware.live and others).
- JSON backups, OPML imports and Gist content (all may be edited by hand or by an attacker with the token).
- URL hash parameters and deep links.

### Trust boundaries

- Network → browser: feed HTML is sanitised with DOMPurify before rendering; entity linking works on DOM text
  nodes only; a build-time Content-Security-Policy forbids inline scripts; fonts and assets are self-hosted.
- Network → data job: every source is parsed into typed records and validated; a failed or suspicious source
  (unreadable previous copy, truncated KEV catalog) keeps the last good published copy instead of publishing junk.
- File or Gist → IndexedDB: imports are validated field by field (CVE ids, enums, lengths, dates, caps) before they
  are saved; unknown keys are dropped and prototype keys can't pollute objects.
- Browser → GitHub: the Gist token is sent only to api.github.com; saved devices are stripped from the Gist.

### Top risks

- **Script injection from a crafted feed item:** DOMPurify on all feed HTML, React text rendering for everything
  else, CSP without inline scripts, lint rule `no-unsanitized`.
- **A malicious backup or Gist crashing or corrupting the app:** strict validation and size caps on every imported
  field (feeds, settings, watched CVEs, triage, applied category moves); the backup format stays backward compatible.
- **Poisoned or broken upstream data shown as fact:** sources are validated, removals need a sane catalog, the
  threat level is only published when its inputs are complete, and the deploy stops rather than losing history.
- **Leaking a secret:** no secrets in the client; API keys live in Actions secrets; gitleaks and a pre-commit secret
  scan run on every change; the Security workflow's actions are pinned to commit SHAs.
- **Supply-chain compromise of a dependency:** lock file committed, Dependabot, npm audit and dependency review in
  the Security workflow, Semgrep on every push.
