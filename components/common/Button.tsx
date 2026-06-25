'use client';

import React from "react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  variant?: "default" | "icon";
  children: React.ReactNode;
}

const Button = ({
  children,
  active = false,
  onClick,
  variant = "default",
  className = "",
  ...props
}: ButtonProps) => {
  const baseStyles = "px-4 py-2 rounded-lg font-medium transition-colors duration-200";

  const variants = {
    default: active
      ? "bg-blue-600 text-white shadow-sm"
      : "bg-white text-gray-700 hover:bg-gray-50 border border-gray-200",
    icon: "p-2 hover:bg-gray-100 rounded-lg text-gray-600",
  };

  return (
    <button
      onClick={onClick}
      className={`${baseStyles} ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

export default Button;
