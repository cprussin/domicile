//! Names for an item whose own is taken.

/// The most bytes a name can have.
const LONGEST: usize = 255;

/// The names an item called `name` can have, best first: its own, then
/// `photo (2).jpg`, `photo (3).jpg` and on, cut short to fit. A folder's name has no
/// ending.
pub fn names(name: &str, folder: bool) -> impl Iterator<Item = String> + '_ {
    let (stem, ending) = name.split_at(if folder { name.len() } else { stem_end(name) });
    std::iter::once(name.to_string()).chain((2_u64..).map(move |copy| {
        let rest = format!(" ({copy}){ending}");
        let room = LONGEST.saturating_sub(rest.len());
        format!("{}{rest}", &stem[..stem.floor_char_boundary(room)])
    }))
}

/// Where `name`'s stem ends. `.tar.gz` and the like are one ending, and a
/// leading dot starts none.
fn stem_end(name: &str) -> usize {
    match name.rfind('.') {
        None | Some(0) => name.len(),
        Some(dot) => match name[..dot].strip_suffix(".tar") {
            None | Some("") => dot,
            Some(stem) => stem.len(),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn second(name: &str, folder: bool) -> String {
        names(name, folder).nth(1).expect("there are always more")
    }

    #[test]
    fn a_long_name_is_cut_to_fit_the_number() {
        let long = second(&format!("{}.txt", "é".repeat(125)), false);
        assert_eq!(long, format!("{} (2).txt", "é".repeat(123)));
        assert!(long.len() <= LONGEST);
    }

    #[test]
    fn the_number_goes_before_a_files_ending() {
        assert_eq!(names("a.jpg", false).next(), Some("a.jpg".into()));
        assert_eq!(second("a.b.jpg", false), "a.b (2).jpg");
        assert_eq!(second("a.tar.gz", false), "a (2).tar.gz");
        assert_eq!(second(".tar.gz", false), ".tar (2).gz");
        assert_eq!(second("README", false), "README (2)");
        assert_eq!(second(".profile", false), ".profile (2)");
        assert_eq!(second("v1.5", true), "v1.5 (2)");
        assert_eq!(names("a", false).nth(2), Some("a (3)".into()));
    }
}
