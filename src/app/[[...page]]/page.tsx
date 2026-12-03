import { Bookroom } from "@/components/bookroom";
import { Suspense } from "react";
export default function Page() {
  return (
    <Suspense fallback={<div className="loading">正在打开书房…</div>}>
      <Bookroom />
    </Suspense>
  );
}
