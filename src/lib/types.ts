// Core domain types shared by the slot engine, demo store and UI.
// Dates are "yyyy-MM-dd" strings and times are minutes after midnight,
// both expressed in shop-local time (America/New_York).

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday

export interface DayHours {
  open: number; // minutes after midnight, e.g. 480 = 8:00 AM
  close: number; // minutes after midnight, e.g. 900 = 3:00 PM
}

export interface Settings {
  slotMinutes: number; // length of one appointment slot
  leadMinutes: number; // minimum notice for online bookings
  maxAdvanceDays: number; // how many days (including today) customers can see
  defaultBarbers: number; // seats per slot on a normal day
  servicesEnabled: boolean; // show the "choose a service" step
  onlineBookingPaused?: boolean; // owner's emergency switch: customers can't book online
}

export interface DayOverride {
  date: string;
  closed?: boolean;
  barbers?: number;
}

export interface Block {
  id: string;
  date: string;
  time: number;
  seats: number | "all";
  reason?: string;
}

export interface Service {
  id: string;
  name: string;
  description: string;
  price?: string; // optional, free text set by the owner (e.g. "$30")
  enabled: boolean;
}

export type AppointmentStatus = "confirmed" | "cancelled" | "completed" | "no_show";
export type AppointmentSource = "online" | "phone";

export interface Appointment {
  id: string;
  token: string; // secret used in the customer's cancel link
  name: string;
  phone: string;
  notes: string;
  serviceId: string | null;
  date: string;
  time: number;
  status: AppointmentStatus;
  source: AppointmentSource;
  createdAt: string; // ISO timestamp
  cancelledBy?: "customer" | "shop";
}

export interface ShopState {
  version: 1;
  seededOn: string;
  settings: Settings;
  hours: Record<Weekday, DayHours | null>;
  overrides: DayOverride[];
  blocks: Block[];
  services: Service[];
  appointments: Appointment[];
}

export type SlotStatus = "available" | "full" | "blocked" | "past";

export interface SlotInfo {
  time: number;
  barbers: number;
  blockedSeats: number;
  capacity: number; // seats left after blocks
  booked: number;
  remaining: number; // capacity - booked (can go negative if the owner reduced barbers)
  status: SlotStatus;
}
