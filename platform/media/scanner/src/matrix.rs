//! Three by three matrices, which take a color from one space to another.

/// By rows.
pub type Matrix = [[f64; 3]; 3];

/// sRGB's red, green and blue in XYZ under ICC's light, D50.
pub const SRGB: Matrix = [
    [0.436_065_7, 0.385_151_5, 0.143_078_4],
    [0.222_493_2, 0.716_887_0, 0.060_616_9],
    [0.013_923_9, 0.097_076_4, 0.714_098_9],
];

/// D50, which ICC measures colors under.
pub const WHITE: [f64; 3] = [0.964_202_9, 1.0, 0.824_905_4];

/// `matrix` times a color.
pub fn applied(matrix: &Matrix, color: [f64; 3]) -> [f64; 3] {
    matrix.map(|row| row.iter().zip(color).map(|(by, value)| by * value).sum())
}

pub fn multiplied(a: &Matrix, b: &Matrix) -> Matrix {
    a.map(|row| std::array::from_fn(|column| (0..3).map(|at| row[at] * b[at][column]).sum()))
}

pub fn inverted(m: &Matrix) -> Matrix {
    let minor = |row: usize, column: usize| {
        let (r, s) = ((row + 1) % 3, (row + 2) % 3);
        let (c, d) = ((column + 1) % 3, (column + 2) % 3);
        m[r][c] * m[s][d] - m[r][d] * m[s][c]
    };
    let determinant: f64 = (0..3).map(|column| m[0][column] * minor(0, column)).sum();
    std::array::from_fn(|row| std::array::from_fn(|column| minor(column, row) / determinant))
}
