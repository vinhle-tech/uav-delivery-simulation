"use strict";
// A delivery result is independent of the aircraft returning safely.
function mapFlight(snapshot, currentOrder, interrupted = false) {
  if (interrupted)
    return {
      mission: "INTERRUPTED",
      order: currentOrder,
      drone: "EMERGENCY",
      execution: "INTERRUPTED",
    };
  const states = {
    PRE_FLIGHT_CHECK: "IN_PROGRESS",
    TAKEOFF: "IN_PROGRESS",
    EN_ROUTE: "IN_PROGRESS",
    LANDING: "IN_PROGRESS",
    WAITING_FOR_HANDOVER: "IN_PROGRESS",
    PAUSED: "PAUSED",
    RETURNING: "RETURNING",
    COMPLETED: "COMPLETED",
    FAILED: "FAILED",
  };
  const mission = states[snapshot.flightState];
  if (!mission)
    throw new Error("Unexpected running flight state: " + snapshot.flightState);
  let order = currentOrder;
  if (order !== "DELIVERED" && order !== "DELIVERY_FAILED") {
    if (snapshot.orderStatus === "DELIVERED") order = "DELIVERED";
    else if (
      snapshot.orderStatus === "DELIVERY_FAILED" ||
      mission === "FAILED" ||
      mission === "COMPLETED"
    )
      order = "DELIVERY_FAILED";
    else if (mission === "RETURNING")
      order = "DELIVERY_FAILED"; // core safety return may leave ASSIGNED
    else order = "IN_DELIVERY";
  }
  return {
    mission,
    order,
    drone:
      mission === "COMPLETED"
        ? "AVAILABLE"
        : mission === "FAILED"
          ? "EMERGENCY"
          : "BUSY",
    execution: ["COMPLETED", "FAILED"].includes(mission) ? mission : "ACTIVE",
  };
}
module.exports = { mapFlight };
