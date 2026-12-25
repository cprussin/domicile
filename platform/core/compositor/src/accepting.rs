//! Accepts apps' connections, trying again later when one can't be accepted
//! yet.

use std::io;
use std::os::unix::net::UnixStream;
use std::time::Duration;

use smithay::reexports::calloop::timer::{TimeoutAction, Timer};
use smithay::reexports::calloop::{
    self, EventSource, Poll, PostAction, Readiness, Token, TokenFactory,
};
use tracing::{debug, error};

/// How long a listener rests after it had no connection to give. It stays
/// readable meanwhile, so watching it would spin the loop.
const REST: Duration = Duration::from_millis(100);

/// Who made a listener, and so whose fault it is when it breaks.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Maker {
    Compositor,
    Sandbox,
}

/// `listener`, resting when it can't accept.
pub struct Accepting<S> {
    listener: S,
    maker: Maker,
    /// Running while the listener rests, and the only thing watched then.
    rest: Option<Timer>,
    /// Whether the last try failed, so a run of failures is logged once.
    failing: bool,
}

impl<S> Accepting<S> {
    pub fn new(listener: S, maker: Maker) -> Self {
        Accepting {
            listener,
            maker,
            rest: None,
            failing: false,
        }
    }

    fn failed(&mut self, failure: io::Error) -> io::Result<PostAction> {
        if out_of_resources(&failure) {
            if !self.failing {
                error!(%failure, "could not accept an app; trying again until it works");
                self.failing = true;
            }
            Ok(self.start_resting())
        } else if self.maker == Maker::Sandbox {
            error!(%failure, "a sandbox's listener does not accept; closing it");
            Ok(PostAction::Remove)
        } else {
            Err(failure)
        }
    }

    fn start_resting(&mut self) -> PostAction {
        self.rest = Some(Timer::from_duration(REST));
        PostAction::Reregister
    }
}

impl<S> EventSource for Accepting<S>
where
    S: EventSource<Event = UnixStream, Metadata = (), Ret = (), Error = io::Error>,
{
    type Event = UnixStream;
    type Metadata = ();
    type Ret = ();
    type Error = io::Error;

    fn process_events<F: FnMut(UnixStream, &mut ())>(
        &mut self,
        readiness: Readiness,
        token: Token,
        mut accept: F,
    ) -> io::Result<PostAction> {
        if let Some(rest) = &mut self.rest {
            let rested = rest.process_events(readiness, token, |_, ()| TimeoutAction::Drop)?;
            return Ok(if rested == PostAction::Remove {
                self.rest = None;
                PostAction::Reregister
            } else {
                PostAction::Continue
            });
        }
        let mut accepted = false;
        let next = self
            .listener
            .process_events(readiness, token, |stream, metadata| {
                accepted = true;
                accept(stream, metadata);
            });
        if accepted && self.failing {
            debug!("accepting apps again");
            self.failing = false;
        }
        match next {
            Ok(PostAction::Continue) if !accepted => Ok(self.start_resting()),
            Ok(next) => Ok(next),
            Err(failure) => self.failed(failure),
        }
    }

    fn register(&mut self, poll: &mut Poll, tokens: &mut TokenFactory) -> calloop::Result<()> {
        match &mut self.rest {
            Some(rest) => rest.register(poll, tokens),
            None => self.listener.register(poll, tokens),
        }
    }

    /// Runs only as a rest starts or ends, so what was watched is the other of
    /// the two. A timer that ran out watches nothing.
    fn reregister(&mut self, poll: &mut Poll, tokens: &mut TokenFactory) -> calloop::Result<()> {
        if self.rest.is_some() {
            self.listener.unregister(poll)?;
        }
        self.register(poll, tokens)
    }

    fn unregister(&mut self, poll: &mut Poll) -> calloop::Result<()> {
        match &mut self.rest {
            Some(rest) => rest.unregister(poll),
            None => self.listener.unregister(poll),
        }
    }
}

