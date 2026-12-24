import { Dimensions, PixelRatio, Platform } from "react-native";
import DeviceInfo from "react-native-device-info";

// Standard base phone width baseline
const BASE_WIDTH = 375;

// Detect tablet device capability
let isTabletDevice = false;
try {
  isTabletDevice = DeviceInfo.isTablet();
} catch (e) {
  isTabletDevice = false;
}

// Store dynamic dimensions reference
let currentDimensions = Dimensions.get("window");

// Listen for screen orientation / dimension changes dynamically
Dimensions.addEventListener("change", ({ window }) => {
  currentDimensions = window;
});

const getWidth = () => currentDimensions?.width || Dimensions.get("window").width;
const getHeight = () => currentDimensions?.height || Dimensions.get("window").height;

// ✅ Helper to check if running on a tablet or wide tablet-like layout
export const isTablet = () => {
  const w = getWidth();
  const h = getHeight();
  return isTabletDevice || Math.min(w, h) >= 600;
};

// ✅ Moderated Width Scale (wp)
export const wp = (percentage) => {
  const width = getWidth();
  let effectiveWidth = width;

  if (isTablet()) {
    // Cap effective scaling width for tablets to prevent ultra-wide stretched elements
    effectiveWidth = Math.min(width, 580 + (width - 580) * 0.3);
  }

  return PixelRatio.roundToNearestPixel((effectiveWidth * percentage) / 100);
};

// ✅ Moderated Height Scale (hp)
export const hp = (percentage) => {
  const height = getHeight();
  let effectiveHeight = height;

  if (isTablet()) {
    effectiveHeight = Math.min(height, 900 + (height - 900) * 0.3);
  }

  return PixelRatio.roundToNearestPixel((effectiveHeight * percentage) / 100);
};

// ✅ Responsive & Moderated Font Size (rf)
// Supports both percentage (e.g. rf(4.5) = 4.5% width) and static pixel values (e.g. rf(22) = 22px base size)
export const rf = (value) => {
  if (!value || value <= 0) return 0;

  // Smart check: Values > 12 represent static design pixel sizes (e.g. 16px, 22px) based on 375px screen
  const percentage = value > 12 ? (value / BASE_WIDTH) * 100 : value;
  const width = getWidth();

  if (!isTablet()) {
    // Exact phone calculation
    const size = (width * percentage) / 100;
    return Math.round(PixelRatio.roundToNearestPixel(size));
  }

  // Tablet moderated font scaling calculation
  const baseSize = (BASE_WIDTH * percentage) / 100;
  const rawTabletSize = (width * percentage) / 100;

  // Moderate scale with max ceiling cap (1.28x base size)
  const moderatedSize = baseSize + (rawTabletSize - baseSize) * 0.3;
  const cappedSize = Math.min(moderatedSize, baseSize * 1.28);

  return Math.round(PixelRatio.roundToNearestPixel(cappedSize));
};

// ✅ Responsive Pixel Sizing Helpers for static values (e.g., rs(22) or scale(22))
export const rs = (pixelSize) => rf(pixelSize);
export const scale = (pixelSize) => rf(pixelSize);

// ✅ Android gesture navigation bar height fallback
export const getAndroidGestureBarHeight = () => {
  return hp(6);
};

// ✅ Responsive image helper
export const responsiveImage = (widthPercent, heightPercent) => ({
  width: wp(widthPercent),
  height: hp(heightPercent),
  resizeMode: "contain",
});

// ✅ Safe area spacing fallbacks
export const safeAreaTop = Platform.OS === "ios" ? hp(6) : hp(4.5);
export const bottomSafeArea = hp(3);

export const SCREEN = {
  get width() {
    return getWidth();
  },
  get height() {
    return getHeight();
  },
};
