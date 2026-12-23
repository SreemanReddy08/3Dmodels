import { App } from "@/components/App";

export default async function Page({ searchParams }: { searchParams: Promise<{ model?: string }> }) {
  return <App initial={(await searchParams).model} />;
}
