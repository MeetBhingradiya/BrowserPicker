fn main() {
    println!("cargo:rerun-if-changed=src/icon.ico");
    #[cfg(windows)]
    {
        let mut res = winres::WindowsResource::new();
        if std::path::Path::new("src/icon.ico").exists() {
            res.set_icon("src/icon.ico");
        }
        res.set("ProductName", "Browser Picker");
        res.set("FileDescription", "Fast Multi-Browser & Profile Link Picker for Windows");
        res.set("CompanyName", "Meet Bhingradiya");
        if let Err(e) = res.compile() {
            panic!("winres failed: {}", e);
        }
    }
}
