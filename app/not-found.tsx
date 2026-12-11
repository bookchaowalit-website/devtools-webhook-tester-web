import Link from "next/link";
import { AppTop } from "@/components/app-shell";

export default function NotFound() {
  return (
    <div className="as">
      <a className="as-skip" href="#main">Skip to content</a>
      <AppTop name="Webhook tester" tagline="Inspect incoming requests" />
      <main id="main" tabIndex={-1} className="as-page wh-page">
        <h1>Page not found</h1>
        <p><Link className="wh-back" href="/">Back to the webhook tester</Link></p>
      </main>
    </div>
  );
}
