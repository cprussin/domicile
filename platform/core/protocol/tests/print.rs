//! Wire shapes for the print dialog.
//!
//! Pinned as JSON because the SDK hard-codes them. See
//! `docs/PORTALS.md`.

use domicile_protocol::{
    ChromeMessage, ColorMode, HostMessage, Media, Orientation, PageRange, PortalAnswer, PortalKind,
    PrintDialog, PrintOptions, PrintPreview, PrintQuality, PrintedPage, Printer, Sides,
    SystemReply, SystemRequest,
};

fn options() -> PrintOptions {
    PrintOptions {
        media: Some("iso_a4_210x297mm".into()),
        copies: 2,
        sides: Some(Sides::TwoSidedLongEdge),
        color_mode: Some(ColorMode::Monochrome),
        orientation: Some(Orientation::ReverseLandscape),
        quality: Some(PrintQuality::High),
        pages: vec![PageRange { first: 1, last: 3 }],
    }
}

fn dialog() -> PrintDialog {
    PrintDialog {
        title: "Report".into(),
        accept_label: None,
        printers: vec![Printer {
            name: "office".into(),
            description: Some("Office laser".into()),
            media: vec![Media {
                name: "iso_a4_210x297mm".into(),
                label: "A4 (210 × 297 mm)".into(),
            }],
            sides: vec![Sides::OneSided, Sides::TwoSidedShortEdge],
            color_modes: vec![ColorMode::Color],
            orientations: vec![Orientation::Portrait, Orientation::ReversePortrait],
            qualities: vec![PrintQuality::Draft, PrintQuality::Normal],
            copies_max: 99,
            page_ranges: true,
            initial: options(),
        }],
        printer: Some("office".into()),
        home: "/home/me".into(),
        pdf: pdf(),
        preview: None,
    }
}

fn pdf() -> Printer {
    Printer {
        name: "pdf".into(),
        description: None,
        media: Vec::new(),
        sides: Vec::new(),
        color_modes: Vec::new(),
        orientations: vec![Orientation::Portrait],
        qualities: Vec::new(),
        copies_max: 1,
        page_ranges: true,
        initial: PrintOptions {
            media: None,
            copies: 1,
            sides: None,
            color_mode: None,
            orientation: None,
            quality: None,
            pages: Vec::new(),
        },
    }
}

#[test]
fn a_print_dialog_lists_each_printer_with_its_options() {
    let written = serde_json::to_string(&PortalKind::Print(dialog())).expect("it serializes");

    assert_eq!(
        written,
        concat!(
            r#"{"kind":"print","body":{"title":"Report","printers":[{"name":"office","#,
            r#""description":"Office laser","media":[{"name":"iso_a4_210x297mm","label":"A4 (210 × 297 mm)"}],"#,
            r#""sides":["one_sided","two_sided_short_edge"],"color_modes":["color"],"#,
            r#""orientations":["portrait","reverse_portrait"],"qualities":["draft","normal"],"#,
            r#""copies_max":99,"page_ranges":true,"initial":{"media":"iso_a4_210x297mm","#,
            r#""copies":2,"sides":"two_sided_long_edge","color_mode":"monochrome","#,
            r#""orientation":"reverse_landscape","quality":"high","pages":[{"first":1,"last":3}]}}],"#,
            r#""printer":"office","home":"/home/me","pdf":{"name":"pdf","media":[],"sides":[],"#,
            r#""color_modes":[],"orientations":["portrait"],"qualities":[],"copies_max":1,"#,
            r#""page_ranges":true,"initial":{"copies":1,"pages":[]}}}}"#
        )
    );
}

#[test]
fn a_print_answer_parses() {
    let line = concat!(
        r#"{"type":"answer_portal_request","id":4,"answer":{"kind":"print","printer":"office","#,
        r#""options":{"copies":1,"pages":[]}}}"#
    );

    assert_eq!(
        serde_json::from_str::<ChromeMessage>(line).expect("the SDK's own wire form"),
        ChromeMessage::AnswerPortalRequest {
            id: 4,
            answer: PortalAnswer::Print {
                printer: "office".into(),
                options: PrintOptions {
                    media: None,
                    copies: 1,
                    sides: None,
                    color_mode: None,
                    orientation: None,
                    quality: None,
                    pages: Vec::new(),
                },
            },
        }
    );
}

#[test]
fn a_print_dialog_takes_only_a_printer_it_offered() {
    let print = PortalKind::Print(dialog());
    let chose = |printer: &str| PortalAnswer::Print {
        printer: printer.into(),
        options: options(),
    };

    assert!(print.accepts(&chose("office")));
    assert!(!print.accepts(&chose("elsewhere")));
    assert!(!print.accepts(&PortalAnswer::Access));
    assert!(print.accepts(&PortalAnswer::Canceled));
    assert_eq!(chose("office").response(), 0);
}

