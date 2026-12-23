//! Lets SANE's drivers find the function `src/sane/cancel.rs` puts in place of
//! the C library's: a program exports none of its own unless told to.

fn main() {
    println!("cargo::rerun-if-changed=build.rs");
    println!("cargo::rustc-link-arg-bins=-Wl,--export-dynamic-symbol=pthread_setcanceltype");
}
