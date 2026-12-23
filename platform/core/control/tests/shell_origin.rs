//! Which origins a shell may name.

use domicile_control::shell_origin::ShellOrigin;

#[test]
fn an_origin_is_a_scheme_a_host_and_maybe_a_port() {
    for origin in [
        "https://api.example.com",
        "http://127.0.0.1:8123",
        "wss://live.example.com",
    ] {
        assert!(
            ShellOrigin::try_from(origin.to_string()).is_ok(),
            "{origin}"
        );
    }
}

#[test]
fn anything_that_could_widen_the_policy_is_refused() {
    for refused in [
        "",
        "*",
        "https:",
        "https://",
        "https://*",
        "https://*.example.com",
        "api.example.com",
        "https://api.example.com/",
        "https://api.example.com/v1",
        "https://user@api.example.com",
        "https://API.example.com",
        "https://api.example.com:443",
        "https://api.example.com:0443",
        "https://api.example.com:99999",
        "https://a.test https://b.test",
        "https://a.test;script-src",
        "https://a.test,https://b.test",
        "ws://[::1]:8123",
        "http://127.1",
        "http://1",
        "http://0x7f.1",
        "https://999.1.1.1",
        "https://a..b",
        "https://a.test.",
        "https://[*]",
        "'unsafe-eval'",
        "data:",
        "file:///etc/passwd",
    ] {
        let why = ShellOrigin::try_from(refused.to_string())
            .expect_err(refused)
            .to_string();
        assert!(why.contains(&format!("'{refused}'")), "{why}");
    }
}
