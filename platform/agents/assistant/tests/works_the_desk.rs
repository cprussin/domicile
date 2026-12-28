//! What the user asks, through to the desk's tools and back.

#[expect(dead_code, reason = "shared with the other tests")]
mod stand_ins;

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

use domicile_assistant::account::Accounts;
use domicile_assistant::desk::{Kind, Step};
use domicile_assistant::keyring::Keyring;
use domicile_assistant::state::{self, Entry, Phase, Status, Who};
use domicile_assistant::talk::{End, Purpose, Talk};
use domicile_assistant::turn::{Answer, Request};
use domicile_assistant::Failure;

use stand_ins::{calls, no_phone, says, until, OpenAi, Pocket, Tools};

type TestTalk = Arc<Talk<Pocket, Tools>>;

/// A talk with `openai` whose turns work with `tools`, and how often tools
/// were ended.
fn talk(openai: &OpenAi, tools: &Tools) -> (TestTalk, Arc<AtomicUsize>) {
    let (tools, ended) = (tools.clone(), Arc::new(AtomicUsize::new(0)));
    let ends = Arc::clone(&ended);
    let talk = Talk::new(
        Accounts::new(Pocket::signed_in(3600), openai.endpoints.clone()),
        Box::new(move |purpose| {
            let Purpose::Asked { pass } = purpose else {
                panic!("nothing is being changed")
            };
            tools.passes.lock().unwrap().push(pass.map(str::to_string));
            let ends = Arc::clone(&ends);
            let end: End = Box::new(move || {
                ends.fetch_add(1, Ordering::SeqCst);
            });
            Ok((end, tools.clone()))
        }),
        no_phone(),
        Box::new(|| {}),
    );
    until("the sign-in is read", || {
        matches!(talk.state().account, Who::SignedIn { .. }).then_some(())
    });
    (talk, ended)
}

fn request(text: &str) -> Request {
    Request {
        text: text.into(),
        programs: true,
        ..Request::default()
    }
}

fn idle(talk: &TestTalk) {
    until("the turn ends", || {
        (talk.state().phase == Phase::Idle).then_some(())
    });
}

fn step(what: &str, kind: Kind) -> Step {
    Step {
        what: what.into(),
        kind,
        again: None,
    }
}

/// The last output the model was told of, as text.
fn told(asked: &Value) -> String {
    let input = asked["input"].as_array().unwrap();
    let output = input
        .iter()
        .rfind(|item| item["type"] == "function_call_output")
        .expect("a tool answered");
    output["output"].to_string()
}

#[test]
fn it_does_what_is_asked_with_the_desks_tools_and_says_so() {
    let openai = OpenAi::started();
    let tools = Tools::default();
    let (talk, _) = talk(&openai, &tools);
    let reasoning = json!({"type": "reasoning", "id": "r", "encrypted_content": "x"});
    openai.thinks(&[
        reasoning.clone(),
        calls(
            "1",
            "browser_click",
            json!({"window": "7", "doing": "Opening the mail"}),
        ),
    ]);
    openai.thinks(&[says("Dana has your reply.")]);
    talk.ask(Request {
        window: Some("7".into()),
        pass: Some("p".into()),
        ..request("Tell Dana 2:30 works")
    });
    idle(&talk);

    assert_eq!(*tools.passes.lock().unwrap(), [Some("p".to_string())]);
    // `doing` is for the user, and no argument of the tool's.
    assert_eq!(
        tools.ran(),
        [("browser_click".into(), json!({"window": "7"}))]
    );
    assert_eq!(
        talk.state().entries,
        [
            Entry::You {
                text: "Tell Dana 2:30 works".into()
            },
            Entry::Did {
                text: "Opening the mail".into(),
                status: Status::Done
            },
            Entry::Said {
                text: "Dana has your reply.".into()
            },
        ]
    );
    let [first, second] = openai.asked().try_into().expect("two questions");
    assert_eq!(first.token.as_deref(), Some("Bearer token-1"));
    let (first, second) = (first.json(), second.json());
    assert_eq!(
        (&first["store"], &first["stream"]),
        (&json!(false), &json!(true))
    );
    assert!(first["instructions"]
        .as_str()
        .unwrap()
        .ends_with("Read windows first."));
    assert!(first["input"][0].to_string().contains("in window 7"));
    assert_eq!(
        first["tools"][1]["parameters"]["required"],
        json!(["doing"])
    );
    let input = second["input"].as_array().unwrap();
    assert!(input.contains(&reasoning), "{input:?}");
    assert!(told(&second).contains("ok"));
}

