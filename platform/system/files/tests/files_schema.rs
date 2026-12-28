//! Checks that `wire/files.schema.json` is the schema this crate derives.
//!
//! The app's side of the protocol is generated from that file, so a stale
//! one would let it drift from these types. Write it afresh with
//! `cargo run -q -p domicile-files --example files_schema >
//! platform/system/files/wire/files.schema.json`.

/// The checked-in schema's path, from the crate.
const SCHEMA: &str = "wire/files.schema.json";

#[test]
fn the_checked_in_schema_is_what_this_crate_derives() {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(SCHEMA);
    let written = std::fs::read_to_string(&path)
        .unwrap_or_else(|why| panic!("{} cannot be read: {why}", path.display()));
    let derived = format!(
        "{}\n",
        serde_json::to_string_pretty(&domicile_files::wire::schema()).expect("a schema is JSON")
    );
    assert!(
        written == derived,
        "{SCHEMA} is stale: write it afresh with `cargo run -q -p domicile-files \
         --example files_schema > platform/system/files/{SCHEMA}`"
    );
}
