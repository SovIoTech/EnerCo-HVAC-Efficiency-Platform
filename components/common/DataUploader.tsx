"use client";

import React, { useRef } from "react";
import { Upload } from "lucide-react";
import Button from "./Button";
import { logger } from "@/lib/utils/logger";

interface DataUploaderProps {
  onDataLoaded: (data: any[]) => void;
}

const DataUploader = ({ onDataLoaded }: DataUploaderProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (!text) return;

      const rows = text.split("\n");

      logger.debug("CSV Header Check", rows[0]);

      const parsedData = rows
        .slice(1)
        .map((row, index) => {
          if (!row.trim()) return null;
          const cols = row.split(",");

          if (cols.length < 10) {
            logger.warn(`Skipping Row ${index + 1}: Insufficient columns`);
            return null;
          }

          return {
            time: cols[0]?.split(" ")[1]?.slice(0, 5) || "00:00",
            tReturn: parseFloat(cols[3]),
            rhReturn: parseFloat(cols[4]),
            tSupply: parseFloat(cols[5]),
            rhSupply: parseFloat(cols[6]),
            powerTotal: parseFloat(cols[2]),
            eer: parseFloat(cols[9]),
            tons: parseFloat(cols[7]),
          };
        })
        .filter(Boolean);

      logger.info(`Successfully parsed ${parsedData.length} rows`);
      onDataLoaded(parsedData);
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex justify-end">
      <input
        type="file"
        accept=".csv"
        ref={fileInputRef}
        onChange={handleFileUpload}
        className="hidden"
      />
      <Button onClick={() => fileInputRef.current?.click()} variant="default">
        <div className="flex items-center gap-2">
          <Upload size={16} />
          <span>Upload Engineer CSV</span>
        </div>
      </Button>
    </div>
  );
};

export default DataUploader;
