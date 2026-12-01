"use client";
import * as React from "react";
import { useRouter } from "next/navigation";

export default function CrewTasksRedirect() {
  const router = useRouter();
  React.useEffect(() => {
    router.replace("/crew?filter=editing");
  }, [router]);
  return null;
}
