import type { Seat as SeatType } from "../types";

 interface Props {
   seat: SeatType;
   onClick: (seat: SeatType) => void;
   selected?: boolean;
 }

 const STATUS_STYLES: Record<string, string> = {
       available: "border-emerald-400 bg-emerald-50 text-emerald-800 hover:-translate-y-0.5 hover:bg-emerald-100 cursor-pointer shadow-sm",
       locked: "border-amber-400 bg-amber-100 text-amber-800 cursor-not-allowed",
       booked: "border-slate-300 bg-slate-200 text-slate-400 cursor-not-allowed",
 };

   export default function Seat({ seat, onClick, selected = false }: Props) {
   const mineStyle = seat.locked_by_me
         ? "border-violet-500 bg-violet-100 text-violet-800 cursor-pointer ring-2 ring-violet-500 shadow-md"
       : selected
         ? "border-violet-500 bg-violet-100 text-violet-800 cursor-pointer ring-2 ring-violet-300 shadow-md"
       : STATUS_STYLES[seat.status];

       const disabled = seat.status === "booked" || (seat.status === "locked" && !seat.locked_by_me);

   
       return (
    
       <button
      
       disabled={disabled}
         onClick={() => onClick(seat)}
         title={`${seat.label} — ${seat.status}`}
      
     className={`w-9 h-9 text-xs font-medium rounded border-2 flex items-center justify-center transition ${mineStyle}`}
    >
         {seat.label}
     </button>
  );
}
