//! The JSON the SDK's `assistant.ts` reads and writes. Its test holds the
//! same shapes.

use serde_json::json;

use domicile_assistant::provider::Provider;
use domicile_assistant::state::{Ask, Called, Entry, Phase, State, Status, Who};
use domicile_assistant::turn::Request;
use domicile_assistant::Failure;

#[test]
fn the_state_is_what_the_sdk_reads() {
    let state = State {
        account: Who::SignedIn {
            email: Some("you@example.com".into()),
        },
        keys: vec![Provider::Claude],
        phase: Phase::Asking,
        entries: vec![
            Entry::You {
                text: "Tell Dana".into(),
            },
            Entry::Did {
                text: "Writing to Dana".into(),
                status: Status::Running,
            },
            Entry::Said {
                text: "Almost.".into(),
            },
        ],
        ask: Some(Ask {
            id: "1".into(),
            what: "Click “Send” on mail.example".into(),
            wrote: vec!["2:30".into()],
            again: Some("typing and addresses on mail.example".into()),
        }),
        call: Some(Called::On {
            heard: "And then".into(),
        }),
        failure: Some((&Failure::LimitReached).into()),
    };
    assert_eq!(
        serde_json::to_value(state).unwrap(),
        json!({
            "account": {"kind": "signed-in", "email": "you@example.com"},
            "keys": ["claude"],
            "phase": "asking",
            "entries": [
                {"kind": "you", "text": "Tell Dana"},
                {"kind": "did", "text": "Writing to Dana", "status": "running"},
                {"kind": "said", "text": "Almost."},
            ],
            "ask": {
                "id": "1",
                "what": "Click “Send” on mail.example",
                "wrote": ["2:30"],
                "again": "typing and addresses on mail.example",
            },
            "call": {"kind": "on", "heard": "And then"},
            "failure": {
                "kind": "limit-reached",
                "detail": "your ChatGPT plan's limit is reached",
            },
        })
    );
    assert_eq!(
        serde_json::to_value(State::default()).unwrap(),
        json!({
            "account": {"kind": "unknown"},
            "keys": [],
            "phase": "idle",
            "entries": [],
            "ask": null,
            "call": null,
            "failure": null,
        })
    );
}

#[test]
fn a_request_is_what_the_sdk_sends() {
    let sent = r#"{"pass":"p","programs":true,"text":"Tell Dana","window":"7","withheld":["8"]}"#;
    assert_eq!(
        serde_json::from_str::<Request>(sent).unwrap(),
        Request {
            text: "Tell Dana".into(),
            heard: None,
            window: Some("7".into()),
            withheld: vec!["8".into()],
            programs: true,
            pass: Some("p".into()),
            model: None,
        }
    );
}
