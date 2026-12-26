import PublicInfoPage, { generatePublicInfoMetadata } from "@/components/public-info-page";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return generatePublicInfoMetadata("risk-disclosure");
}

export default async function Page() {
  return <PublicInfoPage slug="risk-disclosure"/>;
}
