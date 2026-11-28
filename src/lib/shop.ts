export const SHOP = {
  name: "Sage Hill Village Barber Shop",
  shortName: "Sage Hill Barber Shop",
  street: "1799 Briarcliff Rd NE",
  cityLine: "Atlanta, GA 30306",
  phoneDisplay: "(404) 872-9452",
  phoneHref: "tel:+14048729452",
  mapsHref:
    "https://www.google.com/maps/dir/?api=1&destination=" +
    encodeURIComponent("Sage Hill Village Barber Shop, 1799 Briarcliff Rd NE, Atlanta, GA 30306"),
} as const;

/** The whole site is an unofficial prototype until the owner approves it. */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

/** Appended to page titles while the site is a demo. */
export const TITLE_SUFFIX = DEMO_MODE ? " (Demo)" : "";
