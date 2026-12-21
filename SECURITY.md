# Security Policy

## Reporting a Vulnerability

If you believe you have found a security vulnerability in SubnetSweep,
please report it privately so we can fix it before public disclosure.

Email: **security@ititsolutions.com**

Please include:

- A description of the issue and the impact you believe it has.
- Steps to reproduce (a proof-of-concept exploit is appreciated but not
  required).
- The SubnetSweep version (from the About dialog or the window title bar)
  and your Windows version.
- Any suggested fix, if you have one.

We will acknowledge your report within 7 days and keep you informed as
we investigate and fix the issue. Please give us a reasonable window to
ship a patched build before publicly discussing the vulnerability.

## Supported Versions

We fix security issues on the current release line (1.x).

## Scope

In scope:

- The SubnetSweep executable (any build from this source tree or the
  official signed build at ititsolutions.com/subnetsweep).
- First-party Rust and TypeScript code in this repository.

Out of scope:

- Third-party crates, npm packages, or the WebView2 Runtime. Report
  those upstream; we will update our dependency once an upstream fix
  is available.
- The website at ititsolutions.com or the store backend. Report those
  to admin@ititsolutions.com.
- Social-engineering, physical-access, or denial-of-service against
  our own website.
