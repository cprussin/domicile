//! PDFs: each page a picture, or its text over a softer picture, with the
//! words under it for searching and copying.

use std::fmt::Write as _;
use std::io::Write;
use std::rc::Rc;

use super::bitmap::Bitmap;
use super::color::profile;
use super::direction::{runs, Run};
use super::jpeg::{self, BadJpeg, Packing, Pixels};
use super::layers::{taken_apart, Ink, Small};
use super::moment::Moment;
use super::objects::{hex, Id, Objects};
use super::pack::{differences, zipped, Shades};
use super::text::{Text, Word};
use super::unseen_font::{truetype, ADVANCE};
use super::How;
use crate::picture::Picture;
use crate::wire::{Compression, Making, Paper, Shrink};

/// A page ready to go in a PDF.
pub struct Sheet {
    /// In pixels.
    width: f64,
    height: f64,
    dpi: f64,
    /// Laid over each other in turn.
    images: Vec<Image>,
}

/// A picture on a page.
struct Image {
    /// The entries of its dictionary but its length, colors and mask.
    entries: String,
    colors: Colors,
    bytes: Vec<u8>,
    /// Its size on the page, in the page's pixels, from its top left corner.
    covers: (usize, usize),
}

enum Colors {
    Gray,
    Rgb,
    /// Black or see-through, and black is this color.
    Stencil([u8; 3]),
    /// Decides where the next image shows.
    Mask,
}

/// Makes a page ready.
pub fn sheet(page: &Picture, dpi: f64, how: &How) -> Result<Sheet, BadJpeg> {
    let covers = (page.width() as usize, page.height() as usize);
    let images = if page.is_black_and_white() {
        let samples = page.samples();
        let bitmap = Bitmap::new(covers.0, covers.1, |x, y| samples[y * covers.0 + x] == 0);
        vec![bilevel(&bitmap, how, Colors::Gray)]
    } else {
        match how.shrink {
            Shrink::Balanced => small(page, dpi, how, f64::from(how.quality) * 0.7, 150.0)?,
            Shrink::Smallest => small(page, dpi, how, f64::from(how.quality) * 0.45, 100.0)?,
            Shrink::Off => vec![photo(page, dpi, how.quality, false)?],
            Shrink::Lossless => vec![lossless(page, how)],
        }
    };
    Ok(Sheet {
        width: covers.0 as f64,
        height: covers.1 as f64,
        dpi,
        images,
    })
}

impl Sheet {
    /// What it adds to a PDF.
    pub fn bytes(&self, text: &Text) -> usize {
        let images: usize = self
            .images
            .iter()
            .map(|image| image.bytes.len() + image.entries.len() + 80)
            .sum();
        // The page's own objects take about this much.
        images + zipped(self.content(text, Paper::Scan).1.as_bytes()).len() + 300
    }

