import PublicInfoPage, { generatePublicInfoMetadata } from "@/components/public-info-page";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return generatePublicInfoMetadata("strategies");
}

export default async function Page() {
  return <PublicInfoPage slug="strategies"/>;
}
