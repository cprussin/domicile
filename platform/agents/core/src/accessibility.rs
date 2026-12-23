//! AT-SPI's `IsEnabled`, on the session bus: whether apps build
//! accessibility trees. Qt, Firefox and others expose nothing until it is
//! on. See [`crate::Accessibility`].

use std::time::Duration;

use zbus::connection::Builder;
use zbus::proxy::{self, CacheProperties};
use zbus::Proxy;

use crate::Accessibility;

const BUS: &str = "org.a11y.Bus";
const PATH: &str = "/org/a11y/bus";
const STATUS: &str = "org.a11y.Status";
const ENABLED: &str = "IsEnabled";

/// How long AT-SPI may take to answer.
const ANSWER_WITHIN: Duration = Duration::from_secs(3);

/// `IsEnabled` on the session bus's accessibility bus. Without one, apps
/// have no trees to build, so it reads as on and is left alone.
pub fn on_the_session_bus() -> Accessibility {
    Accessibility {
        enabled: Box::new(|| {
            status()
                .and_then(|status| zbus::block_on(status.get_property::<bool>(ENABLED)))
                .unwrap_or_else(|why| {
                    tracing::error!(
                        "apps' accessibility can't be read, so it is left alone: {why}"
                    );
                    true
                })
        }),
        enable: Box::new(|on| {
            if let Err(why) = status().and_then(|status| {
                zbus::block_on(status.set_property(ENABLED, on)).map_err(zbus::Error::from)
            }) {
                tracing::error!(on, "apps' accessibility could not be set: {why}");
            }
        }),
    }
}

fn status() -> zbus::Result<Proxy<'static>> {
    status_over(Builder::session())
}

/// AT-SPI's status on the bus `builder` connects to. A call on it that gets
/// no answer fails after [`ANSWER_WITHIN`].
fn status_over(builder: Builder<'_>) -> zbus::Result<Proxy<'static>> {
    let connection = zbus::block_on(builder.method_timeout(ANSWER_WITHIN).build())?;
    zbus::block_on(
        proxy::Builder::new(&connection)
            .destination(BUS)
            .path(PATH)
            .interface(STATUS)
            // Filling the cache waits with no time limit.
            .cache_properties(CacheProperties::No)
            .build(),
    )
}

#[cfg(test)]
mod tests {
    use std::os::unix::net::UnixStream;
    use std::thread;

    use super::*;

    /// An at-spi-bus-launcher that is stuck.
    struct Stuck;

    #[zbus::interface(name = "org.a11y.Status")]
    impl Stuck {
        #[zbus(property)]
        async fn is_enabled(&self) -> bool {
            std::future::pending().await
        }
    }

    #[test]
    fn a_status_that_never_answers_is_not_waited_for() {
        let (ours, theirs) = UnixStream::pair().expect("a connection");
        let stuck = thread::spawn(move || {
            let builder = Builder::unix_stream(theirs)
                .server(zbus::Guid::generate())
                .p2p()
                .serve_at(PATH, Stuck);
            zbus::block_on(builder.build()).expect("it serves")
        });
        let status = status_over(Builder::unix_stream(ours).p2p()).expect("connected");
        let _stuck = stuck.join().expect("it serves");

        assert!(zbus::block_on(status.get_property::<bool>(ENABLED)).is_err());
    }
}
