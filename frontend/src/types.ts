export interface User {
  id: number;
  name: string;
  email: string;
  is_admin: boolean;
  role: "user" | "organiser" | "admin";
}

export interface EventItem {
  id: number;
  name: string;
  venue: string;
  event_time: string;
  description: string;
  organizer_id: number | null;
  capacity: number;
  rows: number;
  cols: number;
  price: string;
  available_seats?: number;
}

export interface Reservation {
  id: number;
  event_id: number;
  event_name: string;
  seat_ids: number[];
  seat_labels: string[];
  status: "held" | "confirmed" | "cancelled" | "expired";
  created_at: string;
  expires_at: string | null;
  confirmed_at: string | null;
}

export type SeatStatus = "available" | "locked" | "booked";

export interface Seat {
  id: number;
  row_label: string;
  col_number: number;
  label: string;
  status: SeatStatus;
  locked_by_me: boolean;
}

export interface SeatMapResponse {
  event: EventItem;
  seats: Seat[];
}

export interface WsMessage {
  type: "seat_locked" | "seat_released" | "seat_booked";
  seat_id: number;
  user_id?: number;
}
