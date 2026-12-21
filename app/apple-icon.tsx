import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div style={{
      width: "100%",
      height: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#0b0d0f",
      color: "#ffffff",
      fontSize: 126,
      fontWeight: 800,
      fontFamily: "Arial, sans-serif",
      position: "relative"
    }}>
      <span>Z</span>
      <div style={{
        position: "absolute",
        right: 35,
        bottom: 34,
        width: 72,
        height: 9,
        borderRadius: 8,
        backgroundColor: "#c9a86a",
        transform: "rotate(-45deg)"
      }} />
    </div>,
    size
  );
}
