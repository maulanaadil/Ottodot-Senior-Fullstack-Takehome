export const formatPrice = (cents: number) => `S$${(cents / 100).toFixed(2)}`;

export const formatClassTime = (iso: string) =>
  new Date(iso).toLocaleString("en-SG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
