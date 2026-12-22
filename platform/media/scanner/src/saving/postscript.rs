//! PostScript, for printers: each page a picture.

use std::io::Write;
use std::rc::Rc;

use super::bitmap::Bitmap;
use super::jpeg::{self, BadJpeg, Packing, Pixels};
use super::pack::{differences, samples, Shades};
use super::How;
use crate::picture::Picture;
use crate::wire::{Compression, Shrink};

/// A page ready to go in a PostScript file.
pub struct Sheet {
    /// In points.
    width: f64,
    height: f64,
    /// What draws the picture, up to its samples.
    drawing: String,
    /// The samples in ASCII, as PostScript travels best.
    samples: String,
}

/// Makes a page ready.
pub fn sheet(page: &Picture, dpi: f64, how: &How) -> Result<Sheet, BadJpeg> {
    let (width, height) = (page.width(), page.height());
    let channels = if page.is_gray() { 1 } else { 3 };
    let shades = Shades::of(how.compression);
    let (bits, filter, bytes) = if page.is_black_and_white() {
        let row = width as usize;
        let samples = page.samples();
        let bitmap = Bitmap::new(row, height as usize, |x, y| samples[y * row + x] == 0);
        let (filter, bytes) = match how.compression {
            // PostScript has no JBIG2.
            Compression::Automatic | Compression::Jbig2 | Compression::Fax => (
                format!("<</K -1 /Columns {width} /Rows {height}>> /CCITTFaxDecode filter"),
                bitmap.as_fax(),
            ),
            Compression::None | Compression::Zip | Compression::Lzw => {
                (name(shades).to_owned(), shades.packed(bitmap.white_set()))
            }
        };
        (1, filter, bytes)
    } else {
        match how.shrink {
            Shrink::Balanced | Shrink::Smallest | Shrink::Off => {
                let quality = if how.shrink == Shrink::Smallest {
                    (f64::from(how.quality) * 0.6).round() as u8
                } else {
                    how.quality
                };
                let bytes = jpeg::packed(
                    &Pixels {
                        width: width as usize,
                        height: height as usize,
                        gray: page.is_gray(),
                        bytes: &page.bytes(),
                    },
                    &Packing {
                        quality,
                        soft_color: how.shrink != Shrink::Off,
                        dpi,
                        profile: None,
                    },
                )?;
                (8, "/DCTDecode filter".to_owned(), bytes)
            }
            Shrink::Lossless => match shades {
                Shades::Plain => (8, String::new(), samples(page, false)),
                Shades::Zip | Shades::Lzw => (
                    8,
                    format!(
                        "<</Predictor 2 /Colors {channels} /BitsPerComponent 8 /Columns {width}>> {}",
                        name(shades)
                    ),
                    shades.packed(differences(page, false)),
                ),
            },
        }
    };
    let point = 72.0 / dpi;
    let (across, down) = (f64::from(width) * point, f64::from(height) * point);
    let (space, decode) = if channels == 1 {
        ("/DeviceGray", "[0 1]")
    } else {
        ("/DeviceRGB", "[0 1 0 1 0 1]")
    };
    Ok(Sheet {
        width: across,
        height: down,
        drawing: format!(
            "{across:.3} {down:.3} scale\n{space} setcolorspace\n\
             <</ImageType 1 /Width {width} /Height {height} /BitsPerComponent {bits} \
             /Decode {decode} /ImageMatrix [{width} 0 0 -{height} 0 {height}] \
             /DataSource currentfile /ASCII85Decode filter {filter}>> image\n"
        ),
        samples: ascii85(&bytes),
    })
}

impl Sheet {
    pub fn bytes(&self) -> usize {
        self.drawing.len() + self.samples.len() + 150
    }
}

/// Writes a PostScript file of `pages` called `title`.
pub fn write(mut output: impl Write, pages: &[Rc<Sheet>], title: &str) -> std::io::Result<()> {
    // A comment ends with its line, and is ASCII.
    let title: String = title
        .chars()
        .map(|c| {
            if c.is_ascii_graphic() || c == ' ' {
                c
            } else {
                '?'
            }
        })
        .collect();
    write!(
        output,
        "%!PS-Adobe-3.0\n%%Creator: Domicile Scanner\n%%Title: {title}\n%%LanguageLevel: 3\n\
         %%Pages: {}\n%%EndComments\n",
        pages.len()
    )?;
    for (index, sheet) in pages.iter().enumerate() {
        let number = index + 1;
        write!(
            output,
            "%%Page: {number} {number}\n<</PageSize [{:.3} {:.3}]>> setpagedevice\ngsave\n{}{}\
             grestore\nshowpage\n",
            sheet.width, sheet.height, sheet.drawing, sheet.samples
        )?;
    }
    output.write_all(b"%%EOF\n")?;
    output.flush()
}

fn name(shades: Shades) -> &'static str {
    match shades {
        Shades::Plain => "",
        Shades::Zip => "/FlateDecode filter",
        Shades::Lzw => "/LZWDecode filter",
    }
}

/// Four bytes to five letters, in lines a printer can take.
fn ascii85(bytes: &[u8]) -> String {
    let mut letters = Vec::with_capacity(bytes.len() * 5 / 4 + 8);
    for chunk in bytes.chunks(4) {
        let mut word = [0; 4];
        word[..chunk.len()].copy_from_slice(chunk);
        let mut value = u32::from_be_bytes(word);
        if value == 0 && chunk.len() == 4 {
            letters.push(b'z');
        } else {
            let mut five = [0; 5];
            for letter in five.iter_mut().rev() {
                *letter = b'!' + u8::try_from(value % 85).expect("under 85");
                value /= 85;
            }
            letters.extend(&five[..=chunk.len()]);
        }
    }
    let mut lines = String::with_capacity(letters.len() * 73 / 72 + 4);
    for line in letters.chunks(72) {
        // A line may not look like a comment for the print system.
        if line.starts_with(b"%") {
            lines.push(' ');
        }
        lines.push_str(std::str::from_utf8(line).expect("they are ASCII"));
        lines.push('\n');
    }
    lines.push_str("~>\n");
    lines
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bytes_are_letters() {
        assert_eq!(ascii85(b"Man sure."), "9jqo^F*2M7/c\n~>\n");
        assert_eq!(ascii85(&[0; 4]), "z\n~>\n");
    }
}
