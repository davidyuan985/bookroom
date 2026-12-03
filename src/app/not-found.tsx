import Link from "next/link";
export default function NotFound() {
  return (
    <main className="empty">
      <h1>这一页还没被写下</h1>
      <Link className="button" href="/">
        回到书房
      </Link>
    </main>
  );
}
