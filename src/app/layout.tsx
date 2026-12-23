import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Interactive 3D model viewer", description: "Open doors, switch on lights and take models apart, in the browser, by clicking or by asking." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#cfd1cf" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
