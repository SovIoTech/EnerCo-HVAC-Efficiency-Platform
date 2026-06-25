"use client";

import React from "react";
import {
  Authenticator,
  useAuthenticator,
  ThemeProvider,
  Theme,
} from "@aws-amplify/ui-react";
import "@aws-amplify/ui-react/styles.css";
import { Amplify } from "aws-amplify";
import outputs from "@/amplify_outputs.json";

Amplify.configure(outputs, { ssr: true });

const brandTheme: Theme = {
  name: "enerco-theme",
  tokens: {
    colors: {
      brand: {
        primary: {
          10: "{colors.teal.10}",
          80: "{colors.teal.80}",
          90: "{colors.teal.90}",
          100: "{colors.teal.100}",
        },
      },
    },
    components: {
      authenticator: {
        router: {
          boxShadow: "0 4px 12px rgba(0, 0, 0, 0.1)",
          borderWidth: "0",
        },
      },
      button: {
        primary: {
          backgroundColor: "#0f766e",
          _hover: { backgroundColor: "#0d9488" },
        },
        link: {
          color: "#0f766e",
        },
      },
    },
  },
};

const AuthLayout = ({ children }: { children: React.ReactNode }) => {
  const { authStatus } = useAuthenticator((context) => [context.authStatus]);

  if (authStatus === "authenticated") {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-50 relative overflow-hidden">
      <div className="absolute top-0 left-0 w-full h-full opacity-40 pointer-events-none">
        <div className="absolute top-[-50%] left-[-20%] w-[80%] h-[80%] rounded-full bg-teal-200 blur-[120px]" />
        <div className="absolute bottom-[-20%] right-[-20%] w-[60%] h-[60%] rounded-full bg-blue-200 blur-[120px]" />
      </div>

      <div className="z-10 w-full max-w-lg px-4 mx-auto">
        {}
        <div className="mb-8 text-center flex flex-col items-center">
          {}
          <img
            src="https://cdn.prod.website-files.com/65f709d3c6fd189594b8a85a/66180d8c337dcdc8f4630508_enerco_final_logo_white-p-1600.png"
            alt="Ener.co Logo"
            className="h-12 w-auto mb-4 object-contain invert"
          />
          <h2 className="text-slate-500 text-sm font-medium tracking-wide uppercase">
            Intelligent HVAC Monitoring
          </h2>
        </div>

        {}
        <div className="w-full bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden">
          <Authenticator
            components={{
              Header: () => (
                <div className="pt-6 pb-2 text-center text-slate-600 font-medium">
                  Welcome Back
                </div>
              ),
              Footer: () => (
                <div className="p-4 text-center text-xs text-slate-400">
                  Secure Access
                </div>
              ),
            }}
          />
        </div>

        {}
        <div className="mt-8 text-xs text-slate-500 text-center">
          &copy; {new Date().getFullYear()} Ener.co. All systems operational.
        </div>
      </div>
    </div>
  );
};

export function AuthWrapper({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider theme={brandTheme}>
      <Authenticator.Provider>
        <AuthLayout>{children}</AuthLayout>
      </Authenticator.Provider>
    </ThemeProvider>
  );
}
