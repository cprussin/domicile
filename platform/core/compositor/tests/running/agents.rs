//! Letting an agent in, as the user answering its dialog does.

use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::UnixStream;

use domicile_protocol::{
    AgentReach, ChromeMessage, HostMessage, PortalAnswer, PortalKind, SystemReply, SystemRequest,
};

use super::Compositor;

/// Asks to let an agent in, as `domicile agent` does, and lets it reach the
/// whole desk from the shell's dialog. Returns the connection that holds it
/// in, and its session.
pub fn an_agent_let_in(
    compositor: &Compositor,
    chrome: &mut test_chrome::Chrome,
) -> (UnixStream, u32) {
    let_in(compositor, chrome, false)
}

/// [`an_agent_let_in`], to drive pages over DevTools when `debugging`, as
/// `domicile debug-pipe` asks.
pub fn let_in(
    compositor: &Compositor,
    chrome: &mut test_chrome::Chrome,
    debugging: bool,
) -> (UnixStream, u32) {
    let mut held = UnixStream::connect(compositor.socket()).expect("the chrome socket is up");
    let asked = serde_json::to_string(&ChromeMessage::SystemRequest {
        id: 1,
        request: SystemRequest::Agent {
            agent: "Claude Code".to_string(),
            sign_in: None,
            debugging,
        },
    })
    .unwrap();
    writeln!(held, "{asked}").expect("the compositor reads the ask");
    let dialog = chrome
        .wait_for(|message| {
            matches!(message, HostMessage::PortalRequests { items, .. }
                if items.iter().any(|item| matches!(item.kind, PortalKind::Agent(_))))
        })
        .expect("the shell is asked to let the agent in");
    let HostMessage::PortalRequests { items, .. } = dialog else {
        unreachable!("the wait matched on this variant")
    };
    chrome
        .say(&ChromeMessage::AnswerPortalRequest {
            id: items[0].id,
            answer: PortalAnswer::Agent {
                reach: AgentReach::Desk,
                remember: false,
            },
        })
        .expect("the chrome socket takes an answer");
    let mut said = String::new();
    BufReader::new(held.try_clone().unwrap())
        .read_line(&mut said)
        .expect("the agent hears it is in");
    match serde_json::from_str(&said) {
        Ok(HostMessage::SystemReply {
            reply: SystemReply::Agent { session, .. },
            ..
        }) => (held, session),
        _ => panic!("the agent was not let in: {said}"),
    }
}
