//! Fewer colors: gray, and black and white.

use super::{brightness, sample, Picture};
use crate::wire::Dropout;

/// `picture` in gray. A color left out reads as white, so what is printed in
/// it goes: a red line is as bright as paper in red light.
pub fn gray(picture: Picture, leave_out: Dropout) -> Picture {
    if picture.channels == 1 {
        picture
    } else {
        Picture::made(picture.width, picture.height, 1, |y, row| {
            for (x, to) in row.iter_mut().enumerate() {
                let pixel = picture.pixel(x, y);
                *to = match leave_out {
                    Dropout::None => sample(brightness(pixel)),
                    Dropout::Red => pixel[0],
                    Dropout::Green => pixel[1],
                    Dropout::Blue => pixel[2],
                };
            }
        })
    }
}

/// A gray `picture` in black and white. What is darker than `black_below`
/// percent turns black, or with `dither` grays turn to dots.
pub fn black_and_white(picture: Picture, black_below: f32, dither: bool) -> Picture {
    let cutoff = black_below / 100.0;
    if dither {
        dithered(picture, cutoff)
    } else {
        picture.by_rows(|y, row| {
            for (x, to) in row.iter_mut().enumerate() {
                *to = black_or_white(brightness(picture.pixel(x, y)), cutoff);
            }
        })
    }
}

/// Whether nothing is on the page: at most one pixel in 2000 is much darker
/// than most.
pub fn is_blank(picture: &Picture) -> bool {
    let mut bins = [0_usize; 256];
    for pixel in picture.samples.chunks_exact(picture.channels) {
        bins[(brightness(pixel) * 255.0) as usize] += 1;
    }
    let pixels: usize = bins.iter().sum();
    let mut seen = 0;
    let paper = bins
        .iter()
        .position(|count| {
            seen += count;
            seen * 2 >= pixels
        })
        .unwrap_or(0);
    let ink: usize = bins[..paper.saturating_sub(40)].iter().sum();
    paper > 100 && ink * 2000 <= pixels
}

fn black_or_white(brightness: f32, cutoff: f32) -> u16 {
    if brightness < cutoff {
        0
    } else {
        u16::MAX
    }
}

/// Floyd and Steinberg's: each pixel's error goes to those after it, in
/// sixteenths.
fn dithered(mut picture: Picture, cutoff: f32) -> Picture {
    let width = picture.width;
    // With a pixel of room at each end.
    let mut errors = vec![0.0_f32; width + 2];
    for row in picture.samples.chunks_exact_mut(width.max(1)) {
        let mut below = vec![0.0_f32; width + 2];
        for (x, to) in row.iter_mut().enumerate() {
            let wanted = brightness(&[*to]) + errors[x + 1];
            *to = black_or_white(wanted, cutoff);
            let error = (wanted - brightness(&[*to])) / 16.0;
            errors[x + 2] += error * 7.0;
            below[x] += error * 3.0;
            below[x + 1] += error * 5.0;
            below[x + 2] += error;
        }
        errors = below;
    }
    picture
}

#[cfg(test)]
mod tests {
    use super::super::tests::{bytes, color, gray as gray_picture};
    use super::*;

    #[test]
    fn a_color_left_out_reads_as_paper() {
        let red_on_white = color(&[[[250, 60, 60], [250, 250, 250]]]);
        assert_eq!(bytes(&gray(red_on_white.clone(), Dropout::Red)), [250, 250]);
        assert_eq!(bytes(&gray(red_on_white, Dropout::None)), [117, 250]);
    }

    #[test]
    fn black_starts_at_the_cutoff() {
        let page = gray_picture(&[[0, 126, 129, 255]]);
        assert_eq!(bytes(&black_and_white(page, 50.0, false)), [0, 0, 255, 255]);
    }

    #[test]
    fn dots_keep_the_shade() {
        let page = gray_picture(&[[64; 40]; 40]);
        let dots = bytes(&black_and_white(page, 50.0, true));
        let white = dots.iter().filter(|dot| **dot == 255).count();
        assert!((350..=450).contains(&white), "{white} of 1600 are white");
        assert_eq!(dots.iter().filter(|dot| **dot == 0).count(), 1600 - white);
    }

    #[test]
    fn a_page_is_blank_without_ink() {
        let mut page = gray_picture(&[[240; 100]; 100]);
        page.samples[0] = 0;
        assert!(is_blank(&page));
        page.samples[100..150].fill(0);
        assert!(!is_blank(&page));
        assert!(!is_blank(&gray_picture(&[[0; 10]; 10])));
    }
}