    /// The page's size in points, and what draws it.
    fn content(&self, text: &Text, paper: Paper) -> ((f64, f64), String) {
        let point = 72.0 / self.dpi;
        let (width, height) = (self.width * point, self.height * point);
        let size = match paper {
            Paper::Scan => (width, height),
            Paper::Letter => sideways((612.0, 792.0), width > height),
            Paper::A4 => sideways((595.276, 841.89), width > height),
        };
        // A page smaller than the paper keeps its size.
        let scale = (size.0 / width).min(size.1 / height).min(1.0);
        let mut content = String::new();
        let mut say = |line: std::fmt::Arguments<'_>| {
            content.write_fmt(line).expect("a String takes it");
            content.push('\n');
        };
        say(format_args!(
            "q {} 0 0 {0} {} {} cm 0 0 {} {} re W n",
            number(scale),
            number((size.0 - width * scale) / 2.0),
            number((size.1 - height * scale) / 2.0),
            number(width),
            number(height),
        ));
        for (index, image) in self.images.iter().enumerate() {
            let [across, down] = [image.covers.0, image.covers.1].map(|side| side as f64 * point);
            let ink = match image.colors {
                Colors::Stencil(color) => {
                    let [red, green, blue] = color.map(|value| number(f64::from(value) / 255.0));
                    format!("{red} {green} {blue} rg ")
                }
                Colors::Gray | Colors::Rgb | Colors::Mask => String::new(),
            };
            if !matches!(image.colors, Colors::Mask) {
                say(format_args!(
                    "q {ink}{} 0 0 {} 0 {} cm /I{index} Do Q",
                    number(across),
                    number(down),
                    number(height - down),
                ));
            }
        }
        if !text.lines.is_empty() {
            say(format_args!("BT 3 Tr"));
            for line in &text.lines {
                // Its box is what programs select, so its height is the
                // font's size.
                let size = (line.height * point).max(1.0);
                say(format_args!("/F {} Tf", number(size)));
                let bottom = height - (line.top + line.height) * point;
                let words: Vec<Placed> = line.words.iter().flat_map(placed).collect();
                // Readers tell words apart by the gaps in a line with letters
                // that run leftward, and join some if it has spaces.
                let is_spaced = words.iter().all(|placed| !placed.run.leftward);
                for Placed { run, start, wide } in words {
                    let mut bytes: Vec<u8> = run
                        .text
                        .encode_utf16()
                        .flat_map(|letter| letter.to_be_bytes())
                        .collect();
                    if is_spaced {
                        // So words stay apart when copied.
                        bytes.extend([0, 0x20]);
                    }
                    let natural = size * f64::from(ADVANCE) / 1000.0;
                    // Letters that run leftward are mirrored, which does not
                    // show, so readers take them in this order.
                    say(format_args!(
                        "{} Tz {} 0 0 1 {} {} Tm {} Tj",
                        number((wide * point / natural * 100.0).max(1.0)),
                        if run.leftward { -1 } else { 1 },
                        number(start * point),
                        number(bottom),
                        hex(&bytes),
                    ));
                }
            }
            say(format_args!("ET"));
        }
        say(format_args!("Q"));
        (size, content)
    }
}

/// Letters where they go on a page, in its pixels.
struct Placed {
    run: Run,
    /// The edge they start from: the right one if they run leftward.
    start: f64,
    /// Each letter's width.
    wide: f64,
}

/// Where the letters of `word` go, in reading order.
fn placed(word: &Word) -> Vec<Placed> {
    let runs = runs(&word.text);
    let wide = word.width / word.text.encode_utf16().count() as f64;
    // Runs follow each other leftward: a word has several only in a script
    // that does.
    let mut right = word.left + word.width;
    let mut placed = Vec::with_capacity(runs.len());
    for run in runs {
        let left = right - run.text.encode_utf16().count() as f64 * wide;
        placed.push(Placed {
            start: if run.leftward { right } else { left },
            run,
            wide,
        });
        right = left;
    }
    placed
}

