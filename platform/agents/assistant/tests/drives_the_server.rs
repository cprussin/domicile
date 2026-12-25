//! The assistant's client, against the server it drives the desk with.

use std::io::{pipe, BufReader};
use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::{json, Value};

use domicile_assistant::desk::{Desk, Kind, Works};
use domicile_assistant::Failure;
use domicile_mcp::{serve_following, Grant, NotLetIn, Ran, ThisDesktop, LET_GO_AFTER};
use domicile_protocol::AgentReach;

#[test]
fn it_lists_the_tools_calls_them_and_answers_what_the_desk_asks() {
    let (from_desk, to_client) = pipe().unwrap();
    let (from_client, to_desk) = pipe().unwrap();
    let ran = Arc::new(Mutex::new(Vec::new()));
    let named = Arc::new(Mutex::new(String::new()));
    let served = thread::spawn({
        let (ran, named) = (Arc::clone(&ran), Arc::clone(&named));
        move || {
            serve_following(
                BufReader::new(from_client),
                to_client,
                |args: &[String]| {
                    ran.lock().unwrap().push(args.join(" "));
                    Ok(Ran {
                        success: true,
                        stdout: "[]".into(),
                        stderr: String::new(),
                    })
                },
                |name: &str| {
                    *named.lock().unwrap() = name.to_string();
                    Ok(Grant {
                        session: 7,
                        reach: Box::new(|| AgentReach::Desk),
                        stopped: Box::new(|| false),
                        locked: Box::new(|| Ok(false)),
                        gone: Box::new(|| false),
                        did: Box::new(|_| {}),
                    })
                },
                ThisDesktop,
                LET_GO_AFTER,
                true,
            )
        }
    });
    let mut desk = Desk::greet(BufReader::new(from_desk), to_desk).unwrap();
    assert!(desk.guide().contains("list_windows"));
    let tools = desk.tools().unwrap();
    assert!(tools.iter().any(|tool| tool["name"] == "exec"));

    // Its windows are JSON, which the ones the user keeps are taken out of.
    let listed = desk
        .call("list_windows", &json!({}), &mut |_| unreachable!())
        .unwrap();
    let text = listed.content[0]["text"].as_str().unwrap();
    assert!(serde_json::from_str::<Vec<Value>>(text).is_ok(), "{text}");
    assert_eq!(*named.lock().unwrap(), "Assistant");

    // A model can make one up, and goes on once it is told.
    let outcome = desk
        .call("open_terminal", &json!({}), &mut |_| unreachable!())
        .unwrap();
    assert!(outcome.failed);
    assert!(outcome.content[0]["text"]
        .as_str()
        .unwrap()
        .contains("open_terminal"));

    let make = json!({"argv": ["make", "test"]});
    for allowed in [false, true] {
        let mut asked = Vec::new();
        let outcome = desk
            .call("exec", &make, &mut |step| {
                asked.push(step.clone());
                allowed
            })
            .unwrap();
        assert_eq!(outcome.failed, !allowed);
        let [step] = asked.try_into().expect("one step");
        assert!(
            step.kind == Kind::Unread && step.what.contains("make test"),
            "{step:?}"
        );
        let ran = ran
            .lock()
            .unwrap()
            .iter()
            .any(|run| run.contains("make test"));
        assert_eq!(ran, allowed);
    }
    drop(desk);
    served.join().unwrap().unwrap();
}

#[test]
fn an_assistant_the_user_stopped_or_kept_out_ends_its_work() {
    for let_in in [true, false] {
        let (from_desk, to_client) = pipe().unwrap();
        let (from_client, to_desk) = pipe().unwrap();
        let served = thread::spawn(move || {
            serve_following(
                BufReader::new(from_client),
                to_client,
                |_: &[String]| unreachable!(),
                |_: &str| match let_in {
                    true => Ok(Grant {
                        session: 7,
                        reach: Box::new(|| AgentReach::Desk),
                        stopped: Box::new(|| true),
                        locked: Box::new(|| Ok(false)),
                        gone: Box::new(|| false),
                        did: Box::new(|_| {}),
                    }),
                    false => Err(NotLetIn::Refused("no".into())),
                },
                ThisDesktop,
                LET_GO_AFTER,
                true,
            )
        });
        let mut desk = Desk::greet(BufReader::new(from_desk), to_desk).unwrap();
        for (tool, arguments) in [
            ("list_windows", json!({})),
            ("batch", json!({"steps": [{"tool": "list_windows"}]})),
        ] {
            let ended = desk.call(tool, &arguments, &mut |_| true);
            assert!(matches!(ended, Err(Failure::Desk(_))), "{let_in} {tool}");
        }
        drop(desk);
        served.join().unwrap().unwrap();
    }
}
