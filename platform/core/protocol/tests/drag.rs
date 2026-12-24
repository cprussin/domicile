use domicile_protocol::ChromeMessage;

#[test]
fn drags_round_trip() {
    for frame in [
        serde_json::json!({
            "type": "drag_contents",
            "items": [{ "mime_types": ["image/png"], "data": "aGk=" }]
        }),
        serde_json::json!({
            "type": "drag", "app_id": "chat", "phase": "motion", "x": 12.5, "y": 40.0
        }),
        serde_json::json!({ "type": "drag", "app_id": "chat", "phase": "leave" }),
        serde_json::json!({ "type": "drag", "app_id": "chat", "phase": "drop" }),
    ] {
        let message: ChromeMessage =
            serde_json::from_value(frame.clone()).expect("the drag wire format is recognized");
        assert_eq!(serde_json::to_value(message).unwrap(), frame);
    }
}
