// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if mindmap_app_lib::run_mcp_bridge_if_asked() {
        return;
    }
    mindmap_app_lib::run();
}
