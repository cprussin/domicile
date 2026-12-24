//! Cutting, turning and shrinking.

use super::Picture;
use crate::wire::{Area, Turns};

/// The part of `page` in `area`, straightened by its angle. A box may reach
/// past the page, but by no more than a page.
pub fn cut(page: &Picture, area: &Area) -> Picture {
    let area = Area {
        x: area.x.clamp(-1.0, 1.0),
        y: area.y.clamp(-1.0, 1.0),
        width: area.width.clamp(0.0, 2.0),
        height: area.height.clamp(0.0, 2.0),
        angle: area.angle,
    };
    let (width, height) = (page.width as f64, page.height as f64);
    let (left, top) = (area.x * width, area.y * height);
    let across = ((area.width * width).round() as usize).max(1);
    let down = ((area.height * height).round() as usize).max(1);
    if area.angle == 0.0 {
        let (left, top) = (left.round() as i64, top.round() as i64);
        Picture::made(across, down, page.channels, |y, row| {
            let y = inside(top + y as i64, page.height);
            for (x, pixel) in row.chunks_exact_mut(page.channels).enumerate() {
                let x = inside(left + x as i64, page.width);
                pixel.copy_from_slice(page.pixel(x, y));
            }
        })
    } else {
        // Each pixel comes from where turning the area back puts it.
        let (sin, cos) = area.angle.to_radians().sin_cos();
        let middle = (
            left + area.width * width / 2.0,
            top + area.height * height / 2.0,
        );
        Picture::made(across, down, page.channels, |y, row| {
            let from_middle = y as f64 + 0.5 - down as f64 / 2.0;
            for (x, pixel) in row.chunks_exact_mut(page.channels).enumerate() {
                let along = x as f64 + 0.5 - across as f64 / 2.0;
                blend(
                    page,
                    middle.0 + along * cos - from_middle * sin - 0.5,
                    middle.1 + along * sin + from_middle * cos - 0.5,
                    pixel,
                );
            }
        })
    }
}

/// `picture` with its longer side at most `longest`, and its new size over
/// its old one. Never enlarged.
pub fn shrunk(picture: Picture, longest: Option<u32>) -> (Picture, f64) {
    let side = picture.width.max(picture.height);
    match longest.map(|longest| longest.max(1) as usize) {
        Some(longest) if longest < side => {
            let scale = longest as f64 / side as f64;
            let part = |length: usize| ((length as f64 * scale).round() as usize).max(1);
            (
                averaged(&picture, part(picture.width), part(picture.height)),
                scale,
            )
        }
        _ => (picture, 1.0),
    }
}

/// `picture` mirrored, if asked, then turned.
pub fn turned(picture: Picture, turns: Turns, mirror: bool) -> Picture {
    if turns == Turns::None && !mirror {
        picture
    } else {
        let (width, height) = (picture.width, picture.height);
        let (across, down) = match turns {
            Turns::None | Turns::Half => (width, height),
            Turns::Right | Turns::Left => (height, width),
        };
        Picture::made(across, down, picture.channels, |y, row| {
            for (x, pixel) in row.chunks_exact_mut(picture.channels).enumerate() {
                let (from_x, from_y) = match turns {
                    Turns::None => (x, y),
                    Turns::Right => (y, height - 1 - x),
                    Turns::Half => (width - 1 - x, height - 1 - y),
                    Turns::Left => (width - 1 - y, x),
                };
                let from_x = if mirror { width - 1 - from_x } else { from_x };
                pixel.copy_from_slice(picture.pixel(from_x, from_y));
            }
        })
    }
}

/// Each new pixel is the mean of the old ones it covers.
fn averaged(picture: &Picture, width: usize, height: usize) -> Picture {
    let covers = |index: usize, new: usize, old: usize| {
        let from = index * old / new;
        from..((index + 1) * old / new).max(from + 1)
    };
    Picture::made(width, height, picture.channels, |y, row| {
        let rows = covers(y, height, picture.height);
        for (x, pixel) in row.chunks_exact_mut(picture.channels).enumerate() {
            let columns = covers(x, width, picture.width);
            let count = (rows.len() * columns.len()) as u64;
            for (channel, sample) in pixel.iter_mut().enumerate() {
                let sum: u64 = rows
                    .clone()
                    .flat_map(|y| columns.clone().map(move |x| (x, y)))
                    .map(|(x, y)| u64::from(picture.pixel(x, y)[channel]))
                    .sum();
                *sample = u16::try_from((sum + count / 2) / count).expect("a mean of samples");
            }
        }
    })
}

