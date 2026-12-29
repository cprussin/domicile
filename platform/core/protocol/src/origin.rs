use std::net::Ipv4Addr;

/// Whether `text` is an origin as a URL serializes it: https, http, wss or ws,
/// a name or an IPv4 address, and a port if it is not the scheme's own.
pub fn is_origin(text: &str) -> bool {
    let Some((scheme, authority)) = text.split_once("://") else {
        return false;
    };
    let default_port = match scheme {
        "https" | "wss" => "443",
        "http" | "ws" => "80",
        _ => return false,
    };
    let end = authority.find(':').unwrap_or(authority.len());
    let (host, port) = authority.split_at(end);
    is_host(host)
        && (port.is_empty()
            || port
                .strip_prefix(':')
                .is_some_and(|port| port != default_port && is_port(port)))
}

/// Whether `host` is a name or an IPv4 address, spelled as a URL serializes
/// it. An IPv6 address is not one: a Content-Security-Policy can't name it.
fn is_host(host: &str) -> bool {
    let is_label = |label: &str| {
        !label.is_empty()
            && label
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
    };
    // A URL reads a host whose last label is a number as an address, and
    // respells it: `127.1` is `127.0.0.1`.
    let is_number = |label: &str| {
        label.bytes().all(|byte| byte.is_ascii_digit())
            || label
                .strip_prefix("0x")
                .is_some_and(|digits| digits.bytes().all(|byte| byte.is_ascii_hexdigit()))
    };
    host.split('.').all(is_label)
        && (!host.rsplit('.').next().is_some_and(is_number) || host.parse::<Ipv4Addr>().is_ok())
}

fn is_port(port: &str) -> bool {
    port.parse::<u16>()
        .is_ok_and(|number| number.to_string() == port)
}