/// Writes a PDF of `pages` called `title`.
pub fn write(
    output: impl Write,
    pages: &[(Rc<Sheet>, Rc<Text>)],
    title: &str,
    making: &Making,
) -> std::io::Result<()> {
    // An archive opens without a password, so a locked PDF isn't one.
    let archive = making.archive && making.password.is_empty();
    let mut objects = Objects::new(output, &making.password)?;
    let now = Moment::now();
    let colors = if making.embed_profile || archive {
        let bytes = profile(making.color_space, false);
        Some(objects.add_stream("/N 3/Filter/FlateDecode", &zipped(&bytes))?)
    } else {
        None
    };
    let font = if pages.iter().any(|(_, text)| !text.lines.is_empty()) {
        Some(add_font(&mut objects)?)
    } else {
        None
    };
    let tree = objects.reserve();
    let mut kids = String::new();
    for (sheet, text) in pages {
        let page = add_page(&mut objects, sheet, text, making.paper, tree, colors, font)?;
        write!(kids, "{page} ").expect("a String takes it");
    }
    objects.put(
        tree,
        &format!(
            "<</Type/Pages/Count {}/Kids[{}]>>",
            pages.len(),
            kids.trim_end()
        ),
    )?;

    let metadata = objects.add_stream(
        "/Type/Metadata/Subtype/XML",
        xmp(title, &making.author, &now, archive).as_bytes(),
    )?;
    let mut entries = format!(
        "/Type/Catalog/Pages {tree}/Metadata {metadata}/ViewerPreferences<</DisplayDocTitle true>>"
    );
    if let Some(colors) = colors.filter(|_| archive) {
        let name = objects.text(making.color_space.name())?;
        write!(
            entries,
            "/OutputIntents[<</Type/OutputIntent/S/GTS_PDFA1/OutputConditionIdentifier {name}\
             /Info {name}/DestOutputProfile {colors}>>]"
        )
        .expect("a String takes it");
    }
    let catalog = objects.add(&format!("<<{entries}>>"))?;

    let mut information = format!(
        "/Title {}/Producer {}",
        objects.text(title)?,
        objects.text(PRODUCER)?
    );
    if !making.author.is_empty() {
        write!(information, "/Author {}", objects.text(&making.author)?)
            .expect("a String takes it");
    }
    let made = objects.text(&now.as_pdf())?;
    write!(information, "/CreationDate {made}/ModDate {made}").expect("a String takes it");
    let information = objects.add(&format!("<<{information}>>"))?;
    objects.finish(catalog, information)
}

const PRODUCER: &str = "Domicile Scanner";

/// A page as small as it can be and still look right: in layers if that is
/// smaller, or one picture.
fn small(
    page: &Picture,
    dpi: f64,
    how: &How,
    background_quality: f64,
    background_dpi: f64,
) -> Result<Vec<Image>, BadJpeg> {
    let whole = photo(page, dpi, how.quality, true)?;
    match taken_apart(page, dpi, background_dpi) {
        None => Ok(vec![whole]),
        Some(layers) => {
            let quality = background_quality.round() as u8;
            let gray = page.is_gray();
            let mut images = vec![soft(&layers.background, gray, quality, dpi)?];
            match &layers.ink {
                Ink::One(color) => {
                    images.push(bilevel(&layers.text, how, Colors::Stencil(*color)));
                }
                Ink::Many(colors) => {
                    // A mask is stretched over the same place as its picture,
                    // which can go past the page's edges.
                    let text = layers
                        .text
                        .padded(colors.width * colors.shrunk, colors.height * colors.shrunk);
                    images.push(bilevel(&text, how, Colors::Mask));
                    images.push(soft(colors, gray, how.quality, dpi)?);
                }
            }
            let together: usize = images.iter().map(|image| image.bytes.len()).sum();
            Ok(if together < whole.bytes.len() {
                images
            } else {
                vec![whole]
            })
        }
    }
}

/// The whole page as a JPEG.
fn photo(page: &Picture, dpi: f64, quality: u8, soft_color: bool) -> Result<Image, BadJpeg> {
    let (width, height) = (page.width() as usize, page.height() as usize);
    image_of_jpeg(
        &Pixels {
            width,
            height,
            gray: page.is_gray(),
            bytes: &page.bytes(),
        },
        &Packing {
            quality,
            soft_color,
            dpi,
            profile: None,
        },
        (width, height),
    )
}

/// A small picture stretched over the page.
fn soft(small: &Small, gray: bool, quality: u8, dpi: f64) -> Result<Image, BadJpeg> {
    let bytes: Vec<u8> = if gray {
        small.pixels.iter().map(|[value, _, _]| *value).collect()
    } else {
        small.pixels.iter().flatten().copied().collect()
    };
    image_of_jpeg(
        &Pixels {
            width: small.width,
            height: small.height,
            gray,
            bytes: &bytes,
        },
        &Packing {
            quality,
            soft_color: true,
            dpi: dpi / small.shrunk as f64,
            profile: None,
        },
        (small.width * small.shrunk, small.height * small.shrunk),
    )
}

