//! Tests for the shortcuts Settings lists: what each does, and whose it is.

use domicile_control::desk_keys::{AppKey, DeskKeys, ShellKey};
use domicile_launch::desk_keys::desk_keys;
use domicile_protocol::{GlobalShortcut, ShellBinding, ShellCommandHelp};

/// What the list says `action` does.
fn described(action: &str) -> Option<String> {
    let commands = [
        ("workspace <name>", "Go to a workspace."),
        ("workspace next|prev", "Go to the next workspace."),
        ("fullscreen toggle [global]", "Fill the screen."),
        ("resize grow left|right", "Grow the window."),
    ]
    .map(|(usage, description)| ShellCommandHelp {
        usage: usage.to_string(),
        description: description.to_string(),
        window: false,
        agent: false,
    });
    let DeskKeys { shell, .. } = desk_keys(
        vec![ShellBinding {
            mode: "default".to_string(),
            chord: "Meta+x".to_string(),
            action: action.to_string(),
        }],
        &commands,
        vec![],
        &[],
    );
    shell[0].description.clone()
}

#[test]
fn a_shell_command_is_described_by_the_usage_closest_to_it() {
    for (action, description) in [
        ("send-shell workspace mail", Some("Go to a workspace.")),
        (
            "send-shell workspace next",
            Some("Go to the next workspace."),
        ),
        ("send-shell fullscreen toggle", Some("Fill the screen.")),
        (
            "send-shell fullscreen toggle global",
            Some("Fill the screen."),
        ),
        // Held, it is what the press does.
        (
            "hold send-shell resize grow left / send-shell resize stop",
            Some("Grow the window."),
        ),
        // The start of a command is not the command.
        ("send-shell fullscreen", None),
        ("send-shell unheard-of", None),
        ("exec foot", None),
        ("mode resize", None),
    ] {
        assert_eq!(described(action).as_deref(), description, "{action}");
    }
}

#[test]
fn every_mode_is_listed_and_an_app_goes_by_its_desktop_entry() {
    let scratch = tempfile::tempdir().expect("a directory");
    std::fs::write(
        scratch.path().join("us.zoom.Zoom.desktop"),
        "[Desktop Entry]\nType=Application\nName=Zoom Workplace\nExec=zoom\n",
    )
    .expect("written");
    let binding = |mode: &str, chord: &str| ShellBinding {
        mode: mode.to_string(),
        chord: chord.to_string(),
        action: "exec foot".to_string(),
    };
    let listed = |mode: &str, chord: &str| ShellKey {
        mode: mode.to_string(),
        chord: chord.to_string(),
        action: "exec foot".to_string(),
        description: None,
    };

    assert_eq!(
        desk_keys(
            vec![binding("default", "Meta+Return"), binding("resize", "f")],
            &[],
            vec![GlobalShortcut {
                app_id: "us.zoom.Zoom".to_string(),
                description: "Mute".to_string(),
                chord: "Ctrl+Alt+m".to_string(),
            }],
            &[scratch.path().to_path_buf()],
        ),
        DeskKeys {
            shell: vec![listed("default", "Meta+Return"), listed("resize", "f")],
            apps: vec![AppKey {
                app: "Zoom Workplace".to_string(),
                description: "Mute".to_string(),
                chord: "Ctrl+Alt+m".to_string(),
            }],
        }
    );
}
