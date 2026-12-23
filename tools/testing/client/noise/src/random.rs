/// SplitMix64: small, and the same on every machine.
pub struct Random(u64);

impl Random {
    pub fn seeded(seed: u64) -> Random {
        Random(seed)
    }

    pub fn bits(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mixed = (self.0 ^ (self.0 >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        let mixed = (mixed ^ (mixed >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        mixed ^ (mixed >> 31)
    }

    /// Below `end`, which is not zero.
    pub fn below(&mut self, end: usize) -> usize {
        (self.bits() % end as u64) as usize
    }

    /// Whether something with a chance of `percent` happens.
    pub fn chance(&mut self, percent: usize) -> bool {
        self.below(100) < percent
    }

    pub fn of<T: Copy>(&mut self, from: &[T]) -> T {
        from[self.below(from.len())]
    }

    /// A whole number: small, or at the edge of a type.
    pub fn whole(&mut self) -> i64 {
        match self.below(10) {
            0..5 => self.below(5) as i64,
            5 | 6 => self.below(5000) as i64,
            7 => -(self.below(5000) as i64),
            8 => self.of(&[
                i64::MIN,
                i64::MAX,
                i64::from(i32::MIN),
                i64::from(i32::MAX),
                i64::from(u32::MAX),
                i64::from(u32::MAX) + 1,
                i64::from(u16::MAX),
                255,
                -1,
            ]),
            _ => self.bits() as i64,
        }
    }

    /// A finite number, some past what a screen or a clock holds.
    pub fn number(&mut self) -> f64 {
        match self.below(10) {
            0..6 => self.whole() as f64 / f64::from(self.of(&[1u8, 2, 3, 100])),
            6 | 7 => self.below(1000) as f64 / 1000.0,
            _ => self.of(&[
                0.0,
                -0.0,
                f64::MAX,
                f64::MIN,
                f64::MIN_POSITIVE,
                f64::EPSILON,
                1e-300,
                1e30,
            ]),
        }
    }
}