fn image_of_jpeg(
    pixels: &Pixels<'_>,
    packing: &Packing<'_>,
    covers: (usize, usize),
) -> Result<Image, BadJpeg> {
    Ok(Image {
        entries: format!(
            "/Width {}/Height {}/BitsPerComponent 8/Filter/DCTDecode",
            pixels.width, pixels.height
        ),
        colors: if pixels.gray {
            Colors::Gray
        } else {
            Colors::Rgb
        },
        bytes: jpeg::packed(pixels, packing)?,
        covers,
    })
}

fn bilevel(bitmap: &Bitmap, how: &How, colors: Colors) -> Image {
    let Bitmap { width, height, .. } = bitmap;
    let (filter, bytes) = match how.compression {
        Compression::Automatic | Compression::Jbig2 => {
            ("/Filter/JBIG2Decode".to_owned(), bitmap.as_jbig2())
        }
        Compression::Fax => (
            format!("/Filter/CCITTFaxDecode/DecodeParms<</K -1/Columns {width}/Rows {height}>>"),
            bitmap.as_fax(),
        ),
        Compression::None | Compression::Zip | Compression::Lzw => {
            let shades = shades(how);
            (filter(shades).to_owned(), shades.packed(bitmap.white_set()))
        }
    };
    let mask = match colors {
        Colors::Stencil(_) | Colors::Mask => "/ImageMask true",
        Colors::Gray | Colors::Rgb => "",
    };
    Image {
        entries: format!("/Width {width}/Height {height}/BitsPerComponent 1{mask}{filter}"),
        colors,
        bytes,
        covers: (*width, *height),
    }
}

/// Every pixel as it is.
fn lossless(page: &Picture, how: &How) -> Image {
    let shades = shades(how);
    let channels = if page.is_gray() { 1 } else { 3 };
    let bits = if how.deep { 16 } else { 8 };
    let (width, height) = (page.width(), page.height());
    let (bytes, parameters) = match shades {
        Shades::Plain => (super::pack::samples(page, how.deep), String::new()),
        Shades::Zip | Shades::Lzw => (
            differences(page, how.deep),
            format!(
                "/DecodeParms<</Predictor 2/Colors {channels}/BitsPerComponent {bits}\
                 /Columns {width}>>"
            ),
        ),
    };
    Image {
        entries: format!(
            "/Width {width}/Height {height}/BitsPerComponent {bits}{}{parameters}",
            filter(shades)
        ),
        colors: if page.is_gray() {
            Colors::Gray
        } else {
            Colors::Rgb
        },
        bytes: shades.packed(bytes),
        covers: (width as usize, height as usize),
    }
}

/// How samples are packed. An archive may not use LZW.
fn shades(how: &How) -> Shades {
    match Shades::of(how.compression) {
        Shades::Lzw if how.archive => Shades::Zip,
        shades => shades,
    }
}

fn filter(shades: Shades) -> &'static str {
    match shades {
        Shades::Plain => "",
        Shades::Zip => "/Filter/FlateDecode",
        Shades::Lzw => "/Filter/LZWDecode",
    }
}

