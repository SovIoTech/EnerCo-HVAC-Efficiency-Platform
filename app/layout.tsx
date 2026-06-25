import "./globals.css";
import { AuthWrapper } from "@/components/auth/AuthWrapper";

export const metadata = {
  title: "Ener.co IoT SaaS",
  description: "Next-Gen HVAC Monitoring Platform",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <AuthWrapper>{children}</AuthWrapper>
      </body>
    </html>
  );
}
