import { CheckoutReplay } from "../../features/checkout/CheckoutReplay";

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string }>;
}) {
  const { scenario } = await searchParams;
  return <CheckoutReplay scenario={scenario === "mismatch" ? "mismatch" : "match"} />;
}
