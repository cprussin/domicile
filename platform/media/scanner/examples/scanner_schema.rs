//! Prints the scanner service's JSON Schema, which
//! `wire/scanner.schema.json` holds:
//!
//! ```sh
//! cargo run -q -p domicile-scanner --example scanner_schema > platform/media/scanner/wire/scanner.schema.json
//! ```

fn main() {
    println!(
        "{}",
        serde_json::to_string_pretty(&domicile_scanner::wire::schema()).expect("a schema is JSON")
    );
}
