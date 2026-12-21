# SubnetSweep

A fast, no-fuss network discovery tool for Windows. Finds hosts on a
subnet, grabs hostnames and MAC vendor info, probes common ports, picks up
NetBIOS and SNMP details, and exports to CSV, JSON, or a session file you
can reopen later.

Written in Rust with a Tauri + React UI. Ships as a single ~6.5 MB
executable plus `WebView2Loader.dll`.

![SubnetSweep scan view](docs/screenshots/scan.png)

## Two ways to get it

**Build it yourself.** Everything you need is in this repository. The
section below walks through the exact toolchain and commands that produce
the same binary we ship.

**Buy the official signed build — $9.99 at
[ititsolutions.com/subnetsweep](https://ititsolutions.com/subnetsweep).**
Signed with a Microsoft Trusted Signing certificate so Windows SmartScreen
is happier, no warning dialog chain, a receipt, and you support further
development. The source is the same source you are reading now.

Both builds do the same thing. If you want it, build it. If you want the
signed one without the toolchain dance, buy it. That is the deal.

> **Heads up on forking.** The source is GPL-3.0 — fork away. The
> **name "SubnetSweep" and the logo are trademarks** of ITITSolutions LLC
> and **are not** covered by the GPL. If you redistribute a fork or a
> derivative, you must rename it and use a different icon. See
> [Name and logo](#name-and-logo-important--read-before-you-fork) and
> [TRADEMARKS.txt](TRADEMARKS.txt).

## Features

- Ping sweep that insists on a real echo reply (Windows `ping` exits 0 on
  host-unreachable; this does not)
- ARP cache lookup with full IEEE OUI vendor database bundled in the exe
  (MA-L / MA-M / MA-S, longest-prefix match)
- TCP port scan with reasonable defaults
- NetBIOS name query
- HTTP title and server banner grab
- SNMP sysDescr / sysName / sysContact walk (community string)
- WMI host details on Windows (username + password optional)
- Export selected or all devices to CSV or JSON
- Save and reopen scan sessions as `.nsscan` files

![Device detail panel](docs/screenshots/detail.png)

## Build

The build cross-compiles from WSL2 Ubuntu to `x86_64-pc-windows-gnu`.
This is how we build it ourselves and what gets shipped in the paid
release. It also builds natively on Linux and Windows-MSVC with
adjustments, but the instructions below are the tested path.

### Prerequisites (WSL2 Ubuntu)

```bash
sudo apt install -y build-essential mingw-w64 lld nodejs npm
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source ~/.cargo/env
rustup target add x86_64-pc-windows-gnu
```

`lld` is **required**. The default mingw linker (`ld.bfd`) hits the
64 K DLL export ordinal limit when linking Tauri 2's generated code.
`lld` handles it.

### Build the exe

From the repository root inside WSL:

```bash
npm ci
npm run build                     # builds the Vite frontend to dist/

export CARGO_TARGET_DIR=/tmp/subnetsweep-target
export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=x86_64-w64-mingw32-gcc
export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_AR=x86_64-w64-mingw32-ar
export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_RUSTFLAGS="-C link-arg=-fuse-ld=lld"

cargo build --release --target x86_64-pc-windows-gnu \
    --manifest-path src-tauri/Cargo.toml
```

Point `CARGO_TARGET_DIR` **outside** any OneDrive-synced folder.
OneDrive will lock files cargo wants to rewrite and the build will fail
in interesting ways.

Output:

```
$CARGO_TARGET_DIR/x86_64-pc-windows-gnu/release/subnetsweep.exe
```

Beside it, the Tauri runtime drops a `WebView2Loader.dll`. You need
both files together in the folder you run the exe from — the exe loads
WebView2Loader from the same directory on startup.

### Run

```bash
cp $CARGO_TARGET_DIR/x86_64-pc-windows-gnu/release/subnetsweep.exe        /mnt/c/path/of/your/choice/
cp $CARGO_TARGET_DIR/x86_64-pc-windows-gnu/release/WebView2Loader.dll     /mnt/c/path/of/your/choice/
```

Then double-click `subnetsweep.exe` on Windows. WebView2 Runtime must be
installed on the target machine (it ships with Windows 11 and most Win10
builds; if the window is blank, that is why).

### Refreshing the OUI vendor database

`src-tauri/resources/oui/oui.tsv` is the compiled IEEE MAC prefix
registry. To regenerate it from the current IEEE data:

```bash
bash scripts/fetch-oui.sh
```

Then rebuild.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).

That means: you can use it, modify it, redistribute it, build on top of
it. Anything you distribute that incorporates this code also has to be
under GPL-3.0 or later. See the LICENSE file for the actual terms.

### Name and logo (important — read before you fork)

**"SubnetSweep" is a trademark of ITITSolutions LLC. The GPL does not
grant you permission to use this name or the logo, and you may not
redistribute any build, derivative, fork, or packaged copy under the
name "SubnetSweep" or any confusingly similar name.** The SubnetSweep
logo and the icon files in `src-tauri/icons/` are likewise not covered
by the GPL — do not reuse them in a redistribution.

You are welcome to fork this project — the GPL expects that. If you ship
a fork or a derivative, you must:

- give it a different name,
- use a different icon,
- remove the string "SubnetSweep" from the window title, bundle metadata
  (`productName`, `identifier`), installers, package names, and
  documentation,
- not describe your build as "SubnetSweep" or as the official product.

Private, in-house, or personal builds that stay on your own machines may
keep the original name. The restriction applies to anything you
**redistribute, publish, or sell**.

This is the standard "GPL plus trademark" arrangement that Firefox,
Mozilla Thunderbird, Chromium/Chrome, and most commercial open-source
products use. The code is free; the brand is not.

See [TRADEMARKS.txt](TRADEMARKS.txt) for the full policy.

## Security

See [SECURITY.md](SECURITY.md). Security reports to
**security@ititsolutions.com**.

## Contributing

Pull requests welcome. Please:

- Keep changes focused. One feature or fix per PR.
- Match the existing style. Rust is roughly `rustfmt` defaults;
  the TypeScript side has no linter but follows the look of the
  existing code.
- Describe what the user will see change. "Scan is 20% faster on a /23"
  is useful. "Refactored discovery" is not.

If you are not sure whether a change belongs here, open an issue first
and ask.

## Author

Built by [ITITSolutions LLC](https://ititsolutions.com).
