// The page is a client component, so its tab title is set here.
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Log in or create an account" };

export default function Layout({ children }: LayoutProps<"/login">) {
  return children;
}
