// 更改历法语义时递增版本；既有命盘快照保持原结果。
export const CALCULATION_VERSION =
  "tyme4ts-1.5.2+meeus-eot-v1+utc-jie-v2+civil-clock-v2+child-limit-default-v1+exact-luck-boundaries-v1+unknown-hour-v1+relations-v2";

// 唯一允许在已有会话中继续使用的上一代生产快照。
export const PREVIOUS_FROZEN_CALCULATION_VERSION =
  "tyme4ts-1.5.2+noaa-eot-v1+utc-jie-v2+civil-clock-v2+child-limit-default-v1+exact-luck-boundaries-v1+unknown-hour-v1";
