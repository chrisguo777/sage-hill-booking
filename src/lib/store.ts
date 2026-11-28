"use client";

// The one place UI components get data from. DEMO_MODE is fixed at build time,
// so each export is bound once to either the browser-only demo store or the
// live (Supabase-backed) store. Writes are async in both, so components don't
// care which one they are talking to.

import * as demo from "./demo-store";
import * as live from "./live-store";
import { DEMO_MODE } from "./shop";
import type { BookingInput } from "./slots";
import type { Appointment, AppointmentStatus, Block, DayHours, Service, Settings, ShopState, Weekday } from "./types";

export type { Result } from "./demo-store";
export { useNow } from "./now";

type R<T> = Promise<demo.Result<T>>;

// ---------- reading ----------

/** Customer-facing data (in live mode: anonymised, plus this device's own bookings). */
export const useShop: () => ShopState | null = DEMO_MODE ? demo.useShop : live.usePublicShop;
/** Message to show instead of a spinner when the customer data couldn't load. */
export const useLoadError: () => string | null = DEMO_MODE ? () => null : live.usePublicError;
export const useMyTokens: () => string[] | null = DEMO_MODE ? demo.useMyTokens : live.useMyTokens;
/** In live mode a booking opened by link is fetched separately; demo has everything locally. */
export const useTokenQueried: (token: string) => boolean = DEMO_MODE ? () => true : live.useTokenQueried;
export const watchToken: (token: string) => void = DEMO_MODE ? () => {} : live.watchToken;
export const refreshShop: () => Promise<void> = DEMO_MODE ? async () => {} : live.refreshPublic;

/** Owner dashboard data (full details). */
export const useAdminShop: () => ShopState | null = DEMO_MODE ? demo.useShop : live.useAdminShop;
export const useAdminError: () => string | null = DEMO_MODE ? () => null : live.useAdminError;
export const setAdminErrorHandler: (fn: ((m: string) => void) | null) => void = DEMO_MODE
  ? () => {}
  : live.setAdminErrorHandler;

export function findByToken(state: ShopState, token: string): Appointment | undefined {
  return token ? state.appointments.find((a) => a.token === token) : undefined;
}

// ---------- writing ----------

export function createBooking(
  input: BookingInput,
  opts: { actor: "customer" | "admin"; source: "online" | "phone" },
): R<Appointment> {
  return DEMO_MODE ? Promise.resolve(demo.createBooking(input, opts)) : live.createBooking(input, opts);
}

export function cancelByToken(token: string): R<Appointment> {
  return DEMO_MODE ? Promise.resolve(demo.cancelByToken(token)) : live.cancelByToken(token);
}

export function adminUpdateAppointment(
  id: string,
  patch: Partial<Pick<Appointment, "name" | "phone" | "notes" | "serviceId" | "date" | "time" | "status">>,
): R<Appointment> {
  return DEMO_MODE ? Promise.resolve(demo.adminUpdateAppointment(id, patch)) : live.adminUpdateAppointment(id, patch);
}

export function setAppointmentStatus(id: string, status: AppointmentStatus): R<Appointment> {
  return DEMO_MODE ? Promise.resolve(demo.setAppointmentStatus(id, status)) : live.setAppointmentStatus(id, status);
}

// Fire-and-forget owner actions: the change shows immediately; in live mode a
// failed save is reported through setAdminErrorHandler and the data reloads.
export function addBlock(block: Omit<Block, "id">) {
  if (DEMO_MODE) demo.addBlock(block);
  else void live.addBlock(block);
}
export function removeBlocksAt(date: string, time: number) {
  if (DEMO_MODE) demo.removeBlocksAt(date, time);
  else void live.removeBlocksAt(date, time);
}
export function setDayOverride(date: string, patch: { closed?: boolean; barbers?: number } | null) {
  if (DEMO_MODE) demo.setDayOverride(date, patch);
  else void live.setDayOverride(date, patch);
}
export function setWeekdayHours(day: Weekday, hours: DayHours | null) {
  if (DEMO_MODE) demo.setWeekdayHours(day, hours);
  else void live.setWeekdayHours(day, hours);
}
export function updateSettings(patch: Partial<Settings>) {
  if (DEMO_MODE) demo.updateSettings(patch);
  else void live.updateSettings(patch);
}
export function updateService(id: string, patch: Partial<Service>) {
  if (DEMO_MODE) demo.updateService(id, patch);
  else live.updateService(id, patch);
}
export function addService() {
  if (DEMO_MODE) demo.addService();
  else void live.addService();
}
export function removeService(id: string) {
  if (DEMO_MODE) demo.removeService(id);
  else void live.removeService(id);
}
export const resetDemo = demo.resetDemo;

// ---------- owner sign-in (live mode only) ----------
export const useOwner = live.useOwner;
export const signInOwner = live.signInOwner;
export const signOutOwner = live.signOutOwner;
export const ownerLoginConfigured = live.ownerLoginConfigured;
export type { OwnerStatus } from "./live-store";
