fn main() {
    #[cfg(windows)]
    {
        let mut res = winres::WindowsResource::new();
        if std::path::Path::new("src/icon.ico").exists() {
            res.set_icon("src/icon.ico");
        }
        res.set("ProductName", "Browser Picker");
        res.set("FileDescription", "Fast Multi-Browser & Profile Link Picker for Windows");
        res.set("CompanyName", "Meet Bhingradiya");
        let _ = res.compile();
    }
}
