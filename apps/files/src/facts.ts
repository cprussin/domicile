// What showing a file tells about it.

export type Fact = readonly [term: string, value: string];

export const dimensionsOf = (
  width: number,
  height: number,
): readonly Fact[] => [["Dimensions", `${width} × ${height}`]];

/** `seconds` as "3:07" or "1:02:09": none when a file does not say. */
export const lengthOf = (seconds: number): readonly Fact[] => {
  if (Number.isFinite(seconds)) {
    const whole = Math.round(seconds);
    const [hours, minutes, rest] = [
      Math.floor(whole / 3600),
      Math.floor(whole / 60) % 60,
      String(whole % 60).padStart(2, "0"),
    ];
    return [
      [
        "Length",
        hours === 0
          ? `${minutes}:${rest}`
          : `${hours}:${String(minutes).padStart(2, "0")}:${rest}`,
      ],
    ];
  } else {
    return [];
  }
};
