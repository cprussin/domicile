//! sRGB's curve, between a sample and the light it stands for.

/// How much light a sample stands for, from 0 to 1.
pub fn light(sample: u16) -> f64 {
    let sample = f64::from(sample) / 65_535.0;
    if sample <= 0.040_45 {
        sample / 12.92
    } else {
        ((sample + 0.055) / 1.055).powf(2.4)
    }
}

/// The value, from 0 to 1, that stands for `light`.
pub fn curved(light: f64) -> f64 {
    if light <= 0.003_130_8 {
        light * 12.92
    } else {
        1.055 * light.powf(1.0 / 2.4) - 0.055
    }
}

/// The sample that stands for `light`. Light out of range clips, as a cast
/// saturates.
pub fn sample_of(light: f64) -> u16 {
    (curved(light) * 65_535.0).round() as u16
}