/// Whether `failure` passes once files or memory are free.
fn out_of_resources(failure: &io::Error) -> bool {
    matches!(
        failure.raw_os_error(),
        Some(libc::EMFILE | libc::ENFILE | libc::ENOBUFS | libc::ENOMEM)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    use std::cell::Cell;
    use std::collections::VecDeque;
    use std::rc::Rc;
    use std::time::Instant;

    use smithay::reexports::calloop::generic::Generic;
    use smithay::reexports::calloop::{EventLoop, Interest, Mode};

    /// Always readable, giving `tries` in turn and then no connection.
    struct Listener {
        readable: Generic<UnixStream>,
        _writer: UnixStream,
        tries: VecDeque<io::Result<UnixStream>>,
        tried: Rc<Cell<u32>>,
    }

    impl Listener {
        fn giving(tries: impl IntoIterator<Item = io::Result<UnixStream>>) -> Listener {
            let (reader, mut writer) = UnixStream::pair().expect("a pair");
            io::Write::write_all(&mut writer, &[0]).expect("written");
            Listener {
                readable: Generic::new(reader, Interest::READ, Mode::Level),
                _writer: writer,
                tries: tries.into_iter().collect(),
                tried: Rc::default(),
            }
        }
    }

    impl EventSource for Listener {
        type Event = UnixStream;
        type Metadata = ();
        type Ret = ();
        type Error = io::Error;

        fn process_events<F>(
            &mut self,
            readiness: Readiness,
            token: Token,
            mut accept: F,
        ) -> io::Result<PostAction>
        where
            F: FnMut(Self::Event, &mut Self::Metadata),
        {
            self.readable.process_events(readiness, token, |_, _| {
                self.tried.set(self.tried.get() + 1);
                if let Some(stream) = self.tries.pop_front().transpose()? {
                    accept(stream, &mut ());
                }
                Ok(PostAction::Continue)
            })
        }

        fn register(&mut self, poll: &mut Poll, tokens: &mut TokenFactory) -> calloop::Result<()> {
            self.readable.register(poll, tokens)
        }

        fn reregister(
            &mut self,
            poll: &mut Poll,
            tokens: &mut TokenFactory,
        ) -> calloop::Result<()> {
            self.readable.reregister(poll, tokens)
        }

        fn unregister(&mut self, poll: &mut Poll) -> calloop::Result<()> {
            self.readable.unregister(poll)
        }
    }

    fn fails_with(errno: i32) -> io::Result<UnixStream> {
        Err(io::Error::from_raw_os_error(errno))
    }

    fn a_connection() -> io::Result<UnixStream> {
        UnixStream::pair().map(|(ours, _)| ours)
    }

    /// A loop counting the connections `listener` gives.
    fn counting(listener: Listener, maker: Maker) -> EventLoop<'static, u32> {
        let event_loop = EventLoop::try_new().expect("a loop");
        event_loop
            .handle()
            .insert_source(Accepting::new(listener, maker), |_, (), accepted| {
                *accepted += 1;
            })
            .expect("the listener joins the loop");
        event_loop
    }

    #[test]
    fn a_connection_that_could_not_be_accepted_is_accepted_later() {
        let mut counting = counting(
            Listener::giving([
                fails_with(libc::EMFILE),
                fails_with(libc::ENFILE),
                a_connection(),
            ]),
            Maker::Compositor,
        );
        let mut accepted = 0;

        while accepted == 0 {
            counting
                .dispatch(None, &mut accepted)
                .expect("the loop goes on");
        }

        assert_eq!(accepted, 1);
    }

    #[test]
    fn a_listener_with_nothing_to_give_is_not_tried_without_end() {
        let listener = Listener::giving([]);
        let tried = listener.tried.clone();
        let mut counting = counting(listener, Maker::Sandbox);
        let started = Instant::now();

        for _ in 0..1000 {
            counting
                .dispatch(Duration::ZERO, &mut 0)
                .expect("the loop goes on");
        }

        let rests = started.elapsed().as_millis() / REST.as_millis();
        assert!(
            u128::from(tried.get()) <= rests + 1,
            "tried {} times in {rests} rests",
            tried.get()
        );
    }

    #[test]
    fn a_sandbox_s_broken_listener_is_closed() {
        let listener = Listener::giving([fails_with(libc::EINVAL), a_connection()]);
        let tried = listener.tried.clone();
        let mut counting = counting(listener, Maker::Sandbox);
        let mut accepted = 0;

        for _ in 0..3 {
            counting
                .dispatch(REST, &mut accepted)
                .expect("the loop goes on");
        }

        assert_eq!((tried.get(), accepted), (1, 0));
    }

    #[test]
    fn the_compositor_s_own_broken_listener_ends_the_loop() {
        let mut counting = counting(
            Listener::giving([fails_with(libc::EINVAL)]),
            Maker::Compositor,
        );

        counting
            .dispatch(None, &mut 0)
            .expect_err("nothing could connect again");
    }
}