fn add_page<W: Write>(
    objects: &mut Objects<W>,
    sheet: &Sheet,
    text: &Text,
    paper: Paper,
    tree: Id,
    colors: Option<Id>,
    font: Option<Id>,
) -> std::io::Result<Id> {
    let rgb = match colors {
        Some(colors) => format!("[/ICCBased {colors}]"),
        None => "/DeviceRGB".to_owned(),
    };
    let mut resources = String::new();
    let mut mask = None;
    for (index, image) in sheet.images.iter().enumerate() {
        let colors = match image.colors {
            Colors::Gray => "/ColorSpace/DeviceGray".to_owned(),
            Colors::Rgb => format!("/ColorSpace{rgb}"),
            Colors::Stencil(_) | Colors::Mask => String::new(),
        };
        let masked = match mask.take() {
            Some(mask) => format!("/Mask {mask}"),
            None => String::new(),
        };
        let id = objects.add_stream(
            &format!(
                "/Type/XObject/Subtype/Image{colors}{masked}{}",
                image.entries
            ),
            &image.bytes,
        )?;
        if matches!(image.colors, Colors::Mask) {
            mask = Some(id);
        } else {
            write!(resources, "/I{index} {id}").expect("a String takes it");
        }
    }
    let mut resources = format!("/XObject<<{resources}>>");
    if let Some(font) = font {
        write!(resources, "/Font<</F {font}>>").expect("a String takes it");
    }
    if colors.is_some() {
        write!(resources, "/ColorSpace<</DefaultRGB {rgb}>>").expect("a String takes it");
    }
    let (size, content) = sheet.content(text, paper);
    let content = objects.add_stream("/Filter/FlateDecode", &zipped(content.as_bytes()))?;
    objects.add(&format!(
        "<</Type/Page/Parent {tree}/MediaBox[0 0 {} {}]/Resources<<{resources}>>/Contents {content}>>",
        number(size.0),
        number(size.1),
    ))
}

/// The font of the unseen text. A character's code is its UTF-16.
fn add_font<W: Write>(objects: &mut Objects<W>) -> std::io::Result<Id> {
    let font = truetype();
    let file = objects.add_stream(
        &format!("/Filter/FlateDecode/Length1 {}", font.len()),
        &zipped(&font),
    )?;
    let descriptor = objects.add(&format!(
        "<</Type/FontDescriptor/FontName/{FONT}/Flags 4/FontBBox[0 0 {ADVANCE} 1000]\
         /ItalicAngle 0/Ascent 1000/Descent 0/CapHeight 1000/StemV 80/FontFile2 {file}>>"
    ))?;
    // Every character is the font's second glyph.
    let glyphs = objects.add_stream("/Filter/FlateDecode", &zipped(&[0, 1].repeat(1 << 16)))?;
    let letters = objects.add(&format!(
        "<</Type/Font/Subtype/CIDFontType2/BaseFont/{FONT}/CIDToGIDMap {glyphs}/DW {ADVANCE}\
         /CIDSystemInfo<</Registry {}/Ordering {}/Supplement 0>>/FontDescriptor {descriptor}>>",
        objects.ascii("Adobe")?,
        objects.ascii("Identity")?,
    ))?;
    let meanings = objects.add_stream("/Filter/FlateDecode", &zipped(MEANINGS.as_bytes()))?;
    objects.add(&format!(
        "<</Type/Font/Subtype/Type0/BaseFont/{FONT}/Encoding/Identity-H\
         /DescendantFonts[{letters}]/ToUnicode {meanings}>>"
    ))
}

const FONT: &str = "Unseen";

/// That each code is the character of that number.
const MEANINGS: &str = "/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo <</Registry (Adobe) /Ordering (UCS) /Supplement 0>> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
1 beginbfrange
<0000> <FFFF> <0000>
endbfrange
endcmap
CMapName currentdict /CMap defineresource pop
end
end
";