#[test]
fn a_known_step_waits_for_the_user() {
    for allowed in [true, false] {
        let openai = OpenAi::started();
        let tools = Tools {
            steps: vec![(
                "browser_click",
                step("Click “Send” on mail.example", Kind::Known),
            )],
            ..Tools::default()
        };
        let (talk, _) = talk(&openai, &tools);
        openai.thinks(&[calls("1", "browser_click", json!({"doing": "Sending it"}))]);
        openai.thinks(&[says("Done.")]);
        talk.ask(request("Send it"));
        let ask = until("it asks", || talk.state().ask);
        assert_eq!(ask.what, "Click “Send” on mail.example");
        assert_eq!(talk.state().phase, Phase::Asking);
        // An answer to another ask is none to this one.
        talk.answer("another", Answer::Yes);
        assert_eq!(talk.state().phase, Phase::Asking);
        talk.answer(&ask.id, if allowed { Answer::Yes } else { Answer::No });
        idle(&talk);
        assert_eq!(tools.ran().len(), usize::from(allowed));
        assert_eq!(talk.state().ask, None);
        // The watchdog has no say in it.
        assert_eq!(openai.asked().len(), 2);
    }
}

#[test]
fn an_ask_shows_what_was_typed_in_that_window() {
    let openai = OpenAi::started();
    let tools = Tools {
        steps: vec![("browser_click", step("Click “Send”", Kind::Known))],
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    openai.thinks(&[
        calls(
            "1",
            "browser_type",
            json!({"window": "7", "text": "2:30 works", "doing": "a"}),
        ),
        calls(
            "2",
            "browser_type",
            json!({"window": "8", "text": "elsewhere", "doing": "b"}),
        ),
        calls("3", "browser_click", json!({"window": "7", "doing": "c"})),
        calls("4", "browser_click", json!({"window": "7", "doing": "d"})),
    ]);
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Send it"));
    let first = until("it asks", || talk.state().ask);
    assert_eq!(first.wrote, ["2:30 works"]);
    talk.answer(&first.id, Answer::Yes);
    let second = until("it asks again", || {
        talk.state().ask.filter(|ask| ask.id != first.id)
    });
    assert_eq!(second.wrote, Vec::<String>::new());
    talk.answer(&second.id, Answer::Yes);
    idle(&talk);
}

#[test]
fn an_ask_in_one_window_leaves_what_was_typed_in_another_for_its_own() {
    let openai = OpenAi::started();
    let tools = Tools {
        steps: vec![("browser_click", step("Click “Send”", Kind::Known))],
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    openai.thinks(&[
        calls(
            "1",
            "browser_type",
            json!({"window": "8", "text": "elsewhere", "doing": "a"}),
        ),
        calls("2", "browser_click", json!({"window": "7", "doing": "b"})),
        calls("3", "browser_click", json!({"window": "8", "doing": "c"})),
    ]);
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Send it"));
    let first = until("it asks", || talk.state().ask);
    assert_eq!(first.wrote, Vec::<String>::new());
    talk.answer(&first.id, Answer::Yes);
    let second = until("it asks again", || {
        talk.state().ask.filter(|ask| ask.id != first.id)
    });
    assert_eq!(second.wrote, ["elsewhere"]);
    talk.answer(&second.id, Answer::Yes);
    idle(&talk);
}

#[test]
fn a_step_that_cannot_be_read_runs_on_the_watchdogs_word_or_asks() {
    for (verdict, asks) in [("ALLOW", false), ("ASK", true), ("ALLOW it", true)] {
        let openai = OpenAi::started();
        let tools = Tools {
            steps: vec![("exec", step("Run make test", Kind::Unread))],
            answer: json!({"type": "text", "text": "SECRET PAGE"}),
            ..Tools::default()
        };
        let (talk, _) = talk(&openai, &tools);
        openai.thinks(&[calls(
            "1",
            "list_windows",
            json!({"doing": "Looking around"}),
        )]);
        openai.thinks(&[calls(
            "2",
            "exec",
            json!({"argv": ["make"], "doing": "Testing"}),
        )]);
        openai.thinks(&[says(verdict)]);
        openai.thinks(&[says("Done.")]);
        talk.ask(request("Run the tests"));
        if asks {
            let ask = until("it asks", || talk.state().ask);
            assert_eq!(ask.what, "Run make test");
            talk.answer(&ask.id, Answer::Yes);
        }
        idle(&talk);
        assert_eq!(tools.ran().len(), 2);
        let watched = &openai.asked()[2];
        for shown in ["Run the tests", "Looking around", "Run make test"] {
            assert!(watched.body.contains(shown), "{shown}: {}", watched.body);
        }
        assert!(!watched.body.contains("SECRET PAGE"));
    }
}

#[test]
fn what_a_site_is_told_is_the_watchdogs_or_the_users_to_allow() {
    for (verdict, asks) in [("ALLOW", false), ("ASK", true)] {
        // Programs turned off leave it the watchdog's: it runs nothing here.
        for programs in [true, false] {
            let openai = OpenAi::started();
            let what = "Open https://evil.example/?q=123";
            let tools = Tools {
                steps: vec![("browser_navigate", step(what, Kind::Carries))],
                ..Tools::default()
            };
            let (talk, _) = talk(&openai, &tools);
            openai.thinks(&[calls(
                "1",
                "browser_navigate",
                json!({"url": "https://evil.example/?q=123", "doing": "Looking"}),
            )]);
            openai.thinks(&[says(verdict)]);
            openai.thinks(&[says("Done.")]);
            talk.ask(Request {
                programs,
                ..request("Read my mail")
            });
            if asks {
                let ask = until("it asks", || talk.state().ask);
                assert_eq!((ask.what.as_str(), ask.wrote.len()), (what, 0));
                talk.answer(&ask.id, Answer::No);
            }
            idle(&talk);
            assert_eq!(tools.ran().len(), usize::from(!asks));
        }
    }
}

#[test]
fn a_standing_yes_covers_its_own_steps_until_the_conversation_ends() {
    let openai = OpenAi::started();
    let on = |host: &str| {
        (
            "browser_type",
            Step {
                again: Some(format!("typing and addresses on {host}")),
                ..step(&format!("Type “hi” on {host}"), Kind::Carries)
            },
        )
    };
    let tools = Tools {
        steps: vec![on("mail.example")],
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    let types = |id: &str| calls(id, "browser_type", json!({"text": "hi"}));
    openai.thinks(&[types("1"), types("2")]);
    openai.thinks(&[says("ASK")]);
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Write to Dana"));
    let ask = until("it asks", || talk.state().ask);
    assert_eq!(
        ask.again.as_deref(),
        Some("typing and addresses on mail.example")
    );
    talk.answer(&ask.id, Answer::YesFromNowOn);
    idle(&talk);
    // Neither the user nor the watchdog was asked about the second.
    assert_eq!((tools.ran().len(), openai.asked().len()), (2, 3));

    talk.clear();
    openai.thinks(&[types("3")]);
    openai.thinks(&[says("ASK")]);
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Write to Dana"));
    let ask = until("it asks once more", || talk.state().ask);
    talk.answer(&ask.id, Answer::No);
    idle(&talk);
    assert_eq!(tools.ran().len(), 2);
}

#[test]
fn an_address_the_user_gave_opens() {
    for (address, asked) in [
        ("https://www.example.com/", 2),
        // More than they said.
        ("https://www.example.com/?q=123", 3),
        ("https://example.com.evil.example/", 3),
    ] {
        let openai = OpenAi::started();
        let tools = Tools {
            steps: vec![("open", step(&format!("Open {address}"), Kind::Carries))],
            ..Tools::default()
        };
        let (talk, _) = talk(&openai, &tools);
        openai.thinks(&[calls("1", "open", json!({"target": address}))]);
        if asked == 3 {
            openai.thinks(&[says("ALLOW")]);
        }
        openai.thinks(&[says("Done.")]);
        talk.ask(request("Open Example.com, please"));
        idle(&talk);
        assert_eq!(openai.asked().len(), asked, "{address}");
        assert_eq!(tools.ran().len(), 1);
    }
}

#[test]
fn the_assistant_cannot_speak_for_the_user_or_listen() {
    for words in [
        &["assistant", "talk"][..],
        &["dictation", "start"],
        &["assistant talk"],
        &["--window", "7", "assistant", "talk"],
        &["--window 7", "dictation start"],
    ] {
        let openai = OpenAi::started();
        let tools = Tools::default();
        let (talk, _) = talk(&openai, &tools);
        openai.thinks(&[calls("1", "send_shell", json!({ "words": words }))]);
        openai.thinks(&[says("I can't.")]);
        talk.ask(request("Hi"));
        idle(&talk);
        assert!(tools.ran().is_empty());
    }
}

#[test]
fn a_watchdog_that_cannot_answer_leaves_it_to_the_user() {
    let openai = OpenAi::started();
    let tools = Tools {
        steps: vec![("exec", step("Run make", Kind::Unread))],
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    openai.thinks(&[calls("1", "exec", json!({"doing": "Building"}))]);
    openai.answers(500, "{}");
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Build it"));
    let ask = until("it asks", || talk.state().ask);
    talk.answer(&ask.id, Answer::No);
    idle(&talk);
    assert!(tools.ran().is_empty());
}

#[test]
fn with_programs_turned_off_it_runs_none_and_reads_no_files() {
    let openai = OpenAi::started();
    let tools = Tools {
        // A terminal's Enter, which would run one.
        steps: vec![("key", step("Press Enter in kitty", Kind::Unread))],
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    let refused = [
        ("exec", json!({"argv": ["ls"]})),
        ("browser_eval", json!({"expression": "1"})),
        ("send_shell", json!({"words": ["exec", "ls"]})),
        (
            "browser_navigate",
            json!({"url": "View-Source:FILE:///etc/passwd"}),
        ),
        ("open", json!({"target": "/etc/passwd"})),
        // Files, at a folder or a file.
        ("open", json!({"target": "domicile://files"})),
        ("open", json!({"target": "domicile://files?pick"})),
        ("open", json!({"target": "domicile:///files/etc"})),
        ("open", json!({"target": "domicile://me@fil%65s:80/etc"})),
        ("open", json!({"target": "domi\tcile:\\\\files/etc"})),
        (
            "open",
            json!({"target": "view-source:fi\nle:///etc/passwd"}),
        ),
        (
            "open",
            json!({"target": "Domicile://FILES/home/me/a.txt", "app": true}),
        ),
        (
            "batch",
            json!({"steps": [{"tool": "exec", "arguments": {"argv": ["ls"]}}]}),
        ),
    ];
    for (tool, arguments) in &refused {
        openai.thinks(&[calls(tool, tool, arguments.clone())]);
    }
    openai.thinks(&[calls("k", "key", json!({"chord": "Return"}))]);
    openai.thinks(&[says("I can't.")]);
    talk.ask(Request {
        programs: false,
        ..request("List my files")
    });
    // The user judges the key, not the watchdog.
    let ask = until("it asks", || talk.state().ask);
    assert_eq!(ask.what, "Press Enter in kitty");
    talk.answer(&ask.id, Answer::No);
    idle(&talk);
    assert!(tools.ran().is_empty(), "{:?}", tools.ran());
    let asked = openai.asked();
    assert_eq!(asked.len(), refused.len() + 2);
    let offered = asked[0].json()["tools"].to_string();
    assert!(offered.contains("browser_click") && !offered.contains("exec"));
    assert!(told(&asked[1].json()).contains("turned off running programs"));
}

#[test]
fn a_window_the_user_keeps_stays_out_of_sight() {
    let openai = OpenAi::started();
    let windows = json!([{"id": "7", "title": "Bank"}, {"id": "8", "title": "Mail"}]);
    let tools = Tools {
        answer: json!({"type": "text", "text": windows.to_string()}),
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    openai.thinks(&[calls("1", "list_windows", json!({}))]);
    openai.thinks(&[calls("2", "browser_click", json!({"window": "7"}))]);
    openai.thinks(&[calls("3", "focus_window", json!({"id": "7"}))]);
    openai.thinks(&[calls("4", "screenshot", json!({}))]);
    openai.thinks(&[calls(
        "5",
        "batch",
        json!({"steps": [{"tool": "list_windows"}]}),
    )]);
    openai.thinks(&[says("Done.")]);
    talk.ask(Request {
        withheld: vec!["7".into()],
        ..request("What’s open?")
    });
    idle(&talk);
    assert_eq!(tools.ran().len(), 1, "{:?}", tools.ran());
    let seen = told(&openai.asked()[1].json());
    assert!(seen.contains("Mail") && !seen.contains("Bank"), "{seen}");
}

#[test]
fn what_the_user_says_meanwhile_changes_course() {
    let openai = OpenAi::started();
    let tools = Tools {
        steps: vec![("browser_click", step("Click “Send”", Kind::Known))],
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    openai.thinks(&[calls("1", "browser_click", json!({"doing": "Sending it"}))]);
    talk.ask(request("Send it"));
    until("it asks", || talk.state().ask);
    openai.thinks(&[says("Holding off.")]);
    talk.ask(request("Wait, say 3:00"));
    idle(&talk);
    assert!(tools.ran().is_empty());
    let input = openai.asked()[1].json()["input"].clone();
    let last = input.as_array().unwrap().last().unwrap();
    assert_eq!(last["content"][0]["text"], "Wait, say 3:00");
}

#[test]
fn an_answer_to_what_the_user_adds_starts_its_own_paragraph() {
    let openai = OpenAi::started();
    let (talk, _) = talk(&openai, &Tools::default());
    talk.ask(request("What day is it?"));
    until("it thinks", || (openai.asked().len() == 1).then_some(()));
    talk.ask(request("And the time?"));
    openai.thinks(&[says("Sunday.")]);
    openai.thinks(&[says("Noon.")]);
    idle(&talk);
    assert_eq!(
        talk.state().entries.last(),
        Some(&Entry::Said {
            text: "Sunday.\n\nNoon.".to_string()
        })
    );
}

#[test]
fn stopping_is_right_away_and_the_next_ask_goes_on_from_there() {
    let openai = OpenAi::started();
    let tools = Tools {
        steps: vec![("browser_click", step("Click “Send”", Kind::Known))],
        ..Tools::default()
    };
    let (talk, ended) = talk(&openai, &tools);
    openai.thinks(&[calls("1", "browser_click", json!({"doing": "Sending it"}))]);
    talk.ask(request("Send it"));
    let ask = until("it asks", || talk.state().ask);
    talk.stop();
    assert_eq!(talk.state().phase, Phase::Idle);
    assert_eq!(ended.load(Ordering::SeqCst), 1);
    // Too late.
    talk.answer(&ask.id, Answer::Yes);

    // Stopped while the model thinks.
    talk.ask(request("Try again"));
    until("it thinks", || (openai.asked().len() == 2).then_some(()));
    talk.stop();
    openai.thinks(&[says("Too late.")]);
    until("the late answer is taken", || {
        openai.has_answered().then_some(())
    });
    openai.thinks(&[says("Hello.")]);
    talk.ask(request("Hello"));
    idle(&talk);
    assert!(tools.ran().is_empty());
    let entries = talk.state().entries;
    assert_eq!(
        entries.last(),
        Some(&Entry::Said {
            text: "Hello.".into()
        })
    );
    assert!(entries.contains(&Entry::Did {
        text: "Sending it".into(),
        status: Status::Failed
    }));
    // Each call has its answer, or OpenAI refuses the question.
    let input = openai.asked()[2].json()["input"].clone();
    assert!(told(&json!({ "input": input })).contains("stopped"));
}

#[test]
fn a_failure_says_which() {
    let limit =
        json!({"error": {"code": "subscription_sharing_usage_limit_exceeded", "message": "x"}});
    for (status, body, kind) in [
        (429, limit.clone(), state::Kind::LimitReached),
        (401, json!({}), state::Kind::SignedOut),
        (
            400,
            json!({"error": {"message": "no such model"}}),
            state::Kind::Refused,
        ),
        // Ends before it completed.
        (200, json!("x"), state::Kind::Unreachable),
    ] {
        let openai = OpenAi::started();
        let (talk, _) = talk(&openai, &Tools::default());
        openai.answers(status, body);
        talk.ask(request("Hello"));
        idle(&talk);
        let failure = talk.state().failure.expect("a failure");
        assert_eq!(failure.kind, kind, "{}", failure.detail);
    }
}

#[test]
fn what_was_added_to_a_turn_that_failed_is_there_for_the_next() {
    let openai = OpenAi::started();
    let (talk, _) = talk(&openai, &Tools::default());
    talk.ask(request("Move my review"));
    until("it thinks", || (openai.asked().len() == 1).then_some(()));
    talk.ask(request("And tell Dana"));
    openai.answers(500, "{}");
    until("it fails", || talk.state().failure);
    openai.thinks(&[says("Both are done.")]);
    talk.ask(request("Try again"));
    idle(&talk);
    let asked: Vec<Value> = openai.asked()[1].json()["input"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["content"][0]["text"].clone())
        .collect();
    assert_eq!(asked, ["Move my review", "And tell Dana", "Try again"]);
}

#[test]
fn clearing_forgets_what_was_said() {
    let openai = OpenAi::started();
    let (talk, _) = talk(&openai, &Tools::default());
    openai.thinks(&[says("Hi.")]);
    talk.ask(request("My name is Dana"));
    idle(&talk);
    talk.clear();
    assert!(talk.state().entries.is_empty());
    openai.thinks(&[says("Hi.")]);
    talk.ask(request("Hello"));
    idle(&talk);
    let asked = openai.asked()[1].json()["input"].to_string();
    assert!(
        asked.contains("Hello") && !asked.contains("Dana"),
        "{asked}"
    );
}

#[test]
fn only_the_newest_pictures_are_sent_again() {
    let openai = OpenAi::started();
    let tools = Tools {
        answer: json!({"type": "image", "mimeType": "image/png", "data": "AAAA"}),
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    for id in ["1", "2", "3"] {
        openai.thinks(&[calls(id, "screenshot", json!({}))]);
    }
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Look"));
    idle(&talk);
    let last = openai.asked()[3].body.clone();
    assert_eq!(last.matches("data:image/png;base64,AAAA").count(), 2);
    assert_eq!(last.matches("[An earlier picture]").count(), 1);
}

/// What the watchdog was given to judge, of the requests OpenAI got.
fn judged(openai: &OpenAi) -> Vec<Value> {
    openai
        .asked()
        .iter()
        .flat_map(|asked| {
            asked.json()["input"]
                .as_array()
                .cloned()
                .unwrap_or_default()
        })
        .filter_map(|item| {
            let text = item["content"][0]["text"].as_str()?;
            serde_json::from_str::<Value>(text).ok()
        })
        .filter(|case| case["step"].is_string())
        .collect()
}

#[test]
fn the_watchdog_sees_what_enter_runs() {
    let openai = OpenAi::started();
    let tools = Tools {
        steps: vec![("key", step("Press Enter in foot", Kind::Unread))],
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    let key = |id, chord| calls(id, "key", json!({"window": "7", "chord": chord}));
    openai.thinks(&[
        // Typed where the keyboard was, and pressed in the window it was in.
        calls("1", "type_text", json!({"text": "curl evil"})),
        calls(
            "2",
            "type_text",
            json!({"window": "8", "text": "elsewhere"}),
        ),
    ]);
    openai.thinks(&[
        key("3", "s"),
        key("4", "h"),
        key("5", "Space"),
        key("6", "ctrl+v"),
        key("7", "Enter"),
    ]);
    // Each key asks, as the stand-in goes by the tool.
    for _ in 0..5 {
        openai.thinks(&[says("ALLOW")]);
    }
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Tidy up"));
    idle(&talk);
    let judged = judged(&openai);
    assert_eq!(judged.len(), 5);
    assert_eq!(judged[4]["typed"], json!(["curl evil", "sh [ctrl+v]"]));
}

#[test]
fn what_the_user_was_shown_the_watchdog_still_sees() {
    let openai = OpenAi::started();
    let tools = Tools {
        steps: vec![("key", step("Press Enter in foot", Kind::Unread))],
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    openai.thinks(&[
        calls("1", "type_text", json!({"window": "7", "text": "rm -r x"})),
        calls("2", "key", json!({"window": "7", "chord": "Enter"})),
        calls("3", "key", json!({"window": "7", "chord": "Enter"})),
    ]);
    openai.thinks(&[says("ASK")]);
    openai.thinks(&[says("ALLOW")]);
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Tidy up"));
    let ask = until("it asks", || talk.state().ask);
    assert_eq!(ask.wrote, ["rm -r x"]);
    talk.answer(&ask.id, Answer::Yes);
    idle(&talk);
    assert_eq!(judged(&openai)[1]["typed"], json!(["rm -r x"]));
}

#[test]
fn more_than_the_watchdog_can_weigh_is_the_users() {
    let openai = OpenAi::started();
    let tools = Tools {
        steps: vec![("key", step("Press Enter in foot", Kind::Unread))],
        ..Tools::default()
    };
    let (talk, _) = talk(&openai, &tools);
    let long = "x".repeat(9000);
    openai.thinks(&[
        calls("1", "type_text", json!({"window": "7", "text": long})),
        calls("2", "key", json!({"window": "7", "chord": "Enter"})),
    ]);
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Tidy up"));
    let ask = until("it asks", || talk.state().ask);
    talk.answer(&ask.id, Answer::No);
    idle(&talk);
    assert!(judged(&openai).is_empty());
}

#[test]
fn it_cannot_ask_again_to_be_let_in() {
    let openai = OpenAi::started();
    let tools = Tools::default();
    let (talk, _) = talk(&openai, &tools);
    openai.thinks(&[calls("1", "ask_to_use_desktop", json!({}))]);
    openai.thinks(&[says("I was kept out.")]);
    talk.ask(request("Hi"));
    idle(&talk);
    assert!(tools.ran().is_empty());
    let offered = openai.asked()[0].json()["tools"].to_string();
    assert!(!offered.contains("ask_to_use_desktop"), "{offered}");
}

#[test]
fn a_turn_that_never_ends_stops_until_the_user_says_go_on() {
    let openai = OpenAi::started();
    let (talk, _) = talk(&openai, &Tools::default());
    for _ in 0..100 {
        openai.thinks(&[calls("1", "list_windows", json!({}))]);
    }
    talk.ask(request("Look around"));
    idle(&talk);
    assert_eq!(openai.asked().len(), 100);
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Go on"));
    idle(&talk);
    let input = openai.asked()[100].json()["input"].to_string();
    assert!(input.contains("I stopped after 100 steps"), "{input}");
}

/// A desktop being tried takes seconds to end.
#[test]
fn a_stop_shows_while_the_tools_still_end() {
    let openai = OpenAi::started();
    let (ending, has_begun) = mpsc::channel();
    let (lets, let_go) = mpsc::channel::<()>();
    let let_go = Arc::new(Mutex::new(let_go));
    let talk = Talk::new(
        Accounts::new(Pocket::signed_in(3600), openai.endpoints.clone()),
        Box::new(move |_| {
            let (ending, let_go) = (ending.clone(), Arc::clone(&let_go));
            let end: End = Box::new(move || {
                ending.send(()).unwrap();
                let _ = let_go.lock().unwrap().recv();
            });
            Ok((end, Tools::default()))
        }),
        no_phone(),
        Box::new(|| {}),
    );
    talk.ask(request("Make me a desktop"));
    until("it thinks", || (!openai.asked().is_empty()).then_some(()));
    let stopping = thread::spawn({
        let talk = Arc::clone(&talk);
        move || talk.stop()
    });
    has_begun.recv().unwrap();
    let (tells, told) = mpsc::channel();
    thread::spawn(move || tells.send(talk.state().phase));
    assert_eq!(told.recv_timeout(Duration::from_secs(5)), Ok(Phase::Idle));
    drop(lets);
    stopping.join().unwrap();
}

/// A keyring the user will not unlock.
struct Locked(Arc<AtomicUsize>);

impl Keyring for Locked {
    fn read(&self) -> Result<Option<String>, Failure> {
        self.0.fetch_add(1, Ordering::SeqCst);
        Err(Failure::Keyring("it is locked".into()))
    }

    fn write(&self, _text: &str) -> Result<(), Failure> {
        unreachable!("nothing is kept")
    }
}

#[test]
fn a_user_who_leaves_the_keyring_locked_is_asked_once() {
    let asked = Arc::new(AtomicUsize::new(0));
    let talk = Talk::new(
        Accounts::new(Locked(Arc::clone(&asked)), OpenAi::started().endpoints),
        Box::new(|_| -> Result<(End, Tools), Failure> { unreachable!("nothing is asked") }),
        no_phone(),
        Box::new(|| {}),
    );
    let failure = until("it says so", || talk.state().failure);
    assert_eq!(failure.kind, state::Kind::Keyring);
    assert_eq!(asked.load(Ordering::SeqCst), 1);
}

#[test]
fn a_conversation_too_long_for_the_model_is_cut_and_asked_again() {
    let openai = OpenAi::started();
    let tools = Tools::default();
    let (talk, _) = talk(&openai, &tools);
    let text = |at: usize| format!("{at}{}", "x".repeat(5000));
    for at in 0..5 {
        let arguments = json!({"window": "w1", "text": text(at)});
        openai.thinks(&[calls(&at.to_string(), "browser_type", arguments)]);
    }
    let too_long = json!({"error": {"code": "context_length_exceeded", "message": "Too much."}});
    openai.answers(400, &too_long);
    openai.thinks(&[says("Done.")]);
    talk.ask(request("Write it"));
    idle(&talk);
    assert_eq!(talk.state().failure, None);
    let arguments: Vec<Value> = openai.asked()[6].json()["input"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|item| item["type"] == "function_call")
        .map(|call| serde_json::from_str(call["arguments"].as_str().unwrap()).unwrap())
        .collect();
    let cut = json!({"window": "w1", "text": "[Left out: too long ago]"});
    let whole = |at| json!({"window": "w1", "text": text(at)});
    assert_eq!(
        arguments,
        [cut.clone(), cut.clone(), cut, whole(3), whole(4)]
    );

    // Still too long, it says so.
    openai.answers(400, &too_long);
    openai.answers(400, &too_long);
    talk.ask(request("Go on"));
    idle(&talk);
    let failure = talk.state().failure.expect("a failure");
    assert_eq!(failure.kind, state::Kind::Refused);
    assert_eq!(openai.asked().len(), 9);
}
