// Su Windows, in release, non aprire una finestra di console insieme all'app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    md_software_lib::run()
}
