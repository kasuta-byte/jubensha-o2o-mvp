import type { Order, RuntimeState } from "./types.js";

// Resolve real sign-ups once per snapshot. Legacy orders predate car groups.
export function registrationLookup(state: RuntimeState) {
  const sessions = new Map(state.sessions.map(session => [session.id, session]));
  const cars = new Map(state.carGroups.map(car => [car.id, car]));
  return (order: Order) => {
    if (order.status !== "paid" && order.status !== "completed") return undefined;
    const session = sessions.get(order.sessionId);
    if (!session || session.status === "cancelled" || session.status === "draft") return undefined;
    if (order.carGroupId) {
      const car = cars.get(order.carGroupId);
      if (!car || car.sessionId !== session.id || car.status === "cancelled") return undefined;
    }
    return session;
  };
}
