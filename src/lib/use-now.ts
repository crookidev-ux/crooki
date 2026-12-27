"use client";

import { useSyncExternalStore } from "react";

const MINUTE = 60_000;
const subscribe = (onChange: () => void) => {
  const id = setInterval(onChange, MINUTE / 2);
  return () => clearInterval(id);
};
const thisMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;

/**
 * The visitor's clock, to the minute. On the server and while hydrating it is
 * the epoch, when no sale has ended yet: the same HTML dropEndedSale() left in
 * the cached page. Right after, an ended sale disappears.
 */
export function useNow(): Date {
  return new Date(useSyncExternalStore(subscribe, thisMinute, () => 0));
}