/// The PDF's facts, as programs that look through many files read them.
fn xmp(title: &str, author: &str, now: &Moment, archive: bool) -> String {
    let title = escaped(title);
    let creator = if author.is_empty() {
        String::new()
    } else {
        format!(
            "<dc:creator><rdf:Seq><rdf:li>{}</rdf:li></rdf:Seq></dc:creator>",
            escaped(author)
        )
    };
    let archive = if archive {
        "<pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance>"
    } else {
        ""
    };
    let now = now.as_iso();
    format!(
        "<?xpacket begin=\"\u{feff}\" id=\"W5M0MpCehiHzreSzNTczkc9d\"?>
<x:xmpmeta xmlns:x=\"adobe:ns:meta/\"><rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\">\
<rdf:Description rdf:about=\"\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" \
xmlns:xmp=\"http://ns.adobe.com/xap/1.0/\" xmlns:pdf=\"http://ns.adobe.com/pdf/1.3/\" \
xmlns:pdfaid=\"http://www.aiim.org/pdfa/ns/id/\">\
<dc:format>application/pdf</dc:format>\
<dc:title><rdf:Alt><rdf:li xml:lang=\"x-default\">{title}</rdf:li></rdf:Alt></dc:title>{creator}\
<xmp:CreateDate>{now}</xmp:CreateDate><xmp:ModifyDate>{now}</xmp:ModifyDate>\
<pdf:Producer>{PRODUCER}</pdf:Producer>{archive}\
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end=\"w\"?>"
    )
}