#[test]
fn a_print_answer_with_no_copies_or_impossible_pages_is_not_taken() {
    let print = PortalKind::Print(dialog());
    let chose = |copies: u32, first: u32, last: u32| PortalAnswer::Print {
        printer: "office".into(),
        options: PrintOptions {
            copies,
            pages: vec![PageRange { first, last }],
            ..options()
        },
    };

    assert!(print.accepts(&chose(1, 2, 2)));
    assert!(!print.accepts(&chose(0, 1, 1)));
    assert!(!print.accepts(&chose(1, 0, 1)));
    assert!(!print.accepts(&chose(1, 3, 2)));
}

#[test]
fn a_save_to_pdf_answer_parses() {
    let line = concat!(
        r#"{"type":"answer_portal_request","id":4,"answer":{"kind":"save_to_pdf","#,
        r#""path":"/home/me/Report.pdf","options":{"copies":1,"pages":[]}}}"#
    );

    let answer = PortalAnswer::SaveToPdf {
        path: "/home/me/Report.pdf".into(),
        options: PrintOptions {
            pages: Vec::new(),
            ..pdf().initial
        },
    };
    assert_eq!(
        serde_json::from_str::<ChromeMessage>(line).expect("the SDK's own wire form"),
        ChromeMessage::AnswerPortalRequest {
            id: 4,
            answer: answer.clone(),
        }
    );
    assert_eq!(answer.response(), 0);
}

#[test]
fn a_print_dialog_saves_a_pdf_only_to_an_absolute_path_and_real_pages() {
    let print = PortalKind::Print(dialog());
    let save = |path: &str, first: u32| PortalAnswer::SaveToPdf {
        path: path.into(),
        options: PrintOptions {
            pages: vec![PageRange { first, last: 2 }],
            ..pdf().initial
        },
    };

    assert!(print.accepts(&save("/home/me/Report.pdf", 1)));
    assert!(!print.accepts(&save("Report.pdf", 1)));
    assert!(!print.accepts(&save("/home/me/Report.pdf", 3)));
}

#[test]
fn a_print_dialog_says_how_its_pages_can_be_seen() {
    let spelled = |preview| {
        let dialog = PrintDialog {
            preview: Some(preview),
            ..dialog()
        };
        serde_json::to_value(dialog).expect("it serializes")["preview"].clone()
    };

    assert_eq!(spelled(PrintPreview::Live), "live");
    assert_eq!(spelled(PrintPreview::Document), "document");
    assert_eq!(spelled(PrintPreview::Prepared), "prepared");
    assert_eq!(spelled(PrintPreview::Offered), "offered");
}

#[test]
fn a_preview_is_asked_for_only_where_it_is_offered() {
    let dialog = |preview| {
        PortalKind::Print(PrintDialog {
            preview,
            ..dialog()
        })
    };
    let on = |printer: Option<&str>| PortalAnswer::PreviewPrint {
        printer: printer.map(Into::into),
        options: options(),
    };
    let offered = dialog(Some(PrintPreview::Offered));

    assert!(offered.accepts(&on(Some("office"))));
    assert!(offered.accepts(&on(None)), "saving to a PDF");
    assert!(!offered.accepts(&on(Some("elsewhere"))));
    for preview in [
        None,
        Some(PrintPreview::Live),
        Some(PrintPreview::Document),
        Some(PrintPreview::Prepared),
    ] {
        assert!(!dialog(preview).accepts(&on(None)), "{preview:?}");
    }
    assert_eq!(on(None).response(), 0);
}

#[test]
fn a_print_dialogs_pages_are_drawn_then_fetched_one_by_one() {
    let sent = |line: &str| serde_json::from_str::<ChromeMessage>(line).expect("the SDK's form");
    let told = |id, reply| {
        serde_json::to_string(&HostMessage::SystemReply { id, reply }).expect("it serializes")
    };

    assert_eq!(
        sent(concat!(
            r#"{"type":"system_request","id":1,"request":{"call":"draw_print","dialog":4,"#,
            r#""options":{"copies":1,"pages":[]}}}"#
        )),
        ChromeMessage::SystemRequest {
            id: 1,
            request: SystemRequest::DrawPrint {
                dialog: 4,
                options: pdf().initial,
            },
        }
    );
    assert_eq!(
        told(
            1,
            SystemReply::PrintDrawn {
                document: 2,
                pages: vec![PrintedPage {
                    width: 1275,
                    height: 1650,
                }],
            }
        ),
        concat!(
            r#"{"type":"system_reply","id":1,"reply":{"kind":"print_drawn","document":2,"#,
            r#""pages":[{"width":1275,"height":1650}]}}"#
        )
    );
    assert_eq!(
        sent(
            r#"{"type":"system_request","id":2,"request":{"call":"print_page","dialog":4,"document":2,"page":1}}"#
        ),
        ChromeMessage::SystemRequest {
            id: 2,
            request: SystemRequest::PrintPage {
                dialog: 4,
                document: 2,
                page: 1,
            },
        }
    );
}