/// Fills `pixel` with the color at a point between pixels.
fn blend(page: &Picture, x: f64, y: f64, pixel: &mut [u16]) {
    let (left, top) = (x.floor(), y.floor());
    let (right_share, bottom_share) = (x - left, y - top);
    let columns = [left as i64, left as i64 + 1].map(|x| inside(x, page.width));
    let rows = [top as i64, top as i64 + 1].map(|y| inside(y, page.height));
    for (channel, sample) in pixel.iter_mut().enumerate() {
        let at = |x: usize, y: usize| f64::from(page.pixel(columns[x], rows[y])[channel]);
        let upper = at(0, 0) * (1.0 - right_share) + at(1, 0) * right_share;
        let lower = at(0, 1) * (1.0 - right_share) + at(1, 1) * right_share;
        *sample = (upper * (1.0 - bottom_share) + lower * bottom_share).round() as u16;
    }
}

/// `index`, or the nearest end of `length`.
fn inside(index: i64, length: usize) -> usize {
    usize::try_from(index).unwrap_or(0).min(length - 1)
}

#[cfg(test)]
mod tests {
    use super::super::tests::{bytes, gray};
    use super::*;

    #[test]
    fn an_area_is_cut_out() {
        let page = gray(&[[1, 2, 3, 4], [5, 6, 7, 8]]);
        let area = Area {
            x: 0.25,
            y: 0.5,
            width: 0.5,
            height: 0.5,
            angle: 0.0,
        };
        assert_eq!(bytes(&cut(&page, &area)), [6, 7]);
    }

    #[test]
    fn a_box_reaches_no_further_than_a_page_past_it() {
        let page = gray(&[[1, 2, 3, 4], [5, 6, 7, 8]]);
        let area = Area {
            x: -1e30,
            y: 0.0,
            width: 1e30,
            height: 1e30,
            angle: 0.0,
        };
        let made = cut(&page, &area);
        assert_eq!((made.width, made.height), (8, 4));
    }

    #[test]
    fn a_tilted_area_comes_out_straight() {
        // A bar that falls to the right by 45 degrees.
        let page = Picture::made(40, 40, 1, |y, row| {
            for (x, sample) in row.iter_mut().enumerate() {
                *sample = if x.abs_diff(y) <= 4 { 0 } else { u16::MAX };
            }
        });
        let area = Area {
            x: 0.25,
            y: 0.45,
            width: 0.5,
            height: 0.1,
            angle: 45.0,
        };
        assert!(cut(&page, &area).samples.iter().all(|sample| *sample == 0));
    }

    #[test]
    fn shrinking_averages_and_never_enlarges() {
        let page = gray(&[[0, 100, 10, 20], [100, 200, 30, 40]]);
        let (small, scale) = shrunk(page.clone(), Some(2));
        assert_eq!((small.width, small.height, scale), (2, 1, 0.5));
        assert_eq!(bytes(&small), [100, 25]);
        assert_eq!(shrunk(page.clone(), Some(9)), (page, 1.0));
    }

    #[test]
    fn pages_turn_and_mirror() {
        let page = gray(&[[1, 2, 3], [4, 5, 6]]);
        let made = |turns, mirror| bytes(&turned(page.clone(), turns, mirror));
        assert_eq!(made(Turns::Right, false), [4, 1, 5, 2, 6, 3]);
        assert_eq!(made(Turns::Left, false), [3, 6, 2, 5, 1, 4]);
        assert_eq!(made(Turns::Half, false), [6, 5, 4, 3, 2, 1]);
        assert_eq!(made(Turns::None, true), [3, 2, 1, 6, 5, 4]);
        assert_eq!(made(Turns::Right, true), [6, 3, 5, 2, 4, 1]);
    }
}
