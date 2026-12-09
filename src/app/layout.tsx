import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Comercio | Tu negocio, en línea",
  description: "Creá y administrá la tienda online de tu negocio.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
