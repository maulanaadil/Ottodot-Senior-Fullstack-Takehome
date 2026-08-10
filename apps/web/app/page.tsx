import { ApiOffline } from "./api-offline";
import { BookingFlow } from "./booking-flow";
import { getClasses, getParents } from "../lib/api";

export default async function HomePage() {
  try {
    const [parents, classes] = await Promise.all([getParents(), getClasses()]);
    return (
      <main className="mx-auto max-w-4xl px-6 py-8 pb-16">
        <BookingFlow parents={parents} classes={classes} />
      </main>
    );
  } catch {
    return <ApiOffline />;
  }
}
