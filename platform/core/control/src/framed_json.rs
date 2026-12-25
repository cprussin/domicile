//! The messages an app and a program it spawned exchange over the program's
//! stdin and stdout: a 32-bit length in native byte order, then that many
//! bytes of UTF-8 JSON.

use std::io::{Error, ErrorKind, Read, Write};

use serde_json::Value;

/// The largest message read or written: what a folder of a million files takes
/// to list.
const MOST_A_MESSAGE_HOLDS: u32 = 256 * 1024 * 1024;

/// Reads one message, or `None` once the app closes the input.
pub fn read_message(input: &mut impl Read) -> std::io::Result<Option<Value>> {
    read_body(input)?
        .map(|body| {
            serde_json::from_slice(&body).map_err(|why| Error::new(ErrorKind::InvalidData, why))
        })
        .transpose()
}

/// Reads the JSON of one message as it was sent, or `None` once the app closes
/// the input. JSON that can't be read leaves the next message as it is.
pub fn read_body(input: &mut impl Read) -> std::io::Result<Option<Vec<u8>>> {
    let mut length = [0_u8; 4];
    match input.read_exact(&mut length) {
        Err(why) if why.kind() == ErrorKind::UnexpectedEof => return Ok(None),
        other => other?,
    }
    let length = u32::from_ne_bytes(length);
    if length > MOST_A_MESSAGE_HOLDS {
        return Err(Error::new(
            ErrorKind::InvalidData,
            format!("a {length}-byte message is larger than any an app sends"),
        ));
    }
    let mut body = vec![0_u8; length as usize];
    input.read_exact(&mut body)?;
    Ok(Some(body))
}

/// Writes one message and flushes it.
pub fn write_message(output: &mut impl Write, message: &Value) -> std::io::Result<()> {
    let body = serde_json::to_vec(message).map_err(Error::other)?;
    if body.len() > MOST_A_MESSAGE_HOLDS as usize {
        return Err(Error::new(
            ErrorKind::InvalidData,
            format!("a {}-byte reply is larger than an app takes", body.len()),
        ));
    }
    let length = u32::try_from(body.len()).expect("checked against MOST_A_MESSAGE_HOLDS");
    output.write_all(&length.to_ne_bytes())?;
    output.write_all(&body)?;
    output.flush()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_message_is_its_length_then_its_json() {
        let mut sent = Vec::new();
        write_message(&mut sent, &json!({"type": "changed"})).expect("a Vec takes any write");

        let mut expected = 18_u32.to_ne_bytes().to_vec();
        expected.extend_from_slice(b"{\"type\":\"changed\"}");
        assert_eq!(sent, expected);
    }

    #[test]
    fn a_message_reads_back_and_the_end_of_input_is_no_message() {
        let mut framed = Vec::new();
        write_message(&mut framed, &json!({"id": 1, "type": "read"}))
            .expect("a Vec takes any write");
        let mut reader = framed.as_slice();

        assert_eq!(
            read_message(&mut reader).expect("a whole message"),
            Some(json!({"id": 1, "type": "read"}))
        );
        // The app closes stdin when it is done.
        assert_eq!(read_message(&mut reader).expect("a clean end"), None);
    }
}
