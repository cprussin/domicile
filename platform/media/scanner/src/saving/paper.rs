//! Pages on the paper the user chose.

use crate::wire::Paper;

/// A page on its paper, in points.
#[derive(Debug, PartialEq)]
pub struct Fitted {
    pub size: (f64, f64),
    /// How much smaller than itself the page is drawn.
    pub scale: f64,
    /// Where its corner nearest the paper's own goes.
    pub corner: (f64, f64),
}

/// A page of `width` by `height` points in the middle of `paper`, which turns
/// with it. A page smaller than the paper keeps its size.
pub fn fitted((width, height): (f64, f64), paper: Paper) -> Fitted {
    let size = match paper {
        Paper::Scan => (width, height),
        Paper::Letter => sideways((612.0, 792.0), width > height),
        Paper::A4 => sideways((595.276, 841.89), width > height),
    };
    let scale = (size.0 / width).min(size.1 / height).min(1.0);
    Fitted {
        size,
        scale,
        corner: (
            (size.0 - width * scale) / 2.0,
            (size.1 - height * scale) / 2.0,
        ),
    }
}

fn sideways((width, height): (f64, f64), wide: bool) -> (f64, f64) {
    if wide {
        (height, width)
    } else {
        (width, height)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_larger_than_its_paper_is_shrunk_onto_it() {
        assert_eq!(
            fitted((1224.0, 792.0), Paper::Letter),
            Fitted {
                size: (792.0, 612.0),
                scale: 792.0 / 1224.0,
                corner: (0.0, (612.0 - 792.0 * (792.0 / 1224.0)) / 2.0),
            }
        );
    }
}
