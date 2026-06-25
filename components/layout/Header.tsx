"use client";

import React from "react";
import { LogOut, Bell, User } from "lucide-react";
import { signOut } from "aws-amplify/auth";

interface BrandingProps {
  branding: {
    name: string;
    logoUrl: string;
    primaryColor: string;
  };
}

export default function Header({ branding }: BrandingProps) {
  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      console.error("error signing out: ", error);
    }
  };

  const isLoading = branding.name === "Loading Client...";

  return (
    <header className="bg-white border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16 items-center">
          <div className="flex items-center gap-3">
            {isLoading ? (
              <>
                <div className="h-8 w-8 rounded-md animate-shimmer" />
                <div className="h-6 w-32 rounded-md animate-shimmer" />
              </>
            ) : (
              <>
                <div
                  className="p-1.5 rounded-md flex items-center justify-center shadow-sm"
                  style={{ backgroundColor: branding.primaryColor }}
                >
                  {branding.logoUrl ? (
                    <img
                      src={branding.logoUrl}
                      alt={`${branding.name} logo`}
                      className="h-8 w-auto object-contain"
                    />
                  ) : (
                    <span className="text-white font-bold text-sm px-1">
                      {branding.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <span className="text-xl font-bold text-gray-900">
                  {branding.name}
                </span>
              </>
            )}
          </div>

          {}
          <div className="flex items-center gap-4">
            <button className="p-2 text-gray-400 hover:text-gray-600 transition-colors">
              <Bell size={20} />
            </button>
            <div className="flex items-center gap-3 pl-4 border-l border-gray-200">
              <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center">
                <User size={18} className="text-gray-600" />
              </div>
              <button
                onClick={handleSignOut}
                className="p-2 text-gray-400 hover:text-red-600 transition-colors"
                title="Sign Out"
              >
                <LogOut size={20} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