fn escaped(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn sideways((width, height): (f64, f64), wide: bool) -> (f64, f64) {
    if wide {
        (height, width)
    } else {
        (width, height)
    }
}

/// A number as PDF writes one, with no more digits than show.
fn number(value: f64) -> String {
    let text = format!("{value:.4}");
    let text = text.trim_end_matches('0').trim_end_matches('.');
    if text == "-0" {
        "0".to_owned()
    } else {
        text.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::saving::tests::{how, making};
    use crate::saving::text::Line;
    use crate::wire::Format;

    fn made(page: &Picture, text: Text, how: &How, making: &Making) -> Vec<u8> {
        let sheet = Rc::new(sheet(page, 300.0, how).expect("a page"));
        let mut pdf = Vec::new();
        write(&mut pdf, &[(sheet, Rc::new(text))], "Gas & bill", making).expect("a Vec takes it");
        pdf
    }

    fn has(pdf: &[u8], what: &str) -> bool {
        pdf.windows(what.len()).any(|part| part == what.as_bytes())
    }

    fn page() -> Picture {
        Picture::drawn_gray(600, 300, |x, _| if x % 50 < 4 { 0 } else { 255 })
    }

    #[test]
    fn every_object_is_where_the_table_says() {
        let pdf = made(&page(), Text::default(), &how(Format::Pdf), &making());
        let text = String::from_utf8_lossy(&pdf);
        let table: usize = text
            .rsplit("startxref\n")
            .next()
            .and_then(|end| end.lines().next())
            .and_then(|line| line.parse().ok())
            .expect("a PDF ends with its table's place");
        let entries = std::str::from_utf8(&pdf[table..]).expect("the table is ASCII");
        let starts: Vec<usize> = entries
            .lines()
            .skip(3)
            .take_while(|line| line.ends_with(" n "))
            .map(|line| line[..10].parse().expect("a number"))
            .collect();
        assert!(starts.len() > 5);
        for (index, start) in starts.iter().enumerate() {
            let object = format!("{} 0 obj", index + 1);
            assert!(pdf[*start..].starts_with(object.as_bytes()), "{object}");
        }
        assert!(has(&pdf, "/MediaBox[0 0 144 72]"));
        assert!(has(&pdf, "Gas &amp; bill"));
    }

    #[test]
    fn words_lie_unseen_over_their_picture() {
        let sheet = sheet(&page(), 300.0, &how(Format::Pdf)).expect("a page");
        let text = Text {
            lines: vec![Line {
                block: 1,
                top: 100.0,
                height: 50.0,
                words: vec![Word {
                    left: 25.0,
                    width: 100.0,
                    text: "Hi".to_owned(),
                    sure: 96.0,
                }],
            }],
        };
        let (size, content) = sheet.content(&text, Paper::Scan);
        assert_eq!(size, (144.0, 72.0));
        assert_eq!(
            content,
            "q 1 0 0 1 0 0 cm 0 0 144 72 re W n
q 144 0 0 72 0 0 cm /I0 Do Q
BT 3 Tr
/F 12 Tf
200 Tz 1 0 0 1 6 36 Tm <004800690020> Tj
ET
Q
"
        );
    }

    fn word(left: f64, width: f64, text: &str) -> Word {
        Word {
            left,
            width,
            text: text.to_owned(),
            sure: 96.0,
        }
    }

    /// Where `words` go in a line, as the page's content says it.
    fn laid(words: Vec<Word>) -> Vec<String> {
        let text = Text {
            lines: vec![Line {
                block: 1,
                top: 100.0,
                height: 50.0,
                words,
            }],
        };
        let sheet = sheet(&page(), 300.0, &how(Format::Pdf)).expect("a page");
        let (_, content) = sheet.content(&text, Paper::Scan);
        content
            .lines()
            .filter(|line| line.contains(" Tm "))
            .map(str::to_owned)
            .collect()
    }

    #[test]
    fn right_to_left_words_run_from_their_right_edge_and_their_numbers_do_not() {
        assert_eq!(
            laid(vec![
                word(325.0, 100.0, "גז"),
                word(25.0, 200.0, "ב-20"),
                word(5.0, 10.0, "Hi"),
            ]),
            [
                "200 Tz -1 0 0 1 102 36 Tm <05d205d6> Tj",
                "200 Tz -1 0 0 1 54 36 Tm <05d1002d> Tj",
                "200 Tz 1 0 0 1 6 36 Tm <00320030> Tj",
                "20 Tz 1 0 0 1 1.2 36 Tm <00480069> Tj",
            ]
        );
    }

    #[test]
    fn a_mask_covers_as_much_as_the_colors_it_shows() {
        // Neither side is a whole number of the colors' pixels.
        let page = Picture::drawn(610, 605, |x, y| {
            match (x % 24 < 6 && y % 60 > 30, y < 300) {
                (false, _) => [240, 238, 230],
                (true, true) => [200, 20, 20],
                (true, false) => [10, 10, 10],
            }
        });
        let sheet = sheet(&page, 300.0, &how(Format::Pdf)).expect("a page");
        let [_, mask, colors] = sheet.images.as_slice() else {
            panic!("the page is not in layers");
        };
        assert!(matches!(mask.colors, Colors::Mask));
        assert_eq!(colors.covers, (615, 615));
        assert_eq!(mask.covers, colors.covers);
        assert!(
            mask.entries.starts_with("/Width 615/Height 615"),
            "{}",
            mask.entries
        );
    }

    #[test]
    fn a_page_is_centered_on_its_paper() {
        let sheet = sheet(&page(), 300.0, &how(Format::Pdf)).expect("a page");
        let (size, content) = sheet.content(&Text::default(), Paper::Letter);
        assert_eq!(size, (792.0, 612.0));
        assert!(content.starts_with("q 1 0 0 1 324 270 cm"), "{content}");
    }

    #[test]
    fn a_locked_pdf_shows_nothing_and_is_no_archive() {
        let mut making = making();
        making.archive = true;
        assert!(has(
            &made(&page(), Text::default(), &how(Format::Pdf), &making),
            "<pdfaid:part>2"
        ));
        making.password = "secret".to_owned();
        let locked = made(&page(), Text::default(), &how(Format::Pdf), &making);
        assert!(has(&locked, "/V 5/R 6"));
        assert!(!has(&locked, "pdfaid"));
        assert!(!has(&locked, "Gas"));
    }

    #[test]
    fn an_archive_has_no_lzw() {
        let mut how = How {
            compression: Compression::Lzw,
            ..how(Format::Pdf)
        };
        let making = making();
        assert!(has(&made(&page(), Text::default(), &how, &making), "LZW"));
        how.archive = true;
        assert!(!has(&made(&page(), Text::default(), &how, &making), "LZW"));
    }
}
