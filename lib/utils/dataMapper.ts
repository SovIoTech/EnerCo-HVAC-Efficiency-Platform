export interface SubmeterUI {
  id: string;
  name: string;
  status: "live" | "offline" | "error";
  supply: string;
  power: string;
  lastUpdate: string;
}
