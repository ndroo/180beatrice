// The Google key is one line in the settings, with its line breaks written as \n. The home server's release tool doubles
// the backslash (\\n), which left the key unreadable from Dec 14 to 25 2026: no parking or showing could be booked.
// Reads either form.
export const readKey = (v: string | undefined): string => (v || "").replace(/\\+n/g, "\n");
