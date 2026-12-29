//! Prints the files service's JSON Schema, which
//! `wire/files.schema.json` holds:
//!
//! ```sh
//! cargo run -q -p domicile-files --example files_schema > platform/system/files/wire/files.schema.json
//! ```

fn main() {
    println!(
        "{}",
        serde_json::to_string_pretty(&domicile_files::wire::schema()).expect("a schema is JSON")
    );
}
