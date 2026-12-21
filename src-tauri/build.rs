use std::path::Path;

fn main() {
    // Copy WebView2Loader.dll next to the built exe so it loads correctly
    // at runtime on machines where it isn't on the DLL search path.
    #[cfg(target_os = "windows")]
    copy_webview2_loader();

    tauri_build::build()
}

#[cfg(target_os = "windows")]
fn copy_webview2_loader() {
    let out_dir = std::env::var("OUT_DIR").unwrap_or_default();
    // OUT_DIR is like: C:\CargoTarget\release\build\netmapper-xxx\out
    // We want the release dir two levels up from the build dir, three from out
    let release_dir = Path::new(&out_dir)
        .parent() // out -> netmapper-xxx
        .and_then(|p| p.parent()) // netmapper-xxx -> build
        .and_then(|p| p.parent()) // build -> release
        .map(|p| p.to_path_buf());

    let cargo_home = std::env::var("CARGO_HOME")
        .unwrap_or_else(|_| format!("{}/.cargo", std::env::var("USERPROFILE").unwrap_or_default()));

    // Find webview2-com-sys in the cargo registry
    let registry = Path::new(&cargo_home).join("registry/src");
    let dll_src = find_webview2_dll(&registry);

    if let (Some(dll), Some(dest_dir)) = (dll_src, release_dir) {
        let dest = dest_dir.join("WebView2Loader.dll");
        if !dest.exists() {
            if let Err(e) = std::fs::copy(&dll, &dest) {
                eprintln!("cargo:warning=Failed to copy WebView2Loader.dll: {}", e);
            } else {
                println!("cargo:warning=Copied WebView2Loader.dll to {}", dest.display());
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn find_webview2_dll(registry: &Path) -> Option<std::path::PathBuf> {
    let entries = std::fs::read_dir(registry).ok()?;
    for host in entries.flatten() {
        // Try versioned and unversioned paths
        for candidate in &[
            "webview2-com-sys-0.38.2/x64/WebView2Loader.dll",
            "webview2-com-sys-0.36.0/x64/WebView2Loader.dll",
        ] {
            let path = host.path().join(candidate);
            if path.exists() {
                return Some(path);
            }
        }
    }
    None
}
