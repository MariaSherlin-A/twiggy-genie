// The page is a client component, so its tab title is set here.
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Connect your AI assistant" };

export default function Layout({ children }: LayoutProps<"/connect">) {
  return children;
}
