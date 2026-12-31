import { useLayoutEffect } from "preact/hooks";

/**
 * D1285: why a merge or a PR didn't go is said where it was pressed, and only there: a finished task's steps can
 * stand twice on one screen, under its result and at the end of its changes. Pressed in a place that is gone (or by
 * a key), it is said wherever the steps are.
 */
export type WhyPlace = "page" | "end" | "info" | "details";

const pressedAt = new Map<string, WhyPlace>();
const stands = new Map<string, number>();
let pressing: WhyPlace | undefined;

/** On the element that holds the buttons: what is pressed in it was pressed there. */
export const pressedIn = (place: WhyPlace) => ({
  onClickCapture: () => {
    pressing = place;
    setTimeout(() => (pressing = undefined), 0);
  },
});

/** A merge or a PR was asked for: from the place just pressed, else the task's page. */
export const askedHere = (id: string) => void pressedAt.set(id, pressing ?? "page");

export function tellsWhy(id: string, here: WhyPlace): boolean {
  const at = pressedAt.get(id) ?? "page";
  return here === at || !stands.get(`${at} ${id}`);
}

/** This place is on the page as long as its component is; the others are drawn again when that changes. */
export function useWhyPlace(id: string, place: WhyPlace, on: boolean, changed: () => void) {
  useLayoutEffect(() => {
    if (!on) return;
    const k = `${place} ${id}`;
    const by = (n: number) => {
      stands.set(k, (stands.get(k) ?? 0) + n);
      if (pressedAt.get(id) === place) changed();
    };
    by(1);
    return () => by(-1);
  }, [id, place, on]);
}
