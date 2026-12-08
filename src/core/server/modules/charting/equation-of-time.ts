/** Equation of time in minutes at an absolute UTC instant, apparent minus mean. */
export function eotMinutes(ms: number): number {
  const julianDay = ms / 86_400_000 + 2_440_587.5;
  const t = (julianDay - 2_451_545) / 36_525;
  const radians = Math.PI / 180;
  const longitude = (280.46646 + t * (36_000.76983 + 0.0003032 * t)) % 360;
  const meanLongitude = ((longitude + 360) % 360) * radians;
  const anomaly = (357.52911 + t * (35_999.05029 - 0.0001537 * t)) * radians;
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const obliquitySeconds = 21.448 - t * (46.815 + t * (0.00059 - 0.001813 * t));
  const meanObliquity = 23 + (26 + obliquitySeconds / 60) / 60;
  const ascendingNode = (125.04 - 1934.136 * t) * radians;
  const obliquity = (meanObliquity + 0.00256 * Math.cos(ascendingNode)) * radians;
  const y = Math.tan(obliquity / 2) ** 2;
  const equation =
    y * Math.sin(2 * meanLongitude) -
    2 * eccentricity * Math.sin(anomaly) +
    4 * eccentricity * y * Math.sin(anomaly) * Math.cos(2 * meanLongitude) -
    0.5 * y ** 2 * Math.sin(4 * meanLongitude) -
    1.25 * eccentricity ** 2 * Math.sin(2 * anomaly);
  return equation * 4 / radians;
}
